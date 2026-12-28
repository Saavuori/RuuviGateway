package gateway

import (
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"testing"

	"github.com/Saavuori/RuuviGateway/config"
	"github.com/Saavuori/RuuviGateway/parser"
)

func TestReloadPrometheus(t *testing.T) {
	l, err := net.Listen("tcp", ":0")
	if err != nil {
		t.Fatal(err)
	}
	port := l.Addr().(*net.TCPAddr).Port
	l.Close()

	sm := NewSinkManager()
	conf := config.Config{Prometheus: &config.Prometheus{Port: port, MeasurementMetricPrefix: "one"}}
	sm.Update(conf)
	first := sm.sinks["prometheus"].ch

	sm.Update(config.Config{Debug: true, Prometheus: &config.Prometheus{Port: port, MeasurementMetricPrefix: "one"}})
	if sm.sinks["prometheus"].ch != first {
		t.Fatal("unchanged sink was restarted")
	}

	sm.Update(config.Config{Prometheus: &config.Prometheus{Port: port, MeasurementMetricPrefix: "two"}})
	sm.Push(parser.Measurement{})
	res, err := http.Get(fmt.Sprintf("http://localhost:%d/metrics", port))
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	if !strings.Contains(string(body), "two_") || strings.Contains(string(body), "one_") {
		t.Fatal("new prefix is not in use")
	}

	sm.Update(config.Config{})
	if len(sm.sinks) != 0 {
		t.Fatal("sink was not stopped")
	}
}
