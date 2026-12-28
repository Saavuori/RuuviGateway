package server

import (
	"cmp"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

// History is kept in memory only, one sample a minute for a day. That is about
// 160 kB per tag; long-term storage is the job of the data sinks.
const (
	historyInterval = time.Minute
	historySize     = 24 * 60
)

var historyFields = []struct {
	name string
	get  func(*Tag) *float64
}{
	{"temperature", func(t *Tag) *float64 { return t.Temperature }},
	{"humidity", func(t *Tag) *float64 { return t.Humidity }},
	{"pressure", func(t *Tag) *float64 { return t.Pressure }},
	{"dew_point", func(t *Tag) *float64 { return t.DewPoint }},
	{"absolute_humidity", func(t *Tag) *float64 { return t.AbsoluteHumidity }},
	{"battery_voltage", func(t *Tag) *float64 { return t.BatteryVoltage }},
	{"rssi", func(t *Tag) *float64 { v := float64(t.Rssi); return &v }},
	{"acceleration_total", func(t *Tag) *float64 { return t.AccelerationTotal }},
	{"air_quality_index", func(t *Tag) *float64 { return t.AirQualityIndex }},
	{"co2", func(t *Tag) *float64 { return t.CO2 }},
	{"pm1p0", func(t *Tag) *float64 { return t.Pm1p0 }},
	{"pm2p5", func(t *Tag) *float64 { return t.Pm2p5 }},
	{"pm4p0", func(t *Tag) *float64 { return t.Pm4p0 }},
	{"pm10p0", func(t *Tag) *float64 { return t.Pm10p0 }},
	{"voc", func(t *Tag) *float64 { return t.VOC }},
	{"nox", func(t *Tag) *float64 { return t.NOX }},
	{"illuminance", func(t *Tag) *float64 { return t.Illuminance }},
	{"sound_average", func(t *Tag) *float64 { return t.SoundAverage }},
}

type historySample struct {
	time   int64 // Unix timestamp in ms
	has    uint32
	values []float32 // Indexed like historyFields
}

var (
	history     = make(map[string][]historySample)
	historyLock sync.RWMutex
)

// recordHistory stores the tag's current values, unless it already has a
// sample for this interval.
func recordHistory(t Tag) {
	historyLock.Lock()
	defer historyLock.Unlock()

	samples := history[t.Mac]
	if n := len(samples); n > 0 && t.LastSeen-samples[n-1].time < historyInterval.Milliseconds() {
		return
	}
	sample := historySample{time: t.LastSeen, values: make([]float32, len(historyFields))}
	for i, field := range historyFields {
		if v := field.get(&t); v != nil {
			sample.values[i] = float32(*v)
			sample.has |= 1 << i
		}
	}
	if len(samples) >= historySize {
		samples = slices.Delete(samples, 0, len(samples)-historySize+1)
	}
	history[t.Mac] = append(samples, sample)
}

func deleteHistory(mac string) {
	historyLock.Lock()
	defer historyLock.Unlock()
	delete(history, mac)
}

// handleHistory serves the stored samples as one array per field.
// Query parameters, all optional:
//
//	mac     only this tag
//	fields  comma separated field names
//	hours   how far back to go, 24 by default
//	points  thin the series out to about this many samples
func handleHistory(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodGet) {
		return
	}
	query := r.URL.Query()
	mac := strings.ToUpper(query.Get("mac"))
	var fields []string
	if f := query.Get("fields"); f != "" {
		fields = strings.Split(f, ",")
	}
	hours, err := strconv.ParseFloat(query.Get("hours"), 64)
	if err != nil || !(hours > 0 && hours <= 24) {
		hours = 24
	}
	points, _ := strconv.Atoi(query.Get("points"))
	since := time.Now().UnixMilli() - int64(hours*float64(time.Hour.Milliseconds()))

	result := make(map[string]map[string]any)
	historyLock.RLock()
	defer historyLock.RUnlock()
	for m, samples := range history {
		if mac != "" && m != mac {
			continue
		}
		result[m] = historySeries(samples, since, points, fields)
	}
	writeJSON(w, result)
}

func historySeries(samples []historySample, since int64, points int, fields []string) map[string]any {
	first, _ := slices.BinarySearchFunc(samples, since, func(s historySample, t int64) int {
		return cmp.Compare(s.time, t)
	})
	samples = samples[first:]

	if points > 0 && len(samples) > points {
		step := (len(samples) + points - 1) / points
		thinned := make([]historySample, 0, points)
		// Count from the end, so that the latest sample is always included
		for i := (len(samples) - 1) % step; i < len(samples); i += step {
			thinned = append(thinned, samples[i])
		}
		samples = thinned
	}

	times := make([]int64, len(samples))
	for i, s := range samples {
		times[i] = s.time
	}
	series := map[string]any{"time": times}
	for f, field := range historyFields {
		if fields != nil && !slices.Contains(fields, field.name) {
			continue
		}
		values := make([]*float32, len(samples))
		found := false
		for i := range samples {
			if samples[i].has&(1<<f) != 0 {
				values[i] = &samples[i].values[f]
				found = true
			}
		}
		if found {
			series[field.name] = values
		}
	}
	return series
}
