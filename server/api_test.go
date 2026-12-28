package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Saavuori/RuuviGateway/config"
	"github.com/Saavuori/RuuviGateway/parser"
)

const tagA, tagB = "AA:AA:AA:AA:AA:AA", "BB:BB:BB:BB:BB:BB"

func setup(t *testing.T, yaml string) {
	t.Helper()
	configFile = filepath.Join(t.TempDir(), "config.yml")
	if err := os.WriteFile(configFile, []byte(yaml), 0644); err != nil {
		t.Fatal(err)
	}
	c, err := readConfig()
	if err != nil {
		t.Fatal(err)
	}
	bootConfig = c
	onConfigChangeFn = nil
	recentTags = make(map[string]Tag)
	history = make(map[string][]historySample)
	ApplyTagConfig(c)
	temperature := 21.5
	for _, mac := range []string{tagA, tagB} {
		m := parser.Measurement{}
		m.Mac = mac
		m.Temperature = &temperature
		UpdateTag(m)
	}
}

func call(t *testing.T, h http.HandlerFunc, method, url, body string) *httptest.ResponseRecorder {
	t.Helper()
	w := httptest.NewRecorder()
	h(w, httptest.NewRequest(method, url, strings.NewReader(body)))
	return w
}

func expectEnabled(t *testing.T, a, b bool) {
	t.Helper()
	if IsTagEnabled(tagA) != a || IsTagEnabled(tagB) != b {
		t.Fatalf("enabled = %v, %v; want %v, %v", IsTagEnabled(tagA), IsTagEnabled(tagB), a, b)
	}
}

func TestTagFilter(t *testing.T) {
	setup(t, "logging: {type: simple}\n")
	expectEnabled(t, true, true) // An empty list means all

	call(t, handleTagEnable, "POST", "/", `{"mac":"`+strings.ToLower(tagA)+`","enabled":false}`)
	expectEnabled(t, false, true)

	// Turning off the last one means none, not all
	call(t, handleTagEnable, "POST", "/", `{"mac":"`+tagB+`","enabled":false}`)
	expectEnabled(t, false, false)
	c, _ := readConfig()
	ApplyTagConfig(c) // Same after a restart
	expectEnabled(t, false, false)

	call(t, handleTagEnable, "POST", "/", `{"mac":"`+tagA+`","enabled":true}`)
	expectEnabled(t, true, false)
	call(t, handleTagFilter, "POST", "/", `{"mode":"all"}`)
	expectEnabled(t, true, true)
	call(t, handleTagFilter, "POST", "/", `{"mode":"selected"}`)
	expectEnabled(t, true, true)
}

func TestForgetLastSelectedTagKeepsFilter(t *testing.T) {
	setup(t, "enabled_tags: ['"+tagA+"']\ntag_names: {'"+tagA+"': Sauna}\n")
	expectEnabled(t, true, false)
	call(t, handleTags, "DELETE", "/?mac="+tagA, "")
	expectEnabled(t, false, false)
	if TagName(tagA) != "" {
		t.Fatal("name was not removed")
	}
}

func TestRenameTakesEffectImmediately(t *testing.T) {
	setup(t, "{}\n")
	call(t, handleTagName, "POST", "/", `{"mac":"`+tagA+`","name":" Sauna "}`)
	if got := TagName(tagA); got != "Sauna" {
		t.Fatalf("name = %q", got)
	}
}

func TestConfigRoundTrip(t *testing.T) {
	setup(t, "prometheus: {enabled: true, port: 9000, measurement_metric_prefix: home}\nhttp_listener: {port: 8080}\n")
	body := call(t, handleConfig, "GET", "/", "").Body.String()
	for _, want := range []string{`"measurement_metric_prefix":"home"`, `"http_listener":{"port":8080}`} {
		if !strings.Contains(body, want) {
			t.Fatalf("%s not in %s", want, body)
		}
	}
	if w := call(t, handleConfig, "POST", "/", body); w.Code != 200 {
		t.Fatal(w.Body)
	}
	if c, _ := readConfig(); c.Prometheus.MeasurementMetricPrefix != "home" || needsRestart(c) {
		t.Fatalf("unexpected config %+v", c)
	}

	// A logging type that the gateway refuses to start with must not be saved
	if w := call(t, handleConfig, "POST", "/", `{"logging":{"type":"xml"}}`); w.Code != 400 {
		t.Fatalf("status = %d", w.Code)
	}
	call(t, handleConfig, "POST", "/", strings.Replace(body, "8080", "8090", 1))
	if c, _ := readConfig(); !needsRestart(c) {
		t.Fatal("changing the port should need a restart")
	}
}

func TestHistory(t *testing.T) {
	setup(t, "{}\n")
	history = make(map[string][]historySample)
	now := time.Now().UnixMilli()
	total := historySize + 60
	for i := range total {
		v := float64(i)
		at := now - int64(total-1-i)*historyInterval.Milliseconds()
		recordHistory(Tag{Mac: tagA, Temperature: &v, LastSeen: at})
		recordHistory(Tag{Mac: tagA, Temperature: &v, LastSeen: at + 1000}) // Too soon, ignored
	}
	if n := len(history[tagA]); n != historySize {
		t.Fatalf("%d samples kept", n)
	}

	var got map[string]struct {
		Time        []int64    `json:"time"`
		Temperature []*float32 `json:"temperature"`
		Humidity    []*float32 `json:"humidity"`
	}
	w := call(t, handleHistory, "GET", "/?hours=6&points=50&fields=temperature&mac="+tagA, "")
	if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	s := got[tagA]
	if n := len(s.Time); n < 40 || n > 50 || len(s.Temperature) != n || s.Humidity != nil {
		t.Fatalf("unexpected series: %d times, %d temperatures", len(s.Time), len(s.Temperature))
	}
	if last := s.Temperature[len(s.Temperature)-1]; *last != float32(total-1) {
		t.Fatalf("last = %v", *last)
	}
	if s.Time[0] < now-6*3600*1000-1000 {
		t.Fatal("samples older than asked for")
	}
}

func TestApplyTagConfigIgnoresCase(t *testing.T) {
	ApplyTagConfig(config.Config{EnabledTags: []string{strings.ToLower(tagA)}})
	expectEnabled(t, true, false)
}
