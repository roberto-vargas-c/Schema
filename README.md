# Schema

A collaborative online whiteboard for architecture teams, with workspaces and teams. The product name lives in
`src/lib/brand.ts`.

## Features (MVP)

**Canvas**
- Infinite canvas with pan (two-finger scroll, space+drag, hand tool, middle mouse) and zoom (mouse wheel, pinch on trackpads and iPad, zoom controls, fit to content, Ctrl/Cmd with + and −, Ctrl/Cmd+0 for 100%, Shift+1 for the whole board). Wheel, key and button zooms glide to their target; a pinch follows the fingers. The wheel button next to the zoom controls switches the scroll wheel between auto, always zoom and always pan
- Sticky notes, rectangles, ellipses, diamonds, free text, frames
- Freehand pen and highlighter with 8 / 4 thicknesses, color swatches, a color wheel and an eyedropper (picks from anywhere on screen in Chrome and Edge, from the board elsewhere). Hold Shift for a straight line
- Drop, paste or upload many files at once: images, animated GIFs (they play on the board), PDFs (one image per page), videos (MP4, WebM, MOV; play in place or full screen) and any other file (a card that downloads it), up to 25 MB each
- What you put on the board lands on it: a dropped or pasted file, an item from a panel or the toolbar, or a template comes down over a soft shadow, settles with a small bounce and leaves a ripple with a few sparkles, all in under 400 ms. While files are dragged over the board it shows a dashed glow and the spot (or folder) they will go to, and while they upload a card waits where they will land. *Reduce motion* turns the movement off, and a view that already draws many items gets only the ripple (`src/lib/board/landing.ts`, tested in `tests/landing.test.ts`)
- 3D models: drop, paste or upload a Rhino file (.3dm) or a glTF/GLB, OBJ, STL, FBX, 3DS, IFC, Collada (.dae), PLY or 3MF model (the box button in the toolbar, or with any other files). The board shows a picture of it; double-click it (or its 3D button) to turn, zoom and pan it in place, switch its layers on and off (Rhino layers, IFC classes, or the file's named parts), reset the view, stand it upright (Z up or Y up) and go full screen. Only the one model being turned is drawn live, so a board with many models stays smooth, and the file is downloaded only when someone opens it. Editors can *Set as cover* (the current view and layers become its picture on the board) and *Take picture* (the view goes on the board as an ordinary picture next to the model, to mark up or start an AI image from). Models go up to 50 MB where files are kept in object storage (R2), 25 MB otherwise. SketchUp, Revit, Archicad, DWG/DXF, Blender, STEP and IGES files can't be read in a browser: they are added as a file to download, with a note on what to export instead. An OBJ comes without its .mtl colors, and a .gltf must hold its buffers and textures inside it (a .glb always does). The readers are three.js loaders, rhino3dm and web-ifc, run in the browser (`src/components/board/model3d/`, formats in `src/lib/board/models.ts`); `scripts/copy-vendor.mjs` copies their WebAssembly into `public/vendor/` on install
- Image quality (Original, High 2560 px, Medium 1600 px, Low 1024 px): pick it on selected pictures or PDF pages to make them lighter; new uploads and PDF imports use the same setting
- PDF editor: double-click a PDF (or the pencil-on-page button on its bar) to open it full screen and mark it up with a pen, highlighter, text, rectangles, ellipses, lines and arrows; select markup to move, recolor or delete it, with undo and redo. Turn, reorder and delete pages. Everyone on the board sees the changes live, the markup shows on the PDF's pages on the board, and *Download* saves a PDF with the changes written in as real lines and text. The stored file itself is never changed. Viewers see the markup and can't add to it
- Images and PDF pages: mirror horizontally or vertically, crop (free or 1:1, 4:3, 16:9, 3:4)
- Transparency for shapes, images, stickers and strokes
- Stickers and emojis: a picker with original sticker packs (Feedback, Status, Celebrate, Studio), emojis, the board's GIFs and a Recent row; click one to get a see-through preview that follows the pointer, then click where it goes (Esc cancels), or drag it onto the board. Sticky notes, text, cards, documents and symbols show the same preview before you place them
- Connectors/arrows that attach to shapes and follow them when moved: straight, curved or angled; solid, dashed or dotted. With the connector tool, hovering a shape shows its connection points
- Select, multi-select (shift-click, marquee), move, resize, rotate (hold Shift for 45° steps), lock, bring to front / send to back
- Align several items (left, center, right, top, middle, bottom) and distribute them evenly
- Colors, fonts (sans, serif, mono, rounded, handwritten, condensed), font sizes, text alignment, inline text editing (double-click)
- Show authors: a board menu option that writes who added each sticky note on it
- The background dot grid stays the same size on screen at any zoom
- Undo/redo, copy, cut and paste (also between boards, tabs and windows: items keep their connectors, documents their content, and copying a frame takes what is inside it), duplicate, delete, arrow-key nudge, keyboard shortcuts for every tool
- Moving a frame moves everything inside it
- Export the board as PNG

**Content blocks**
- Documents: a page on the board that opens in a side editor with a title, headings, bold/italic/underline/strike, links, bulleted, numbered and check lists, quotes, code blocks, dividers and images. Everyone on the board edits it together live; it's saved and versioned with the board, and its card shows the title and a preview
- Task cards with status, assignee (any workspace member) and due date, with an overdue warning
- Tables: double-click a cell to edit, Tab moves to the next cell, add or remove rows and columns (the + and − outside the right edge of a selected or hovered table add or remove its last column, the pair under its bottom edge its last row; undo brings back what a removed one held), optional header row; drag the line between two columns, or the line under a row, to resize them (a resize cursor on hover, a wider grab strip on a selected table for fingers), and text wraps in its cell, with rows growing to show it all. Colors: eight ready-made styles (colored header and banded rows), plus fill and text colors for the header, a row, a column or one cell (click a cell first). Sizes and colors are saved on the table, so everyone on the board sees them
- Mind maps (G): Tab adds a branch, Enter adds a sibling; branches are colored and connected automatically
- Shapes panel with search and color presets (fill and line for every new shape, remembered per device): 24 basic shapes (rectangles, circle, triangle, diamond, polygons, star, arrows, cloud, braces, tag, note, …) and a 36-shape flowchart set (process, decision, terminator, predefined process, documents, data, manual input, preparation, database and storage symbols, delay, merge, connectors, or, summing junction, loop limit, display, punched tape, card, collate, sort, annotation, start and end points, …). Miro imports keep these shapes
- Embeds: paste or add any link to get a preview card; YouTube, Vimeo, Loom, Figma and Keystone 3D models open inline
- HTML embeds: small interactive pages that run on the board (a calculator, a slider, a sun-path tool). In the embed dialog, paste or upload HTML, CSS and JavaScript as one page (up to 512 KB) next to a live preview, or describe a widget and the board AI writes it; pasting a whole page onto the board opens the same dialog. A published Claude artifact's link, or a site's embed code (an `<iframe>` snippet), goes on the board as a live page. Each embed shows who added it; other people click **Run** before it starts for them (once per version, remembered in their browser), and anyone can read the code first. A plain click on a running embed lets you use it, a click elsewhere gives the pointer back to the board; **Edit code** and **Stop** are in the bar next to the selection. Claude's 3D artifacts can be explored on the board: a running embed has a **Full screen** button (in its title strip and in the selection bar) that gives it the window without loading it again, so a scene keeps its view; a scene may hold the pointer after a click, for walk-throughs (Esc gives it back); and an embed that draws on a canvas gets a camera button for editors, which puts a picture of the current view on the board next to it, like *Take picture* on a 3D model (not for pages from other sites, whose frames can't be read). An artifact written as a React component (.jsx or .tsx, the usual form of Claude's three.js scenes) can be pasted or uploaded as it is: the dialog puts a page around it that loads React, three and the packages it imports from esm.sh and compiles it in the browser (`src/lib/board/claudeArtifact.ts`). Asked for something "in 3D", the board AI writes a three.js scene with orbit controls. See *HTML embeds* below for how they are shut in
- Google files: the Google button in the toolbar picks Docs, Sheets, Slides, Forms, Drawings, PDFs and other Drive files in Google's own picker (after *Connect Google Drive*, once), or paste a Google link, a Google Maps link included, anywhere on the board. Each file is an item with its icon and title over the live file, which can be moved and resized like any other; double-click it (or its arrow) to open it in Google, and *Use it here* to scroll and click inside it. Google serves the file straight to each person's browser, so sharing stays as it is in Google: someone who can't open the file sees *You don't have access* with a *Request access in Google* button instead. *Range as a table* on a Sheets item puts a range (up to 60 × 20 cells) on the board as a table that *Refresh* reads again. Schema stores the link, title and kind of each file with the board and nothing of its contents

**Export, import & history**
- Export the board or the selection as PNG (standard or high resolution) or PDF
- Export frames as PDF pages, one per frame, sized 1 board unit = 1 pt, so plans imported from a PDF print at their original paper size and scale
- Paste text from Miro or any other app: each copied sticky note, line or paragraph becomes its own sticky note
- Paste pictures, PDFs, videos and other files copied in Miro: Miro's clipboard only names them, so Schema downloads them through Miro's API after you click **Connect Miro** once (or with an access token you paste). Pictures in HTML copied from web pages and docs come over too
- Import a whole Miro board (board menu → Import from Miro): sticky notes, shapes, text, frames, cards, images, links and connectors keep their positions and colors. It uses Miro's REST API with your connected Miro account, or an access token pasted by hand (used for that import only, not stored)
- Import a CSV (or TSV) as sticky notes, task cards (reads title, status, assignee and due date columns) or a table
- Version history: an automatic snapshot every 10 minutes of editing, named versions, preview any version, restore it (the current board is saved first, and the restore can be undone)

**Collaboration**
- Real-time multi-user editing (Yjs CRDT over WebSockets), saved to Postgres
- Live cursors with names, presence avatars, and highlights of what others have selected. Each person picks how the cursors look for them (View → Cursor style): *Soothing* (the default), a soft dot in the person's color, with their profile picture and name, that glides behind their hand, fades in when they arrive, fades back while they rest and fades out when they leave, or *Classic*, the arrow with a name tag (`PeerCursors.tsx`; still under Reduce motion)
- Comments pinned to the canvas, with replies and resolve
- Board chat with voice messages, and voice and video calls (works on iPhone): pick whom to call among the people on the board. Calling everyone starts a call anyone on the board can join; calling some of them starts one only they can join. The people called are rung and can answer or decline, and more can be called in during the call. In a video call each person can put a background behind them (blur, six photo environments, five drawn scenes or their own picture) and a mask on their face (glasses, sunglasses, carnival mask, cat, moustache, hard hat), worked out in their browser with MediaPipe, and open a large view of the call over the board. *More → Microphone, camera and speaker* switches devices during a call and keeps the choice for the next one (`src/lib/board/callDevices.ts`). A connection that doesn't come up is retried (the offer again, then new routes, then from scratch: `src/lib/board/callRetry.ts`), and after 20 seconds the call says it can't connect, with *Try again*, instead of staying on "connecting…"
- Presentations: Present plays a board's frames as slides, on your screen or to everyone. The Slides panel (Present → Edit slides) is its edit mode: pick which frames are slides, drag them into order, hide, duplicate or take one out, add 16:9 slides from eleven layouts in three themes, and write speaker notes that only the presenter sees (N while presenting). Until slides are picked, every frame plays in reading order. Slides are ordinary frames; the order, hidden flag and notes live on the frame (`slide`, see `src/lib/board/slides.ts`), the layouts in `src/lib/board/slideLayouts.ts`
- Create a presentation with AI (Slides panel or AI → Tools): Claude summarizes the selection, or the whole board, into a deck in the slide layouts, with speaker notes
- Templates gallery (Templates on the dashboard, or the templates button in the board's toolbar): search, categories by use case, way of working and role, starred and recently used, and a drawing of each board. 30 built-in templates: twenty-three general ones (kickoff, impact and effort, assumptions map, risk matrix, mind map, brainstorm grid, dot voting, roadmap, timeline, retrospectives, SWOT, journey and empathy maps, agenda, presentation outline, check-in) and seven for architecture studios that work with the plug-ins: a brief with room bubbles the Bubble diagram reads, site analysis, a design review with the Crit wall's decision log, a material board with coded swatches and a finishes schedule, precedents, a charrette and project stages. Pick one to add it to the open board or start a new board from it. Templates live in `src/lib/board/templates.ts`

**Architecture tools** (bottom toolbar)
- Import plans: PDFs (every page becomes a locked sheet, rendered in the browser with pdf.js) or images
- Set the scale per plan, either by drawing over a known dimension or, for PDFs, by entering the drawing scale (1:100…); or set one scale for the whole board
- Measure lengths (dimension lines) and areas with perimeter, in m, cm, mm or ft-in; Shift snaps angles to 15°
- Walls drawn as a polyline at 20 cm thickness at plan scale: click each corner, double-click or Enter to finish, click the first corner to close a room. Shift snaps each segment to 15° steps
- Redlining: revision clouds, highlighter, red line and text colors
- Plan symbol library of 76 symbols sized to real dimensions: doors (swing, double, sliding, pocket, bi-fold, revolving, garage), windows and openings, columns, beams, straight, L, U and spiral stairs, ramps, lifts, bathroom, kitchen and laundry fixtures, furniture, trees, shrubs, cars, pools, and drawing marks (north arrow, section, elevation, detail, grid, level, revision, entrance, break line, scale bar)

**Plug-ins** (the Plug-ins button in the main toolbar, next to Templates; each opens its own panel)
- Tracing paper: select two or more plans and overlay them on the lowest one, at the same real scale when both are scaled. Each layer is drawn as lines in its own color on see-through paper, with an opacity slider, a hide button and a color picker per layer; *Side by side* lays them out again. *Add a tracing sheet* puts a sheet of yellow trace over the selection to sketch on
- Site analysis: find an address (OpenStreetMap's Nominatim) or type `lat, lon`, pick how wide the map is (250 m to 2 km), and one click adds a frame with a north-up site map at its real scale (measure on it straight away), a north arrow, the sun path diagram for the site's latitude (solstices and equinoxes, solar hours) and a table of daylight, noon sun height and sunrise / sunset bearings. The map is stitched in the browser from at most 25 OpenStreetMap tiles and credited on the board
- Bubble diagram: paste a room program (`Name; area`, `Name; count; m² each`, or Keystone's own program file; a line without numbers starts a group) and the rooms become bubbles sized to their area at the board's scale, colored by group. Select bubbles to link them as *must be next to*, *nice to be near* or *keep apart*. *Download program and adjacency* saves the two CSV files Keystone reads (semicolons, `++` / `+` / `-`) to lay out its massing
- Room schedule: select a measured area or a closed wall, name it, and its tag shows the room's area at the plan's scale. *Update tags and schedule* keeps a table of the tagged rooms with their area, the program area from the bubble diagram (same name) and the difference, marking rooms more than 10% over or under
- Material board: swatches (a color or a photo of the sample) with material, finish, supplier and cost per m², from a small library or typed in, coded M01, M02…; tags that place a material on selected parts of a plan or render; and a finishes schedule table with how often each material is tagged
- Color swatches, in three tabs. *Colors*: the five to eight main colors of a selected picture as a strip of swatches with HEX and RGB, and an eyedropper for anything on the board. *Materials* and *Objects* (need `ANTHROPIC_API_KEY`): one AI request names the materials and the furniture, lamps, plants and objects in the picture and boxes them roughly (`findInPicture` in `src/lib/ai.ts`, through `/api/boards/[id]/extract`; the picture is sent at 1568 px at most and nothing is stored). Each material becomes a swatch for the material board (a code, a caption, a row in the finishes schedule) showing the most even square of the picture inside its box (`bestTile` in `src/lib/board/extract.ts`). Each object is cut out with a see-through background in the browser by MediaPipe's interactive segmenter, in a worker (`public/mediapipe/cutout-worker.js`; the 29 MB model sits beside it in two parts, since Cloudflare serves no static file over 25 MB), and goes on the board at the size it has in the picture. Tiles and cutouts are uploaded like any other picture, and only when placed; a placed item leads back to its picture from the panel. Every material and object can be shown from three places, switched per item or for the whole tab: the closest of the bundled library textures (the AI picks its id from the library list), a stock photo from Freepik (`searchStock` and `downloadStock` in `src/lib/render.ts`, through `/api/boards/[id]/extract/stock`; needs a Magnific key, searches free-licence photos only, and a placed photo counts as one Freepik download and keeps its author and page in `meta.stock`), or the picture itself. Objects have no library, so they switch between stock and picture. It counts as one AI request against `AI_REQUESTS_PER_HOUR` and uses no render credits
- Crit wall: pin the selected sheets up as a wall in a frame of their own, stamp sheets *Approved*, *Revise* or *Question* with a note, and keep a decision log table (date, sheet, verdict, note, who). A new stamp replaces the sheet's last one; the log keeps them all
- Movies: search TMDB by title or paste IMDb, Letterboxd or MUBI links (one or many), pick several and add them as cards with the poster, the IMDb, Letterboxd, MUBI, Rotten Tomatoes and Metacritic ratings, release date, director, cinematography, awards, languages and running time. Cards come as a poster, a poster with details or a wide row, open on IMDb, Letterboxd or TMDB, and the board's movies can be laid out as a grid or a list sorted by title, release date or rating. A movie link pasted straight onto the board becomes a movie card too. Every person connects their own free TMDB key at the top of the panel (stored encrypted, shown and disconnected in their profile), and can add their own OMDb key for the IMDb, Rotten Tomatoes and Metacritic ratings and the awards; `OMDB_API_KEY` on the server covers people without one
- Precedents: clip reference pictures with project, architect, year, source link, photo credit and tags as their caption; list them by tag and arrange them in columns by tag
- AI render (needs a Magnific or fal.ai key): select a sketch, massing model, plan view or photo, pick a look (daylight photo, dusk, overcast, interior, aerial, white model, watercolor, collage), say how closely to follow the drawing (exact, balanced, free), optionally add a reference picture whose materials and light to match, and get 1 to 4 renders next to it. *Variations* gives new takes on a selected render with the same building and view. *Repaint part of a picture*: draw over the part to change with the pen (a loop is filled in), a rectangle or an ellipse, select the marks with the render, and say what goes there; without marks the whole picture is edited. *Upscale 2×* (Magnific) sharpens and enlarges a render. Each picture gets a caption saying it is AI-made and what was asked for. See *AI renders* below for the key and costs
- AI image nodes (part of AI render): build a picture as a flow on the board. Select any picture, video, note or text and press the **+** on its right edge; it fans out to *AI image*, *With a prompt* (adds a note to write on) and *With references* (adds reference pictures). That puts an AI image node next to it, joined by a line. Everything joined to a node goes into it: one picture is the one to work from (image to image; a video gives a frame, a link card its preview picture), the other pictures are references for materials, light and mood, and notes are the brief. The ports on a node's left edge add a note, the picture to work from or references, and any connector drawn to a node counts too. The node's panel has its own words, the look, the model (Magnific), how closely to follow the image, the format when there is no image, and 1 to 4 pictures a run. Results stay on the node: one shown big, the rest as thumbnails (up to 16). From the shown picture: *Variations*, *Upscale 2×* (Magnific), *Put on the board*, or **+** again to carry it into the next node. Runs use the same service, daily limit and credits counter as AI render
- Screenshots for AI images: the camera in the toolbar takes a picture of the board as it looks. Drag over an area, or click an item or frame to take just that, or click empty space for the whole view. The picture lands beside the area with a **+** on it, ready to start an AI image. The camera port on an AI image node does the same and joins the screenshot to that node as the picture to work from (or as a reference when the node already has one). A 3D model that is open in place is captured with the view it shows at that moment, and it stays open while the camera tool marks out the area
- A plug-in is a panel in `src/components/board/plugins/`, listed in `registry.ts`; what a plug-in knows about an element is in its `meta` (`src/lib/board/types.ts`), and the shared logic is in `src/lib/board/plugins.ts`

**Facilitation & presenting**
- Shared timer with pause, +1 minute and an alarm
- Voting sessions: set votes per person, optionally hide results until the end, ranked results
- Private mode: new notes stay face-down for everyone else until the facilitator reveals them
- Follow a collaborator's view (click their avatar), or bring everyone to your view
- Emoji reactions that float up on everyone's screen
- Presentation mode: frames become slides in reading order; "present to everyone" makes others follow along

**Accounts & security**
- Email and password, with email confirmation and password reset (a reset signs you out everywhere else)
- Continue with Google
- Single sign-on per workspace with OpenID Connect (Okta, Microsoft Entra ID, Google Workspace, Auth0, OneLogin…), optionally required for everyone at the company's domains
- Company domains verified by DNS TXT record; people who sign up with a verified company email can join the workspace automatically
- Audit log for admins: invites, role changes, teams, boards, sharing, folders, templates, domains and SSO, with filters and CSV export
- Invite emails (through SMTP; printed to the server log when SMTP isn't configured)

**AI assist** (needs an Anthropic API key)
- Group the selected sticky notes by theme: each theme gets its own frame
- Summarize the selection into key points and next steps
- Summarize a PDF on the board: select it and choose Summarize (selection bar or AI → Tools). Claude reads its text and writes what it is, its key points with their pages, and next steps beside it. Make slides turns the same PDF into a presentation. A PDF without text (a scan) is read from pictures of its first 20 pages
- Add idea notes on a topic, without repeating what's already on the board
- Chat with Claude about the board (the AI panel's Chat tab), with the tools of the workspace's MCP connections (see *MCP connections* below)
- Turn a description into a flowchart (start/end, steps, decisions with Yes/No, documents) or a mind map
- Results land on empty space next to your work, and Undo removes them
- Only the text of the items you use is sent to Anthropic. Requests use `claude-opus-5-5` (change with `AI_MODEL`) with server-side fallbacks on, so if a request is declined by a model's safety filters, the API retries it on a fallback model. Each person can make `AI_REQUESTS_PER_HOUR` requests an hour (default 60)

**MCP connections** (Workspace → MCP connections; Ask needs an Anthropic API key)
- Admins connect MCP servers (Model Context Protocol) to the workspace: a name, a Streamable HTTP address on the public internet (https) and, if the server asks for sign-in, an access token, kept sealed with `AUTH_SECRET` (`McpServer`). Schema checks each server when it's added (the MCP handshake, then `tools/list`, through the same guard as link previews: public addresses only, no redirects) and lists its tools. *Test* checks again, *Token* replaces the token, *On* takes a server in or out of AI assist without forgetting it, and the bin disconnects it. Up to 10 servers a workspace; members see the list, admins change it, and the audit log records each change
- **Chat** in the board's AI panel is a conversation with Claude about the board: each message goes with the text of the selection, or of the whole board when nothing is selected (up to 300 items), and earlier turns go along so follow-up questions work. Each reply says which servers it used and has *Add to board* (a text block next to the selection) and *Copy*. The chat is kept for the browser tab (sessionStorage) until *New chat*; the server keeps nothing (`chatWithConnections` in `src/lib/ai.ts`, `src/components/board/AiChat.tsx`). The older one-shot `ask` action stays in the API. Claude can call the tools of the workspace's servers that are on and passed their last check, through Anthropic's MCP connector (`mcp-client-2025-11-20`): Anthropic connects to the servers, not Schema, so they must be reachable from the internet, and the question and the selected text can reach them
- **Use your boards from AI assistants**: Schema is also an MCP server, at `<APP_URL>/api/mcp`. Add it to Claude, ChatGPT, Claude Code, Codex, Cursor, VS Code, Gemini CLI, Windsurf, Kiro or any MCP client: the page has a gallery of these tools, and each card opens its setup steps with the address filled in and copyable (`src/lib/mcpServer/clients.ts`, `src/components/AiToolGallery.tsx`). Tools: `list_boards`, `search_boards` (the text on your 200 most recently changed boards), `read_board` (frames with what's inside, as text, documents and tables included, private-mode notes left out), `list_templates`, `create_board` (blank or from a template), `add_sticky_notes` (in a frame of their own, next to what's there), `add_text`, `add_flowchart`, `add_mind_map`, `add_table` (optional style, row, column and cell colors, column widths), `add_task_cards` (status, due date, assignee by name or email), `add_link`, `add_image` (downloads a PNG, JPEG or WebP from a public address, through the link-preview guard), `add_calendar` (a month or week, with notes and task cards put on their days; those of other months show when it's turned to them), `add_frames` (empty sections or 16:9 slides), `add_shapes` (any shape in any color where you say, with connectors between them by key: timelines, bands, diagrams of your own), `add_stickers` (sticker ids or emoji), `add_connectors` (between items already there, by id), `put_on_calendar` (existing items onto a calendar's days; a task card's due date follows), `list_comments` and `add_comment` (pinned on an item, or a reply). The adding tools take an optional `x` and `y` for where to put what they add (otherwise right of everything, as before: `dropOnBoard`'s `at`, through the rooms' `/drop/`), and their answers give the new items' ids. They act as the person who connected the assistant and reach only the boards they can see or edit; additions go through the board's live room like Keystone's sheets, and the audit log records them with the assistant's name. `move_items` (a frame takes its contents along), `update_items` (text, sticky color, task status, size, fill and text color, and which month or week a calendar shows, its days' items moving with it) and `delete_items` (attached connectors go too) change what's there, except locked items and other people's private notes; `read_board` with `layout: true` gives positions, and shows which calendar day an item is on. Before an edit or a deletion the board is kept as a named version ("Before Claude deleted 3 items", not pruned like automatic ones), so it can be restored from the board's history; changes go through the live room's new `/change/` endpoint (`changeOnBoard`, `src/lib/mcpServer/editTools.ts`). While an assistant adds or changes things, people with the board open see it as a collaborator: a cursor and avatar with its name glide to the items and select them for a few seconds (`Room.drop`/`Room.change` with an agent name)
- Sign-in is OAuth 2.1 as the MCP spec asks: metadata at `/.well-known/oauth-protected-resource` and `/.well-known/oauth-authorization-server`, dynamic client registration (`/api/oauth/register`, public clients, https or localhost redirects) or a client metadata document (an https `client_id`, which Claude uses by default: Schema reads it with the link-preview guard, checks that it names itself and is a public client, and keeps it for a day), the consent page `/oauth/authorize` (PKCE S256 required) and `/api/oauth/token` (access tokens for 1 hour, refresh tokens for 60 days, rotated on use; only hashes are kept: `McpClient`, `McpGrant`). Each person sees their connected assistants on MCP connections and can disconnect them. The tools are in `src/lib/mcpServer/tools.ts`, `moreTools.ts` and `placeTools.ts` (its layout in `placeLayout.ts`, tested in `tests/mcpPlace.test.ts`), the rest in `src/lib/mcpServer/oauth.ts` and `src/app/api/mcp/route.ts`
- The check is in `src/lib/mcp.ts`, the actions in `src/app/actions/mcp.ts`, the page in `src/components/McpConnections.tsx`, and Ask in `askWithConnections` (`src/lib/ai.ts`)

**HTML embeds** (how somebody's code is kept apart from the board)
- **Another origin.** The page is stored as a file (R2 under `embed/<key>` on Cloudflare, Postgres elsewhere) and served at `<EMBED_ORIGIN>/embed-html/<key>`, never from the app's address. On Cloudflare `EMBED_ORIGIN` is the Worker's workers.dev address (`wrangler.jsonc`), which is a different site from the app's domain, and the Worker answers it straight from the bucket: no database on the way (`cloudflare/embeds.ts`). With `EMBED_ORIGIN` set, the app's own host answers 404 for these addresses. A domain of your own for embeds serves nothing else
- **A sandboxed frame.** The frame has `sandbox="allow-scripts allow-forms"` and the response repeats it in its `Content-Security-Policy`, so the page has an opaque origin even when its address is opened in a tab: no cookies (the session cookie is host-only and HttpOnly anyway), no storage, no reach into the board's page, no popups, no dialogs, no navigating the board away. The frame is `credentialless`, sends no referrer and is given no permissions (camera, microphone, location…)
- **No network.** The policy is `default-src 'none'` with `connect-src 'none'` and `form-action 'none'`: no `fetch`, WebSocket or form posts, so a page can't call Schema's API or send anything out. Scripts, styles and fonts may load from cdnjs, jsDelivr, unpkg, esm.sh and Google Fonts (what pasted artifacts usually need); images and media only from `data:` and `blob:`. `frame-ancestors` lets only the app show it
- **Click to run.** An embed starts for the person who added or changed it. Everyone else sees who saved it (written by the server into the file, so it can't be faked by editing the board) and clicks **Run**; the answer is kept in their browser for that version only, and a changed embed asks again. At most 6 run at once; **Stop** unloads one
- **Limits.** 512 KB a page; editors only can add or change one; viewers can run and read. A page that loops forever can slow its own frame (another process in Chrome and Firefox), which Stop ends; it can still show misleading content inside its own box, which is why it carries its author's name
- **Pages from other sites** (Claude artifacts, embed codes) are loaded from that site in a frame, https only, with the same click first: the site sees that the person opened it, and nothing of the board. For a Claude artifact, the board's address has to be among the artifact's *Allowed domains* in Claude's embed settings. That is for published chat artifacts (`claude.ai/public/artifacts/…`). An artifact page (`claude.ai/artifact/…`) can't be shown at all: claude.ai answers it with `frame-ancestors 'self'`, so it goes on the board as a card that says so and opens in a new tab
- **Dark mode.** A frame from another origin only sees the system's setting, so the board tells its own pages which mode it is in: pages that use `color-scheme` and `light-dark()` follow it (the AI writes widgets that way)
- Shared rules are in `src/lib/board/htmlEmbed.ts` (tested in `tests/htmlEmbed.test.ts`), storage in `src/lib/embedStore.ts`, the routes in `src/app/api/boards/[id]/embeds` and `src/app/embed-html/[key]`, the board side in `src/components/board/HtmlEmbeds.tsx`, `embedRuns.ts` and `HtmlEmbedDialog.tsx`

**AI renders** (needs a Magnific key, or a fal.ai key)
- **Magnific** ([magnific.com](https://www.magnific.com), the former Freepik API), with `MAGNIFIC_API_KEY` kept on the server:
  renders use Mystic with the selection as its structure reference (*Follow the drawing* sets the structure strength: exact 90, balanced 65, free 40) and the optional reference picture as its style reference; variations use the render as both. Repaints and whole-picture edits use FLUX.2 Klein. Magnific has no masked inpainting, so the board sends the picture plus a copy with the marked part tinted magenta, and puts the result back only inside the marks (soft edge), so the rest of the picture stays exactly as it was. *Upscale 2×* uses Magnific's creative upscaler. With Magnific, people can pick the model in the panel: Mystic, Mystic Super Real, FLUX.2 Pro, Seedream 4.5 or FLUX.2 Klein for renders and variations, and FLUX.2 Klein, FLUX.2 Pro or Seedream 4.5 for repaints. Calls are asynchronous tasks the server waits on (up to about 3 minutes). Every call uses credits from the Magnific organization's API balance; Magnific's API needs a plan with API credits, and its per-model credit costs are on its pricing pages. `MAGNIFIC_RESOLUTION` (1k, 2k, 4k; default 2k) sets Mystic's output size
- **fal.ai** ([fal.ai](https://fal.ai)), with `FAL_KEY`: Nano Banana edit for renders, variations and whole-picture edits (about $0.04 a picture), FLUX.1 [pro] Fill for repaints ($0.05 a megapixel). No upscaling. `RENDER_MODEL` and `RENDER_EDIT_MODEL` switch to other fal.ai models with the same inputs
- With both keys, Magnific is used unless `RENDER_PROVIDER=fal`
- **Connect Magnific**: in the panel, anyone can connect their own Magnific account so their renders use their own credits. Magnific's API has no sign-in flow for apps, only API keys, so they paste a key from Magnific → Organization → API keys; Schema checks it with Magnific (listing tasks, no credits used) and keeps it sealed with `AUTH_SECRET` (`MagnificConnection`). Profile → Connected apps shows it with Disconnect. With a connected account the plug-in works even when the server has no key
- **Credits counter**: the panel shows the estimated cost next to each button, in the toast after each request, and this month's total with the last few requests (`RenderUse`). Magnific's API reports neither the cost of a call nor the balance (the balance is only in Enterprise audit logs), so the figures come from Magnific's published credit table (Mystic 50 a picture, 100 with a style reference, so variations are 100; FLUX.2 Klein 10 to 45, counted as 45; no figure for the upscaler) and the panel links to Magnific for the balance. With fal.ai it counts US dollars
- What is sent: a picture of the selection as the board shows it (at most 1536 px on its longest side), the prompt, and the optional reference picture; for an upscale, the stored picture. The results are uploaded to the board like any other picture
- Each person can make `RENDER_IMAGES_PER_DAY` pictures a day on the server's key (default 100, counted from `RenderUse`); there is no limit on their own connected account

**Workspaces & teams**
- Multiple workspaces per user, with a workspace switcher
- Profile page: change your name and color, add or remove a profile picture (shown in the sidebar, member lists and on boards)
- Install it as an app on phones and tablets (Install app in the sidebar; on iPhone and iPad it shows the Add to Home Screen steps)
- Workspace roles: Owner, Admin, Member, Viewer
- Invite links with a role, pending invite list, revoke
- Teams inside a workspace, with leads and members
- Board visibility: whole workspace, a team only, or private; plus "anyone with the link can view / edit" share links
- Folders to group a workspace's boards by project
- Custom templates: save any board as a template for the whole workspace
- Starred boards, filter by team, search

**Keystone** ([the 3D design companion](https://github.com/roberto-vargas-c/keystone))
- Live 3D models on the board: paste a Keystone embed link (`https://keystone.<subdomain>.workers.dev/embed/<token>`), or pick a project under *3D model from Keystone* in the embed dialog after **Connect Keystone** once. The model opens inline, to turn and zoom, and shows the building as the team changes it, in the same frame as 3D model files (`ViewerFrame`)
- Send to Schema: in Keystone, the boards' sheets and the project's views go onto a new or existing board, in a frame of their own next to what is there, with a link to the live model. Keystone asks once to connect your Schema account (*Allow* on Schema's `/connect/keystone` page); it can then see the boards you can edit, make boards and add pictures, nothing else
- Profile → Connected apps lists both connections, each with Disconnect
- Set `KEYSTONE_URL` to Keystone's address (on Cloudflare it is in `wrangler.jsonc`), and on Keystone `KEYSTONE_SCHEMA_URL` to Schema's

For apps: `GET /api/apps/boards` (workspaces and the boards one can edit), `POST /api/apps/boards` `{ workspaceId, title }` and
`POST /api/apps/boards/<id>/items` (a form with `title`, `file`… as PNG, JPEG or WebP, and optionally `link` and `linkTitle`) take
`Authorization: Bearer sch_…`, the token an app gets from the code flow in `src/lib/apps.ts`. What an app adds goes through the
board's live room (`server/room.ts` `drop`), so everyone with the board open sees it arrive.

## Stack

| Part | Choice |
| --- | --- |
| Web app | Next.js 16 (App Router, server actions), React 19, TypeScript, Tailwind CSS 4 |
| Canvas | Konva / react-konva |
| Real-time | Yjs + y-protocols; room logic in `server/room.ts`, served by a Durable Object on Cloudflare or a small Node WebSocket server (`server/realtime.ts`) |
| Database | Postgres via Prisma (`pg` driver; Hyperdrive on Cloudflare) |
| Auth | Own session cookie (JWT signed with `AUTH_SECRET`, bcrypt passwords) |

## Run it locally

Requires Node 20+ and Postgres 16 (or Docker).

```bash
docker compose up -d          # or point DATABASE_URL at your own Postgres
cp .env.example .env          # then set AUTH_SECRET: openssl rand -hex 32
npm install                   # also copies the pdf.js worker into public/
npx prisma db push            # create the tables
npm run dev                   # web on :3000, realtime server on :1234
```

Open http://localhost:3000, sign up, and you land in your own workspace.

## How it fits together

```
Browser ──HTTP──▶ Next.js (pages, server actions, /api/*) ──▶ Postgres
   │                         │ mints a short-lived realtime token
   └──WebSocket (y-websocket protocol)──▶ server/realtime.ts ──▶ Postgres (Board.content)
```

- Each board's canvas is one Yjs document (`Board.content`). Elements are JSON objects in the `elements` map; see `src/lib/board/types.ts`.
- The browser asks `/api/boards/:id/realtime-token` for a token that says who it is and whether it may edit. The realtime server verifies it and drops document changes from read-only clients.
- Workspaces, teams, invites, comments and image assets are ordinary Postgres tables (`prisma/schema.prisma`).
- Permission rules are in `src/lib/permissions.ts`.

## Deploying to Cloudflare

Schema runs on Cloudflare Workers: the Next.js app through [OpenNext](https://opennext.js.org/cloudflare), live collaboration in a Durable Object per board (`cloudflare/boardRoom.ts`), and Postgres through Hyperdrive. The GitHub Actions workflow `.github/workflows/deploy-cloudflare.yml` deploys every push to `main` and can also be run by hand from the Actions tab.

**One-time setup**

1. **Cloudflare account on the Workers Paid plan** ($5/month). The app is about 3.5 MB compressed, over the free plan's 3 MB limit.
2. **A Postgres database.** Cloudflare doesn't host Postgres; [Neon](https://neon.tech)'s free tier works. Copy its connection string.
3. **Hyperdrive** (Cloudflare dashboard → Storage & databases → Hyperdrive → Connect database), using that connection string with Neon's connection pooling switched off and caching off. Put its ID in `wrangler.jsonc` under `hyperdrive` (or set a `HYPERDRIVE_ID` secret).
4. **API token** (My Profile → API Tokens → Create Token → "Edit Cloudflare Workers" template).
5. **In GitHub** (repository Settings → Secrets and variables → Actions), add:

   | Name | Kind | Value |
   |---|---|---|
   | `CLOUDFLARE_API_TOKEN` | secret | the token from step 4 |
   | `DATABASE_URL` | secret | the Neon connection string (used to update the schema on each deploy) |
   | `ANTHROPIC_API_KEY` | secret, optional | turns on AI assist |
   | `MAGNIFIC_API_KEY` | secret, optional | turns on the AI render plug-in with Magnific (magnific.com → Organization → API keys, on a plan with API credits) |
   | `FAL_KEY` | secret, optional | the AI render plug-in with fal.ai instead (fal.ai → Dashboard → API keys); Magnific wins when both are set |
   | `KLIPY_API_KEY` | secret, optional | GIF search in the sticker picker (a free key from partner.klipy.com). Without it, GIFs can still be uploaded, pasted or dropped |
   | `OMDB_API_KEY` | secret, optional | adds the IMDb, Rotten Tomatoes and Metacritic ratings and the awards to movie cards for people who didn't add their own OMDb key (omdbapi.com/apikey.aspx, 1,000 a day free). TMDB needs no server key: every person connects their own in the Movies plug-in |
   | `AUTH_SECRET` | secret, optional | signs sessions; without it, the first deploy generates one on the Worker and keeps it |
   | `APP_URL` | variable, optional | the public URL, if not the one in `wrangler.jsonc` (e.g. your own domain) |
   | `CLOUDFLARE_ACCOUNT_ID` | secret, optional | only if the token can reach more than one account |
   | `RESEND_API_KEY` | secret, optional | not needed on Cloudflare: email goes through Cloudflare Email Sending (see below) |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | secrets, optional | "Continue with Google" (redirect URI `<APP_URL>/api/auth/oidc/callback`), and Google Calendar on board calendars. For the calendar, in the same Google Cloud project: turn on the **Google Calendar API**, add the redirect URI `<APP_URL>/api/google-calendar/callback`, and add the scopes `calendar.events` and `calendar.calendarlist.readonly` to the OAuth consent screen (while the app is in Testing, add each person's Google account as a test user). For Google files on boards, in the same project: turn on the **Google Picker API**, the **Google Drive API** and the **Google Sheets API**, and add the scope `drive.file` to the consent screen (a non-sensitive scope: Schema only gets the files a person picks) |
   | `GOOGLE_PICKER_API_KEY` | secret, optional | A browser API key for Google's file picker: in the same Google Cloud project, Credentials → Create credentials → API key, restricted to your site's address (HTTP referrer) and to the Google Picker API. `GOOGLE_CLOUD_PROJECT_NUMBER` is only needed if the client ID doesn't start with the project's number |
   | `CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_KEY_API_TOKEN` | secrets, optional | a TURN relay for board calls, so they connect on mobile data and strict networks too. Create a TURN key in the Cloudflare dashboard (Realtime → TURN Server → Create) and copy its key ID and API token. The first 1,000 GB a month are free, then $0.05/GB. Without it, calls use STUN only and can fail between some networks |
   | `MIRO_CLIENT_ID`, `MIRO_CLIENT_SECRET` | secrets, optional | "Connect Miro" for pasting from and importing Miro boards. Create an app in Miro (profile → Settings → Your apps), tick `boards:read`, and add the redirect URI `<APP_URL>/api/miro/callback`. Without these, people paste a Miro access token by hand |

6. Run **Actions → Deploy to Cloudflare → Run workflow**. A custom domain can be added afterwards under the Worker's Settings → Domains & Routes; set `APP_URL` to match.

**Calls** connect people directly to each other (WebRTC). Who is in a call and the call setup travel over the board's live connection; audio and video go peer to peer, or through Cloudflare's TURN relay when the two networks can't reach each other directly. Every person sends their stream to each of the others, which is comfortable up to about six people in a call.

**Videos** are stored in an R2 bucket named `schema-media`, which the workflow creates and binds as `MEDIA` (R2 has to be enabled once on the account: dashboard → R2 → enable; free up to 10 GB). Without R2, uploads stay in Postgres and are limited to 25 MB; with it, up to 100 MB.

**Email** goes through Cloudflare Email Sending (included in Workers Paid: 3,000 emails a month, then $0.35 per 1,000). Onboard the sending domain under Email Service → Email Sending, then set `EMAIL_FROM` in `wrangler.jsonc` to an address on it. This deployment sends from `no-reply@schema.robertovargas.dev`.

**Database network transfer.** Neon counts every byte Postgres sends to the Worker, and its free plan stops the database for the rest of the month at 5 GB. To keep that small: columns that hold whole boards or files (`HEAVY_COLUMNS` in `src/lib/prismaClient.ts`) are left out of every query that doesn't select them by name, including the rows writes hand back; pictures, their previews and profile pictures are answered from Cloudflare's edge cache after the first read (`src/lib/edgeCache.ts`, on the custom domain only); and the board hears about new comments over its live connection instead of asking every few seconds. When adding a query on `Board`, `BoardVersion`, `Asset`, `User` or `ChatMessage`, select only what it uses.

**Try the Worker locally**: put `AUTH_SECRET` and `APP_URL="http://localhost:8787"` in `.dev.vars`, then `npm run cf:preview`. It uses the local Postgres from `wrangler.jsonc`.

## Deploying on Node hosts

- **Web app**: any Node host (Vercel, Railway, Fly.io, Render). Set `DATABASE_URL`, `AUTH_SECRET`, `APP_URL`, `NEXT_PUBLIC_REALTIME_URL`.
- **Realtime server**: a long-running Node process (`npm run start:realtime`) on Railway, Fly.io or Render, with the same `DATABASE_URL` and `AUTH_SECRET`. Use `wss://` in `NEXT_PUBLIC_REALTIME_URL`.
- **Database**: managed Postgres (Neon, Supabase, Railway, RDS).
- **HTML embeds**: set `EMBED_ORIGIN` to a second address that reaches the same web app (another domain, or a subdomain), so embedded pages are served apart from the app. Without it they are served from `APP_URL`, sandboxed by their headers only.
- **AI assist**: set `ANTHROPIC_API_KEY` on the web app. Without it, the AI panel says it isn't set up and everything else works.
- **AI renders**: set `MAGNIFIC_API_KEY` (or `FAL_KEY`) on the web app. Without one, the AI render plug-in says it isn't set up.
- **GIF search**: set `KLIPY_API_KEY` on the web app. Without it, the sticker picker has no GIF search; uploaded, pasted and dropped GIFs still play.
- **Movies**: nothing to set up: every person connects their own TMDB key in the Movies plug-in. Optionally set `OMDB_API_KEY` for the IMDb, Rotten Tomatoes and Metacritic ratings of people without their own OMDb key.

## Not yet built

- Board thumbnails
- SAML single sign-on and SCIM user provisioning (SSO uses OpenID Connect, which every major identity provider supports)
- Templates keep image links to the board they came from; deleting that board removes those images
- Automated tests and CI
- Images in object storage: on Cloudflare only videos go to R2 so far; images and everything on Node hosts stay in Postgres
