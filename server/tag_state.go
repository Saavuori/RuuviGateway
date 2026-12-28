package server

import (
	"strings"
	"sync"

	"github.com/Saavuori/RuuviGateway/config"
)

// The parts of the config that are looked up for every received measurement.
// They can change at any time from the Web UI, without a restart.
var (
	tagStateLock sync.RWMutex
	forwardAll   = true
	enabledTags  map[string]bool
	tagNames     map[string]string
)

// ApplyTagConfig takes the tag names and the tag filter of c into use.
func ApplyTagConfig(c config.Config) {
	enabled := make(map[string]bool, len(c.EnabledTags))
	for _, mac := range c.EnabledTags {
		enabled[strings.ToUpper(mac)] = true
	}
	names := make(map[string]string, len(c.TagNames))
	for mac, name := range c.TagNames {
		names[strings.ToUpper(mac)] = name
	}

	tagStateLock.Lock()
	defer tagStateLock.Unlock()
	forwardAll = c.ForwardsAllTags()
	enabledTags = enabled
	tagNames = names
}

// IsTagEnabled tells whether measurements of the tag are forwarded to sinks.
func IsTagEnabled(mac string) bool {
	tagStateLock.RLock()
	defer tagStateLock.RUnlock()
	return forwardAll || enabledTags[strings.ToUpper(mac)]
}

// TagName returns the configured name of the tag, or "" if it has none.
func TagName(mac string) string {
	tagStateLock.RLock()
	defer tagStateLock.RUnlock()
	return tagNames[strings.ToUpper(mac)]
}
