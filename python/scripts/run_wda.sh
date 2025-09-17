#!/usr/bin/env bash
set -euo pipefail

# run_wda.sh — Manually build and run WebDriverAgent on a real iOS device
# Requirements:
# - Xcode with command line tools
# - Real device connected and trusted; Developer Mode enabled
# - Your Apple ID added to Xcode and a valid Apple Development certificate
#
# Usage:
#   scripts/run_wda.sh -u <UDID> -t <TEAM_ID> [-p <PORT>] [-P <PROJECT_PATH>] [--no-build]
# Examples:
#   scripts/run_wda.sh -u 00008140-000448C83613001C -t U5SDW6Q82B
#   scripts/run_wda.sh -u <UDID> -t <TEAM_ID> -p 8100
#   scripts/run_wda.sh -u <UDID> -t <TEAM_ID> -P "$HOME/.appium/node_modules/appium-xcuitest-driver/node_modules/appium-webdriveragent/WebDriverAgent.xcodeproj"
#
# Behavior:
# - Builds WebDriverAgentRunner with automatic provisioning
# - Launches tests (which starts WDA on device)
# - Parses and prints the WDA URL (ServerURLHere->...)
# - Verifies HTTP status and keeps the process running until Ctrl+C

UDID=""
TEAM_ID=""
PORT="8100"
XCODEPROJ_PATH=""
SKIP_BUILD="0"

log() { echo "[run_wda] $*"; }
err() { echo "[run_wda][ERROR] $*" >&2; }

usage() {
  sed -n '1,60p' "$0" | sed 's/^# \{0,1\}//'
}

# Parse args
while [[ $# -gt 0 ]]; do
  case "$1" in
    -u|--udid) UDID="${2:-}"; shift 2;;
    -t|--team) TEAM_ID="${2:-}"; shift 2;;
    -p|--port) PORT="${2:-}"; shift 2;;
    -P|--project) XCODEPROJ_PATH="${2:-}"; shift 2;;
    --no-build) SKIP_BUILD="1"; shift;;
    -h|--help) usage; exit 0;;
    *) err "Unknown argument: $1"; usage; exit 1;;
  esac
done

if [[ -z "$UDID" || -z "$TEAM_ID" ]]; then
  err "UDID and TEAM_ID are required."
  usage
  exit 1
fi

# Resolve WebDriverAgent.xcodeproj
if [[ -z "$XCODEPROJ_PATH" ]]; then
  CANDIDATES=(
    "$HOME/.appium/node_modules/appium-xcuitest-driver/node_modules/appium-webdriveragent/WebDriverAgent.xcodeproj"
    "/opt/homebrew/lib/node_modules/appium/node_modules/appium-webdriveragent/WebDriverAgent.xcodeproj"
  )
  for c in "${CANDIDATES[@]}"; do
    if [[ -d "$c" ]]; then XCODEPROJ_PATH="$c"; break; fi
  done
fi

if [[ -z "$XCODEPROJ_PATH" || ! -d "$XCODEPROJ_PATH" ]]; then
  err "Could not locate WebDriverAgent.xcodeproj. Use -P to specify it explicitly."
  exit 1
fi

log "Using project: $XCODEPROJ_PATH"
log "Target device UDID: $UDID"
log "Team ID: $TEAM_ID"
log "Expected WDA port: $PORT"

pushd "$(dirname "$XCODEPROJ_PATH")" >/dev/null

# Optional build step
if [[ "$SKIP_BUILD" != "1" ]]; then
  log "Building WebDriverAgentRunner (build-for-testing)..."
  set -x
  xcodebuild \
    -project "$XCODEPROJ_PATH" \
    -scheme WebDriverAgentRunner \
    -destination "id=$UDID" \
    build-for-testing \
    DEVELOPMENT_TEAM="$TEAM_ID" \
    -allowProvisioningUpdates \
    -allowProvisioningDeviceRegistration \
    | tee "/tmp/wda_build_$(date +%s).log"
  set +x
  log "Build complete."
else
  log "Skipping build step as requested (--no-build)."
fi

# Run tests to start WDA
RUN_LOG="/tmp/wda_run_$(date +%s).log"
log "Starting WebDriverAgentRunner tests (this will start WDA). Logs: $RUN_LOG"
set -x
xcodebuild \
  -project "$XCODEPROJ_PATH" \
  -scheme WebDriverAgentRunner \
  -destination "id=$UDID" \
  test-without-building \
  -allowProvisioningUpdates \
  -allowProvisioningDeviceRegistration \
  | tee "$RUN_LOG" &
XCBUILD_PID=$!
set +x

# Trap to clean up
cleanup() {
  log "Stopping xcodebuild (pid=$XCBUILD_PID) and exiting..."
  kill $XCBUILD_PID >/dev/null 2>&1 || true
}
trap cleanup INT TERM EXIT

# Wait for WDA URL in logs
log "Waiting for WebDriverAgent to report its URL..."
URL=""
for i in {1..60}; do
  if grep -q "ServerURLHere->http" "$RUN_LOG"; then
    URL=$(grep -o "ServerURLHere->http[^
<]*" "$RUN_LOG" | tail -n1 | sed 's/ServerURLHere->//' )
    break
  fi
  sleep 1
  if ! kill -0 $XCBUILD_PID 2>/dev/null; then
    err "xcodebuild finished before WDA reported its URL. Check logs: $RUN_LOG"
    exit 1
  fi
done

if [[ -z "$URL" ]]; then
  err "Timed out waiting for WDA URL. Check logs: $RUN_LOG"
  exit 1
fi

log "WebDriverAgent is up: $URL"

# If a port was specified and URL uses a device LAN IP, just inform user.
log "Verifying /status endpoint..."
if command -v curl >/dev/null 2>&1; then
  set +e
  curl -s "$URL/status" | sed 's/^/[run_wda][WDA] /'
  set -e
else
  log "curl not found; skipping status check."
fi

log "WDA is running. Keep this process active to keep WDA alive. Press Ctrl+C to stop."

# Keep tailing for convenience
log "Tailing recent logs. Press Ctrl+C to exit."
tail -n 50 -f "$RUN_LOG"

