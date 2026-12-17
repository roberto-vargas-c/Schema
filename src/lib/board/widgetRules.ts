// What a widget is: a small interactive page the board AI writes (a calculator, a converter, a chart, a 3D study…), kept
// as an HTML embed and run on the board in a sandboxed frame (see htmlEmbed.ts). These rules go to the model wherever it
// writes one: the embed dialog's "describe a widget", and the chat's add_widget and update_widget tools.

export const WIDGET_RULES = `The widget is one self-contained HTML file that runs in a sandboxed frame on the board:
- Everything is inline: one <style> and one <script> in the file. No external scripts, styles, fonts or images, no network requests (fetch, XMLHttpRequest, WebSocket and forms that submit are blocked).
- No cookies, localStorage, sessionStorage or IndexedDB (they throw in the sandbox), no alert/confirm/prompt, no links that open pages, no popups. Keep state in variables.
- Start with <!doctype html>, a <meta charset="utf-8">, a viewport meta tag and a short <title>.
- The frame is usually between 320 and 640 px wide and can be resized: lay out with flexible CSS so it fills the frame's width and height (html and body at 100%, no fixed page width), without a page-level horizontal scrollbar.
- Support light and dark: put "color-scheme: light dark" on :root and give every color as light-dark(light, dark) (in CSS variables), not with a prefers-color-scheme media query, so the widget follows the board's mode. Use a plain, quiet look: system-ui font, generous touch targets (it is used on phones too), and one accent color (#0f8573).
- Draw graphics with inline SVG or <canvas>. Make it work with mouse, touch and keyboard.
- The one exception to "no external scripts" is a 3D scene (a massing model, a room, a sun study, a structure, anything asked for "in 3D"): load three.js as a module through an import map, {"imports":{"three":"https://esm.sh/three@0.170.0","three/addons/":"https://esm.sh/three@0.170.0/examples/jsm/"}}, and nothing else from the network. Build the geometry in code (no model or texture files), fill the frame with the canvas and follow its size with a ResizeObserver, use OrbitControls with damping so it can be turned, zoomed and panned with mouse and touch, light it softly (a hemisphere light and one directional light with shadows), and set the scene background from the page's light or dark mode.
- Keep it compact and correct: under 400 lines, no placeholder parts, no comments that explain the obvious.`;

/** Whether text is the code of a page (rather than a description of one, or Markdown around it). */
export const looksLikeWidgetCode = (html: string) => /<(html|body|script|style|div|svg|canvas)\b/i.test(html) && !/^\s*```/.test(html);

/** The size of a widget's item on the board for the size its page asks for (the title strip comes on top of the page). */
export const WIDGET_SIZE = { width: 420, height: 320, min: { width: 240, height: 160 }, max: { width: 1600, height: 1200 } };

/**
 * The widgets a chat tool says it made or changed ("… a widget (id abc, file 0123…) …"): the item and the file it now
 * runs. The chat starts them for the person who asked, who would otherwise be asked first like everyone else.
 */
export function widgetsIn(result: string): { id: string; key: string }[] {
  return [...result.matchAll(/widget \(id ([\w-]{1,64}), file ([0-9a-f]{32})\)/g)].map((m) => ({ id: m[1], key: m[2] }));
}
