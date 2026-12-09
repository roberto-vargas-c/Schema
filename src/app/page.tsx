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
import { getT, initI18n, tr } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return shareMeta(
  t("Schematrace — trace the idea"),
  t("A quiet canvas for sketches, schemas and the first stroke of a building."),
);
}

const DRAWN_FOR = () => [tr("Architecture studios"), tr("Interior design"), tr("Landscape"), tr("Urban design"), tr("Design schools"), tr("Client workshops")];

export default async function Home() {
  await initI18n();
  if (await currentUser()) redirect("/w");
  return (
    <div className={`${styles.page} ${sans.variable} ${mono.variable}`}>
      <SiteHeader />

      <main>
        {/* Hero: unchanged from the one-screen page. */}
        <section className={styles.main}>
          <div>
            <p className={styles.eyebrow}>{tr("Concept")}</p>
            <h1 className={styles.title}>{tr("Trace")}<br /><em>{tr("the idea.")}</em></h1>
            <p className={styles.lede}>
              {tr("A quiet canvas for sketches, schemas and the first stroke of a building. Lay one idea over another, together.")}
            </p>
            <div className={styles.actions}>
              <Link className={styles.cta} href="/signup">{tr("Start tracing")}{" "}<span aria-hidden>→</span></Link>
              <Link className={styles.link} href="/features">{tr("See the features")}</Link>
            </div>
          </div>

          <figure className={styles.sheet}>
            <span className={styles.tape} aria-hidden />
            <TraceSketch />
            <figcaption className={styles.sheetMeta}>{tr("Line · n.t.s.")}</figcaption>
          </figure>
        </section>

        {/* Who it's for, set like a drawing's title block. */}
        <section className={styles.wrap} aria-label={tr("Drawn for")}>
          <div className={styles.titleBlock}>
            <span className={styles.titleBlockLabel}>{tr("Drawn for")}</span>
            <ul>{DRAWN_FOR().map((d) => <li key={d}>{d}</li>)}</ul>
          </div>
        </section>

        <Feature
          sheet={tr("Sketch")}
          title={<>{tr("Pencil, liner, marker.")}<br /><em>{tr("Like on paper.")}</em></>}
          body={tr("Draw the way you would on a roll of trace: a grainy pencil, a fine liner, a felt marker and a highlighter, in any color from the palette or the wheel. Hold Shift for a straight line, and the eraser takes back what you don't want.")}
          points={[tr("Pencil, liner, marker, highlighter and eraser"), tr("Color wheel and eyedropper"), tr("Smart guides snap items into line")]}
          shot={{ src: "/landing/clips/draw.webp", clip: "/landing/clips/draw", alt: tr("Sketching a house with the pencil, a tree with the marker and a ground line with the fine liner, then adding a sticky note with an arrow to the door"), caption: tr("Pens · 1:1") }}
        />

        <Feature
          flip
          sheet={tr("Overlay")}
          title={<>{tr("Lay one plan")}<br /><em>{tr("over another.")}</em></>}
          body={tr("Select two plans and Tracing paper stacks them at the same real scale, each in its own color on see-through paper. Slide the opacity, nudge the top sheet into place, or add a sheet of yellow trace to sketch the next move.")}
          points={[tr("Overlay at real scale"), tr("A color and opacity per layer"), tr("Side by side in one click")]}
          shot={{ src: "/landing/clips/trace.webp", clip: "/landing/clips/trace", alt: tr("Two floor plan options overlaid in red and blue with Tracing paper, faded, then sketched over on a sheet of yellow trace"), caption: tr("Ground floor · 1:100") }}
          more={{ href: "/extensions#tracing-paper", label: tr("Tracing paper") }}
        />

        <Feature
          sheet={tr("Program")}
          title={<>{tr("From brief")}<br /><em>{tr("to program.")}</em></>}
          body={tr("Paste the room program and every room becomes a bubble sized to its area at the board's scale. Link them as must be next to, nice to be near or keep apart, then send the program and its adjacencies to Keystone to lay out the massing.")}
          points={[tr("Bubbles sized to real area"), tr("Three kinds of adjacency"), tr("Send to Keystone")]}
          shot={{ src: "/landing/clips/bubbles.webp", clip: "/landing/clips/bubbles", alt: tr("A room program typed into the Bubble diagram panel becomes bubbles sized by area, then linked as must be next to, nice to be near and keep apart"), caption: tr("Brief") }}
          more={{ href: "/extensions#bubble-diagram", label: tr("Bubble diagram") }}
        />

        <Feature
          flip
          sheet={tr("Review")}
          title={<>{tr("Pin it up.")}<br /><em>{tr("Talk it through.")}</em></>}
          body={tr("Put the sheets up as a crit wall, stamp each one Approved, Revise or Question with a note, and keep a decision log of every verdict. Then present the wall frame by frame, with everyone following along.")}
          points={[tr("Stamps with notes"), tr("A decision log that keeps every verdict"), tr("Present to everyone")]}
          shot={{ src: "/landing/clips/crit.webp", clip: "/landing/clips/crit", alt: tr("Three plan options pinned up as a crit wall and stamped Revise, Question and Approved, filling the decision log"), caption: tr("Crit") }}
          more={{ href: "/extensions#crit-wall", label: tr("Crit wall") }}
        />


        {/* Collaboration */}
        <section className={styles.section}>
          <div className={styles.wrap}>
            <div className={styles.sectionHead}>
              <p className={styles.eyebrow}>{tr("Together")}</p>
              <h2 className={styles.h2}>{tr("The whole studio")}{" "}<em>{tr("on one sheet.")}</em></h2>
              <p className={styles.body}>
                {tr("Partners, juniors, consultants and the client can all be on the board at once. See who is where, follow their view, and keep the conversation pinned to the drawing it is about.")}
              </p>
            </div>
            <div className={styles.split}>
              <Shot src="/landing/clips/together.webp" clip="/landing/clips/together" alt={tr("A colleague's named cursor adds a sticky note live while a comment is pinned to another note")} caption={tr("Crit notes · live")} tilt="right" />
              <ul className={styles.miniGrid}>
                <Mini title={tr("Live cursors")} text={tr("Names on every pointer, and highlights of what others have selected.")} />
                <Mini title={tr("Comments")} text={tr("Pinned to the canvas, with replies and resolve.")} />
                <Mini title={tr("Follow and present")} text={tr("Follow a colleague, or bring everyone to your view.")} />
                <Mini title={tr("Voting and timer")} text={tr("Run a vote, hide results until the end, keep time.")} />
                <Mini title={tr("Private mode")} text={tr("Notes stay face down until the facilitator reveals them.")} />
                <Mini title={tr("Version history")} text={tr("A snapshot every ten minutes, and named versions.")} />
              </ul>
            </div>
          </div>
        </section>

        {/* Use cases */}
        <section className={styles.section} id="use-cases">
          <div className={styles.wrap}>
            <div className={styles.sectionHead}>
              <p className={styles.eyebrow}>{tr("Use cases")}</p>
              <h2 className={styles.h2}>{tr("One board,")}{" "}<em>{tr("every stage.")}</em></h2>
            </div>
            <UseCases />
          </div>
        </section>

        {/* Works with */}
        <section className={styles.section}>
          <div className={styles.wrap}>
            <div className={styles.sectionHead}>
              <p className={styles.eyebrow}>{tr("Connections")}</p>
              <h2 className={styles.h2}>{tr("Works with")}{" "}<em>{tr("what you have.")}</em></h2>
            </div>
            <ul className={styles.cards}>
              <Card icon={<FileUp size={20} />} title={tr("PDF plans at scale")} text={tr("Import a PDF and every page becomes a locked sheet. Enter its drawing scale and measure straight away.")} />
              <Card icon={<Layers size={20} />} title={tr("Bring your Miro boards")} text={tr("Import a whole Miro board with notes, shapes, frames, pictures and connectors where they were.")} />
              <Card icon={<Box size={20} />} title={tr("Keystone in 3D")} text={tr("Live Keystone models on the board to turn and zoom, and sheets sent from Keystone in a frame of their own.")} />
              <Card icon={<FileDown size={20} />} title={tr("Print at paper size")} text={tr("Export frames as PDF pages at their original paper size and scale, or the board as PNG.")} />
            </ul>
          </div>
        </section>

        {/* Closing call to action */}
        <section className={styles.wrap}>
          <div className={styles.closing}>
            <p className={styles.eyebrow}>{tr("Next")}</p>
            <h2 className={styles.h2}>{tr("Pin up")}{" "}<em>{tr("your first sheet.")}</em></h2>
            <p className={styles.body}>{tr("Make a workspace, invite the studio, and trace the idea together.")}</p>
            <div className={styles.actions}>
              <Link className={styles.cta} href="/signup">{tr("Start tracing")}{" "}<span aria-hidden>→</span></Link>
              <Link className={styles.link} href="/login">{tr("I have an account")}</Link>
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
              {tr("More on {label}", { label: more.label })}{" "}<ArrowRight size={14} aria-hidden />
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
