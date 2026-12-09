import type { Metadata } from "next";
import Link from "next/link";
import {
  AlignCenterHorizontal, ArrowRight, BrickWall, Box, ClipboardPaste, Cloud, Eraser, Eye, EyeOff, FileDown, FileText, FileUp,
  Folder, Frame, Highlighter, History, KeyRound, LayoutTemplate, Lightbulb, Link as LinkIcon, Magnet, MessageSquare, Moon,
  MousePointer2, Network, Pencil, Pipette, Presentation, Ruler, Scale, ScrollText, Shapes, Smartphone, SmilePlus,
  Spline, Star, StickyNote, Table, Timer, Users, Vote, Workflow, ZoomOut,
} from "lucide-react";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { Shot } from "@/components/landing/Shot";
import { FeatureList, type FeatureItem } from "@/components/landing/FeatureList";
import { sans, mono } from "@/components/landing/fonts";
import styles from "@/components/landing/landing.module.css";
import { shareMeta } from "@/lib/shareMeta";
import { getT, initI18n, tr } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return shareMeta(
  t("Features · Schematrace"),
  t("Pens and trace, plans at scale, live collaboration, AI assist, Miro import and more: everything on a Schematrace board."),
);
}

const I = 18; // icon size

type Group = {
  id: string;
  label: string;
  title: React.ReactNode;
  body: string;
  items: FeatureItem[];
  shot?: { src: string; clip?: string; alt: string; caption: string };
};

const GROUPS = (): Group[] => [
  {
    id: "draw",
    label: tr("Draw"),
    title: <>{tr("Draw and")}{" "}<em>{tr("sketch.")}</em></>,
    body: tr("An endless canvas with the tools of a drawing desk, plus the notes, shapes and connectors of a whiteboard."),
    shot: { src: "/landing/clips/draw.webp", clip: "/landing/clips/draw", alt: tr("Sketching a house with the pencil, a tree with the marker and a ground line with the fine liner, then adding a sticky note with an arrow to the door"), caption: tr("Pens · 1:1") },
    items: [
      { icon: <Pencil size={I} />, title: tr("Pencil, liner and marker"), text: tr("Three pen tips with real texture, in several thicknesses. Hold Shift for a straight line.") },
      { icon: <Highlighter size={I} />, title: tr("Highlighter"), text: tr("See-through strokes to pick out what matters on a plan.") },
      { icon: <Eraser size={I} />, title: tr("Eraser"), text: tr("Rub out strokes without reaching for undo.") },
      { icon: <Pipette size={I} />, title: tr("Color wheel and eyedropper"), text: tr("Any color, or pick one from the board or anywhere on screen.") },
      { icon: <StickyNote size={I} />, title: tr("Notes, shapes and text"), text: tr("Sticky notes, diagram shapes, frames, tables, task cards and documents.") },
      { icon: <Spline size={I} />, title: tr("Connectors"), text: tr("Straight, curved or angled arrows that follow the shapes they join.") },
      { icon: <Magnet size={I} />, title: tr("Smart guides"), text: tr("Dragged items snap to the edges and centers of their neighbours.") },
      { icon: <AlignCenterHorizontal size={I} />, title: tr("Align and distribute"), text: tr("Line several items up on any edge or center, and space them evenly.") },
      { icon: <ZoomOut size={I} />, title: tr("Zoom to 1%"), text: tr("Fit the whole site on screen, then pinch back in to the detail.") },
    ],
  },
  {
    id: "plans",
    label: tr("Plans"),
    title: <>{tr("Plans")}{" "}<em>{tr("at scale.")}</em></>,
    body: tr("Bring the drawings in, tell the board their scale, and measure, draw walls and redline on top."),
    shot: { src: "/landing/clips/plans.webp", clip: "/landing/clips/plans", alt: tr("On a scaled floor plan, the living room's area is measured, furniture and a toilet are placed at real size, and a bedroom is measured across"), caption: tr("Flat · 1:100") },
    items: [
      { icon: <FileUp size={I} />, title: tr("Import PDF plans"), text: tr("Every page becomes a locked sheet, rendered right in the browser.") },
      { icon: <Scale size={I} />, title: tr("Set the scale"), text: tr("Enter 1:100 for a PDF, or draw over a dimension you know.") },
      { icon: <Ruler size={I} />, title: tr("Measure"), text: tr("Lengths and areas with perimeter, in m, cm, mm or ft-in.") },
      { icon: <BrickWall size={I} />, title: tr("Walls"), text: tr("Click each corner to draw walls at plan scale; close a room on the first corner.") },
      { icon: <Cloud size={I} />, title: tr("Redlining"), text: tr("Revision clouds, red pen, highlighter and red text.") },
      { icon: <Shapes size={I} />, title: tr("Plan symbols"), text: tr("76 symbols at real size: doors, windows, stairs, ramps, lifts, fixtures, appliances, furniture, planting and drawing marks.") },
    ],
  },
  {
    id: "together",
    label: tr("Together"),
    title: <>{tr("Work")}{" "}<em>{tr("together.")}</em></>,
    body: tr("Everyone on the same board at once, with the tools to run a workshop or a crit."),
    shot: { src: "/landing/clips/together.webp", clip: "/landing/clips/together", alt: tr("A colleague's named cursor adds a sticky note live while a comment is pinned to another note"), caption: tr("Crit notes · live") },
    items: [
      { icon: <MousePointer2 size={I} />, title: tr("Live cursors"), text: tr("Real-time editing, with names on cursors and who is selecting what.") },
      { icon: <MessageSquare size={I} />, title: tr("Comments"), text: tr("Pinned to the canvas, with replies and resolve.") },
      { icon: <Eye size={I} />, title: tr("Follow"), text: tr("Click an avatar to follow a colleague's view, or bring everyone to yours.") },
      { icon: <Presentation size={I} />, title: tr("Present"), text: tr("Frames become slides in reading order, and the room follows along.") },
      { icon: <Vote size={I} />, title: tr("Voting"), text: tr("Votes per person, hidden results until the end, a ranked list.") },
      { icon: <EyeOff size={I} />, title: tr("Private mode"), text: tr("New notes stay face down until the facilitator reveals them.") },
      { icon: <Timer size={I} />, title: tr("Shared timer"), text: tr("Pause, add a minute, and an alarm.") },
      { icon: <SmilePlus size={I} />, title: tr("Reactions and stickers"), text: tr("Emoji that float up on every screen, and sticker packs for feedback.") },
      { icon: <History size={I} />, title: tr("Version history"), text: tr("A snapshot every ten minutes, named versions, and restore with undo.") },
    ],
  },
  {
    id: "ai",
    label: tr("AI assist"),
    title: <>AI <em>{tr("assist.")}</em></>,
    body: tr("Ask for help with the busy work. Results land next to your notes, and Undo takes them away."),
    shot: { src: "/landing/ai-assist.webp", alt: tr("Sticky notes grouped into themed frames by AI assist"), caption: tr("Workshop · themes") },
    items: [
      { icon: <Frame size={I} />, title: tr("Group by theme"), text: tr("Selected sticky notes sorted into a frame per theme.") },
      { icon: <FileText size={I} />, title: tr("Summarize"), text: tr("Key points and next steps from the selection.") },
      { icon: <Lightbulb size={I} />, title: tr("Idea notes"), text: tr("New ideas on a topic, without repeating what's already there.") },
      { icon: <Workflow size={I} />, title: tr("Flowcharts and mind maps"), text: tr("Describe a process and get the diagram, decisions and all.") },
    ],
  },
  {
    id: "import",
    label: tr("Import and export"),
    title: <>{tr("Bring it in,")}{" "}<em>{tr("send it out.")}</em></>,
    body: tr("Move over from Miro, pull in what you already have, and print at the size it was drawn."),
    shot: { src: "/landing/miro-import.webp", alt: tr("A Miro board imported with its notes, frame, picture and connectors in place"), caption: tr("From Miro") },
    items: [
      { icon: <Network size={I} />, title: tr("Import Miro boards"), text: tr("Notes, shapes, frames, cards, pictures, tables and connectors where they were.") },
      { icon: <ClipboardPaste size={I} />, title: tr("Paste from anywhere"), text: tr("Text, pictures, PDFs and videos, including what you copy in Miro.") },
      { icon: <Table size={I} />, title: tr("CSV import"), text: tr("A spreadsheet becomes sticky notes, task cards or a table.") },
      { icon: <Box size={I} />, title: tr("Keystone 3D"), text: tr("Live 3D models on the board, and sheets sent over from Keystone.") },
      { icon: <LinkIcon size={I} />, title: tr("Embeds"), text: tr("YouTube, Vimeo, Loom and Figma open right on the board.") },
      { icon: <FileDown size={I} />, title: tr("PNG and PDF export"), text: tr("Frames as PDF pages at their original paper size and scale.") },
    ],
  },
  {
    id: "workspace",
    label: tr("Workspace"),
    title: <>{tr("Your studio's")}{" "}<em>{tr("workspace.")}</em></>,
    body: tr("Workspaces, teams and folders to keep projects apart, with the controls an office needs."),
    shot: { src: "/landing/clips/templates.webp", clip: "/landing/clips/templates", alt: tr("The template gallery open on Architecture, and the Brief and room program template added to the board"), caption: tr("Templates") },
    items: [
      { icon: <Users size={I} />, title: tr("Workspaces and teams"), text: tr("Owner, admin, member and viewer roles, and teams with leads.") },
      { icon: <Folder size={I} />, title: tr("Folders"), text: tr("Group a workspace's boards by project.") },
      { icon: <Star size={I} />, title: tr("Starred boards"), text: tr("Keep the boards you open every day at the top.") },
      { icon: <LayoutTemplate size={I} />, title: tr("Templates"), text: tr("Kanban, retrospective, brainstorm and flowchart, or save your own.") },
      { icon: <LinkIcon size={I} />, title: tr("Share links"), text: tr("Anyone with the link can view or edit, if you want them to.") },
      { icon: <Moon size={I} />, title: tr("Dark mode"), text: tr("Easier on the eyes for late nights before a deadline.") },
      { icon: <Smartphone size={I} />, title: tr("Install as an app"), text: tr("On phones and tablets, from the sidebar.") },
      { icon: <KeyRound size={I} />, title: tr("Single sign-on"), text: tr("Google, or your company's OpenID Connect provider.") },
      { icon: <ScrollText size={I} />, title: tr("Audit log"), text: tr("Sign-ins, invites, role changes and sharing, with CSV export.") },
    ],
  },
];

export default async function FeaturesPage() {
  await initI18n();
  return (
    <div className={`${styles.page} ${sans.variable} ${mono.variable}`}>
      <SiteHeader active="features" />

      <main className={styles.wrap}>
        <section className={styles.pageHero}>
          <p className={styles.eyebrow}>{tr("Features")}</p>
          <h1 className={styles.title}>{tr("Every tool")}<br /><em>{tr("on the sheet.")}</em></h1>
          <p className={styles.lede}>
            {tr("Pens and trace, plans at scale, a room full of collaborators and a little help from AI. Here is everything on a Schematrace board.")}
          </p>
          <nav className={styles.jump} aria-label={tr("Feature groups")}>
            {GROUPS().map((g) => <a key={g.id} href={`#${g.id}`}>{g.label}</a>)}
            <Link href="/extensions">{tr("Extensions")}</Link>
          </nav>
        </section>

        {GROUPS().map((g, i) => (
          <section key={g.id} id={g.id} className={styles.group} aria-labelledby={`${g.id}-title`}>
            <div className={styles.groupHead}>
              <div>
                <p className={styles.eyebrow}>{g.label}</p>
                <h2 id={`${g.id}-title`} className={styles.h2}>{g.title}</h2>
                <p className={styles.body}>{g.body}</p>
              </div>
              {g.shot && <Shot {...g.shot} tilt={i % 2 ? "right" : "left"} />}
            </div>
            <FeatureList items={g.items} />
          </section>
        ))}

        <section className={styles.group} aria-labelledby="ext-title">
          <div className={styles.groupHead}>
            <div>
              <p className={styles.eyebrow}>{tr("Extensions")}</p>
              <h2 id="ext-title" className={styles.h2}>{tr("Made for")}{" "}<em>{tr("architects.")}</em></h2>
              <p className={styles.body}>
                {tr("Extensions for the studio: tracing paper, site analysis, bubble diagrams, room schedules, material boards, the crit wall, precedents and AI renders, plus Keystone for the 3D model.")}
              </p>
              <Link className={styles.more} href="/extensions">{tr("See the extensions")}{" "}<ArrowRight size={14} aria-hidden /></Link>
            </div>
            <Shot src="/landing/clips/trace.webp" clip="/landing/clips/trace" alt={tr("Two floor plan options overlaid in red and blue with Tracing paper, faded, then sketched over on a sheet of yellow trace")} caption={tr("Overlay · 1:100")} tilt="right" />
          </div>
        </section>

        <div className={styles.closing}>
          <p className={styles.eyebrow}>{tr("Next")}</p>
          <h2 className={styles.h2}>{tr("Try it")}{" "}<em>{tr("on a real project.")}</em></h2>
          <p className={styles.body}>{tr("Make a workspace, import a plan, and invite the studio.")}</p>
          <div className={styles.actions}>
            <Link className={styles.cta} href="/signup">{tr("Start tracing")}{" "}<span aria-hidden>→</span></Link>
            <Link className={styles.link} href="/login">{tr("I have an account")}</Link>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
