import type { Metadata } from "next";
import Link from "next/link";
import { Box, Compass, Layers, Link as LinkIcon, Map, Network, Send, Sun, Table } from "lucide-react";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { Shot } from "@/components/landing/Shot";
import { FeatureList } from "@/components/landing/FeatureList";
import { sans, mono } from "@/components/landing/fonts";
import styles from "@/components/landing/landing.module.css";
import { shareMeta } from "@/lib/shareMeta";
import { getT, initI18n, tr, trj } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return shareMeta(
  t("Extensions · Schematrace"),
  t("Tracing paper, site analysis, bubble diagrams, room schedules, material boards, the crit wall, precedents, color swatches, AI renders and Keystone: extensions made for architects."),
);
}

type Extension = {
  id: string;
  name: string;
  tagline: React.ReactNode;
  body: string;
  points: string[];
  shot?: { src: string; clip?: string; alt: string; caption: string };
};

const EXTENSIONS = (): Extension[] => [
  {
    id: "tracing-paper",
    name: "Tracing paper",
    tagline: <>{tr("Lay one plan")}{" "}<em>{tr("over another.")}</em></>,
    body: tr("Select two or more plans and they stack on the lowest one, at the same real scale when both are scaled. Each layer is drawn as lines in its own color on see-through paper."),
    points: [tr("A color, opacity slider and hide button per layer"), tr("Nudge the top sheet into place with the arrow keys"), tr("Side by side to lay them out again"), tr("Add a sheet of yellow trace to sketch on")],
    shot: { src: "/landing/clips/trace.webp", clip: "/landing/clips/trace", alt: tr("Two floor plan options overlaid in red and blue with Tracing paper, faded, then sketched over on a sheet of yellow trace"), caption: tr("Ground floor · 1:100") },
  },
  {
    id: "site-analysis",
    name: "Site analysis",
    tagline: <>{tr("The site,")}{" "}<em>{tr("north up and to scale.")}</em></>,
    body: tr("Find an address or type its coordinates, pick how wide the map is, and one click adds a frame with everything you need to start on a site."),
    points: [tr("A north-up site map at its real scale, ready to measure"), tr("The sun path for the site's latitude, solstices and equinoxes"), tr("Daylight hours, noon sun height and sunrise and sunset bearings"), tr("Maps from OpenStreetMap, credited on the board")],
  },
  {
    id: "bubble-diagram",
    name: "Bubble diagram",
    tagline: <>{tr("From brief")}{" "}<em>{tr("to program.")}</em></>,
    body: tr("Paste the room program and every room becomes a bubble sized to its area at the board's scale, colored by group. Then draw the relationships between them."),
    points: [tr("Reads Name; area, Name; count; m² each, or Keystone's program file"), tr("Must be next to, nice to be near, or keep apart"), tr("Send the program and adjacencies straight to Keystone"), tr("Or download the two CSV files")],
    shot: { src: "/landing/clips/bubbles.webp", clip: "/landing/clips/bubbles", alt: tr("A room program typed into the Bubble diagram panel becomes bubbles sized by area, then linked as must be next to, nice to be near and keep apart"), caption: tr("Program") },
  },
  {
    id: "room-schedule",
    name: "Room schedule",
    tagline: <>{tr("Areas that")}{" "}<em>{tr("check themselves.")}</em></>,
    body: tr("Select a measured area or a closed wall and name it. Its tag shows the room's area at the plan's scale, and the schedule compares every room with the program."),
    points: [tr("Room tags with area and perimeter"), tr("A schedule table that updates in one click"), tr("The program area from the bubble diagram, by name"), tr("Rooms more than 10% over or under are marked")],
    shot: { src: "/landing/clips/rooms.webp", clip: "/landing/clips/rooms", alt: tr("Measured areas on a scaled flat plan are tagged Living, Kitchen, Bedroom and Bedroom 2, then the room schedule table is updated"), caption: tr("Flat · schedule") },
  },
  {
    id: "material-board",
    name: "Material board",
    tagline: <>{tr("Finishes,")}{" "}<em>{tr("coded and counted.")}</em></>,
    body: tr("Make swatches from a library of material textures, a color or a photo of the sample, with material, finish, supplier and cost per m². Tag them onto plans and renders, and keep the finishes schedule up to date."),
    points: [tr("Textured starter library: wood, stone, brick, metal, glass…"), tr("Codes M01, M02… on every swatch"), tr("Tags that place a material on a plan"), tr("A finishes schedule with how often each is used")],
    shot: { src: "/landing/clips/materials.webp", clip: "/landing/clips/materials", alt: tr("Rooms on a plan tagged with oak flooring and ceramic tile swatches, then the finishes schedule is updated"), caption: tr("Finishes") },
  },
  {
    id: "crit-wall",
    name: "Crit wall",
    tagline: <>{tr("Pin it up.")}{" "}<em>{tr("Decide.")}</em></>,
    body: tr("Pin the selected sheets up as a wall in a frame of their own, stamp each one, and keep a decision log of every verdict, who gave it and when."),
    points: [tr("Approved, Revise or Question, with a note"), tr("A new stamp replaces the sheet's last one"), tr("The decision log keeps them all"), tr("Present the wall frame by frame")],
    shot: { src: "/landing/clips/crit.webp", clip: "/landing/clips/crit", alt: tr("Three plan options pinned up as a crit wall and stamped Revise, Question and Approved, filling the decision log"), caption: tr("Crit") },
  },
  {
    id: "precedents",
    name: "Precedents",
    tagline: <>{tr("References,")}{" "}<em>{tr("with their credits.")}</em></>,
    body: tr("Clip reference pictures with the project, architect, year, source link and photo credit as their caption, so the credit travels with the picture."),
    points: [tr("Tags on every precedent"), tr("List what's on the board by tag"), tr("Arrange them in columns by tag"), tr("Source and credit always attached")],
    shot: { src: "/landing/clips/precedents.webp", clip: "/landing/clips/precedents", alt: tr("A timber pavilion clipped as a precedent with its architect, year and photo credit, then the references arranged in columns by tag"), caption: tr("References") },
  },
  {
    id: "ai-render",
    name: "AI render",
    tagline: <>{tr("From sketch")}{" "}<em>{tr("to render.")}</em></>,
    body: tr("Select a sketch, a massing model, a plan view or a photo, pick a look and say what you want. The renders land next to the drawing, captioned with what was asked, so the options sit side by side."),
    points: [
      tr("Eight looks: daylight, dusk, overcast, interior, aerial, white model, watercolor, collage"),
      tr("Follow the drawing exactly, loosely, or in between"),
      tr("Match the materials and light of a reference picture"),
      tr("Up to four options at once, then variations of the one you like"),
      tr("Circle a part with the pen and repaint just that part"),
      tr("Upscale a render 2× with Magnific, for print"),
    ],
    shot: { src: "/landing/clips/render.webp", clip: "/landing/clips/render", alt: tr("A pencil sketch of a house is selected and rendered at dusk from the AI render panel, and the render lands next to it with its caption"), caption: tr("Sketch → render · Dusk") },
  },
  {
    id: "color-swatches",
    name: "Color swatches",
    tagline: <>{tr("The palette of a place,")}{" "}<em>{tr("in one click.")}</em></>,
    body: tr("Select a site photo, a render or a material sample and get its five to eight main colors as a strip of swatches under it. Or take the eyedropper to anything on the board. Every swatch shows its HEX and RGB, ready to copy into your rendering, CAD or layout software."),
    points: [
      tr("The main colors of any picture, most used first"),
      tr("An eyedropper with a magnifier, on a computer and on a phone"),
      tr("HEX and RGB on every swatch, copied with a tap"),
      tr("Picked colors join the board's color menus"),
      tr("A picture's materials as texture swatches, and its furniture as cutouts"),
    ],
  },
  {
    id: "movies",
    name: "Movies",
    tagline: <>{tr("Film references,")}{" "}<em>{tr("with their posters.")}</em></>,
    body: tr("Search for a movie, or paste IMDb, Letterboxd or MUBI links, and each one lands on the board as a card with its poster, ratings and details. Pick several at once and lay them out as a grid or a list."),
    points: [
      tr("Ratings from IMDb, Letterboxd, MUBI, Rotten Tomatoes and Metacritic"),
      tr("Release date, director, cinematography, awards, languages and running time"),
      tr("Poster, details or wide row cards"),
      tr("Sort the board's movies by title, release date or rating"),
    ],
  },
];

const S = 18;

export default async function ExtensionsPage() {
  await initI18n();
  return (
    <div className={`${styles.page} ${sans.variable} ${mono.variable}`}>
      <SiteHeader active="extensions" />

      <main>
        <section className={`${styles.wrap} ${styles.pageHero}`}>
          <p className={styles.eyebrow}>{tr("Extensions")}</p>
          <h1 className={styles.title}>{tr("Made for")}<br /><em>{tr("architects.")}</em></h1>
          <p className={styles.lede}>
            {tr("Extensions that turn the board into a studio desk, from the first site visit to the final crit, and a direct line to Keystone for the 3D model.")}
          </p>
          <nav className={styles.jump} aria-label={tr("Extensions")}>
            {EXTENSIONS().map((e) => <a key={e.id} href={`#${e.id}`}>{tr(e.name)}</a>)}
            <a href="#keystone">Keystone</a>
          </nav>
          <p className={styles.howTo}>
            <Layers size={18} aria-hidden style={{ flexShrink: 0, marginTop: 2, color: "var(--brand)" }} />
            <span>{trj("On any board, open {plugins} in the toolbar and pick one. Each extension opens its own panel next to the board.", { plugins: <strong>{tr("Plug-ins")}</strong> })}</span>
          </p>
        </section>

        {EXTENSIONS().map((e, i) => {
          const flip = i % 2 === 1;
          return (
            <section key={e.id} id={e.id} className={styles.section} style={{ scrollMarginTop: "1rem" }}>
              <div className={`${styles.wrap} ${styles.feature} ${flip ? styles.flip : ""}`}>
                <div className={styles.featureText}>
                  <p className={styles.eyebrow}>{tr(e.name)}</p>
                  <h2 className={styles.h2}>{e.tagline}</h2>
                  <p className={styles.body}>{e.body}</p>
                  <ul className={styles.points}>{e.points.map((p) => <li key={p}>{p}</li>)}</ul>
                </div>
                {e.shot ? <Shot {...e.shot} tilt={flip ? "right" : "left"} /> : e.id === "movies" ? <MovieSheet /> : e.id === "color-swatches" ? <SwatchSheet /> : <SiteSheet />}
              </div>
            </section>
          );
        })}

        <section id="keystone" className={styles.section} style={{ scrollMarginTop: "1rem" }}>
          <div className={`${styles.wrap} ${styles.feature}`}>
            <div className={styles.featureText}>
              <p className={styles.eyebrow}>{tr("Connected apps")}</p>
              <h2 className={styles.h2}>{tr("Keystone,")}{" "}<em>{tr("in both directions.")}</em></h2>
              <p className={styles.body}>
                {tr("Keystone is the 3D design companion. Connect it once and the board and the model keep each other up to date.")}
              </p>
              <ul className={styles.points}>
                <li>{tr("Send a bubble diagram to a Keystone project as its program")}</li>
                <li>{tr("Live 3D models on the board, to turn and zoom")}</li>
                <li>{tr("Sheets and views sent from Keystone land in a frame of their own")}</li>
              </ul>
            </div>
            <Shot src="/landing/send-to-keystone.webp" alt={tr("A bubble diagram sent to a Keystone project from the Bubble diagram panel")} caption={tr("House 7 · program")} tilt="left" />
          </div>
          <div className={styles.wrap} style={{ marginTop: "3.5rem" }}>
            <FeatureList items={[
              { icon: <Send size={S} />, title: tr("Send to Keystone"), text: tr("Room program and adjacencies, ready for Keystone to lay out the massing.") },
              { icon: <Box size={S} />, title: tr("Live 3D on the board"), text: tr("Pick a Keystone project, or paste its embed link, and the model opens inline.") },
              { icon: <Network size={S} />, title: "Miro", text: tr("Import whole Miro boards, and paste pictures and files copied in Miro.") },
              { icon: <LinkIcon size={S} />, title: tr("Embeds"), text: tr("YouTube, Vimeo, Loom and Figma links open right on the board.") },
              { icon: <Table size={S} />, title: "CSV", text: tr("Import a spreadsheet as sticky notes, task cards or a table.") },
              { icon: <Compass size={S} />, title: "OpenStreetMap", text: tr("Site maps and address search for Site analysis.") },
            ]} />
          </div>
        </section>

        <section className={styles.wrap}>
          <div className={styles.closing}>
            <p className={styles.eyebrow}>{tr("Next")}</p>
            <h2 className={styles.h2}>{trj("Open the {plugins} menu.", { plugins: <em>{tr("Plug-ins")}</em> })}</h2>
            <p className={styles.body}>{tr("Every extension comes with every board. Make a workspace and try them on a real plan.")}</p>
            <div className={styles.actions}>
              <Link className={styles.cta} href="/signup">{tr("Start tracing")}{" "}<span aria-hidden>→</span></Link>
              <Link className={styles.link} href="/features">{tr("All features")}</Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

/** Site analysis has no screenshot yet: a small drawn sheet of what it adds (map, north arrow, sun path). */
function SiteSheet() {
  return (
    <figure className={`${styles.shot} ${styles.tiltLeft}`} style={{ padding: "1.5rem" }}>
      <span className={styles.tape} aria-hidden />
      <svg viewBox="0 0 480 300" role="img" aria-label={tr("A site map with a north arrow next to a sun path diagram")} style={{ display: "block", width: "100%", height: "auto" }}>
        <g stroke="#cbd5e1" strokeWidth="1" fill="#f1ede6">
          {[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => (
            <rect key={`${r}-${c}`} x={14 + c * 58} y={20 + r * 66} width={50} height={58} />
          )))}
        </g>
        <circle cx="130" cy="150" r="6" fill="#e11d48" />
        <g transform="translate(232 40)" stroke="#13212b" fill="none" strokeWidth="1.2">
          <path d="M0 26 L8 0 L16 26 L8 20 Z" fill="#fff" />
        </g>
        <text x="240" y="34" fontSize="11" fontFamily="ui-monospace, monospace" fill="#13212b" textAnchor="middle">N</text>
        <g transform="translate(372 150)" fill="none">
          <circle r="92" stroke="#13212b" strokeWidth="1" />
          <circle r="60" stroke="#cbd5e1" strokeWidth="1" />
          <circle r="30" stroke="#cbd5e1" strokeWidth="1" />
          <path d="M-90 -14 A 92 70 0 0 1 90 -14" stroke="#ea580c" strokeWidth="2" />
          <path d="M-92 10 A 92 54 0 0 1 92 10" stroke="#ca8a04" strokeWidth="2" />
          <path d="M-80 44 A 80 34 0 0 1 80 44" stroke="#2563eb" strokeWidth="2" />
        </g>
      </svg>
      <figcaption className={styles.shotMeta} style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <Map size={12} aria-hidden />{" "}{tr("Site ·")}{" "}<Sun size={12} aria-hidden />{" "}{tr("sun path")}
      </figcaption>
    </figure>
  );
}

/** Movies has no screenshot yet: a drawn grid of three movie cards, each a poster, a title line and rating chips. */
function SwatchSheet() {
  const colors = [["#c9b79c", "201, 183, 156", "#111827"], ["#6f7a6a", "111, 122, 106", "#fff"], ["#3d4651", "61, 70, 81", "#fff"], ["#e8e2d6", "232, 226, 214", "#111827"], ["#a4522f", "164, 82, 47", "#fff"]];
  return (
    <figure className={`${styles.shot} ${styles.tiltRight}`} style={{ padding: "1.5rem" }}>
      <span className={styles.tape} aria-hidden />
      <svg viewBox="0 0 480 300" role="img" aria-label={tr("A photo of a brick and timber facade with a strip of five color swatches under it, each with its HEX and RGB")} style={{ display: "block", width: "100%", height: "auto" }}>
        <rect x="18" y="8" width="444" height="150" rx="4" fill="#e8e2d6" />
        <rect x="18" y="98" width="444" height="60" fill="#6f7a6a" />
        <rect x="60" y="30" width="170" height="128" fill="#a4522f" />
        <rect x="250" y="44" width="180" height="114" fill="#c9b79c" />
        <rect x="290" y="70" width="44" height="88" fill="#3d4651" />
        <rect x="360" y="64" width="50" height="40" fill="#3d4651" />
        {colors.map(([c, rgb, ink], i) => (
          <g key={c} transform={`translate(${18 + i * 90} 170)`}>
            <rect width="84" height="118" fill={c} stroke="#cbd5e1" />
            <text x="7" y="96" fontFamily="ui-monospace, monospace" fontSize="11" fill={ink}>{c.toUpperCase()}</text>
            <text x="7" y="110" fontFamily="ui-monospace, monospace" fontSize="8.5" fill={ink}>RGB {rgb}</text>
          </g>
        ))}
      </svg>
      <figcaption className={styles.shotMeta}>{tr("Site photo · palette")}</figcaption>
    </figure>
  );
}

function MovieSheet() {
  const posters = ["#1e3a5f", "#7c2d12", "#365314"];
  const chips = ["#f5c518", "#202830", "#001489", "#fa320a"];
  return (
    <figure className={`${styles.shot} ${styles.tiltRight}`} style={{ padding: "1.5rem" }}>
      <span className={styles.tape} aria-hidden />
      <svg viewBox="0 0 480 300" role="img" aria-label={tr("Three movie cards in a row, each with its poster, title and ratings")} style={{ display: "block", width: "100%", height: "auto" }}>
        {posters.map((c, i) => (
          <g key={c} transform={`translate(${18 + i * 154} 8)`}>
            <rect width="136" height="284" rx="8" fill="#fff" stroke="#cbd5e1" />
            <rect x="8" y="8" width="120" height="180" rx="5" fill={c} />
            <circle cx="68" cy="88" r="22" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="3" />
            <rect x="10" y="200" width="96" height="9" rx="3" fill="#13212b" />
            <rect x="10" y="214" width="40" height="7" rx="3" fill="#94a3b8" />
            {chips.slice(0, 3).map((k, j) => <rect key={k} x={10 + j * 38} y="230" width="34" height="13" rx="3" fill={k} />)}
            <rect x="10" y="252" width="36" height="6" rx="3" fill="#cbd5e1" /><rect x="54" y="252" width="66" height="6" rx="3" fill="#475569" />
            <rect x="10" y="266" width="36" height="6" rx="3" fill="#cbd5e1" /><rect x="54" y="266" width="50" height="6" rx="3" fill="#475569" />
          </g>
        ))}
      </svg>
      <figcaption className={styles.shotMeta}>{tr("Watchlist · grid")}</figcaption>
    </figure>
  );
}
