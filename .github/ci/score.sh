#!/usr/bin/env bash
# Only the four generated files and the Markdown summary can leave the scorer.
set -euo pipefail

entries="$PWD/entries"
if [[ "${FORK_PR:-false}" == true ]]; then
  entries="$PWD/submitted/entries"
fi
output=$(mktemp -d "$RUNNER_TEMP/score.XXXXXXXX")
mkdir -p "$RUNNER_TEMP/leaderboard"
touch "$output/summary.md"
for asset in index.html lossless.svg outline.svg freestyle.svg; do
  touch "$RUNNER_TEMP/leaderboard/$asset"
done

# Do not interpret diagnostic text from a font decoder as runner commands.
marker=$(cat /proc/sys/kernel/random/uuid)
echo "::stop-commands::$marker"
trap 'echo "::$marker::"; cat "$output/summary.md" >> "$GITHUB_STEP_SUMMARY"' EXIT
docker run --rm --init --user "$(id -u):$(id -g)" \
  --read-only --network none --cap-drop ALL --security-opt no-new-privileges \
  --memory 2g --memory-swap 2g --cpus 2 --pids-limit 64 \
  --tmpfs /tmp:rw,noexec,nosuid,nodev,size=128m \
  -v "$PWD/tools:/work/tools:ro" -v "$PWD/reference:/work/reference:ro" \
  -v "$entries:/work/entries:ro" \
  -v "$output/summary.md:/summary.md" -e GITHUB_STEP_SUMMARY=/summary.md \
  -v "$RUNNER_TEMP/leaderboard/index.html:/site/index.html" \
  -v "$RUNNER_TEMP/leaderboard/lossless.svg:/site/lossless.svg" \
  -v "$RUNNER_TEMP/leaderboard/outline.svg:/site/outline.svg" \
  -v "$RUNNER_TEMP/leaderboard/freestyle.svg:/site/freestyle.svg" \
  font-golf sh -ec '
    python -m unittest discover -s tools
    python tools/check.py
    python tools/score.py --site /site
  '
for asset in index.html lossless.svg outline.svg freestyle.svg; do
  test -s "$RUNNER_TEMP/leaderboard/$asset"
done
