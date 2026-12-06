#!/bin/bash
# Keep macOS awake while long local tasks/agents run. No sudo.
# Usage: scripts/keep-awake.sh [seconds]   (default 6h)
SECS="${1:-21600}"
exec caffeinate -ims -t "$SECS"
