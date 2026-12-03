# Landing page clips

Short screen recordings of the app for the landing, Features and Extensions pages (`public/landing/clips`).
Each `clip-*.js` signs up, prepares a board, then records the demo with Playwright in a 1024 × 640 window
with a drawn mouse pointer. `encode.sh` trims the loading, speeds it up a little and writes a VP9 WebM,
an H.264 MP4 and a WebP poster (the last frame).

To re-record one:

1. Run the app locally against an empty database (`npm run build && npm run start`, plus `npm run start:realtime`).
2. `cd scripts/landing-clips && node clip-draw.js && ./encode.sh draw 1.4`
3. Copy `out/draw.{webm,mp4,webp}` to `public/landing/clips/`.

`assets/` holds the made-up floor plans (plans, tracing paper, crit wall, room schedule, material board) and building pictures (precedents) the clips use.
The scripts click at screen positions, so a change to the board's layout may need them adjusted.

The AI render clip answers the panel's two requests itself, since there is no Magnific key here: the status
says Magnific is connected, and the render returns `assets/mag-render.jpg`, a real Magnific render (Nano Banana 2.1)
of `assets/mag-sketch.jpg`, which is the picture on the board.
