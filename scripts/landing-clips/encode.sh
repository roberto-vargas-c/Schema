#!/bin/bash
# encode.sh NAME SPEED  -> out/NAME.webm, out/NAME.mp4, out/NAME.webp (poster = last frame)
set -e; cd "$(dirname "$0")"; mkdir -p out
n=$1; sp=${2:-1.4}; ss=$(cat raw/$n.trim)
vf="setpts=PTS/$sp,fps=25,scale=1024:-2:flags=lanczos"
ffmpeg -loglevel error -y -ss $ss -i raw/$n.webm -vf "$vf" -an -c:v libvpx-vp9 -crf 40 -b:v 0 -row-mt 1 -deadline good -cpu-used 2 out/$n.webm
ffmpeg -loglevel error -y -ss $ss -i raw/$n.webm -vf "$vf,format=yuv420p" -an -c:v libx264 -preset slow -crf 27 -movflags +faststart out/$n.mp4
ffmpeg -loglevel error -y -sseof -0.3 -i out/$n.mp4 -frames:v 1 -update 1 out/$n-poster.png
cwebp -quiet -q 80 out/$n-poster.png -o out/$n.webp 2>/dev/null || ffmpeg -loglevel error -y -i out/$n-poster.png -c:v libwebp -quality 80 out/$n.webp
rm out/$n-poster.png
d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 out/$n.mp4)
echo "$n: ${d}s  $(du -k out/$n.webm | cut -f1)K webm, $(du -k out/$n.mp4 | cut -f1)K mp4, $(du -k out/$n.webp | cut -f1)K poster"
