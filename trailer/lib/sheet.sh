#!/bin/sh
# Usage: sheet.sh <folder of numbered frames> <every Nth> <out.jpg> [columns]
list=$(mktemp)
ls "$1"/*.jpg "$1"/*.png 2>/dev/null | awk -v n="$2" '(NR-1)%n==0 {print "file \x27" $0 "\x27"}' > "$list"
count=$(wc -l < "$list")
cols=${4:-3}
rows=$(( (count + cols - 1) / cols ))
ffmpeg -loglevel error -y -f concat -safe 0 -i "$list" -vf "scale=480:-1,tile=${cols}x${rows}:padding=4" -frames:v 1 "$3"
rm "$list"
