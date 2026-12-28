package data_sinks

import (
	"fmt"
	"net"
	"net/http"
	"runtime"
	"sync"

	"github.com/Saavuori/RuuviGateway/common/version"
	"github.com/Saavuori/RuuviGateway/config"
	"github.com/Saavuori/RuuviGateway/parser"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/collectors"
	"github.com/prometheus/client_golang/prometheus/promhttp"
	log "github.com/sirupsen/logrus"
)

var metrics struct {
	info         prometheus.Gauge
	measurements *prometheus.CounterVec

	temperature               *prometheus.GaugeVec
	humidity                  *prometheus.GaugeVec
	pressure                  *prometheus.GaugeVec
	batteryVoltage            *prometheus.GaugeVec
	txPower                   *prometheus.GaugeVec
	rssi                      *prometheus.GaugeVec
	movementCounter           *prometheus.GaugeVec
	measurementSequenceNumber *prometheus.GaugeVec

	accelerationTotal *prometheus.GaugeVec

	// New E1 fields
	pm1p0           *prometheus.GaugeVec
	pm2p5           *prometheus.GaugeVec
	pm4p0           *prometheus.GaugeVec
	pm10p0          *prometheus.GaugeVec
	co2             *prometheus.GaugeVec
	voc             *prometheus.GaugeVec
	nox             *prometheus.GaugeVec
	luminosity      *prometheus.GaugeVec
	soundInstant    *prometheus.GaugeVec
	soundAverage    *prometheus.GaugeVec
	soundPeak       *prometheus.GaugeVec
	airQualityIndex *prometheus.GaugeVec

	// Diagnostics
	calibrationInProgress *prometheus.GaugeVec
	buttonPressedOnBoot   *prometheus.GaugeVec
	rtcOnBoot             *prometheus.GaugeVec
}

func initMetrics(registry *prometheus.Registry, measurementMetricPrefix string) {
	bridgeMetricPrefix := "ruuvibridge_"
	tagLabels := []string{"name", "mac", "data_format"}

	metrics.info = prometheus.NewGauge(prometheus.GaugeOpts{
		Name: bridgeMetricPrefix + "info",
		Help: "RuuviBridge info",
		ConstLabels: prometheus.Labels{
			"version": version.Version,
			"os":      runtime.GOOS,
			"arch":    runtime.GOARCH,
		},
	})

	metrics.measurements = prometheus.NewCounterVec(prometheus.CounterOpts{
		Name: measurementMetricPrefix + "measurements",
		Help: "Number of received measurements",
	}, tagLabels)

	metrics.temperature = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "temperature",
		Help: "Temperature in ºC",
	}, tagLabels)
	metrics.humidity = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "humidity",
		Help: "Relative humidity in %",
	}, tagLabels)
	metrics.pressure = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "pressure",
		Help: "Pressure in Pa",
	}, tagLabels)
	metrics.batteryVoltage = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "battery_voltage",
		Help: "Battery voltage in V",
	}, tagLabels)
	metrics.txPower = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "tx_power",
		Help: "Transmission power in dBm",
	}, tagLabels)
	metrics.rssi = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "rssi",
		Help: "RSSI in dBm",
	}, tagLabels)
	metrics.movementCounter = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "movement_counter",
		Help: "Number of detected movements",
	}, tagLabels)
	metrics.measurementSequenceNumber = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "measurement_sequence_number",
		Help: "Measurement sequence number",
	}, tagLabels)

	metrics.accelerationTotal = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "acceleration_total",
		Help: "Total acceleration in g",
	}, tagLabels)

	// New E1 metrics
	metrics.pm1p0 = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "pm1p0",
		Help: "PM1.0 mass concentration (µg/m³)",
	}, tagLabels)
	metrics.pm2p5 = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "pm2p5",
		Help: "PM2.5 mass concentration (µg/m³)",
	}, tagLabels)
	metrics.pm4p0 = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "pm4p0",
		Help: "PM4.0 mass concentration (µg/m³)",
	}, tagLabels)
	metrics.pm10p0 = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "pm10p0",
		Help: "PM10.0 mass concentration (µg/m³)",
	}, tagLabels)
	metrics.co2 = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "co2",
		Help: "CO2 concentration (ppm)",
	}, tagLabels)
	metrics.voc = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "voc",
		Help: "VOC index",
	}, tagLabels)
	metrics.nox = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "nox",
		Help: "NOx index",
	}, tagLabels)
	metrics.luminosity = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "luminosity",
		Help: "Luminosity (lx)",
	}, tagLabels)
	metrics.soundInstant = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "sound_instant",
		Help: "Instant sound level (dBA)",
	}, tagLabels)
	metrics.soundAverage = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "sound_average",
		Help: "Average sound level (dBA)",
	}, tagLabels)
	metrics.soundPeak = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "sound_peak",
		Help: "Peak sound level (dBA)",
	}, tagLabels)
	metrics.airQualityIndex = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "air_quality",
		Help: "Air quality index",
	}, tagLabels)

	// Diagnostic metrics
	metrics.calibrationInProgress = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "calibration_in_progress",
		Help: "Calibration in progress (1/0)",
	}, tagLabels)
	metrics.buttonPressedOnBoot = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "button_pressed_on_boot",
		Help: "Button pressed on boot (1/0)",
	}, tagLabels)
	metrics.rtcOnBoot = prometheus.NewGaugeVec(prometheus.GaugeOpts{
		Name: measurementMetricPrefix + "rtc_on_boot",
		Help: "RTC was running at boot (1/0)",
	}, tagLabels)

	registry.MustRegister(metrics.info)
	registry.MustRegister(metrics.measurements)

	registry.MustRegister(metrics.temperature)
	registry.MustRegister(metrics.humidity)
	registry.MustRegister(metrics.pressure)
	registry.MustRegister(metrics.batteryVoltage)
	registry.MustRegister(metrics.txPower)
	registry.MustRegister(metrics.rssi)
	registry.MustRegister(metrics.movementCounter)
	registry.MustRegister(metrics.measurementSequenceNumber)

	registry.MustRegister(metrics.accelerationTotal)

	// Register new E1 metrics
	registry.MustRegister(metrics.pm1p0)
	registry.MustRegister(metrics.pm2p5)
	registry.MustRegister(metrics.pm4p0)
	registry.MustRegister(metrics.pm10p0)
	registry.MustRegister(metrics.co2)
	registry.MustRegister(metrics.voc)
	registry.MustRegister(metrics.nox)
	registry.MustRegister(metrics.luminosity)
	registry.MustRegister(metrics.soundInstant)
	registry.MustRegister(metrics.soundAverage)
	registry.MustRegister(metrics.soundPeak)
	registry.MustRegister(metrics.airQualityIndex)

	// Register diagnostics
	registry.MustRegister(metrics.calibrationInProgress)
	registry.MustRegister(metrics.buttonPressedOnBoot)
	registry.MustRegister(metrics.rtcOnBoot)

	metrics.info.Set(1)
}

func recordMetrics(m parser.Measurement) {
	name := ""
	if m.Name != nil {
		name = *m.Name
	}
	labels := prometheus.Labels{"name": name, "mac": m.Mac, "data_format": fmt.Sprintf("%X", m.DataFormat)}
	safeSetF := func(gauge *prometheus.GaugeVec, v *float64) {
		if v != nil {
			gauge.With(labels).Set(*v)
		}
	}
	safeSetI := func(gauge *prometheus.GaugeVec, v *int64) {
		if v != nil {
			gauge.With(labels).Set(float64(*v))
		}
	}
	safeSetB := func(gauge *prometheus.GaugeVec, v *bool) {
		if v != nil {
			if *v {
				gauge.With(labels).Set(1)
			} else {
				gauge.With(labels).Set(0)
			}
		}
	}

	metrics.measurements.With(labels).Inc()

	safeSetF(metrics.temperature, m.Temperature)
	safeSetF(metrics.humidity, m.Humidity)
	safeSetF(metrics.pressure, m.Pressure)
	safeSetF(metrics.batteryVoltage, m.BatteryVoltage)
	safeSetI(metrics.txPower, m.TxPower)
	safeSetI(metrics.rssi, m.Rssi)
	safeSetI(metrics.movementCounter, m.MovementCounter)
	safeSetI(metrics.measurementSequenceNumber, m.MeasurementSequenceNumber)

	safeSetF(metrics.accelerationTotal, m.AccelerationTotal)

	// New E1 fields
	safeSetF(metrics.pm1p0, m.Pm1p0)
	safeSetF(metrics.pm2p5, m.Pm2p5)
	safeSetF(metrics.pm4p0, m.Pm4p0)
	safeSetF(metrics.pm10p0, m.Pm10p0)
	safeSetF(metrics.co2, m.CO2)
	safeSetF(metrics.voc, m.VOC)
	safeSetF(metrics.nox, m.NOX)
	safeSetF(metrics.luminosity, m.Illuminance)
	safeSetF(metrics.soundInstant, m.SoundInstant)
	safeSetF(metrics.soundAverage, m.SoundAverage)
	safeSetF(metrics.soundPeak, m.SoundPeak)
	safeSetF(metrics.airQualityIndex, m.AirQualityIndex)

	// Diagnostics
	safeSetB(metrics.calibrationInProgress, m.CalibrationInProgress)
	safeSetB(metrics.buttonPressedOnBoot, m.ButtonPressedOnBoot)
	safeSetB(metrics.rtcOnBoot, m.RtcOnBoot)
}

var (
	prometheusServer *http.Server
	prometheusMu     sync.RWMutex // Guards metrics and prometheusServer across reloads
)

func Prometheus(conf config.Prometheus) chan<- parser.Measurement {
	port := conf.Port
	if port == 0 {
		port = 8081
	}
	log.WithField("port", port).Info("Starting prometheus sink")
	measurements := make(chan parser.Measurement, 1024)
	measurementMetricPrefix := "ruuvi_"
	if conf.MeasurementMetricPrefix != "" {
		measurementMetricPrefix = fmt.Sprintf("%s_", conf.MeasurementMetricPrefix)
	}

	// The sink can be started again when the config changes, so each instance
	// has its own registry: registering twice in the default one panics.
	registry := prometheus.NewRegistry()
	registry.MustRegister(collectors.NewGoCollector(), collectors.NewProcessCollector(collectors.ProcessCollectorOpts{}))
	server := &http.Server{
		Addr:    fmt.Sprintf(":%d", port),
		Handler: promhttp.HandlerFor(registry, promhttp.HandlerOpts{}),
	}

	prometheusMu.Lock()
	if prometheusServer != nil {
		prometheusServer.Close() // Free the port before listening on it again
	}
	prometheusServer = server
	initMetrics(registry, measurementMetricPrefix)
	prometheusMu.Unlock()

	listener, err := net.Listen("tcp", server.Addr)
	if err != nil {
		log.WithError(err).WithField("port", port).Error("Failed to start prometheus sink")
	} else {
		go server.Serve(listener)
	}

	go func() {
		for measurement := range measurements {
			prometheusMu.RLock()
			recordMetrics(measurement)
			prometheusMu.RUnlock()
		}
		server.Close()
	}()

	return measurements
}
