import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Box, Compass, Layers, Link as LinkIcon, Map, Network, Send, Sparkles, Sun, Table } from "lucide-react";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { Shot } from "@/components/landing/Shot";
import { FeatureList } from "@/components/landing/FeatureList";
import { sans, mono } from "@/components/landing/fonts";
import styles from "@/components/landing/landing.module.css";

export const metadata: Metadata = {
  title: "Extensions · Schematrace",
  description: "Tracing paper, site analysis, bubble diagrams, room schedules, material boards, the crit wall, precedents, AI renders and Keystone: extensions made for architects.",
};

type Extension = {
  id: string;
  name: string;
  tagline: React.ReactNode;
  body: string;
  points: string[];
  shot?: { src: string; clip?: string; alt: string; caption: string };
};

const EXTENSIONS: Extension[] = [
  {
    id: "tracing-paper",
    name: "Tracing paper",
    tagline: <>Lay one plan <em>over another.</em></>,
    body: "Select two or more plans and they stack on the lowest one, at the same real scale when both are scaled. Each layer is drawn as lines in its own color on see-through paper.",
    points: ["A color, opacity slider and hide button per layer", "Nudge the top sheet into place with the arrow keys", "Side by side to lay them out again", "Add a sheet of yellow trace to sketch on"],
    shot: { src: "/landing/clips/trace.webp", clip: "/landing/clips/trace", alt: "Two floor plan options overlaid in red and blue with Tracing paper, faded, then sketched over on a sheet of yellow trace", caption: "Ground floor · 1:100" },
  },
  {
    id: "site-analysis",
    name: "Site analysis",
    tagline: <>The site, <em>north up and to scale.</em></>,
    body: "Find an address or type its coordinates, pick how wide the map is, and one click adds a frame with everything you need to start on a site.",
    points: ["A north-up site map at its real scale, ready to measure", "The sun path for the site's latitude, solstices and equinoxes", "Daylight hours, noon sun height and sunrise and sunset bearings", "Maps from OpenStreetMap, credited on the board"],
  },
  {
    id: "bubble-diagram",
    name: "Bubble diagram",
    tagline: <>From the brief <em>to bubbles.</em></>,
    body: "Paste the room program and every room becomes a bubble sized to its area at the board's scale, colored by group. Then draw the relationships between them.",
    points: ["Reads Name; area, Name; count; m² each, or Keystone's program file", "Must be next to, nice to be near, or keep apart", "Send the program and adjacencies straight to Keystone", "Or download the two CSV files"],
    shot: { src: "/landing/clips/bubbles.webp", clip: "/landing/clips/bubbles", alt: "A room program typed into the Bubble diagram panel becomes bubbles sized by area, then linked as must be next to, nice to be near and keep apart", caption: "Brief" },
  },
  {
    id: "room-schedule",
    name: "Room schedule",
    tagline: <>Areas that <em>check themselves.</em></>,
    body: "Select a measured area or a closed wall and name it. Its tag shows the room's area at the plan's scale, and the schedule compares every room with the brief.",
    points: ["Room tags with area and perimeter", "A schedule table that updates in one click", "The brief's area from the bubble diagram, by name", "Rooms more than 10% over or under are marked"],
    shot: { src: "/landing/clips/rooms.webp", clip: "/landing/clips/rooms", alt: "Measured areas on a scaled flat plan are tagged Living, Kitchen, Bedroom and Bedroom 2, then the room schedule table is updated", caption: "Flat · schedule" },
  },
  {
    id: "material-board",
    name: "Material board",
    tagline: <>Finishes, <em>coded and counted.</em></>,
    body: "Make swatches from a library of material textures, a color or a photo of the sample, with material, finish, supplier and cost per m². Tag them onto plans and renders, and keep the finishes schedule up to date.",
    points: ["Textured starter library: wood, stone, brick, metal, glass…", "Codes M01, M02… on every swatch", "Tags that place a material on a plan", "A finishes schedule with how often each is used"],
    shot: { src: "/landing/clips/materials.webp", clip: "/landing/clips/materials", alt: "Rooms on a plan tagged with oak flooring and ceramic tile swatches, then the finishes schedule is updated", caption: "Finishes" },
  },
  {
    id: "crit-wall",
    name: "Crit wall",
    tagline: <>Pin it up. <em>Decide.</em></>,
    body: "Pin the selected sheets up as a wall in a frame of their own, stamp each one, and keep a decision log of every verdict, who gave it and when.",
    points: ["Approved, Revise or Question, with a note", "A new stamp replaces the sheet's last one", "The decision log keeps them all", "Present the wall frame by frame"],
    shot: { src: "/landing/clips/crit.webp", clip: "/landing/clips/crit", alt: "Three plan options pinned up as a crit wall and stamped Revise, Question and Approved, filling the decision log", caption: "Crit" },
  },
  {
    id: "precedents",
    name: "Precedents",
    tagline: <>References, <em>with their credits.</em></>,
    body: "Clip reference pictures with the project, architect, year, source link and photo credit as their caption, so the credit travels with the picture.",
    points: ["Tags on every precedent", "List what's on the board by tag", "Arrange them in columns by tag", "Source and credit always attached"],
    shot: { src: "/landing/clips/precedents.webp", clip: "/landing/clips/precedents", alt: "A timber pavilion clipped as a precedent with its architect, year and photo credit, then the references arranged in columns by tag", caption: "References" },
  },
  {
    id: "ai-render",
    name: "AI render",
    tagline: <>From sketch <em>to render.</em></>,
    body: "Select a sketch, a massing model, a plan view or a photo, pick a look and say what you want. The renders land next to the drawing, captioned with what was asked, so the options sit side by side.",
    points: [
      "Eight looks: daylight, dusk, overcast, interior, aerial, white model, watercolor, collage",
      "Follow the drawing exactly, loosely, or in between",
      "Match the materials and light of a reference picture",
      "Up to four options at once, then variations of the one you like",
      "Circle a part with the pen and repaint just that part",
      "Upscale a render 2× with Magnific, for print",
    ],
  },
];

const S = 18;

export default function ExtensionsPage() {
  return (
    <div className={`${styles.page} ${sans.variable} ${mono.variable}`}>
      <SiteHeader active="extensions" />

      <main>
        <section className={`${styles.wrap} ${styles.pageHero}`}>
          <p className={styles.eyebrow}>Extensions</p>
          <h1 className={styles.title}>Made for<br /><em>architects.</em></h1>
          <p className={styles.lede}>
            Extensions that turn the board into a studio desk, from the first site visit to the final crit, and a
            direct line to Keystone for the 3D model.
          </p>
          <nav className={styles.jump} aria-label="Extensions">
            {EXTENSIONS.map((e) => <a key={e.id} href={`#${e.id}`}>{e.name}</a>)}
            <a href="#keystone">Keystone</a>
          </nav>
          <p className={styles.howTo}>
            <Layers size={18} aria-hidden style={{ flexShrink: 0, marginTop: 2, color: "var(--brand)" }} />
            <span>On any board, open <strong>Plug-ins</strong> in the bottom toolbar and pick one. Each extension opens its own panel next to the board.</span>
          </p>
        </section>

        {EXTENSIONS.map((e, i) => {
          const flip = i % 2 === 1;
          return (
            <section key={e.id} id={e.id} className={styles.section} style={{ scrollMarginTop: "1rem" }}>
              <div className={`${styles.wrap} ${styles.feature} ${flip ? styles.flip : ""}`}>
                <div className={styles.featureText}>
                  <p className={styles.eyebrow}>{e.name}</p>
                  <h2 className={styles.h2}>{e.tagline}</h2>
                  <p className={styles.body}>{e.body}</p>
                  <ul className={styles.points}>{e.points.map((p) => <li key={p}>{p}</li>)}</ul>
                </div>
                {e.shot ? <Shot {...e.shot} tilt={flip ? "right" : "left"} /> : e.id === "ai-render" ? <RenderSheet /> : <SiteSheet />}
              </div>
            </section>
          );
        })}

        <section id="keystone" className={styles.section} style={{ scrollMarginTop: "1rem" }}>
          <div className={`${styles.wrap} ${styles.feature}`}>
            <div className={styles.featureText}>
              <p className={styles.eyebrow}>Connected apps</p>
              <h2 className={styles.h2}>Keystone, <em>in both directions.</em></h2>
              <p className={styles.body}>
                Keystone is the 3D design companion. Connect it once and the board and the model keep each other up to date.
              </p>
              <ul className={styles.points}>
                <li>Send a bubble diagram to a Keystone project as its program</li>
                <li>Live 3D models on the board, to turn and zoom</li>
                <li>Sheets and views sent from Keystone land in a frame of their own</li>
              </ul>
            </div>
            <Shot src="/landing/send-to-keystone.webp" alt="A bubble diagram sent to a Keystone project from the Bubble diagram panel" caption="House 7 · brief" tilt="left" />
          </div>
          <div className={styles.wrap} style={{ marginTop: "3.5rem" }}>
            <FeatureList items={[
              { icon: <Send size={S} />, title: "Send to Keystone", text: "Room program and adjacencies, ready for Keystone to lay out the massing." },
              { icon: <Box size={S} />, title: "Live 3D on the board", text: "Pick a Keystone project, or paste its embed link, and the model opens inline." },
              { icon: <Network size={S} />, title: "Miro", text: "Import whole Miro boards, and paste pictures and files copied in Miro." },
              { icon: <LinkIcon size={S} />, title: "Embeds", text: "YouTube, Vimeo, Loom and Figma links open right on the board." },
              { icon: <Table size={S} />, title: "CSV", text: "Import a spreadsheet as sticky notes, task cards or a table." },
              { icon: <Compass size={S} />, title: "OpenStreetMap", text: "Site maps and address search for Site analysis." },
            ]} />
          </div>
        </section>

        <section className={styles.wrap}>
          <div className={styles.closing}>
            <p className={styles.eyebrow}>Next</p>
            <h2 className={styles.h2}>Open the <em>Plug-ins</em> menu.</h2>
            <p className={styles.body}>Every extension comes with every board. Make a workspace and try them on a real plan.</p>
            <div className={styles.actions}>
              <Link className={styles.cta} href="/signup">Start tracing <span aria-hidden>→</span></Link>
              <Link className={styles.link} href="/features">All features</Link>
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
      <svg viewBox="0 0 480 300" role="img" aria-label="A site map with a north arrow next to a sun path diagram" style={{ display: "block", width: "100%", height: "auto" }}>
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
        <Map size={12} aria-hidden /> Site · <Sun size={12} aria-hidden /> sun path
      </figcaption>
    </figure>
  );
}

/** AI render has no screenshot yet: a drawn sketch next to the render it becomes. */
function RenderSheet() {
  const house = "M30 210 L30 120 L110 60 L190 120 L190 210 Z";
  return (
    <figure className={`${styles.shot} ${styles.tiltRight}`} style={{ padding: "1.5rem" }}>
      <span className={styles.tape} aria-hidden />
      <svg viewBox="0 0 480 240" role="img" aria-label="A pen sketch of a house next to an AI render of it at dusk" style={{ display: "block", width: "100%", height: "auto" }}>
        <defs>
          <linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1e3a8a" />
            <stop offset="0.7" stopColor="#6d5bd0" />
            <stop offset="1" stopColor="#f59e0b" />
          </linearGradient>
        </defs>
        <g fill="none" stroke="#13212b" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d={house} />
          <path d="M60 210 V160 H92 V210" />
          <rect x="122" y="140" width="44" height="34" />
        </g>
        <g transform="translate(260 0)">
          <rect x="0" y="0" width="220" height="240" fill="url(#dusk)" />
          <rect x="0" y="210" width="220" height="30" fill="#1f2937" />
          <path d={house} fill="#8b5e3c" stroke="#3f2a1a" strokeWidth="1.5" />
          <path d="M22 122 L110 54 L198 122" fill="none" stroke="#111827" strokeWidth="7" strokeLinejoin="round" />
          <rect x="60" y="160" width="32" height="50" fill="#fcd34d" />
          <rect x="122" y="140" width="44" height="34" fill="#fde68a" />
          <circle cx="200" cy="200" r="16" fill="#14532d" />
          <circle cx="16" cy="196" r="20" fill="#166534" />
        </g>
      </svg>
      <figcaption className={styles.shotMeta} style={{ display: "flex", gap: 10, alignItems: "center" }}>
        Sketch <ArrowRight size={12} aria-hidden /> <Sparkles size={12} aria-hidden /> AI render · Dusk
      </figcaption>
    </figure>
  );
}
