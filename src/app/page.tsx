import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Box, FileDown, FileUp, Layers } from "lucide-react";
import { TraceSketch } from "@/components/landing/TraceSketch";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { Shot } from "@/components/landing/Shot";
import { UseCases } from "@/components/landing/UseCases";
import { sans, mono } from "@/components/landing/fonts";
import styles from "@/components/landing/landing.module.css";
import { currentUser } from "@/lib/session";
import { shareMeta } from "@/lib/shareMeta";

export const metadata: Metadata = shareMeta(
  "Schematrace — trace the idea",
  "A quiet canvas for sketches, schemas and the first stroke of a building.",
);

const DRAWN_FOR = ["Architecture studios", "Interior design", "Landscape", "Urban design", "Design schools", "Client workshops"];

export default async function Home() {
  if (await currentUser()) redirect("/w");
  return (
    <div className={`${styles.page} ${sans.variable} ${mono.variable}`}>
      <SiteHeader />

      <main>
        {/* Hero: unchanged from the one-screen page. */}
        <section className={styles.main}>
          <div>
            <p className={styles.eyebrow}>Concept</p>
            <h1 className={styles.title}>Trace<br /><em>the idea.</em></h1>
            <p className={styles.lede}>
              A quiet canvas for sketches, schemas and the first stroke of a building. Lay one idea over another, together.
            </p>
            <div className={styles.actions}>
              <Link className={styles.cta} href="/signup">Start tracing <span aria-hidden>→</span></Link>
              <Link className={styles.link} href="/features">See the features</Link>
            </div>
          </div>

          <figure className={styles.sheet}>
            <span className={styles.tape} aria-hidden />
            <TraceSketch />
            <figcaption className={styles.sheetMeta}>Line · n.t.s.</figcaption>
          </figure>
        </section>

        {/* Who it's for, set like a drawing's title block. */}
        <section className={styles.wrap} aria-label="Drawn for">
          <div className={styles.titleBlock}>
            <span className={styles.titleBlockLabel}>Drawn for</span>
            <ul>{DRAWN_FOR.map((d) => <li key={d}>{d}</li>)}</ul>
          </div>
        </section>

        <Feature
          sheet="Sketch"
          title={<>Pencil, liner, marker.<br /><em>Like on paper.</em></>}
          body="Draw the way you would on a roll of trace: a grainy pencil, a fine liner, a felt marker and a highlighter, in any color from the palette or the wheel. Hold Shift for a straight line, and the eraser takes back what you don't want."
          points={["Pencil, liner, marker, highlighter and eraser", "Color wheel and eyedropper", "Smart guides snap items into line"]}
          shot={{ src: "/landing/clips/draw.webp", clip: "/landing/clips/draw", alt: "Sketching a house with the pencil, a tree with the marker and a ground line with the fine liner, then adding a sticky note with an arrow to the door", caption: "Pens · 1:1" }}
        />

        <Feature
          flip
          sheet="Overlay"
          title={<>Lay one plan<br /><em>over another.</em></>}
          body="Select two plans and Tracing paper stacks them at the same real scale, each in its own color on see-through paper. Slide the opacity, nudge the top sheet into place, or add a sheet of yellow trace to sketch the next move."
          points={["Overlay at real scale", "A color and opacity per layer", "Side by side in one click"]}
          shot={{ src: "/landing/clips/trace.webp", clip: "/landing/clips/trace", alt: "Two floor plan options overlaid in red and blue with Tracing paper, faded, then sketched over on a sheet of yellow trace", caption: "Ground floor · 1:100" }}
          more={{ href: "/extensions#tracing-paper", label: "Tracing paper" }}
        />

        <Feature
          sheet="Program"
          title={<>From brief<br /><em>to program.</em></>}
          body="Paste the room program and every room becomes a bubble sized to its area at the board's scale. Link them as must be next to, nice to be near or keep apart, then send the program and its adjacencies to Keystone to lay out the massing."
          points={["Bubbles sized to real area", "Three kinds of adjacency", "Send to Keystone"]}
          shot={{ src: "/landing/clips/bubbles.webp", clip: "/landing/clips/bubbles", alt: "A room program typed into the Bubble diagram panel becomes bubbles sized by area, then linked as must be next to, nice to be near and keep apart", caption: "Brief" }}
          more={{ href: "/extensions#bubble-diagram", label: "Bubble diagram" }}
        />

        <Feature
          flip
          sheet="Review"
          title={<>Pin it up.<br /><em>Talk it through.</em></>}
          body="Put the sheets up as a crit wall, stamp each one Approved, Revise or Question with a note, and keep a decision log of every verdict. Then present the wall frame by frame, with everyone following along."
          points={["Stamps with notes", "A decision log that keeps every verdict", "Present to everyone"]}
          shot={{ src: "/landing/clips/crit.webp", clip: "/landing/clips/crit", alt: "Three plan options pinned up as a crit wall and stamped Revise, Question and Approved, filling the decision log", caption: "Crit" }}
          more={{ href: "/extensions#crit-wall", label: "Crit wall" }}
        />


        {/* Collaboration */}
        <section className={styles.section}>
          <div className={styles.wrap}>
            <div className={styles.sectionHead}>
              <p className={styles.eyebrow}>Together</p>
              <h2 className={styles.h2}>The whole studio <em>on one sheet.</em></h2>
              <p className={styles.body}>
                Partners, juniors, consultants and the client can all be on the board at once. See who is where, follow
                their view, and keep the conversation pinned to the drawing it is about.
              </p>
            </div>
            <div className={styles.split}>
              <Shot src="/landing/clips/together.webp" clip="/landing/clips/together" alt="A colleague's named cursor adds a sticky note live while a comment is pinned to another note" caption="Crit notes · live" tilt="right" />
              <ul className={styles.miniGrid}>
                <Mini title="Live cursors" text="Names on every pointer, and highlights of what others have selected." />
                <Mini title="Comments" text="Pinned to the canvas, with replies and resolve." />
                <Mini title="Follow and present" text="Follow a colleague, or bring everyone to your view." />
                <Mini title="Voting and timer" text="Run a vote, hide results until the end, keep time." />
                <Mini title="Private mode" text="Notes stay face down until the facilitator reveals them." />
                <Mini title="Version history" text="A snapshot every ten minutes, and named versions." />
              </ul>
            </div>
          </div>
        </section>

        {/* Use cases */}
        <section className={styles.section} id="use-cases">
          <div className={styles.wrap}>
            <div className={styles.sectionHead}>
              <p className={styles.eyebrow}>Use cases</p>
              <h2 className={styles.h2}>One board, <em>every stage.</em></h2>
            </div>
            <UseCases />
          </div>
        </section>

        {/* Works with */}
        <section className={styles.section}>
          <div className={styles.wrap}>
            <div className={styles.sectionHead}>
              <p className={styles.eyebrow}>Connections</p>
              <h2 className={styles.h2}>Works with <em>what you have.</em></h2>
            </div>
            <ul className={styles.cards}>
              <Card icon={<FileUp size={20} />} title="PDF plans at scale" text="Import a PDF and every page becomes a locked sheet. Enter its drawing scale and measure straight away." />
              <Card icon={<Layers size={20} />} title="Bring your Miro boards" text="Import a whole Miro board with notes, shapes, frames, pictures and connectors where they were." />
              <Card icon={<Box size={20} />} title="Keystone in 3D" text="Live Keystone models on the board to turn and zoom, and sheets sent from Keystone in a frame of their own." />
              <Card icon={<FileDown size={20} />} title="Print at paper size" text="Export frames as PDF pages at their original paper size and scale, or the board as PNG." />
            </ul>
          </div>
        </section>

        {/* Closing call to action */}
        <section className={styles.wrap}>
          <div className={styles.closing}>
            <p className={styles.eyebrow}>Next</p>
            <h2 className={styles.h2}>Pin up <em>your first sheet.</em></h2>
            <p className={styles.body}>Make a workspace, invite the studio, and trace the idea together.</p>
            <div className={styles.actions}>
              <Link className={styles.cta} href="/signup">Start tracing <span aria-hidden>→</span></Link>
              <Link className={styles.link} href="/login">I have an account</Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

function Feature({ sheet, title, body, points, shot, flip, more }: {
  sheet: string;
  title: React.ReactNode;
  body: string;
  points: string[];
  shot: { src: string; clip?: string; alt: string; caption: string };
  flip?: boolean;
  more?: { href: string; label: string };
}) {
  return (
    <section className={styles.section}>
      <div className={`${styles.wrap} ${styles.feature} ${flip ? styles.flip : ""}`}>
        <div className={styles.featureText}>
          <p className={styles.eyebrow}>{sheet}</p>
          <h2 className={styles.h2}>{title}</h2>
          <p className={styles.body}>{body}</p>
          <ul className={styles.points}>{points.map((p) => <li key={p}>{p}</li>)}</ul>
          {more && (
            <Link className={styles.more} href={more.href}>
              More on {more.label} <ArrowRight size={14} aria-hidden />
            </Link>
          )}
        </div>
        <Shot {...shot} tilt={flip ? "right" : "left"} />
      </div>
    </section>
  );
}

function Mini({ title, text }: { title: string; text: string }) {
  return (
    <li className={styles.mini}>
      <h3>{title}</h3>
      <p>{text}</p>
    </li>
  );
}

function Card({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <li className={styles.card}>
      <span className={styles.cardIcon} aria-hidden>{icon}</span>
      <h3>{title}</h3>
      <p>{text}</p>
    </li>
  );
}
