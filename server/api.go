package server

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"maps"
	"net/http"
	"os"
	"reflect"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/Saavuori/RuuviGateway/common/version"
	"github.com/Saavuori/RuuviGateway/config"
	"github.com/Saavuori/RuuviGateway/data_sinks"
	"github.com/Saavuori/RuuviGateway/parser"
	"github.com/Saavuori/RuuviGateway/web"
	log "github.com/sirupsen/logrus"
	"gopkg.in/yaml.v3"
)

type Tag struct {
	Mac                       string   `json:"mac"`
	Rssi                      int64    `json:"rssi"`
	DataFormat                int64    `json:"data_format"`
	Temperature               *float64 `json:"temperature,omitempty"`
	Humidity                  *float64 `json:"humidity,omitempty"`
	Pressure                  *float64 `json:"pressure,omitempty"`
	BatteryVoltage            *float64 `json:"battery_voltage,omitempty"`
	TxPower                   *int64   `json:"tx_power,omitempty"`
	MovementCounter           *int64   `json:"movement_counter,omitempty"`
	MeasurementSequenceNumber *int64   `json:"measurement_sequence_number,omitempty"`
	// Extended fields for Format 6 / E1
	Pm1p0             *float64 `json:"pm1p0,omitempty"`
	Pm2p5             *float64 `json:"pm2p5,omitempty"`
	Pm4p0             *float64 `json:"pm4p0,omitempty"`
	Pm10p0            *float64 `json:"pm10p0,omitempty"`
	CO2               *float64 `json:"co2,omitempty"`
	VOC               *float64 `json:"voc,omitempty"`
	NOX               *float64 `json:"nox,omitempty"`
	Illuminance       *float64 `json:"illuminance,omitempty"`
	SoundInstant      *float64 `json:"sound_instant,omitempty"`
	SoundAverage      *float64 `json:"sound_average,omitempty"`
	SoundPeak         *float64 `json:"sound_peak,omitempty"`
	AccelerationTotal *float64 `json:"acceleration_total,omitempty"`
	AirQualityIndex   *float64 `json:"air_quality_index,omitempty"`
	// Additional fields added
	AccelerationX            *float64 `json:"acceleration_x,omitempty"`
	AccelerationY            *float64 `json:"acceleration_y,omitempty"`
	AccelerationZ            *float64 `json:"acceleration_z,omitempty"`
	CalibrationInProgress    *bool    `json:"calibration_in_progress,omitempty"`
	ButtonPressedOnBoot      *bool    `json:"button_pressed_on_boot,omitempty"`
	RtcOnBoot                *bool    `json:"rtc_on_boot,omitempty"`
	AbsoluteHumidity         *float64 `json:"absolute_humidity,omitempty"`
	DewPoint                 *float64 `json:"dew_point,omitempty"`
	EquilibriumVaporPressure *float64 `json:"equilibrium_vapor_pressure,omitempty"`
	AirDensity               *float64 `json:"air_density,omitempty"`
	AccelerationAngleFromX   *float64 `json:"acceleration_angle_from_x,omitempty"`
	AccelerationAngleFromY   *float64 `json:"acceleration_angle_from_y,omitempty"`
	AccelerationAngleFromZ   *float64 `json:"acceleration_angle_from_z,omitempty"`
	LastSeen                 int64    `json:"last_seen"` // Unix timestamp in ms
}

var (
	recentTags = make(map[string]Tag)
	tagsLock   sync.RWMutex

	configFile       = "config.yml" // Default, can be overridden
	configLock       sync.Mutex     // Serializes read-modify-write cycles on the config file
	bootConfig       config.Config  // What the running process was started with
	startedAt        = time.Now()
	onConfigChangeFn func(config.Config)
)

func UpdateTag(m parser.Measurement) {
	tagsLock.Lock()
	defer tagsLock.Unlock()

	tags, ok := recentTags[m.Mac]
	if !ok {
		tags = Tag{Mac: m.Mac}
	}
	if m.AirQualityIndex != nil {
		tags.AirQualityIndex = m.AirQualityIndex
	}
	if m.Rssi != nil {
		tags.Rssi = *m.Rssi
	}
	tags.DataFormat = m.DataFormat
	tags.Temperature = m.Temperature
	tags.Humidity = m.Humidity
	tags.Pressure = m.Pressure
	tags.BatteryVoltage = m.BatteryVoltage
	tags.TxPower = m.TxPower
	tags.MovementCounter = m.MovementCounter
	tags.MeasurementSequenceNumber = m.MeasurementSequenceNumber

	// Map extended fields
	tags.Pm1p0 = m.Pm1p0
	tags.Pm2p5 = m.Pm2p5
	tags.Pm4p0 = m.Pm4p0
	tags.Pm10p0 = m.Pm10p0
	tags.CO2 = m.CO2
	tags.VOC = m.VOC
	tags.NOX = m.NOX
	tags.Illuminance = m.Illuminance
	tags.SoundInstant = m.SoundInstant
	tags.SoundAverage = m.SoundAverage
	tags.SoundPeak = m.SoundPeak

	// Acceleration and other fields
	tags.AccelerationX = m.AccelerationX
	tags.AccelerationY = m.AccelerationY
	tags.AccelerationZ = m.AccelerationZ
	tags.CalibrationInProgress = m.CalibrationInProgress
	tags.ButtonPressedOnBoot = m.ButtonPressedOnBoot
	tags.RtcOnBoot = m.RtcOnBoot

	// Calculated fields
	tags.AccelerationTotal = m.AccelerationTotal
	tags.AbsoluteHumidity = m.AbsoluteHumidity
	tags.DewPoint = m.DewPoint
	tags.EquilibriumVaporPressure = m.EquilibriumVaporPressure
	tags.AirDensity = m.AirDensity
	tags.AccelerationAngleFromX = m.AccelerationAngleFromX
	tags.AccelerationAngleFromY = m.AccelerationAngleFromY
	tags.AccelerationAngleFromZ = m.AccelerationAngleFromZ

	tags.LastSeen = time.Now().UnixMilli()
	recentTags[m.Mac] = tags
	recordHistory(tags)
}

func Start(conf config.Config, confFile string, onConfigChange func(config.Config)) {
	if confFile != "" {
		configFile = confFile
	}
	onConfigChangeFn = onConfigChange
	bootConfig = conf

	mux := http.NewServeMux()

	// API Endpoints
	mux.HandleFunc("/api/config", handleConfig)
	mux.HandleFunc("/api/tags", handleTags)
	mux.HandleFunc("/api/tags/enable", handleTagEnable)
	mux.HandleFunc("/api/tags/filter", handleTagFilter)
	mux.HandleFunc("/api/tags/name", handleTagName)
	mux.HandleFunc("/api/history", handleHistory)
	mux.HandleFunc("/api/version", handleVersion)
	mux.HandleFunc("/api/restart", handleRestart)
	mux.HandleFunc("/api/status", handleStatus)

	// Static Files (Web UI)
	fsys, err := fs.Sub(web.Assets, "out")
	if err != nil {
		log.WithError(err).Error("Failed to load embedded web assets")
	} else {
		mux.Handle("/", http.FileServer(http.FS(fsys)))
	}

	port := 8080
	if conf.HTTPListener != nil && conf.HTTPListener.Port != 0 {
		port = conf.HTTPListener.Port
	}
	addr := fmt.Sprintf(":%d", port)
	log.WithField("addr", addr).Info("Starting Management Web UI")

	go func() {
		if err := http.ListenAndServe(addr, mux); err != nil {
			log.WithError(err).Error("Web UI server failed")
		}
	}()
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.WithError(err).Debug("Failed to write response")
	}
}

func allowMethod(w http.ResponseWriter, r *http.Request, method string) bool {
	if r.Method != method {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return false
	}
	return true
}

func readConfig() (config.Config, error) {
	return config.ReadConfig(configFile, false)
}

func writeConfig(c config.Config) error {
	data, err := yaml.Marshal(c)
	if err != nil {
		return err
	}
	return os.WriteFile(configFile, data, 0644)
}

// modifyConfig applies fn to the config on disk, saves it and takes the new
// tag names and tag filter into use.
func modifyConfig(fn func(*config.Config)) (config.Config, error) {
	configLock.Lock()
	defer configLock.Unlock()

	c, err := readConfig()
	if err != nil {
		return c, fmt.Errorf("failed to read config: %w", err)
	}
	fn(&c)
	if err := writeConfig(c); err != nil {
		return c, fmt.Errorf("failed to write config: %w", err)
	}
	ApplyTagConfig(c)
	return c, nil
}

func handleConfig(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		configLock.Lock()
		c, err := readConfig()
		configLock.Unlock()
		if err != nil {
			http.Error(w, "Failed to read config: "+err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, c)

	case http.MethodPost:
		var newConfig config.Config
		if err := json.NewDecoder(r.Body).Decode(&newConfig); err != nil {
			http.Error(w, "Invalid JSON: "+err.Error(), http.StatusBadRequest)
			return
		}
		if err := newConfig.Validate(); err != nil {
			http.Error(w, "Invalid config: "+err.Error(), http.StatusBadRequest)
			return
		}

		configLock.Lock()
		defer configLock.Unlock()
		if err := writeConfig(newConfig); err != nil {
			http.Error(w, "Failed to write config: "+err.Error(), http.StatusInternalServerError)
			return
		}
		ApplyTagConfig(newConfig)
		if onConfigChangeFn != nil {
			onConfigChangeFn(newConfig)
		}
		w.WriteHeader(http.StatusOK)

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

func handleTags(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		tagsLock.RLock()
		list := make([]Tag, 0, len(recentTags))
		for _, t := range recentTags {
			list = append(list, t)
		}
		tagsLock.RUnlock()
		writeJSON(w, list)

	case http.MethodDelete:
		mac := strings.ToUpper(r.URL.Query().Get("mac"))
		if mac == "" {
			http.Error(w, "Missing mac parameter", http.StatusBadRequest)
			return
		}
		_, err := modifyConfig(func(c *config.Config) {
			// Pin the mode first: removing the last selected tag must not
			// silently turn into forwarding everything.
			if !c.ForwardsAllTags() {
				c.TagFilter = config.TagFilterSelected
			}
			for name := range c.TagNames {
				if strings.EqualFold(name, mac) {
					delete(c.TagNames, name)
				}
			}
			c.EnabledTags = without(c.EnabledTags, mac)
		})
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		tagsLock.Lock()
		delete(recentTags, mac)
		tagsLock.Unlock()
		deleteHistory(mac)
		writeJSON(w, map[string]any{"success": true})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

func without(macs []string, mac string) []string {
	result := make([]string, 0, len(macs))
	for _, m := range macs {
		if !strings.EqualFold(m, mac) {
			result = append(result, m)
		}
	}
	return result
}

// knownTags lists every tag that has been heard since startup or has a name.
func knownTags(c config.Config) []string {
	seen := make(map[string]bool)
	tagsLock.RLock()
	for mac := range recentTags {
		seen[strings.ToUpper(mac)] = true
	}
	tagsLock.RUnlock()
	for mac := range c.TagNames {
		seen[strings.ToUpper(mac)] = true
	}
	return slices.Sorted(maps.Keys(seen))
}

func handleTagEnable(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodPost) {
		return
	}
	var req struct {
		Mac     string `json:"mac"`
		Enabled bool   `json:"enabled"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Mac == "" {
		http.Error(w, "Invalid request", http.StatusBadRequest)
		return
	}
	req.Mac = strings.ToUpper(req.Mac)

	c, err := modifyConfig(func(c *config.Config) {
		if c.ForwardsAllTags() {
			if req.Enabled {
				return // Already forwarded
			}
			// Turning one tag off keeps the others on
			c.EnabledTags = knownTags(*c)
		}
		c.TagFilter = config.TagFilterSelected
		c.EnabledTags = without(c.EnabledTags, req.Mac)
		if req.Enabled {
			c.EnabledTags = append(c.EnabledTags, req.Mac)
		}
	})
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeTagFilter(w, c)
}

func handleTagFilter(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodPost) {
		return
	}
	var req struct {
		Mode string `json:"mode"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil ||
		(req.Mode != config.TagFilterAll && req.Mode != config.TagFilterSelected) {
		http.Error(w, "mode must be \"all\" or \"selected\"", http.StatusBadRequest)
		return
	}
	c, err := modifyConfig(func(c *config.Config) {
		// Start from everything selected, so that switching alone stops nothing
		if req.Mode == config.TagFilterSelected && c.ForwardsAllTags() {
			c.EnabledTags = knownTags(*c)
		}
		c.TagFilter = req.Mode
	})
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeTagFilter(w, c)
}

func writeTagFilter(w http.ResponseWriter, c config.Config) {
	mode := config.TagFilterSelected
	if c.ForwardsAllTags() {
		mode = config.TagFilterAll
	}
	enabled := c.EnabledTags
	if enabled == nil {
		enabled = []string{}
	}
	writeJSON(w, map[string]any{
		"success":      true,
		"tag_filter":   mode,
		"enabled_tags": enabled,
	})
}

func handleTagName(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodPost) {
		return
	}
	var req struct {
		Mac  string `json:"mac"`
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Mac == "" {
		http.Error(w, "Invalid request", http.StatusBadRequest)
		return
	}
	req.Mac = strings.ToUpper(req.Mac)
	req.Name = strings.TrimSpace(req.Name)

	c, err := modifyConfig(func(c *config.Config) {
		if c.TagNames == nil {
			c.TagNames = make(map[string]string)
		}
		for mac := range c.TagNames {
			if strings.EqualFold(mac, req.Mac) {
				delete(c.TagNames, mac)
			}
		}
		if req.Name != "" {
			c.TagNames[req.Mac] = req.Name
		}
	})
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, map[string]any{
		"success":   true,
		"tag_names": c.TagNames,
	})
}

func handleRestart(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodPost) {
		return
	}
	log.Info("Restart requested via API")
	writeJSON(w, map[string]bool{"restarting": true})

	// Exit gracefully after response is sent
	go func() {
		time.Sleep(500 * time.Millisecond)
		log.Info("Exiting for restart...")
		os.Exit(0)
	}()
}

func handleVersion(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodGet) {
		return
	}
	writeJSON(w, map[string]string{"version": version.Version})
}

// needsRestart tells whether c changes something that is only read at startup.
func needsRestart(c config.Config) bool {
	port := func(c config.Config) int {
		if c.HTTPListener == nil || c.HTTPListener.Port == 0 {
			return 8080
		}
		return c.HTTPListener.Port
	}
	return c.HciIndex != bootConfig.HciIndex ||
		c.AllAdvertisements != bootConfig.AllAdvertisements ||
		c.UseMock != bootConfig.UseMock ||
		port(c) != port(bootConfig) ||
		!reflect.DeepEqual(c.Logging, bootConfig.Logging)
}

func handleStatus(w http.ResponseWriter, r *http.Request) {
	if !allowMethod(w, r, http.MethodGet) {
		return
	}
	configLock.Lock()
	c, err := readConfig()
	configLock.Unlock()

	writeJSON(w, map[string]any{
		"sinks":            data_sinks.GetBufferStatuses(),
		"started_at":       startedAt.UnixMilli(),
		"restart_required": err == nil && needsRestart(c),
	})
}
