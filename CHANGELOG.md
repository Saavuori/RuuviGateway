# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

### Added
- **New Web UI**: all tags on a shared temperature scale, a page for each tag with every reading, 24-hour charts and CSV export, search and sorting, units, automatic light/dark theme, silent tag and low battery notices
- Forms for all sink settings, including Prometheus, retry buffers, extra labels and MQTT availability, and for the gateway settings that needed editing `config.yml`
- `GET /api/history`: the last 24 hours of each tag, one reading a minute, kept in memory
- `tag_filter` setting (`all` or `selected`) and `POST /api/tags/filter`. Existing configurations work as before
- `started_at` and `restart_required` in `GET /api/status`

### Changed
- All dependencies updated: Go modules, npm packages, GitHub Actions, and the Go 1.27 and Node 26 build images
- Tag names take effect in the sinks without a restart
- Saving the configuration restarts only the sinks whose settings changed, so the others keep their retry buffers
- `POST /api/config` rejects settings that would keep the gateway from starting
- `POST /api/tags/enable`: turning a tag off while all are forwarded keeps the others on, and turning the last one off forwards none instead of all
- The font is bundled instead of being downloaded from Google during the build
- CI runs the linter

### Fixed
- Saving any setting while Prometheus was enabled crashed the gateway
- Changed MQTT settings left the old connection open, competing with the new one for the same client ID
- The Web UI showed Prometheus as off when it was on, and all tags as off when all were forwarded
- The demo tags sent impossible air quality, pressure and battery values

## 2026-02-24

### Removed
- **Matter Bridge** support completely removed from the project
  - Deleted `matter-bridge/` Node.js service directory
  - Deleted `service/matter/` Go backend service package
  - Deleted `web/src/components/MatterForm.tsx` frontend component
  - Removed `Matter-Bridge` service from `docker-compose.yml`
  - Removed `MATTER_BRIDGE_URL` environment variable from `docker-compose.yml`
  - Removed `matter:` configuration section from `config.sample.yml` and `config.yml`
  - Removed `Matter` struct and field from `config/config.go`
  - Removed matter bridge initialization and update calls from `gateway/gateway.go`
  - Removed `/api/matter` route and `handleMatter` handler from `server/api.go`
  - Removed `MatterConfig` type and `matter` field from `web/src/types.ts`
  - Removed `fetchMatterStatus` API function from `web/src/lib/api.ts`
  - Removed Matter Bridge card and related UI logic from `web/src/app/page.tsx`
  - Removed `push-matter` Makefile target
  - Deleted `matter_data/` persistent storage directory
- **Reduced data sink output** — removed noisy/redundant fields from all sinks (InfluxDB, InfluxDB3, MQTT, Home Assistant MQTT Discovery, and Prometheus):
  - Removed `accelerationX`, `accelerationY`, `accelerationZ` (raw axis values)
  - Removed `accelerationAngleFromX`, `accelerationAngleFromY`, `accelerationAngleFromZ` (calculated tilt angles)
  - Removed `absoluteHumidity`, `dewPoint`, `equilibriumVaporPressure`, `airDensity` (derived humidity/pressure values)
  - `accelerationTotal` is retained as the single useful acceleration metric

### Added
- Auto-tagging mechanism in GitHub Actions upon push to `master`.
- Surfaced Docker container version to RuuviGateway Web UI and the command line buffer (`/api/version`).
- `CHANGELOG.md` to track project changes
- GitHub Actions workflow for automated Docker builds (`.github/`)
- Retry buffer support for data sinks (`data_sinks/buffer.go`, `data_sinks/buffer_test.go`)
- `install.sh` — one-liner install script for quick setup on Raspberry Pi
- Updated `README.md` with Quick Install section and one-liner `curl | bash` command

## Prior History

See git log for history prior to this changelog.
