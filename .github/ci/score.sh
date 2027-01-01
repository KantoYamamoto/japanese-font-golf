#!/usr/bin/env bash
# Only the generated site files and Markdown summary can leave the scorer.
set -euo pipefail

entries="$PWD/entries"
if [[ "${FORK_PR:-false}" == true ]]; then
  entries="$PWD/submitted/entries"
fi
output=$(mktemp -d "$RUNNER_TEMP/score.XXXXXXXX")
mkdir -p "$RUNNER_TEMP/leaderboard"
touch "$output/summary.md"
assets=(index.html lossless.svg outline.svg freestyle.svg embedded.svg)
for asset in "${assets[@]}"; do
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
  -v "$RUNNER_TEMP/leaderboard/embedded.svg:/site/embedded.svg" \
  font-golf sh -ec '
    python -m unittest discover -s tools
    python tools/check.py
    python tools/score.py --site /site
  '
for asset in "${assets[@]}"; do
  test -s "$RUNNER_TEMP/leaderboard/$asset"
done

# Keep the original three-tool comparison and its relative asset URLs.
demo="$RUNNER_TEMP/leaderboard/handwriting"
mkdir -p "$demo"
cp handwriting/index.html "$demo/compare.html"
for asset in style.css app.js pen.js strokes.js hand.js model.js endings.js motion.js kanji.js kanji-model.js kanji.bin; do
  test -s "handwriting/$asset"
  cp "handwriting/$asset" "$demo/"
done

# Build the same self-contained page as the downloadable writing lab.
node --test handwriting/*.test.mjs handwriting/lab/*.test.mjs
python3 -I handwriting/lab/offline.py "$demo/index.html"
test -s "$demo/index.html"
