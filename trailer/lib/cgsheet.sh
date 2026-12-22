#!/bin/sh
# Renders draft frames of one CG shot and tiles them: cgsheet.sh <shot> <a,b,c,d> <out.jpg>
cd "$(dirname "$0")/.." || exit 1
rm -rf "cache/cg_out/$1"
node cg.mjs render "$1" --draft "--frames=$2" >/dev/null || exit 1
ffmpeg -loglevel error -y -pattern_type glob -i "cache/cg_out/$1/*.png" -vf "scale=480:-1,tile=4x1" -frames:v 1 "$3"
rm -rf "cache/cg_out/$1"
