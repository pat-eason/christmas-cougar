#!/bin/sh
# Makes art/audio/sfx/roar.mp3. A real cougar's call sits at 1.1-1.45 kHz, rising then
# falling; the generated take has the shape but not the pitch, so it goes up an octave,
# with the overtones of a second take on top for rasp.
cd "$(dirname "$0")/../art/audio" || exit 1
ffmpeg -loglevel error -y -i takes/roar-original.mp3 -i takes/scream-rasp.mp3 -filter_complex \
"[0]aresample=44100,asetrate=88200,aresample=44100,atempo=0.78,highpass=f=420,volume=0.85[a];\
[1]aresample=44100,asetrate=101430,aresample=44100,atempo=0.62,highpass=f=1500,highpass=f=1500,volume=0.4[b];\
[a][b]amix=inputs=2:normalize=0:duration=longest,alimiter=limit=0.9[o]" -map "[o]" -b:a 192k sfx/roar.mp3
