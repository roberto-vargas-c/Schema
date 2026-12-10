import { makeElement, newId, textureUrl, type BoardElement, type Material, type RoomProgram } from "./types";
import { Builder, Y, columns, matrix } from "./templateBuilder";
import { STARTUP_BUILD, type StartupTemplateId } from "./startupTemplates";
import { templateDeck } from "./slideLayouts";

// ── Catalog ─────────────────────────────────────────────────────────────────

export type TemplateCategory =
  // use cases
  | "strategize" | "plan" | "research" | "brainstorm" | "prioritize" | "diagram" | "present" | "reflect" | "connect" | "architecture" | "startup"
  // ways of working
  | "agile" | "design-thinking" | "workshops" | "studio"
  // roles
  | "architects" | "product" | "facilitators" | "educators";

export const TEMPLATE_GROUPS: { title: string; items: { id: TemplateCategory; name: string }[] }[] = [
  {
    title: "Use cases",
    items: [
      { id: "strategize", name: "Strategize" }, { id: "plan", name: "Plan" }, { id: "research", name: "Research" },
      { id: "brainstorm", name: "Brainstorm" }, { id: "prioritize", name: "Prioritize" }, { id: "diagram", name: "Diagram" },
      { id: "present", name: "Present" }, { id: "reflect", name: "Reflect" }, { id: "connect", name: "Connect" },
      { id: "architecture", name: "Architecture" }, { id: "startup", name: "Start-up" },
    ],
  },
  {
    title: "Ways of working",
    items: [
      { id: "agile", name: "Agile" }, { id: "design-thinking", name: "Design thinking" },
      { id: "workshops", name: "Workshops" }, { id: "studio", name: "Design studio" },
    ],
  },
  {
    title: "Roles",
    items: [
      { id: "architects", name: "Architects" }, { id: "product", name: "Product teams" },
      { id: "facilitators", name: "Facilitators" }, { id: "educators", name: "Teachers and students" },
    ],
  },
];

export type TemplateId =
  | "blank" | "kanban" | "retro" | "brainstorm" | "flowchart"
  | "kickoff" | "impact-effort" | "assumptions" | "risk" | "mindmap" | "brainstorm-grid" | "dot-voting" | "roadmap" | "timeline"
  | "start-stop" | "swot" | "journey" | "empathy" | "agenda" | "outline" | "checkin"
  | "deck-schema" | "deck-night" | "deck-studio"
  | "arch-brief" | "site-analysis" | "design-review" | "materials" | "precedents" | "charrette" | "stages"
  | StartupTemplateId;

export type TemplateInfo = {
  id: TemplateId;
  name: string;
  description: string;
  /** Background of its card in the gallery. */
  color: string;
  categories: TemplateCategory[];
  /** Shown under "For you", in this order. */
  featured?: number;
  /** Extra words the search matches. */
  keywords?: string;
};

export const TEMPLATES: TemplateInfo[] = [
  { id: "blank", name: "Blank board", description: "Start from an empty canvas.", color: "#e2e8f0", categories: [] },
  { id: "kickoff", name: "Project kickoff", color: "#0f8573", featured: 1, categories: ["strategize", "plan", "workshops", "product", "facilitators", "architects"],
    description: "Goals, scope, team, risks and first milestones on one page, to start a project with everyone agreeing.", keywords: "launch start charter" },
  { id: "impact-effort", name: "Impact and effort matrix", color: "#7c3aed", featured: 4, categories: ["prioritize", "agile", "product"],
    description: "Sort ideas into quick wins, big bets, fill-ins and money pits.", keywords: "2x2 grid quadrant priority" },
  { id: "assumptions", name: "Assumptions map", color: "#2563eb", categories: ["research", "strategize", "design-thinking", "product", "startup"],
    description: "Plot what you believe by how important it is and how much evidence you have, then test the riskiest first.", keywords: "2x2 hypothesis evidence" },
  { id: "risk", name: "Risk matrix", color: "#e11d48", categories: ["plan", "prioritize", "product", "architects"],
    description: "Rate each risk by likelihood and impact on a 3 by 3 grid, with a register of owners and mitigations.", keywords: "probability register" },
  { id: "mindmap", name: "Mind map", color: "#db2777", featured: 5, categories: ["brainstorm", "diagram", "educators"],
    description: "A central topic with four colored branches. Tab adds a branch, Enter a sibling.", keywords: "tree topics" },
  { id: "brainstorm-grid", name: "Brainstorm grid", color: "#ea580c", featured: 3, categories: ["brainstorm", "design-thinking", "workshops"],
    description: "One question, four prompts, a column of notes for each, and a parking lot.", keywords: "how might we ideation" },
  { id: "brainstorm", name: "Idea burst", color: "#f59e0b", categories: ["brainstorm"],
    description: "A big idea in the middle with five branches to build on.", keywords: "brainstorm radial" },
  { id: "dot-voting", name: "Dot voting", color: "#d97706", featured: 6, categories: ["prioritize", "workshops", "facilitators"],
    description: "Options laid out to vote on, with the steps to run it with the board's voting session.", keywords: "vote decide" },
  { id: "roadmap", name: "Now, next, later roadmap", color: "#0891b2", categories: ["plan", "strategize", "agile", "product"],
    description: "Three horizons across three workstreams, without promising dates too early.", keywords: "roadmap horizons" },
  { id: "timeline", name: "Project timeline", color: "#16a34a", featured: 7, categories: ["plan", "architects", "product"],
    description: "Twelve weeks across, workstreams down, bars for each phase and diamonds for milestones.", keywords: "gantt schedule weeks" },
  { id: "kanban", name: "Kanban", color: "#475569", categories: ["plan", "agile", "product"],
    description: "To do, in progress and done columns.", keywords: "board tasks" },
  { id: "retro", name: "Retrospective", color: "#9333ea", categories: ["reflect", "agile", "facilitators"],
    description: "Went well, to improve and action items.", keywords: "retro review" },
  { id: "start-stop", name: "Start, stop, continue", color: "#c026d3", featured: 9, categories: ["reflect", "agile", "facilitators", "educators"],
    description: "What to begin, what to drop and what to keep, with owners for the actions.", keywords: "retro feedback" },
  { id: "flowchart", name: "Flowchart", color: "#334155", categories: ["diagram"],
    description: "Start, steps, a decision and end.", keywords: "process flow" },
  { id: "swot", name: "SWOT analysis", color: "#0d9488", categories: ["strategize", "research", "product", "startup"],
    description: "Strengths, weaknesses, opportunities and threats, then what to do about them.", keywords: "strategy competition" },
  { id: "journey", name: "Customer journey map", color: "#4f46e5", categories: ["research", "design-thinking", "product", "startup"],
    description: "Stages across, and what people do, think and feel, their pain points and your opportunities down.", keywords: "user experience ux" },
  { id: "empathy", name: "Empathy map", color: "#be185d", categories: ["research", "design-thinking", "educators"],
    description: "What a person says, thinks, does and feels, around them in the middle.", keywords: "persona user" },
  { id: "agenda", name: "Meeting agenda and notes", color: "#64748b", categories: ["plan", "present", "facilitators"],
    description: "A timed agenda, notes, decisions and actions with owners and dates.", keywords: "minutes meeting" },
  { id: "outline", name: "Presentation outline", color: "#0284c7", categories: ["present", "educators"],
    description: "Six slides as frames, from title to next steps. Present turns them into a slideshow.", keywords: "slides deck storyboard" },
  { id: "deck-schema", name: "Presentation: Schema", color: "#0f8573", featured: 2.5, categories: ["present", "plan", "architects", "product", "educators"],
    description: "Ten bold slides in Schema's colors: title, agenda, section, key points, two columns, picture and text, comparison, timeline, big statement and closing. Edit them in the Slides panel.", keywords: "slides deck slideshow keynote powerpoint bold brand" },
  { id: "deck-night", name: "Presentation: Night", color: "#13212b", categories: ["present", "product", "startup"],
    description: "The same ten slides on a dark ground with teal and amber, for big screens and dim rooms.", keywords: "slides deck slideshow keynote powerpoint dark bold" },
  { id: "deck-studio", name: "Presentation: Studio", color: "#c2410c", categories: ["present", "architecture", "studio", "architects"],
    description: "Ten slides on warm paper with serif headlines and a terracotta accent, for client and design presentations.", keywords: "slides deck slideshow keynote powerpoint client review bold" },
  { id: "checkin", name: "Team check-in", color: "#f43f5e", featured: 10, categories: ["connect", "workshops", "facilitators", "educators"],
    description: "A weather scale for how everyone arrives, and one question to warm up.", keywords: "icebreaker warm up mood" },
  // Architecture
  { id: "arch-brief", name: "Brief and room program", color: "#0f766e", featured: 2, categories: ["architecture", "studio", "architects", "plan"],
    description: "A sample program as room bubbles sized to their area, ready for the Bubble diagram plug-in and Keystone.", keywords: "brief program bubble diagram adjacency" },
  { id: "site-analysis", name: "Site analysis", color: "#65a30d", featured: 8, categories: ["architecture", "research", "studio", "architects", "educators"],
    description: "A frame for the site map and sun path from the Site analysis plug-in, with climate, access, views and constraints.", keywords: "site context sun map" },
  { id: "design-review", name: "Design review", color: "#b91c1c", categories: ["architecture", "studio", "reflect", "architects", "educators"],
    description: "A crit wall for sheets, a stamp legend, feedback columns and a decision log the Crit wall plug-in keeps.", keywords: "crit pin-up jury review" },
  { id: "materials", name: "Material and finishes board", color: "#a16207", categories: ["architecture", "studio", "architects"],
    description: "Sample swatches coded M01 to M06 and a finishes schedule, ready for the Material board plug-in.", keywords: "finishes swatches palette" },
  { id: "precedents", name: "Precedent study", color: "#57534e", categories: ["architecture", "research", "studio", "architects", "educators"],
    description: "Columns for form, light, material and structure, to clip references into with the Precedents plug-in.", keywords: "references case study" },
  { id: "charrette", name: "Design charrette", color: "#ca8a04", categories: ["architecture", "brainstorm", "workshops", "studio", "architects"],
    description: "A one-day schedule, the brief, three sketch rounds and a pin-up wall to vote on.", keywords: "workshop sketch" },
  { id: "stages", name: "Project stages", color: "#1d4ed8", categories: ["architecture", "plan", "architects"],
    description: "Brief to handover in six stages, with deliverables as task cards and a gate review for each.", keywords: "work stages phases deliverables" },
  // Start-up: laid out top to bottom, so they read on a phone without panning sideways
  { id: "startup-overview", name: "Start-up overview", color: "#0f766e", categories: ["startup", "strategize", "plan"],
    description: "The whole company on one board: a map of product, customers, marketing, sales, money and team, with the key number and next step for each.", keywords: "startup founder business company dashboard hub" },
  { id: "business-journey", name: "Business model journey", color: "#065f46", categories: ["startup", "plan", "strategize", "workshops"],
    description: "Seven steps from idea to launch (idea, first design, prototype, experiment, detailed design, pilot, launch) with the activities and templates for each.", keywords: "startup process roadmap innovation steps phases circular" },
  { id: "purpose-stakeholders", name: "Purpose and stakeholders", color: "#0d9488", categories: ["startup", "strategize", "research"],
    description: "Why the business exists in four questions, a ring map of everyone it touches, and an interest and influence grid.", keywords: "startup purpose why mission stakeholder map ecosystem influence" },
  { id: "business-model", name: "Business Model Canvas", color: "#1e40af", categories: ["startup", "strategize", "product"],
    description: "The nine blocks of a business model, read top to bottom: who it's for, how you reach them, what it takes and how the money works.", keywords: "bmc startup business canvas osterwalder" },
  { id: "lean-canvas", name: "Lean Canvas", color: "#c2410c", categories: ["startup", "strategize", "product"],
    description: "Problem, customers, unique value, solution, channels, metrics, unfair advantage, costs and revenue, as a one-page plan to test.", keywords: "startup business canvas mvp" },
  { id: "value-proposition", name: "Value Proposition Canvas", color: "#be185d", categories: ["startup", "research", "design-thinking", "product"],
    description: "What you offer above, what your customer needs below, and lines showing where they fit.", keywords: "startup customer jobs pains gains fit" },
  { id: "offering-value", name: "Offering and value map", color: "#1d4ed8", categories: ["startup", "strategize", "diagram"],
    description: "The core offer with what comes around it, then rings of value created, missed and still possible for customers, team, partners, society and the environment.", keywords: "startup offering core features value mapping sustainability circular" },
  { id: "experiments", name: "Experiment board", color: "#9d174d", categories: ["startup", "research", "design-thinking", "product"],
    description: "Is it desirable, feasible and viable? A test flow for each, nine cheap ways to test, and a results log.", keywords: "startup test validate assumptions mvp lean interview prototype" },
  { id: "pestel-swot", name: "PESTEL and SWOT strategies", color: "#0f766e", categories: ["startup", "strategize", "research"],
    description: "Six outside pressures, then a SWOT grid where strengths and weaknesses meet opportunities and threats as strategies.", keywords: "startup pestel swot tows strategy environment analysis" },
  { id: "pitch-deck", name: "Pitch deck", color: "#4338ca", categories: ["startup", "present"],
    description: "Ten slides as frames, from the problem to the ask, each with a small diagram to start from. Present turns them into a slideshow.", keywords: "startup investors fundraising slides deck" },
  { id: "go-to-market", name: "Go-to-market plan", color: "#0369a1", categories: ["startup", "plan", "strategize"],
    description: "A flowchart from who you sell to and what you say, through channels and launch, to measuring and trying again.", keywords: "startup gtm launch positioning" },
  { id: "marketing-plan", name: "Marketing plan", color: "#db2777", categories: ["startup", "plan", "brainstorm"],
    description: "A funnel from awareness to referral with tactics and a number for each stage, a channel map and a content calendar.", keywords: "startup funnel channels content campaign growth aarrr" },
  { id: "sales-pipeline", name: "Sales pipeline and leads", color: "#15803d", categories: ["startup", "plan", "agile"],
    description: "Deals as cards moving from lead to won, conversion between stages, and a lead tracker with source, value and next step.", keywords: "startup crm deals leads prospects sells selling" },
  { id: "pricing", name: "Pricing and monetization", color: "#a16207", categories: ["startup", "strategize", "product"],
    description: "A map of ways to make money, a pricing page planner with three tiers, and a feature comparison.", keywords: "startup price tiers plans revenue subscription freemium" },
  { id: "competitors", name: "Competitor map", color: "#7c2d12", categories: ["startup", "research", "strategize"],
    description: "Place competitors on two axes that matter to your customers, find the gap, and compare them in a table.", keywords: "startup competition positioning landscape" },
  { id: "okrs", name: "OKRs", color: "#6d28d9", categories: ["startup", "plan", "strategize", "agile"],
    description: "Three objectives, each branching into three measurable key results and the work that moves them.", keywords: "startup objectives key results goals quarter" },
  { id: "product-roadmap", name: "Product roadmap with milestones", color: "#0e7490", categories: ["startup", "plan", "product"],
    description: "Four quarters down the board, lanes for product, growth and operations, and milestones on a line beside them.", keywords: "startup roadmap quarters milestones release" },
  { id: "launch-checklist", name: "Launch checklist", color: "#b91c1c", categories: ["startup", "plan", "product"],
    description: "Four weeks out to thirty days after, as task cards, with a go or no-go decision before launch day.", keywords: "startup launch release go live checklist" },
  { id: "kpi-dashboard", name: "Start-up KPI dashboard", color: "#334155", categories: ["startup", "reflect", "plan"],
    description: "Tiles for revenue, users, conversion, churn, acquisition cost and runway, a weekly table and notes on what moved them.", keywords: "startup metrics mrr churn cac ltv runway numbers" },
];

export const templateInfo = (id: string) => TEMPLATES.find((t) => t.id === id);

/** Does a template match a search? Every word has to appear in its name, description, keywords or categories. */
export function templateMatches(t: TemplateInfo, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const cats = TEMPLATE_GROUPS.flatMap((g) => g.items).filter((c) => t.categories.includes(c.id)).map((c) => c.name);
  const hay = [t.name, t.description, t.keywords ?? "", ...cats].join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

// ── Templates ───────────────────────────────────────────────────────────────

const BUILD: Record<TemplateId, () => BoardElement[]> = {
  ...STARTUP_BUILD,
  blank: () => [],
  kanban: () => columns(["To do", "In progress", "Done"], [Y.yellow, Y.blue, Y.green]),
  retro: () => columns(["Went well", "To improve", "Action items"], [Y.green, Y.pink, Y.violet]),

  brainstorm: () => {
    const b = new Builder();
    const center = b.box(300, 240, 240, 140, "Big idea", "#0f766e", "#0f766e", 22, "ellipse");
    [0, 72, 144, 216, 288].forEach((deg, i) => {
      const r = (deg * Math.PI) / 180;
      const s = b.note(330 + Math.cos(r) * 380, 220 + Math.sin(r) * 280, `Idea ${i + 1}`, [Y.yellow, Y.pink, Y.blue, Y.green, Y.orange][i]);
      b.line(center, s, { stroke: "#334155" });
    });
    return b.els;
  },

  flowchart: () => {
    const b = new Builder();
    const start = b.box(0, 0, 160, 80, "Start", "#ccfbf1", "#1f2937", 16, "ellipse");
    const step = b.box(0, 160, 160, 90, "Do something", "#ffffff", "#1f2937");
    const decide = b.box(-10, 330, 180, 140, "OK?", "#fef3c7", "#1f2937", 16, "diamond");
    const end = b.box(0, 550, 160, 80, "End", "#ccfbf1", "#1f2937", 16, "ellipse");
    const fix = b.box(300, 355, 160, 90, "Fix it", "#ffffff", "#1f2937");
    [[start, step], [step, decide], [decide, end], [decide, fix], [fix, step]].forEach(([a, c]) => b.line(a, c, { stroke: "#334155" }));
    return b.els;
  },

  kickoff: () => {
    const b = new Builder();
    b.frame(0, 0, 1880, 1160, "Project kickoff", "#f8fafc");
    b.title(60, 50, "Project kickoff");
    b.text(60, 120, 1100, "Fill this in together in the first meeting. Every box should fit on a sticky note.", 18);
    const cols = [
      { t: "Why are we doing this?", fill: "#ccfbf1", n: ["The problem in one sentence", "Who it is for"] },
      { t: "What does success look like?", fill: "#dbeafe", n: ["A result we can measure", "By when"] },
      { t: "In scope", fill: "#dcfce7", n: ["Included", "Included"] },
      { t: "Out of scope", fill: "#fee2e2", n: ["Not this time", "Later"] },
    ];
    cols.forEach((c, i) => {
      const x = 60 + i * 450;
      b.band(x, 190, 420, 70, c.fill, c.t, 19);
      c.n.forEach((n, j) => b.note(x + 30 + j * 190, 290, n, j ? Y.yellow : Y.yellow, 170));
    });
    b.text(60, 520, 600, "Team", 26, "#0f172a");
    b.table(60, 570, 840, [["Name", "Role", "Responsible for", "Best way to reach"], ["", "Lead", "", ""], ["", "", "", ""], ["", "", "", ""], ["", "", "", ""]]);
    b.text(960, 520, 600, "Risks and open questions", 26, "#0f172a");
    b.note(960, 570, "What could stop us?", Y.pink, 170);
    b.note(1150, 570, "What don't we know yet?", Y.pink, 170);
    b.note(1340, 570, "Who else needs a say?", Y.pink, 170);
    b.text(60, 800, 600, "First milestones", 26, "#0f172a");
    b.rule(60, 950, 1820, 950, "#94a3b8", false, 4);
    ["Kickoff", "First review", "Midpoint", "Delivery"].forEach((m, i) => {
      const x = 120 + i * 520;
      b.box(x, 925, 50, 50, "", "#0f8573", "#0f8573", 14, "diamond");
      b.text(x - 60, 990, 200, `${m}\nDate`, 16, "#334155", "center");
    });
    b.card(1600, 820, "Send the kickoff summary", "todo", "#0f8573", 230);
    return b.els;
  },

  "impact-effort": () => {
    const b = new Builder();
    b.frame(0, 0, 1460, 1300, "Impact and effort", "#ffffff");
    b.title(60, 40, "Impact and effort");
    b.text(60, 110, 1000, "Put each idea where it belongs. Start with the quick wins.", 18);
    matrix(b, 340, 220, 1000, { x: ["Low effort", "High effort"], y: ["Low impact", "High impact"] }, [
      { title: "Quick wins", hint: "High impact, little effort: do these first", fill: "#dcfce7" },
      { title: "Big bets", hint: "High impact, lots of effort: plan them", fill: "#dbeafe" },
      { title: "Fill-ins", hint: "Low impact, little effort: when there's time", fill: "#fef9c3" },
      { title: "Money pits", hint: "Low impact, lots of effort: drop them", fill: "#fee2e2" },
    ], [["Idea"], ["Idea"], [], []]);
    b.text(60, 280, 220, "Ideas to place", 18, "#0f172a");
    [Y.yellow, Y.yellow, Y.yellow].forEach((f, i) => b.note(60, 330 + i * 180, "New idea", f, 160));
    return b.els;
  },

  assumptions: () => {
    const b = new Builder();
    b.frame(0, 0, 1460, 1300, "Assumptions map", "#ffffff");
    b.title(60, 40, "Assumptions map");
    b.text(60, 110, 1100, "Write one belief per note. The top right holds the assumptions to test first.", 18);
    matrix(b, 340, 220, 1000, { x: ["Have evidence", "No evidence"], y: ["Less important", "Important"] }, [
      { title: "Plan around", hint: "Important and known", fill: "#e0e7ff" },
      { title: "Test first", hint: "Important, but we're guessing", fill: "#fce7f3" },
      { title: "Keep an eye on", hint: "Known, matters less", fill: "#f1f5f9" },
      { title: "Test later", hint: "Unknown, matters less", fill: "#fef3c7" },
    ], [[], ["We believe…"], [], []]);
    b.text(60, 280, 220, "Assumptions", 18, "#0f172a");
    ["People will…", "It costs less than…", "We can build…"].forEach((t, i) => b.note(60, 330 + i * 180, t, Y.violet, 160));
    return b.els;
  },

  risk: () => {
    const b = new Builder();
    b.frame(0, 0, 2120, 1240, "Risk matrix", "#ffffff");
    b.title(60, 40, "Risk matrix");
    b.text(60, 110, 1100, "Place each risk by how likely it is and how bad it would be. Anything red gets an owner today.", 18);
    const heat = [["#fde68a", "#fca5a5", "#f87171"], ["#bbf7d0", "#fde68a", "#fca5a5"], ["#86efac", "#bbf7d0", "#fde68a"]];
    const s = 300, x0 = 280, y0 = 220;
    heat.forEach((row, r) => row.forEach((f, c) => b.band(x0 + c * (s + 8), y0 + r * (s + 8), s, s, f)));
    ["Low", "Medium", "High"].forEach((t, i) => {
      b.text(x0 + i * (s + 8), y0 + 3 * (s + 8) + 10, s, t, 18, "#334155", "center");
      b.text(x0 - 150, y0 + (2 - i) * (s + 8) + s / 2 - 14, 130, t, 18, "#334155", "right");
    });
    b.text(x0, y0 + 3 * (s + 8) + 44, 3 * s, "Impact →", 20, "#0f172a", "center");
    b.text(60, y0 + 1.5 * s, 120, "Likelihood ↑", 20, "#0f172a");
    b.note(x0 + 2 * (s + 8) + 70, y0 + 70, "Key supplier delays", "#ffffff", 150);
    b.note(x0 + 70, y0 + 2 * (s + 8) + 70, "Small scope change", "#ffffff", 150);
    b.text(1300, 200, 600, "Risk register", 26, "#0f172a");
    b.table(1300, 250, 760, [["Risk", "Likelihood", "Impact", "Owner", "Mitigation"], ["Key supplier delays", "High", "High", "", ""], ["Small scope change", "Low", "Low", "", ""], ["", "", "", "", ""], ["", "", "", "", ""], ["", "", "", "", ""]]);
    return b.els;
  },

  mindmap: () => {
    const b = new Builder();
    const root = b.topic(700, 400, "Central topic", 0, null, "#0f8573");
    const branches = [
      { t: "Goals", c: "#2563eb", kids: ["Short term", "Long term"], side: -1, y: 170 },
      { t: "People", c: "#7c3aed", kids: ["Who uses it", "Who decides"], side: -1, y: 560 },
      { t: "Ideas", c: "#db2777", kids: ["Quick ones", "Wild ones"], side: 1, y: 170 },
      { t: "Questions", c: "#ea580c", kids: ["What we know", "What we don't"], side: 1, y: 560 },
    ];
    for (const br of branches) {
      const bx = br.side < 0 ? 380 : 1040;
      const node = b.topic(bx, br.y, br.t, 1, root, br.c);
      b.line(root, node, { stroke: br.c, arrowEnd: false, style: "curved" });
      br.kids.forEach((k, i) => {
        const kid = b.topic(br.side < 0 ? 80 : 1340, br.y - 50 + i * 100, k, 2, root, br.c);
        b.line(node, kid, { stroke: br.c, arrowEnd: false, style: "curved" });
      });
    }
    return b.els;
  },

  "brainstorm-grid": () => {
    const b = new Builder();
    b.frame(0, 0, 2000, 1260, "Brainstorm grid", "#fffbeb");
    b.band(60, 60, 1880, 120, "#ea580c", "How might we …?", 34);
    const prompts = [
      { t: "Make it simpler", c: Y.yellow }, { t: "Make it faster", c: Y.blue },
      { t: "Make it fun", c: Y.pink }, { t: "Do the opposite", c: Y.green },
    ];
    prompts.forEach((p, i) => {
      const x = 60 + i * 400;
      b.band(x, 220, 370, 64, "#ffffff", p.t, 20);
      for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) b.note(x + 10 + c * 180, 310 + r * 180, r + c === 0 ? "Idea" : "", p.c, 165);
    });
    b.frame(1680, 220, 260, 900, "Parking lot", "#f1f5f9");
    b.text(1700, 240, 220, "Good thoughts for another day", 15);
    b.note(1710, 310, "", Y.gray, 200);
    b.text(60, 720, 1500, "Ten minutes of silent writing, one idea per note. Then read them out and group the similar ones.", 18);
    return b.els;
  },

  "dot-voting": () => {
    const b = new Builder();
    b.frame(0, 0, 1640, 1080, "Dot voting", "#ffffff");
    b.title(60, 40, "Dot voting");
    b.text(60, 110, 1000, "1. Add the options as notes.\n2. Start a vote from the facilitation menu and give everyone 3 votes.\n3. Click a note to vote on it. End the vote to see the ranking.", 18);
    b.band(1120, 60, 460, 200, "#fef3c7", "Question\nWhich should we do first?", 22);
    const opts = ["Option A", "Option B", "Option C", "Option D", "Option E", "Option F", "Option G", "Option H"];
    opts.forEach((o, i) => b.note(60 + (i % 4) * 300, 330 + Math.floor(i / 4) * 300, o, [Y.yellow, Y.orange, Y.pink, Y.blue][i % 4], 240));
    b.text(1280, 330, 300, "Results", 24, "#0f172a");
    b.table(1280, 380, 300, [["Rank", "Option", "Votes"], ["1", "", ""], ["2", "", ""], ["3", "", ""]]);
    return b.els;
  },

  roadmap: () => {
    const b = new Builder();
    b.frame(0, 0, 1900, 1060, "Roadmap", "#ffffff");
    b.title(60, 40, "Now, next, later");
    const hz = [{ t: "Now", s: "This month, committed", c: "#0891b2" }, { t: "Next", s: "Next quarter, likely", c: "#38bdf8" }, { t: "Later", s: "Ideas, not promises", c: "#bae6fd" }];
    hz.forEach((h, i) => {
      b.band(340 + i * 520, 140, 500, 80, h.c, h.t, 26);
      b.text(340 + i * 520, 230, 500, h.s, 15, "#475569", "center");
    });
    const lanes = ["Product", "Design", "Operations"];
    lanes.forEach((l, r) => {
      const y = 290 + r * 250;
      b.band(60, y, 260, 230, "#f1f5f9", l, 20);
      hz.forEach((_, i) => b.card(370 + i * 520, y + 20 + (i % 2) * 60, i === 0 ? "Committed work" : i === 1 ? "Planned work" : "Idea to explore", i === 0 ? "doing" : "todo", "#0891b2", 300));
    });
    return b.els;
  },

  timeline: () => {
    const b = new Builder();
    const x0 = 320, wk = 120, rows = ["Research", "Design", "Build", "Review", "Launch"];
    b.frame(0, 0, x0 + 12 * wk + 80, 260 + rows.length * 120 + 80, "Project timeline", "#ffffff");
    b.title(60, 40, "Project timeline");
    for (let i = 0; i < 12; i++) {
      b.band(x0 + i * wk, 140, wk - 4, 50, i % 2 ? "#f1f5f9" : "#e2e8f0", `W${i + 1}`, 15);
    }
    const bars = [[0, 3, "#86efac"], [2, 4, "#93c5fd"], [5, 4, "#c4b5fd"], [8, 2, "#fda4af"], [10, 2, "#fcd34d"]] as const;
    rows.forEach((r, i) => {
      const y = 220 + i * 120;
      b.band(60, y, 240, 100, "#f8fafc", r, 18);
      const [s, len, c] = bars[i];
      b.band(x0 + s * wk, y + 25, len * wk - 4, 50, c, r === "Build" ? "Sprint 1 · Sprint 2" : r, 15);
    });
    [[3, "Brief signed off"], [7, "Design freeze"], [12, "Launch"]].forEach(([w, t]) => {
      const x = x0 + (w as number) * wk - 22;
      b.box(x, 200 + rows.length * 120 + 10, 44, 44, "", "#16a34a", "#16a34a", 14, "diamond");
      b.text(x - 80, 200 + rows.length * 120 + 60, 200, t as string, 14, "#334155", "center");
    });
    return b.els;
  },

  "start-stop": () => {
    const b = new Builder();
    b.frame(0, 0, 1640, 1000, "Start, stop, continue", "#ffffff");
    b.title(60, 40, "Start, stop, continue");
    const cols = [
      { t: "Start", h: "What should we begin doing?", c: "#bbf7d0", n: Y.green },
      { t: "Stop", h: "What isn't working?", c: "#fecaca", n: Y.pink },
      { t: "Continue", h: "What should we keep?", c: "#bfdbfe", n: Y.blue },
    ];
    cols.forEach((c, i) => {
      const x = 60 + i * 400;
      b.band(x, 140, 370, 90, c.c, c.t, 28);
      b.text(x, 240, 370, c.h, 16, "#475569", "center");
      b.note(x + 10, 300, "", c.n, 170);
      b.note(x + 190, 300, "", c.n, 170);
    });
    b.text(1280, 140, 300, "Actions", 28, "#0f172a");
    b.card(1280, 200, "Action, owner and date", "todo", "#c026d3", 300);
    b.card(1280, 320, "Action, owner and date", "todo", "#c026d3", 300);
    return b.els;
  },

  swot: () => {
    const b = new Builder();
    b.frame(0, 0, 1480, 1260, "SWOT", "#ffffff");
    b.title(60, 40, "SWOT analysis");
    const q = [
      { t: "Strengths", h: "What we do well", c: "#ccfbf1", x: 60, y: 140 },
      { t: "Weaknesses", h: "Where we fall short", c: "#ffe4e6", x: 760, y: 140 },
      { t: "Opportunities", h: "What we could take advantage of", c: "#dbeafe", x: 60, y: 660 },
      { t: "Threats", h: "What could hurt us", c: "#fef3c7", x: 760, y: 660 },
    ];
    q.forEach((s) => {
      b.band(s.x, s.y, 660, 480, s.c);
      b.text(s.x + 30, s.y + 24, 600, s.t, 30, "#0f172a");
      b.text(s.x + 30, s.y + 74, 600, s.h, 16);
      b.note(s.x + 30, s.y + 130, "", "#ffffff", 160);
      b.note(s.x + 210, s.y + 130, "", "#ffffff", 160);
    });
    return b.els;
  },

  journey: () => {
    const b = new Builder();
    const stages = ["Discover", "Consider", "Decide", "Use", "Return"];
    const rows = [
      { t: "Doing", c: Y.blue }, { t: "Thinking", c: Y.violet }, { t: "Feeling", c: Y.yellow },
      { t: "Pain points", c: Y.pink }, { t: "Opportunities", c: Y.green },
    ];
    const x0 = 300, cw = 320, rh = 200;
    b.frame(0, 0, x0 + stages.length * cw + 60, 260 + rows.length * rh + 40, "Customer journey", "#ffffff");
    b.title(60, 40, "Customer journey map");
    b.text(60, 110, 900, "Persona: who is this journey for, and what are they trying to do?", 18);
    stages.forEach((s, i) => b.band(x0 + i * cw, 170, cw - 10, 64, "#4f46e5", s, 20));
    rows.forEach((r, j) => {
      const y = 260 + j * rh;
      b.band(60, y, 220, rh - 12, "#eef2ff", r.t, 18);
      stages.forEach((_, i) => { if ((i + j) % 2 === 0 && r.t !== "Feeling") b.note(x0 + i * cw + 70, y + 10, "", r.c, 165); });
    });
    // a feeling curve across the stages
    const feel = 260 + 2 * rh;
    const dots = stages.map((_, i) => b.box(x0 + i * cw + cw / 2 - 23, feel + [20, 120, 60, 140, 20][i], 36, 36, "", "#4f46e5", "#4f46e5", 12, "ellipse"));
    dots.slice(1).forEach((d, i) => b.line(dots[i], d, { stroke: "#4f46e5", arrowEnd: false, style: "curved", weight: 3 }));
    return b.els;
  },

  empathy: () => {
    const b = new Builder();
    b.frame(0, 0, 1400, 1300, "Empathy map", "#ffffff");
    b.title(60, 40, "Empathy map");
    const quads = [
      { t: "Says", h: "Quotes and words they use", c: "#fce7f3", x: 60, y: 140 },
      { t: "Thinks", h: "What's on their mind, but unsaid", c: "#ede9fe", x: 720, y: 140 },
      { t: "Does", h: "Actions and habits", c: "#dbeafe", x: 60, y: 720 },
      { t: "Feels", h: "Worries and hopes", c: "#fef3c7", x: 720, y: 720 },
    ];
    quads.forEach((q, i) => {
      b.band(q.x, q.y, 620, 540, q.c);
      b.text(q.x + 30, q.y + (i < 2 ? 24 : 420), 560, q.t, 30, "#0f172a", i % 2 ? "right" : "left");
      b.text(q.x + 30, q.y + (i < 2 ? 72 : 468), 560, q.h, 16, "#475569", i % 2 ? "right" : "left");
      b.note(q.x + (i % 2 ? 400 : 40), q.y + (i < 2 ? 130 : 60), "", "#ffffff", 160);
    });
    const person = b.box(560, 560, 280, 280, "Name\nand role", "#be185d", "#be185d", 22, "ellipse");
    person.stroke = "#ffffff";
    b.text(60, 1270 - 10, 1000, "Needs: what do they need to get done?   Gains: what would make them happy?", 16);
    return b.els;
  },

  agenda: () => {
    const b = new Builder();
    b.frame(0, 0, 1720, 1060, "Meeting", "#ffffff");
    b.title(60, 40, "Meeting title");
    b.text(60, 110, 1000, "Date · Attendees · Facilitator · Note taker", 18);
    b.text(60, 180, 600, "Agenda", 26, "#0f172a");
    b.table(60, 230, 760, [["Time", "Topic", "Who", "Outcome"], ["5 min", "Welcome and goals", "", "Agree the goal"], ["20 min", "Topic 1", "", ""], ["20 min", "Topic 2", "", ""], ["10 min", "Decisions and actions", "", "Owners and dates"]]);
    b.text(900, 180, 600, "Notes", 26, "#0f172a");
    b.add(makeElement("doc", 900, 230, { title: "Meeting notes", text: "Write the discussion here.", width: 340, height: 400 }));
    b.text(60, 470, 600, "Decisions", 26, "#0f172a");
    b.note(60, 520, "We decided…", Y.green, 170);
    b.note(250, 520, "We decided…", Y.green, 170);
    b.text(1300, 180, 400, "Actions", 26, "#0f172a");
    b.card(1300, 230, "Action", "todo", "#64748b", 360);
    b.card(1300, 350, "Action", "todo", "#64748b", 360);
    b.card(1300, 470, "Action", "todo", "#64748b", 360);
    return b.els;
  },

  "deck-schema": () => templateDeck("schema"),
  "deck-night": () => templateDeck("night"),
  "deck-studio": () => templateDeck("studio"),

  outline: () => {
    const b = new Builder();
    const slides = [
      { t: "1 · Title", h: "Talk title", s: "Your name · date" },
      { t: "2 · The problem", h: "Why this matters", s: "One idea per slide" },
      { t: "3 · What we found", h: "Three key points", s: "• Point one\n• Point two\n• Point three" },
      { t: "4 · Our proposal", h: "What we recommend", s: "Show, don't tell: add a picture" },
      { t: "5 · Plan", h: "How we'll get there", s: "Milestones and owners" },
      { t: "6 · Next steps", h: "What we need from you", s: "Questions?" },
    ];
    slides.forEach((sl, i) => {
      const x = (i % 3) * 1060, y = Math.floor(i / 3) * 680;
      b.frame(x, y, 960, 540, sl.t, "#ffffff").slide = { n: i + 1 };
      b.band(x, y, 24, 540, "#0284c7");
      b.text(x + 80, y + 160, 800, sl.h, 48, "#0f172a");
      b.text(x + 80, y + 260, 800, sl.s, 24);
    });
    return b.els;
  },

  checkin: () => {
    const b = new Builder();
    b.frame(0, 0, 1680, 900, "Check-in", "#fff1f2");
    b.title(60, 40, "How are you arriving today?");
    b.text(60, 110, 1000, "Put a dot or your name under the weather that fits you best. No need to explain.", 18);
    const weather = [["☀️", "Sunny"], ["🌤️", "Mostly bright"], ["☁️", "Cloudy"], ["🌧️", "Rainy"], ["⛈️", "Stormy"]];
    weather.forEach(([e, t], i) => {
      const x = 60 + i * 320;
      b.add(makeElement("sticker", x + 70, 190, { width: 150, height: 150, emoji: e, fill: "transparent", stroke: "transparent" } as Partial<BoardElement>));
      b.text(x, 350, 290, t, 20, "#0f172a", "center");
      b.band(x, 400, 290, 200, "#ffffff");
    });
    b.band(60, 650, 1560, 180, "#f43f5e", "Warm-up: what's one thing you're looking forward to this week?", 24);
    return b.els;
  },

  // ── Architecture ──
  "arch-brief": () => {
    const b = new Builder();
    b.frame(0, 0, 2160, 1400, "Brief and program", "#ffffff");
    b.title(60, 40, "Brief and room program");
    b.text(60, 110, 1300, "A sample small library. Rename the bubbles, or paste your own program into Plug-ins → Bubble diagram. Bubbles are sized to their area.", 18);
    b.text(60, 190, 600, "Project", 24, "#0f172a");
    b.table(60, 240, 560, [["Item", "Notes"], ["Client", ""], ["Site", ""], ["Budget", ""], ["Gross area", "≈ 640 m²"], ["Completion", ""]]);
    b.text(60, 520, 600, "Aims", 24, "#0f172a");
    b.note(60, 570, "Welcoming from the street", Y.green, 170);
    b.note(250, 570, "Daylight in every room", Y.green, 170);
    b.note(440, 570, "Low running costs", Y.green, 170);
    const groups: { g: string; c: string; rooms: RoomProgram[] }[] = [
      { g: "Public", c: "#fde68a", rooms: [{ name: "Entrance hall", area: 40 }, { name: "Reading room", area: 180 }, { name: "Children's library", area: 90 }, { name: "Café", area: 60 }] },
      { g: "Staff", c: "#bfdbfe", rooms: [{ name: "Office", area: 30 }, { name: "Workroom", area: 25 }] },
      { g: "Support", c: "#e5e7eb", rooms: [{ name: "WC", area: 6, count: 3 }, { name: "Plant", area: 20 }] },
    ];
    const pxPerM = 25; // half the plug-in's default scale, so the program fits the frame
    const byName = new Map<string, BoardElement>();
    const positions: Record<string, [number, number]> = {
      "Entrance hall": [1180, 560], "Reading room": [1420, 260], "Children's library": [1700, 560], "Café": [880, 300],
      "Office": [1180, 940], "Workroom": [1450, 1000], "WC": [880, 900], "Plant": [1980, 1150],
    };
    for (const g of groups) for (const r of g.rooms) {
      const d = 2 * Math.sqrt((r.area * (r.count ?? 1)) / Math.PI) * pxPerM;
      const [px, py] = positions[r.name];
      const room = { ...r, group: g.g };
      const label = `${r.name}\n${r.count && r.count > 1 ? `${r.count} × ${r.area} m²` : `${r.area} m²`}`;
      const el = b.add(makeElement("ellipse", px - d / 2, py - d / 2, {
        width: d, height: d, fill: g.c, stroke: "#475569", text: label, fontSize: Math.max(13, Math.min(24, d / 9)), meta: { room },
      }));
      byName.set(r.name, el);
    }
    const link = (a: string, c: string, w: 3 | 1 | -1) => b.line(byName.get(a)!, byName.get(c)!, {
      arrowEnd: false, stroke: w === 3 ? "#0f172a" : w === 1 ? "#64748b" : "#dc2626", pattern: w === 3 ? "solid" : w === 1 ? "dashed" : "dotted",
      weight: w === 3 ? 3 : 2, meta: { adjacency: w },
    });
    link("Entrance hall", "Reading room", 3);
    link("Entrance hall", "Children's library", 3);
    link("Entrance hall", "Café", 1);
    link("Entrance hall", "Office", 1);
    link("Office", "Workroom", 3);
    link("Children's library", "Plant", -1);
    b.text(60, 820, 600, "Links", 24, "#0f172a");
    b.text(60, 870, 600, "━━  must be next to\n╍╍  nice to be near\n┈┈  keep apart", 18, "#334155");
    b.text(60, 1010, 600, "Groups", 24, "#0f172a");
    groups.forEach((g, i) => b.band(60 + i * 190, 1060, 170, 60, g.c, g.g, 16));
    return b.els;
  },

  "site-analysis": () => {
    const b = new Builder();
    b.frame(0, 0, 2200, 1320, "Site analysis", "#ffffff");
    b.title(60, 40, "Site analysis");
    b.text(60, 110, 1200, "Select the empty map frame and use Plug-ins → Site analysis to drop in a scaled map and the sun path for your address.", 18);
    b.frame(60, 200, 1000, 1000, "Site map", "#f1f5f9");
    b.text(160, 640, 800, "Site map and sun path go here", 26, "#94a3b8", "center");
    const topics = [
      { t: "Climate and sun", c: Y.yellow, h: "Orientation, shade, prevailing wind" },
      { t: "Access and movement", c: Y.blue, h: "Streets, paths, parking, deliveries" },
      { t: "Views and character", c: Y.green, h: "What to frame, what to screen" },
      { t: "Constraints", c: Y.pink, h: "Levels, trees, rights of light, planning" },
      { t: "Opportunities", c: Y.violet, h: "What only this site can offer" },
      { t: "Neighbors", c: Y.orange, h: "Heights, uses, noise" },
    ];
    topics.forEach((t, i) => {
      const x = 1140 + (i % 2) * 510, y = 200 + Math.floor(i / 2) * 340;
      b.band(x, y, 480, 310, "#f8fafc");
      b.text(x + 20, y + 16, 440, t.t, 22, "#0f172a");
      b.text(x + 20, y + 52, 440, t.h, 14);
      b.note(x + 20, y + 110, "", t.c, 170);
    });
    return b.els;
  },

  "design-review": () => {
    const b = new Builder();
    b.frame(0, 0, 2240, 1460, "Design review", "#ffffff");
    b.title(60, 40, "Design review");
    b.text(60, 110, 1400, "Pin the sheets up on the wall (or select them and use Plug-ins → Crit wall). Stamp each one and the decision log fills itself in.", 18);
    b.frame(60, 200, 1460, 640, "Crit wall", "#f5f5f4");
    for (let i = 0; i < 4; i++) {
      b.box(100 + i * 350, 260, 320, 226, `Sheet ${i + 1}\nA3 landscape`, "#ffffff", "#a8a29e", 16);
      b.box(100 + i * 350, 540, 320, 226, `Sheet ${i + 5}`, "#ffffff", "#a8a29e", 16);
    }
    b.text(1580, 200, 600, "Stamps", 24, "#0f172a");
    [["Approved", "#16a34a"], ["Revise", "#ea580c"], ["Question", "#2563eb"]].forEach(([t, c], i) => b.band(1580, 250 + i * 80, 300, 60, c, t, 18));
    b.text(1580, 520, 600, "Feedback", 24, "#0f172a");
    b.note(1580, 570, "I like…", Y.green, 170);
    b.note(1770, 570, "I wonder…", Y.blue, 170);
    b.note(1960, 570, "What if…", Y.yellow, 170);
    b.text(60, 900, 600, "Decision log", 24, "#0f172a");
    b.table(60, 950, 1460, [["Date", "Sheet", "Verdict", "Note", "Who"], ["", "", "", "", ""], ["", "", "", "", ""], ["", "", "", "", ""]], { meta: { table: "decisions" } });
    return b.els;
  },

  materials: () => {
    const b = new Builder();
    const mats: Material[] = [
      { code: "M01", name: "Oak flooring", finish: "Oiled, natural", color: "#b58e5c", texture: "oak" },
      { code: "M02", name: "Lime plaster", finish: "Smooth, white", color: "#eae5da", texture: "lime-plaster" },
      { code: "M03", name: "Facing brick", finish: "Red, flush joint", color: "#935441", texture: "brick" },
      { code: "M04", name: "Terrazzo", finish: "Honed", color: "#d9d2c7", texture: "terrazzo" },
      { code: "M05", name: "Brushed steel", finish: "Satin", color: "#aeb0b3", texture: "brushed-steel" },
      { code: "M06", name: "Cork", finish: "Natural", color: "#a1774d", texture: "cork" },
    ];
    b.frame(0, 0, 2000, 1260, "Material board", "#fafaf9");
    b.title(60, 40, "Material and finishes board");
    b.text(60, 110, 1300, "Swap the swatches for photos of real samples with Plug-ins → Material board, tag them on your plans, and refresh the schedule.", 18);
    const S = 240;
    mats.forEach((m, i) => {
      const x = 60 + (i % 3) * 300, y = 200 + Math.floor(i / 3) * 400;
      const groupId = newId();
      b.add(Object.assign(makeElement("image", x, y, { width: S, height: S, fill: "transparent", stroke: "transparent", groupId, meta: { material: m } }),
        { src: textureUrl(m.texture!) }));
      b.add(makeElement("text", x, y + S + 12, { width: S, height: 60, fontSize: 15, groupId, text: `${m.code} · ${m.name}\n${m.finish}`, stroke: "#1f2937", align: "left" }));
    });
    b.text(1020, 200, 600, "Finishes schedule", 24, "#0f172a");
    b.table(1020, 250, 900, [["Code", "Material", "Finish", "Supplier", "Cost", "Tags"], ...mats.map((m) => [m.code, m.name, m.finish ?? "", "", "", "0"])], { meta: { table: "finishes" } });
    b.text(1020, 560, 600, "Mood", 24, "#0f172a");
    b.note(1020, 610, "Warm, tactile, quiet", Y.orange, 170);
    b.note(1210, 610, "Natural light on rough surfaces", Y.yellow, 170);
    return b.els;
  },

  precedents: () => {
    const b = new Builder();
    b.frame(0, 0, 1900, 1240, "Precedent study", "#ffffff");
    b.title(60, 40, "Precedent study");
    b.text(60, 110, 1300, "Clip references with Plug-ins → Precedents, tag them with a theme, then use Arrange by tag. Write what to take from each.", 18);
    const themes = [["Form", "#e7e5e4"], ["Light", "#fef9c3"], ["Material", "#ffedd5"], ["Structure", "#e0f2fe"]];
    themes.forEach(([t, c], i) => {
      const x = 60 + i * 450;
      b.band(x, 190, 420, 70, c, t, 22);
      b.box(x, 290, 420, 300, "Reference picture", "#f5f5f4", "#d6d3d1", 15);
      b.text(x, 600, 420, "Project · Architect · Year", 14);
      b.note(x, 660, "What we take from it", Y.yellow, 170);
    });
    b.text(60, 900, 600, "Lessons for our project", 24, "#0f172a");
    b.band(60, 950, 1780, 220, "#f8fafc");
    return b.els;
  },

  charrette: () => {
    const b = new Builder();
    b.frame(0, 0, 2240, 1300, "Charrette", "#fefce8");
    b.title(60, 40, "Design charrette");
    b.text(60, 110, 1200, "One day, three rounds of quick sketches, a pin-up and a vote. Use the timer to keep each round short.", 18);
    b.text(60, 190, 600, "Schedule", 24, "#0f172a");
    b.table(60, 240, 560, [["Time", "Session"], ["9:00", "Brief and site walk"], ["10:00", "Round 1: big moves"], ["11:30", "Pin-up and feedback"], ["13:30", "Round 2: develop"], ["15:00", "Round 3: details"], ["16:30", "Final pin-up and vote"]]);
    b.text(60, 520, 600, "The brief", 24, "#0f172a");
    b.note(60, 570, "The question we're answering", Y.yellow, 170);
    b.note(250, 570, "What we must keep", Y.yellow, 170);
    b.note(440, 570, "What we can't do", Y.pink, 170);
    ["Round 1 · Big moves", "Round 2 · Develop", "Round 3 · Details"].forEach((t, i) => {
      const x = 700 + i * 500;
      b.frame(x, 200, 460, 560, t, "#ffffff");
      b.text(x + 20, 220, 420, "Sketches and photos of paper", 15);
      b.note(x + 20, 560, "Idea", Y.yellow, 170);
    });
    b.frame(700, 820, 1460, 400, "Pin-up wall", "#ffffff");
    b.text(740, 850, 1200, "Bring the strongest sketch from each team here, then vote.", 16);
    return b.els;
  },

  stages: () => {
    const b = new Builder();
    const stages = [
      { t: "Brief", c: "#dbeafe", d: ["Client brief", "Site survey"] },
      { t: "Concept", c: "#e0e7ff", d: ["Massing options", "Sketch plans"] },
      { t: "Developed design", c: "#ede9fe", d: ["Planning drawings", "Cost plan"] },
      { t: "Technical design", c: "#fae8ff", d: ["Construction drawings", "Specification"] },
      { t: "Construction", c: "#fce7f3", d: ["Site visits", "Change log"] },
      { t: "Handover", c: "#dcfce7", d: ["As-built drawings", "Snag list"] },
    ];
    b.frame(0, 0, 60 + stages.length * 340 + 40, 1000, "Project stages", "#ffffff");
    b.title(60, 40, "Project stages");
    stages.forEach((s, i) => {
      const x = 60 + i * 340;
      b.band(x, 140, 320, 90, s.c, `${i + 1} · ${s.t}`, 20);
      s.d.forEach((d, j) => b.card(x + 10, 260 + j * 130, d, i === 0 ? (j ? "doing" : "done") : "todo", "#1d4ed8", 300));
      b.box(x + 10, 560, 300, 90, "Gate review\nSign-off and date", "#fef3c7", "#d97706", 15, "rect");
    });
    b.rule(60, 720, 60 + stages.length * 340 - 20, 720, "#1d4ed8", true, 4);
    b.text(60, 760, 1600, "Fees, team and key dates for each stage go under the line.", 16);
    return b.els;
  },
};

/** Fresh elements (new ids) for a built-in template. */
export function templateElements(id: TemplateId): BoardElement[] {
  return (BUILD[id] ?? BUILD.blank)();
}
