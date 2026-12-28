package config

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"slices"
	"time"

	"gopkg.in/yaml.v3"
)

type Duration time.Duration

func (d *Duration) UnmarshalJSON(b []byte) error {
	var v interface{}
	if err := json.Unmarshal(b, &v); err != nil {
		return err
	}
	switch value := v.(type) {
	case float64:
		*d = Duration(time.Duration(value))
		return nil
	case string:
		tmp, err := time.ParseDuration(value)
		if err != nil {
			return err
		}
		*d = Duration(tmp)
		return nil
	default:
		return errors.New("invalid duration")
	}
}

func (d Duration) MarshalJSON() ([]byte, error) {
	return json.Marshal(time.Duration(d).String())
}

func (d *Duration) UnmarshalYAML(value *yaml.Node) error {
	var tmp time.Duration
	if err := value.Decode(&tmp); err != nil {
		return err
	}
	*d = Duration(tmp)
	return nil
}

func (d Duration) MarshalYAML() (interface{}, error) {
	return time.Duration(d).String(), nil
}

type Logging struct {
	Type       string `yaml:"type" json:"type"`
	Level      string `yaml:"level" json:"level"`
	Timestamps *bool  `yaml:"timestamps,omitempty" json:"timestamps,omitempty"`
	WithCaller bool   `yaml:"with_caller,omitempty" json:"with_caller,omitempty"`
}

type Config struct {
	GwMac             string `yaml:"gw_mac" json:"gw_mac"`
	AllAdvertisements bool   `yaml:"all_advertisements" json:"all_advertisements"`
	HciIndex          int    `yaml:"hci_index" json:"hci_index"`
	UseMock           bool   `yaml:"use_mock" json:"use_mock"`

	GatewayPolling     *GatewayPolling     `yaml:"gateway_polling,omitempty" json:"gateway_polling,omitempty"`
	MQTTListener       *MQTTListener       `yaml:"mqtt_listener,omitempty" json:"mqtt_listener,omitempty"`
	HTTPListener       *HTTPListener       `yaml:"http_listener,omitempty" json:"http_listener,omitempty"`
	Processing         *Processing         `yaml:"processing,omitempty" json:"processing,omitempty"`
	InfluxDBPublisher  *InfluxDBPublisher  `yaml:"influxdb_publisher,omitempty" json:"influxdb_publisher,omitempty"`
	InfluxDB3Publisher *InfluxDB3Publisher `yaml:"influxdb3_publisher,omitempty" json:"influxdb3_publisher,omitempty"`
	Prometheus         *Prometheus         `yaml:"prometheus,omitempty" json:"prometheus,omitempty"`
	MQTTPublisher      *MQTTPublisher      `yaml:"mqtt_publisher,omitempty" json:"mqtt_publisher,omitempty"`
	TagNames           map[string]string   `yaml:"tag_names,omitempty" json:"tag_names,omitempty"`
	// TagFilter is "all" or "selected"; when empty the mode is derived from EnabledTags.
	TagFilter   string   `yaml:"tag_filter,omitempty" json:"tag_filter,omitempty"`
	EnabledTags []string `yaml:"enabled_tags,omitempty" json:"enabled_tags,omitempty"`
	Logging     Logging  `yaml:"logging" json:"logging"`
	Debug       bool     `yaml:"debug" json:"debug"`
}

const (
	TagFilterAll      = "all"
	TagFilterSelected = "selected"
)

// ForwardsAllTags tells whether every tag is forwarded to the sinks, or only
// the ones in EnabledTags. Configs written before tag_filter existed have no
// mode, and there an empty list has always meant "all".
func (c Config) ForwardsAllTags() bool {
	switch c.TagFilter {
	case TagFilterAll:
		return true
	case TagFilterSelected:
		return false
	default:
		return len(c.EnabledTags) == 0
	}
}

// Validate rejects values that would stop the gateway from starting again.
func (c Config) Validate() error {
	if !slices.Contains([]string{"", "structured", "json", "simple"}, c.Logging.Type) {
		return fmt.Errorf("unknown logging type %q", c.Logging.Type)
	}
	if !slices.Contains([]string{"", "trace", "debug", "info", "warn", "error", "fatal", "panic"}, c.Logging.Level) {
		return fmt.Errorf("unknown logging level %q", c.Logging.Level)
	}
	if !slices.Contains([]string{"", TagFilterAll, TagFilterSelected}, c.TagFilter) {
		return fmt.Errorf("unknown tag_filter %q", c.TagFilter)
	}
	if c.HciIndex < 0 {
		return errors.New("hci_index can't be negative")
	}
	if c.HTTPListener != nil && (c.HTTPListener.Port < 0 || c.HTTPListener.Port > 65535) {
		return errors.New("http_listener port must be between 1 and 65535")
	}
	if c.Prometheus != nil && (c.Prometheus.Port < 0 || c.Prometheus.Port > 65535) {
		return errors.New("prometheus port must be between 1 and 65535")
	}
	return nil
}

type GatewayPolling struct {
	Enabled     *bool    `yaml:"enabled,omitempty" json:"enabled,omitempty"`
	GatewayUrl  string   `yaml:"gateway_url" json:"gateway_url"`
	BearerToken string   `yaml:"bearer_token" json:"bearer_token"`
	Interval    Duration `yaml:"interval" json:"interval"`
}

type MQTTListener struct {
	Enabled           *bool  `yaml:"enabled,omitempty" json:"enabled,omitempty"`
	BrokerUrl         string `yaml:"broker_url" json:"broker_url"`
	BrokerAddress     string `yaml:"broker_address" json:"broker_address"`
	BrokerPort        int    `yaml:"broker_port" json:"broker_port"`
	ClientID          string `yaml:"client_id" json:"client_id"`
	Username          string `yaml:"username" json:"username"`
	Password          string `yaml:"password" json:"password"`
	TopicPrefix       string `yaml:"topic_prefix" json:"topic_prefix"`
	LWTTopic          string `yaml:"lwt_topic" json:"lwt_topic"`
	LWTOnlinePayload  string `yaml:"lwt_online_payload" json:"lwt_online_payload"`
	LWTOfflinePayload string `yaml:"lwt_offline_payload" json:"lwt_offline_payload"`
}

type HTTPListener struct {
	Enabled *bool `yaml:"enabled,omitempty" json:"enabled,omitempty"`
	Port    int   `yaml:"port" json:"port"`
}

type Processing struct {
	ExtendedValues    *bool    `yaml:"extended_values,omitempty" json:"extended_values,omitempty"`
	FilterMode        string   `yaml:"filter_mode" json:"filter_mode"`
	FilterList        []string `yaml:"filter_list" json:"filter_list"`
	DisableFormats    []string `yaml:"disable_formats" json:"disable_formats"`
	IncludeUnofficial bool     `yaml:"include_unofficial" json:"include_unofficial"`
}

type BufferConfig struct {
	MaxSize       int      `yaml:"max_size,omitempty" json:"max_size,omitempty"`
	RetryInterval Duration `yaml:"retry_interval,omitempty" json:"retry_interval,omitempty"`
}

type InfluxDBPublisher struct {
	Enabled         *bool             `yaml:"enabled,omitempty" json:"enabled,omitempty"`
	MinimumInterval Duration          `yaml:"minimum_interval,omitempty" json:"minimum_interval,omitempty"`
	Url             string            `yaml:"url" json:"url"`
	AuthToken       string            `yaml:"auth_token" json:"auth_token"`
	Org             string            `yaml:"org" json:"org"`
	Bucket          string            `yaml:"bucket" json:"bucket"`
	Measurement     string            `yaml:"measurement" json:"measurement"`
	AdditionalTags  map[string]string `yaml:"additional_tags,omitempty" json:"additional_tags,omitempty"`
	Buffer          *BufferConfig     `yaml:"buffer,omitempty" json:"buffer,omitempty"`
}

type InfluxDB3Publisher struct {
	Enabled         *bool             `yaml:"enabled,omitempty" json:"enabled,omitempty"`
	MinimumInterval Duration          `yaml:"minimum_interval,omitempty" json:"minimum_interval,omitempty"`
	Url             string            `yaml:"url" json:"url"`
	AuthToken       string            `yaml:"auth_token" json:"auth_token"`
	Database        string            `yaml:"database" json:"database"`
	Measurement     string            `yaml:"measurement" json:"measurement"`
	AdditionalTags  map[string]string `yaml:"additional_tags,omitempty" json:"additional_tags,omitempty"`
	Buffer          *BufferConfig     `yaml:"buffer,omitempty" json:"buffer,omitempty"`
}

type Prometheus struct {
	Enabled                 *bool  `yaml:"enabled,omitempty" json:"enabled,omitempty"`
	Port                    int    `yaml:"port" json:"port"`
	MeasurementMetricPrefix string `yaml:"measurement_metric_prefix" json:"measurement_metric_prefix"`
}

type MQTTPublisher struct {
	Enabled                      *bool    `yaml:"enabled,omitempty" json:"enabled,omitempty"`
	MinimumInterval              Duration `yaml:"minimum_interval,omitempty" json:"minimum_interval,omitempty"`
	BrokerUrl                    string   `yaml:"broker_url" json:"broker_url"`
	BrokerAddress                string   `yaml:"broker_address" json:"broker_address"`
	BrokerPort                   int      `yaml:"broker_port" json:"broker_port"`
	ClientID                     string   `yaml:"client_id" json:"client_id"`
	Username                     string   `yaml:"username" json:"username"`
	Password                     string   `yaml:"password" json:"password"`
	TopicPrefix                  string   `yaml:"topic_prefix" json:"topic_prefix"`
	PublishRaw                   bool     `yaml:"publish_raw" json:"publish_raw"`
	RetainMessages               bool     `yaml:"retain_messages" json:"retain_messages"`
	HomeassistantDiscoveryPrefix string   `yaml:"homeassistant_discovery_prefix,omitempty" json:"homeassistant_discovery_prefix,omitempty"`
	LWTTopic                     string   `yaml:"lwt_topic" json:"lwt_topic"`
	LWTOnlinePayload             string   `yaml:"lwt_online_payload" json:"lwt_online_payload"`
	LWTOfflinePayload            string   `yaml:"lwt_offline_payload" json:"lwt_offline_payload"`
}

func ReadConfig(configFile string, strict bool) (Config, error) {
	if _, err := os.Stat(configFile); errors.Is(err, os.ErrNotExist) {
		return Config{}, fmt.Errorf("no config found! Tried to open \"%s\"", configFile)
	}

	f, err := os.Open(configFile)
	if err != nil {
		return Config{}, err
	}
	defer f.Close()

	var conf Config
	decoder := yaml.NewDecoder(f)
	decoder.KnownFields(strict)
	err = decoder.Decode(&conf)

	if err != nil {
		return Config{}, err
	}
	return conf, nil
}
