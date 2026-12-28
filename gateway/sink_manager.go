package gateway

import (
	"reflect"
	"sync"
	"time"

	"github.com/Saavuori/RuuviGateway/config"
	"github.com/Saavuori/RuuviGateway/data_sinks"
	"github.com/Saavuori/RuuviGateway/parser"
	log "github.com/sirupsen/logrus"
)

type activeSink struct {
	conf any
	ch   chan<- parser.Measurement
}

// SinkManager manages the active data sinks and allows dynamic reloading
type SinkManager struct {
	mu    sync.RWMutex
	sinks map[string]activeSink
}

// NewSinkManager initializes a new SinkManager
func NewSinkManager() *SinkManager {
	return &SinkManager{sinks: make(map[string]activeSink)}
}

// Update brings the active sinks in line with the provided configuration. Only
// sinks whose own configuration changed are restarted, so that the others keep
// their connection and the measurements waiting in their retry buffer.
func (sm *SinkManager) Update(conf config.Config) {
	sm.mu.Lock()
	defer sm.mu.Unlock()

	if c := conf.MQTTPublisher; c != nil && isEnabled(c.Enabled) {
		sm.start("mqtt", *c, func() chan<- parser.Measurement { return data_sinks.MQTT(*c) })
	} else {
		sm.stop("mqtt")
	}
	if c := conf.InfluxDBPublisher; c != nil && isEnabled(c.Enabled) {
		sm.start("influxdb", *c, func() chan<- parser.Measurement { return data_sinks.InfluxDB(*c) })
	} else {
		sm.stop("influxdb")
	}
	if c := conf.InfluxDB3Publisher; c != nil && isEnabled(c.Enabled) {
		sm.start("influxdb3", *c, func() chan<- parser.Measurement { return data_sinks.InfluxDB3(*c) })
	} else {
		sm.stop("influxdb3")
	}
	if c := conf.Prometheus; c != nil && isEnabled(c.Enabled) {
		sm.start("prometheus", *c, func() chan<- parser.Measurement { return data_sinks.Prometheus(*c) })
	} else {
		sm.stop("prometheus")
	}

	if len(sm.sinks) == 0 {
		log.Warn("No sinks configured. Configure via Web UI.")
	} else {
		log.Infof("%d data sinks active", len(sm.sinks))
	}
}

// A sink section without an explicit "enabled" counts as enabled
func isEnabled(enabled *bool) bool {
	return enabled == nil || *enabled
}

func (sm *SinkManager) start(name string, conf any, create func() chan<- parser.Measurement) {
	if current, ok := sm.sinks[name]; ok && reflect.DeepEqual(current.conf, conf) {
		return
	}
	sm.stop(name)
	sm.sinks[name] = activeSink{conf: conf, ch: create()}
}

// stop closes the channel of the sink, which terminates its goroutine
func (sm *SinkManager) stop(name string) {
	if sink, ok := sm.sinks[name]; ok {
		close(sink.ch)
		delete(sm.sinks, name)
	}
}

// Push sends a measurement to all currently active sinks
func (sm *SinkManager) Push(measurement parser.Measurement) {
	sm.mu.RLock()
	defer sm.mu.RUnlock()

	for _, sink := range sm.sinks {
		select {
		case sink.ch <- measurement:
		case <-time.After(100 * time.Millisecond):
			log.Warn("Sink channel full, measurement dropped")
		}
	}
}
