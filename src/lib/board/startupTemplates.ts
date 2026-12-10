import { type BoardElement, type CardStatus } from "./types";
import { Builder, Y, matrix } from "./templateBuilder";

/**
 * Templates for start-ups: the business canvases, a pitch deck, go-to-market, marketing, sales, pricing, competitors, OKRs,
 * roadmap, launch and numbers, plus an overview that ties them together.
 *
 * They're laid out top to bottom in a column about 1,400 wide (rather than one long row), so on a phone they read by scrolling
 * down, and they lean on diagrams (flows, funnels, maps, clusters of notes) more than on tables.
 */
export type StartupTemplateId =
  | "startup-overview" | "business-model" | "lean-canvas" | "value-proposition" | "pitch-deck" | "go-to-market" | "marketing-plan"
  | "sales-pipeline" | "pricing" | "competitors" | "okrs" | "product-roadmap" | "launch-checklist" | "kpi-dashboard"
  | "business-journey" | "purpose-stakeholders" | "offering-value" | "experiments" | "pestel-swot";

/** Board width, left margin and content width shared by the column layouts. */
const W = 1400, L = 60, CW = W - 2 * L;
const INK = "#0f172a", MUTED = "#64748b";

/** The outer frame, title and one line of intro; returns the frame (its height is set by `finish`) and where content starts. */
function start(b: Builder, title: string, intro: string, fill = "#ffffff", width = W) {
  const frame = b.frame(0, 0, width, 0, title, fill);
  b.title(L, 40, title);
  b.text(L, 110, width - 2 * L, intro, 18);
  return { frame, y: 190 };
}
const finish = (b: Builder, frame: BoardElement, y: number) => { frame.height = Math.round(y + 40); return b.els; };

/** A small heading for a part of the board. */
const heading = (b: Builder, y: number, text: string, x = L) => b.text(x, y, CW, text, 26, INK);

/** A tinted block with a title, a hint and a few notes along its bottom (canvases). */
function block(b: Builder, x: number, y: number, w: number, h: number, c: { t: string; h: string; fill: string; notes: string[] }, noteFill = "#ffffff") {
  b.band(x, y, w, h, c.fill);
  b.text(x + 24, y + 18, w - 48, c.t, 22, INK);
  b.text(x + 24, y + 52, w - 48, c.h, 14);
  c.notes.forEach((n, i) => b.note(x + 24 + i * 165, y + h - 174, n, noteFill, 150));
}

/** Rows of canvas blocks, each row with a numbered label; returns the y under the last row. */
function canvasRows(b: Builder, y: number, rows: { label: string; cells: { t: string; h: string; fill: string; notes: string[] }[] }[]) {
  const H = 320, gap = 20;
  rows.forEach((r, i) => {
    b.text(L, y, CW, `${i + 1} · ${r.label}`, 18, MUTED);
    y += 36;
    const w = (CW - gap * (r.cells.length - 1)) / r.cells.length;
    r.cells.forEach((c, j) => block(b, L + j * (w + gap), y, w, H, c));
    y += H + 44;
  });
  return y;
}

/**
 * A mind map that fits the column: the root in the middle, up to three branches a side with their children outside them.
 * Returns the y under it.
 */
function columnMap(b: Builder, y: number, rootText: string, rootColor: string, branches: { t: string; c: string; kids: string[] }[]) {
  const rowH = 150, perSide = Math.ceil(branches.length / 2);
  const height = perSide * rowH;
  const root = b.topic(W / 2 - 110, y + height / 2 - 30, rootText, 0, null, rootColor);
  root.fill = rootColor; root.stroke = rootColor;
  branches.forEach((br, i) => {
    const left = i < perSide, row = left ? i : i - perSide;
    const by = y + row * rowH + rowH / 2 - 22;
    const node = b.topic(left ? 330 : W - 330 - 180, by, br.t, 1, root, br.c);
    b.line(root, node, { stroke: br.c, arrowEnd: false, style: "curved" });
    br.kids.forEach((k, j) => {
      const ky = by + (br.kids.length === 1 ? 0 : (j - (br.kids.length - 1) / 2) * 56);
      const kid = b.topic(left ? L : W - L - 180, ky, k, 2, root, br.c);
      b.line(node, kid, { stroke: br.c, arrowEnd: false, style: "curved" });
    });
  });
  return y + height + 20;
}

/** A row of task cards, wrapped into as many columns as fit; returns the y under them. */
function cardGrid(b: Builder, x: number, y: number, w: number, items: [string, CardStatus][], stroke: string, cols = 2) {
  const gap = 20, cw = (w - gap * (cols - 1)) / cols;
  items.forEach(([t, s], i) => b.card(x + (i % cols) * (cw + gap), y + Math.floor(i / cols) * 124, t, s, stroke, cw));
  return y + Math.ceil(items.length / cols) * 124;
}

// ── Templates ───────────────────────────────────────────────────────────────

export const STARTUP_BUILD: Record<StartupTemplateId, () => BoardElement[]> = {
  "startup-overview": () => {
    const b = new Builder();
    const { frame } = start(b, "Start-up overview", "The whole company on one board. Keep one key number and the next step for each area up to date every week.", "#f8fafc");
    let y = 190;
    b.band(L, y, CW, 100, "#0f766e", "Vision: the change we want to make, in one sentence", 24);
    y += 150;
    y = columnMap(b, y, "Our start-up", "#0f766e", [
      { t: "Product", c: "#2563eb", kids: ["What it does", "What's next"] },
      { t: "Customers", c: "#be185d", kids: ["Who buys", "Why they buy"] },
      { t: "Marketing", c: "#db2777", kids: ["Channels", "Message"] },
      { t: "Sales", c: "#15803d", kids: ["Pipeline", "Leads"] },
      { t: "Money", c: "#a16207", kids: ["Revenue", "Runway"] },
      { t: "Team", c: "#7c3aed", kids: ["Who we have", "Who we need"] },
    ]);
    y += 40;
    const areas = [
      { t: "Product", k: "Weekly active users", n: "Ship the next release", more: "Product roadmap · Launch checklist", c: "#dbeafe" },
      { t: "Customers", k: "Customers interviewed", n: "Five interviews this week", more: "Value Proposition Canvas · Customer journey map", c: "#fce7f3" },
      { t: "Marketing", k: "Sign-ups this month", n: "Try one new channel", more: "Marketing plan · Go-to-market plan", c: "#fdf2f8" },
      { t: "Sales", k: "Pipeline value", n: "Follow up on open proposals", more: "Sales pipeline and leads · Competitor map", c: "#dcfce7" },
      { t: "Money", k: "Runway in months", n: "Update the forecast", more: "Start-up KPI dashboard · Pricing and monetization", c: "#fef3c7" },
      { t: "Team", k: "People and open roles", n: "Agree this quarter's OKRs", more: "OKRs · Business model journey", c: "#ede9fe" },
    ];
    const aw = (CW - 20) / 2, ah = 360;
    areas.forEach((a, i) => {
      const x = L + (i % 2) * (aw + 20), ay = y + Math.floor(i / 2) * (ah + 20);
      b.band(x, ay, aw, ah, a.c);
      b.text(x + 24, ay + 18, aw - 48, a.t, 26, INK);
      b.text(x + 24, ay + 66, 300, a.k, 14, MUTED);
      b.text(x + 24, ay + 88, 300, "—", 44, INK);
      b.card(x + 24, ay + 170, `Next: ${a.n}`, "todo", "#0f766e", 360);
      b.note(x + aw - 174, ay + 130, "Biggest risk", Y.pink, 150);
      b.text(x + 24, ay + 300, aw - 48, `Go deeper: ${a.more}`, 14, MUTED);
    });
    y += 3 * (ah + 20);
    return finish(b, frame, y);
  },

  "business-model": () => {
    const b = new Builder();
    const { frame, y } = start(b, "Business Model Canvas", "Read it top to bottom. Write one idea per note and keep it short enough to change.");
    const end = canvasRows(b, y, [
      { label: "Who it's for and what they get", cells: [
        { t: "Customer segments", h: "Who are we creating value for? Who matters most?", fill: "#dbeafe", notes: ["Most important customer", ""] },
        { t: "Value propositions", h: "What problem do we solve? What do we offer each segment?", fill: "#fef3c7", notes: ["The job we do for them", ""] },
      ] },
      { label: "How we reach them", cells: [
        { t: "Channels", h: "How do they hear about us, buy and get it?", fill: "#e0f2fe", notes: ["Channel", ""] },
        { t: "Customer relationships", h: "Self-serve, personal help, community?", fill: "#fce7f3", notes: ["How we keep them", ""] },
      ] },
      { label: "What it takes", cells: [
        { t: "Key activities", h: "What we must do well", fill: "#ede9fe", notes: ["Activity", ""] },
        { t: "Key resources", h: "People, tech, money, data", fill: "#f3e8ff", notes: ["Resource", ""] },
        { t: "Key partners", h: "Who helps, and what they do", fill: "#e0e7ff", notes: ["Partner", ""] },
      ] },
      { label: "How the money works", cells: [
        { t: "Cost structure", h: "The biggest costs. Which grow with customers?", fill: "#fee2e2", notes: ["Cost", ""] },
        { t: "Revenue streams", h: "What they pay for, how, and how much", fill: "#dcfce7", notes: ["Revenue", ""] },
      ] },
    ]);
    b.card(L, end, "Test the riskiest block with five customers", "todo", "#1e40af", 420);
    return finish(b, frame, end + 104);
  },

  "lean-canvas": () => {
    const b = new Builder();
    const { frame, y } = start(b, "Lean Canvas", "A plan to test, not to frame. Fill the problem and customers first, then everything else.");
    const end = canvasRows(b, y, [
      { label: "The problem", cells: [
        { t: "Problem", h: "Top three problems, and how people solve them today", fill: "#ffedd5", notes: ["Problem 1", "Today they…"] },
        { t: "Customer segments", h: "Who has it? Who are the early adopters?", fill: "#dbeafe", notes: ["Early adopter", ""] },
      ] },
      { label: "Your answer", cells: [
        { t: "Unique value proposition", h: "One clear message: why you're different and worth attention", fill: "#fef3c7", notes: ["X for Y", ""] },
        { t: "Solution", h: "The smallest thing that solves the top problems", fill: "#dcfce7", notes: ["Feature", ""] },
      ] },
      { label: "Getting there", cells: [
        { t: "Channels", h: "The path to customers", fill: "#e0f2fe", notes: ["Channel", ""] },
        { t: "Key metrics", h: "The few numbers that show it's working", fill: "#ede9fe", notes: ["Metric", ""] },
        { t: "Unfair advantage", h: "What can't easily be copied or bought", fill: "#fce7f3", notes: ["Advantage", ""] },
      ] },
      { label: "The money", cells: [
        { t: "Cost structure", h: "Costs to reach customers, build and run it", fill: "#fee2e2", notes: ["Cost", ""] },
        { t: "Revenue streams", h: "Price, revenue model, break-even", fill: "#dcfce7", notes: ["Price", ""] },
      ] },
    ]);
    b.band(L, end, CW, 150, "#fff7ed");
    b.text(L + 24, end + 18, 600, "Riskiest assumption", 22, INK);
    b.note(L + 24, end + 52 - 10, "We believe…", Y.orange, 90);
    b.card(L + 700, end + 24, "How we'll test it this week", "todo", "#c2410c", 540);
    return finish(b, frame, end + 150);
  },

  "value-proposition": () => {
    const b = new Builder();
    const { frame } = start(b, "Value Proposition Canvas", "Describe the customer below first, then what you offer above. Each line asks: does this fit?");
    // Value map: what we offer
    b.text(L, 190, CW, "Value map: what we offer", 26, INK);
    const cols = [
      { t: "Products and services", h: "What we offer", fill: "#e0e7ff", note: Y.blue },
      { t: "Gain creators", h: "How we add what they hope for", fill: "#dcfce7", note: Y.green },
      { t: "Pain relievers", h: "How we remove what bothers them", fill: "#ffe4e6", note: Y.pink },
    ];
    const cw = (CW - 40) / 3, top = 240, colH = 440;
    const offerDots = cols.map((c, i) => {
      const x = L + i * (cw + 20);
      b.band(x, top, cw, colH, c.fill);
      b.text(x + 24, top + 18, cw - 48, c.t, 22, INK);
      b.text(x + 24, top + 52, cw - 48, c.h, 14);
      b.note(x + 24, top + 100, "", c.note, 150);
      b.note(x + 190, top + 100, "", c.note, 150);
      return b.box(x + cw / 2 - 14, top + colH - 44, 28, 28, "", "#be185d", "#be185d", 12, "ellipse");
    });
    // Customer profile: what they need
    const py = 820;
    b.box(L, py, CW, 640, "", "#fdf2f8", "#be185d", 16, "ellipse");
    const needs = [
      { t: "Customer jobs", h: "What they're trying\nto get done", note: Y.blue },
      { t: "Gains", h: "Outcomes they want", note: Y.green },
      { t: "Pains", h: "Risks and annoyances", note: Y.pink },
    ];
    needs.forEach((n, i) => {
      const cx = L + i * (cw + 20) + cw / 2;
      const dot = b.box(cx - 14, py + 110, 28, 28, "", "#be185d", "#be185d", 12, "ellipse");
      b.text(cx - 150, py + 150, 300, n.t, 22, INK, "center");
      b.text(cx - 150, py + 186, 300, n.h, 14, MUTED, "center");
      b.note(cx - 75, py + 250, "", n.note, 150);
      b.line(offerDots[i], dot, { stroke: "#be185d", pattern: "dashed", weight: 3 });
    });
    b.text(L + 340, py + 470, CW - 680, "Customer profile: what they need", 26, INK, "center");
    b.text(L, py + 680, CW, "Fit: every pain reliever answers a real pain, and every gain creator a gain they care about. Cross out what doesn't connect.", 16);
    return finish(b, frame, py + 720);
  },

  "pitch-deck": () => {
    const b = new Builder();
    const slides: { t: string; h: string; s: string; draw: (x: number, y: number) => void }[] = [
      { t: "Title", h: "Company name", s: "What we do, for whom, in one line", draw: (x, y) => {
        b.box(x + 560, y - 20, 200, 200, "Logo", "#e0e7ff", "#4338ca", 18, "ellipse");
        b.text(x, y + 200, 600, "Your name · date · contact", 18);
      } },
      { t: "Problem", h: "The problem", s: "Who has it, and how much it hurts", draw: (x, y) => {
        ["Pain 1", "Pain 2", "Pain 3"].forEach((p, i) => b.note(x + i * 200, y, p, Y.pink, 170));
      } },
      { t: "Solution", h: "Our solution", s: "How it works, in one picture", draw: (x, y) => {
        const a = b.box(x, y + 50, 200, 100, "Before", "#f1f5f9", "#94a3b8");
        const p = b.box(x + 290, y + 40, 220, 120, "Our product", "#4338ca", "#4338ca", 18);
        const c = b.box(x + 600, y + 50, 200, 100, "After", "#dcfce7", "#16a34a");
        b.line(a, p, { stroke: "#4338ca" }); b.line(p, c, { stroke: "#4338ca" });
      } },
      { t: "Market", h: "Market size", s: "Total, reachable and what we can win", draw: (x, y) => {
        b.box(x + 100, y - 20, 300, 260, "", "#e0e7ff", "#a5b4fc", 15, "ellipse");
        b.box(x + 160, y + 60, 180, 160, "", "#c7d2fe", "#818cf8", 15, "ellipse");
        b.box(x + 205, y + 130, 90, 80, "SOM", "#4338ca", "#4338ca", 14, "ellipse");
        b.text(x + 440, y, 400, "TAM · everyone with the problem\nSAM · who we can reach\nSOM · who we'll win in 3 years", 18);
      } },
      { t: "Product", h: "Product", s: "Screenshots or a short demo", draw: (x, y) => {
        b.box(x, y - 10, 520, 260, "Screenshot", "#f8fafc", "#cbd5e1", 18);
        b.text(x + 560, y, 260, "• Key feature\n• Key feature\n• Key feature", 18);
      } },
      { t: "Business model", h: "How we make money", s: "Who pays, how much and how often", draw: (x, y) => {
        const parts = [["Price", "#fef3c7"], ["×", ""], ["Customers", "#dbeafe"], ["=", ""], ["Revenue", "#dcfce7"]];
        let px = x;
        parts.forEach(([t, c]) => {
          if (c) { b.box(px, y + 60, 200, 100, t, c, c, 20); px += 220; } else { b.text(px, y + 85, 60, t, 32, INK, "center"); px += 70; }
        });
      } },
      { t: "Traction", h: "Traction", s: "Growth so far, and what drives it", draw: (x, y) => {
        [60, 90, 130, 180, 250].forEach((h, i) => b.band(x + i * 110, y + 250 - h, 80, h, i === 4 ? "#4338ca" : "#c7d2fe"));
        b.rule(x - 10, y + 254, x + 560, y + 254, "#94a3b8");
        b.text(x + 600, y + 40, 240, "Users, revenue\nor pilots, month\nby month", 18);
      } },
      { t: "Competition", h: "Competition", s: "Where we sit, and why we win", draw: (x, y) => {
        b.rule(x + 80, y + 130, x + 520, y + 130, "#94a3b8", true, 2);
        b.rule(x + 300, y + 250, x + 300, y, "#94a3b8", true, 2);
        b.note(x + 110, y + 150, "Rival A", "#ffffff", 90);
        b.note(x + 120, y + 20, "Rival B", "#ffffff", 90);
        b.note(x + 330, y + 160, "Rival C", "#ffffff", 90);
        b.note(x + 400, y + 15, "Us", Y.green, 100);
        b.text(x + 560, y + 40, 300, "Pick two axes your\ncustomers care about", 18);
      } },
      { t: "Team", h: "Team", s: "Why we're the ones to do this", draw: (x, y) => {
        ["Founder", "Co-founder", "Advisor"].forEach((r, i) => {
          b.box(x + i * 260 + 30, y, 150, 150, "Photo", "#e0e7ff", "#a5b4fc", 14, "ellipse");
          b.text(x + i * 260, y + 165, 210, `Name\n${r}`, 16, "#334155", "center");
        });
      } },
      { t: "The ask", h: "The ask", s: "How much, what for, and the milestones it buys", draw: (x, y) => {
        [["Product 50%", 400, "#4338ca"], ["Growth 30%", 240, "#818cf8"], ["Team 20%", 160, "#c7d2fe"]].forEach(([t, w, c], i) => {
          b.band(x + [0, 400, 640][i], y + 60, (w as number) - 6, 90, c as string, t as string, 16);
        });
        b.text(x, y + 180, 800, "Raising €___ for __ months of runway, to reach ___.", 20, INK);
      } },
    ];
    slides.forEach((sl, i) => {
      const x = (i % 2) * 1060, y = Math.floor(i / 2) * 680;
      b.frame(x, y, 960, 540, `${i + 1} · ${sl.t}`, "#ffffff").slide = { n: i + 1 };
      b.band(x, y, 24, 540, "#4338ca");
      b.text(x + 80, y + 50, 800, sl.h, 44, INK);
      b.text(x + 80, y + 120, 800, sl.s, 22);
      sl.draw(x + 80, y + 210);
    });
    return b.els;
  },

  "go-to-market": () => {
    const b = new Builder();
    const { frame } = start(b, "Go-to-market plan", "Work down the flow. If the numbers at the end aren't there, go back and try the next channel.");
    const steps = [
      { t: "1 · Who we sell to", h: "The first segment: specific enough to name ten customers.", n: ["Segment", "Why they buy now"], c: Y.blue },
      { t: "2 · What we say", h: "Positioning: for whom, the problem, why us and not them.", n: ["One-line pitch", "Proof"], c: Y.yellow },
      { t: "3 · Where we find them", h: "The one or two channels to try first.", n: ["Channel", "Channel"], c: Y.green },
      { t: "4 · How we sell", h: "Self-serve, sales-led or through partners, and the price to start.", n: ["Sales motion", "Starting price"], c: Y.orange },
      { t: "5 · Launch", h: "The date and the moment people will notice.", n: ["Launch date", "Launch moment"], c: Y.pink },
      { t: "6 · Measure", h: "What success looks like after 30 days.", n: ["Sign-ups", "Paying customers"], c: Y.violet },
    ];
    const sx = 100, sw = 340, rowH = 240;
    let y = 190;
    const boxes = steps.map((s) => {
      const box = b.box(sx, y + 40, sw, 120, s.t, "#ffffff", "#0369a1", 20);
      b.band(500, y, W - L - 500, 200, "#f0f9ff");
      b.text(524, y + 14, W - L - 548, s.h, 15);
      s.n.forEach((n, j) => b.note(524 + j * 170, y + 44, n, s.c, 150));
      y += rowH;
      return box;
    });
    boxes.slice(1).forEach((box, i) => b.line(boxes[i], box, { stroke: "#0369a1" }));
    const decide = b.box(sx + 20, y + 10, sw - 40, 170, "Is it working?", "#fef3c7", "#0f172a", 18, "diamond");
    b.line(boxes[boxes.length - 1], decide, { stroke: "#0369a1" });
    const scale = b.box(560, y + 45, 380, 100, "Yes: double down on what works", "#dcfce7", "#16a34a", 18);
    b.line(decide, scale, { stroke: "#16a34a" });
    // "No" loops back up the left edge to the channels step
    const back = 190 + 2 * rowH + 100, dy = y + 95;
    b.rule(sx + 20, dy, 50, dy, "#dc2626", false, 3);
    b.rule(50, dy, 50, back, "#dc2626", false, 3);
    b.rule(50, back, sx, back, "#dc2626", true, 3);
    b.text(L, dy + 100, 300, "No: try the next channel", 15, "#dc2626");
    return finish(b, frame, y + 220);
  },

  "marketing-plan": () => {
    const b = new Builder();
    const { frame } = start(b, "Marketing plan", "The funnel shows where people drop off. Put a number on each stage, then pick the tactics that move the weakest one.");
    let y = 190;
    heading(b, y, "Funnel");
    b.text(L + 860, y + 8, 420, "Tactic and number this month", 16, MUTED);
    y += 50;
    const stages = [
      ["Awareness", "People who hear of us", "#fce7f3"], ["Interest", "Visit the site or follow", "#fbcfe8"], ["Sign-up", "Try it for free", "#f9a8d4"],
      ["Paying", "Become customers", "#f472b6"], ["Referral", "Tell others", "#ec4899"],
    ];
    const fw = 820;
    stages.forEach(([t, h, c], i) => {
      const w = fw - i * 100, sy = y + i * 124;
      b.band(L + (fw - w) / 2, sy, w, 110, c, `${t}\n${h}`, 18);
      b.box(L + 860, sy, CW - 860, 110, "Tactic · ___ people", "#ffffff", "#f9a8d4", 15);
    });
    y += stages.length * 124 + 60;
    heading(b, y, "Channel map");
    y = columnMap(b, y + 50, "Channels", "#db2777", [
      { t: "Organic", c: "#16a34a", kids: ["Search (SEO)", "Blog and guides"] },
      { t: "Community", c: "#7c3aed", kids: ["Events", "Forums and groups"] },
      { t: "Paid", c: "#ea580c", kids: ["Search ads", "Social ads"] },
      { t: "Direct", c: "#2563eb", kids: ["Email list", "Outreach"] },
    ]);
    y += 40;
    heading(b, y, "Ideal customer");
    ["Who they are", "Where they hang out", "What makes them act"].forEach((t, i) => b.note(L + i * 190, y + 50, t, Y.yellow, 170));
    b.text(L + 620, y, 600, "Budget", 26, INK);
    b.table(L + 620, y + 50, CW - 620, [["Channel", "Per month", "Cost per sign-up"], ["", "", ""], ["", "", ""], ["", "", ""]]);
    y += 280;
    heading(b, y, "Content calendar");
    b.table(L, y + 50, CW, [["Week", "Blog / SEO", "Social", "Email", "Ads"], ["1", "", "", "", ""], ["2", "", "", "", ""], ["3", "", "", "", ""], ["4", "", "", "", ""]]);
    return finish(b, frame, y + 50 + 34 * 5);
  },

  "sales-pipeline": () => {
    const b = new Builder();
    const { frame } = start(b, "Sales pipeline and leads", "Move each deal's card to the right as it progresses. Every lead gets a row in the tracker and a next step with a date.");
    let y = 190;
    heading(b, y, "Pipeline");
    y += 50;
    const stages: { t: string; c: string; deals: [string, CardStatus][] }[] = [
      { t: "Lead", c: "#dcfce7", deals: [["Company · €value", "todo"], ["Company · €value", "todo"], ["Company · €value", "todo"]] },
      { t: "Contacted", c: "#bbf7d0", deals: [["Company · €value", "todo"], ["Company · €value", "todo"]] },
      { t: "Demo", c: "#86efac", deals: [["Company · €value", "doing"], ["Company · €value", "doing"]] },
      { t: "Proposal", c: "#4ade80", deals: [["Company · €value", "doing"]] },
      { t: "Won", c: "#16a34a", deals: [["Company · €value", "done"]] },
    ];
    const gap = 20, cw = (CW - gap * 4) / 5;
    stages.forEach((s, i) => {
      const x = L + i * (cw + gap);
      b.band(x, y, cw, 64, s.c, s.t, 20);
      b.text(x, y + 72, cw, i < 4 ? "→ next: __%" : "Total: €___", 14, MUTED, "center");
      b.band(x, y + 110, cw, 400, "#f8fafc");
      s.deals.forEach(([d, st], j) => b.card(x, y + 120 + j * 124, d, st, "#15803d", cw));
    });
    y += 530;
    b.band(L, y, CW, 180, "#f1f5f9");
    b.text(L + 24, y + 16, 400, "Lost, and why", 20, INK);
    b.note(L + 24, y + 54, "Too expensive", Y.gray, 110);
    b.note(L + 150, y + 54, "No budget yet", Y.gray, 110);
    b.note(L + 276, y + 54, "", Y.gray, 110);
    b.text(L + 460, y + 60, 780, "Every lost deal teaches something about price, product or who to sell to. Check here before the next pricing or roadmap meeting.", 15);
    y += 230;
    heading(b, y, "Lead tracker");
    b.table(L, y + 50, CW, [
      ["Lead", "Company", "Source", "Stage", "Value", "Next step", "Date", "Owner"],
      ["", "", "Referral", "Lead", "", "Intro call", "", ""], ["", "", "Website", "Demo", "", "Send proposal", "", ""],
      ["", "", "", "", "", "", "", ""], ["", "", "", "", "", "", "", ""], ["", "", "", "", "", "", "", ""],
    ]);
    y += 50 + 34 * 6 + 60;
    heading(b, y, "Where leads come from");
    y += 50;
    const srcs = [["Referrals", Y.green], ["Website and inbound", Y.blue], ["Outbound", Y.orange], ["Events", Y.violet], ["Partners", Y.pink]] as const;
    srcs.forEach(([t, c], i) => b.note(L + i * 250, y, `${t}\n__ this month`, c, 200));
    return finish(b, frame, y + 200);
  },

  pricing: () => {
    const b = new Builder();
    const { frame } = start(b, "Pricing and monetization", "Map the ways you could make money, pick one, then plan the pricing page around the customer's value.");
    let y = 190;
    heading(b, y, "Ways to make money");
    y = columnMap(b, y + 50, "How we make money", "#a16207", [
      { t: "Subscription", c: "#2563eb", kids: ["Monthly or yearly"] },
      { t: "Usage-based", c: "#0891b2", kids: ["Per seat or project"] },
      { t: "Freemium", c: "#16a34a", kids: ["Free tier that converts"] },
      { t: "One-off", c: "#ea580c", kids: ["Licence or setup fee"] },
      { t: "Services", c: "#7c3aed", kids: ["Training, onboarding"] },
      { t: "Marketplace", c: "#db2777", kids: ["A cut of each sale"] },
    ]);
    y += 40;
    heading(b, y, "Pricing page planner");
    y += 50;
    const tiers = [
      { t: "Free", p: "€0", who: "To try it alone", cta: "Start free", c: "#f1f5f9" },
      { t: "Pro", p: "€__ / month", who: "For a professional", cta: "Try Pro", c: "#fef3c7" },
      { t: "Team", p: "€__ / seat", who: "For a growing team", cta: "Talk to us", c: "#e0e7ff" },
    ];
    const tw = (CW - 40) / 3;
    tiers.forEach((t, i) => {
      const x = L + i * (tw + 20);
      b.box(x, y, tw, 520, "", t.c, i === 1 ? "#a16207" : t.c);
      b.text(x + 24, y + 20, tw - 48, t.t, 26, INK, "center");
      b.text(x + 24, y + 70, tw - 48, t.p, 36, INK, "center");
      b.text(x + 24, y + 130, tw - 48, t.who, 15, MUTED, "center");
      b.text(x + 40, y + 180, tw - 80, "✓ Feature\n✓ Feature\n✓ Feature\n✓ Limit", 17, "#334155");
      b.box(x + 40, y + 420, tw - 80, 64, t.cta, i === 1 ? "#a16207" : "#ffffff", "#a16207", 18);
    });
    b.text(L, y + 540, CW, "The middle tier is the one most people should pick: make it the obvious choice.", 15);
    y += 610;
    heading(b, y, "Compare plans");
    b.table(L, y + 50, CW, [["Feature", "Free", "Pro", "Team"], ["Core feature", "✓", "✓", "✓"], ["Limit", "1", "10", "Unlimited"], ["Feature", "–", "✓", "✓"], ["Admin and billing", "–", "–", "✓"], ["Support", "Community", "Email", "Priority"]]);
    y += 50 + 34 * 6 + 60;
    heading(b, y, "Questions to answer");
    ["What do customers count: seats, projects, usage?", "What would they pay today?", "What do competitors charge?", "A discount for paying yearly?"].forEach((q, i) => b.note(L + i * 320, y + 50, q, Y.yellow, 170));
    return finish(b, frame, y + 230);
  },

  competitors: () => {
    const b = new Builder();
    const { frame } = start(b, "Competitor map", "Choose two things your customers care about for the axes. The empty corner might be your opening.");
    const size = 920, mx = 340, my = 220;
    matrix(b, mx, my, size, { x: ["Simple", "Powerful"], y: ["Expensive", "Affordable"] }, [
      { title: "Affordable and simple", hint: "Easy to start, may be outgrown", fill: "#fef9c3" },
      { title: "Affordable and powerful", hint: "Where customers would love to be", fill: "#dcfce7" },
      { title: "Expensive and simple", hint: "Hard to justify", fill: "#fee2e2" },
      { title: "Expensive and powerful", hint: "The established players", fill: "#e0e7ff" },
    ], [["Competitor A"], [], ["Competitor B"], ["Competitor C", "Competitor D"]]);
    b.note(mx + size / 2 + 30, my + size / 2 - 200, "Us", Y.green, 150);
    b.text(L, 280, 220, "To place", 18, INK);
    ["Competitor", "Competitor", "Do nothing / spreadsheet"].forEach((t, i) => b.note(L, 330 + i * 180, t, Y.yellow, 160));
    let y = my + size + 120;
    heading(b, y, "Side by side");
    b.table(L, y + 50, CW, [
      ["Competitor", "Who it's for", "Price", "Strengths", "Weaknesses", "How we win"],
      ["Competitor A", "", "", "", "", ""], ["Competitor B", "", "", "", "", ""], ["Competitor C", "", "", "", "", ""], ["Competitor D", "", "", "", "", ""],
    ]);
    y += 50 + 34 * 5 + 60;
    b.band(L, y, CW, 150, "#fff7ed");
    b.text(L + 24, y + 18, 500, "The gap we'll own", 22, INK);
    b.text(L + 24, y + 56, 500, "In one sentence, what we do that none of them do.", 15);
    b.note(L + 640, y + 10, "", Y.orange, 130);
    return finish(b, frame, y + 150);
  },

  okrs: () => {
    const b = new Builder();
    const { frame } = start(b, "OKRs", "Quarter: ___. Each objective is where we want to be; its key results prove we got there; the cards are the work.");
    let y = 190;
    const objectives = [
      { o: "Objective 1: an ambitious goal in plain words", c: "#6d28d9", fill: "#ede9fe" },
      { o: "Objective 2: an ambitious goal in plain words", c: "#0e7490", fill: "#cffafe" },
      { o: "Objective 3: an ambitious goal in plain words", c: "#be185d", fill: "#fce7f3" },
    ];
    const kw = (CW - 80) / 3;
    objectives.forEach((ob, n) => {
      const obj = b.band(L, y, CW, 110, ob.c, ob.o, 24);
      const ky = y + 190;
      for (let i = 0; i < 3; i++) {
        const x = L + i * (kw + 40);
        const kr = b.box(x, ky, kw, 130, `Key result ${n + 1}.${i + 1}\nFrom ___ to ___ · 0%`, ob.fill, ob.c, 17);
        b.line(obj, kr, { stroke: ob.c, arrowEnd: false });
        const card = b.card(x, ky + 180, "Initiative: the work that moves it", "todo", ob.c, kw);
        b.line(kr, card, { stroke: ob.c });
      }
      y = ky + 180 + 104 + 90;
    });
    b.text(L, y - 30, CW, "At the end of the quarter score each key result from 0 to 1. Around 0.7 means the goal was ambitious enough.", 16);
    return finish(b, frame, y + 20);
  },

  "product-roadmap": () => {
    const b = new Builder();
    const { frame } = start(b, "Product roadmap with milestones", "Quarters run down the board. Keep the next quarter specific and the later ones loose.");
    const lanes = ["Product", "Growth", "Operations"];
    const lx = 340, lw = 320, lg = 20, spine = 300;
    let y = 190;
    lanes.forEach((l, i) => b.band(lx + i * (lw + lg), y, lw, 64, "#0e7490", l, 20));
    y += 90;
    const quarters: { q: string; m: string; when: string; cards: [string, CardStatus][][] }[] = [
      { q: "Q1", when: "Jan – Mar", m: "Private beta", cards: [[["Core feature", "doing"], ["Onboarding", "todo"]], [["Waitlist and landing page", "doing"]], [["Payments set up", "todo"]]] },
      { q: "Q2", when: "Apr – Jun", m: "Public launch", cards: [[["Feedback fixes", "todo"], ["Mobile", "todo"]], [["Launch campaign", "todo"]], [["Support process", "todo"]]] },
      { q: "Q3", when: "Jul – Sep", m: "100 paying customers", cards: [[["Team features", "todo"]], [["Referral program", "todo"], ["Partnerships", "todo"]], [["First hire", "todo"]]] },
      { q: "Q4", when: "Oct – Dec", m: "Ready to raise", cards: [[["Integrations", "todo"]], [["New market", "todo"]], [["Metrics and reporting", "todo"]]] },
    ];
    const rowH = 300;
    b.rule(spine, y, spine, y + quarters.length * rowH, "#0e7490", true, 4);
    quarters.forEach((q, r) => {
      const ry = y + r * rowH;
      b.band(L, ry, 210, rowH - 20, "#ecfeff");
      b.text(L + 16, ry + 16, 180, q.q, 34, INK);
      b.text(L + 16, ry + 66, 180, q.when, 15, MUTED);
      b.text(L + 16, ry + 180, 180, `Milestone:\n${q.m}`, 15, "#0e7490");
      b.box(spine - 22, ry + 180, 44, 44, "", "#0e7490", "#0e7490", 14, "diamond");
      q.cards.forEach((lane, i) => {
        b.band(lx + i * (lw + lg), ry, lw, rowH - 20, "#f8fafc");
        lane.forEach(([t, s], j) => b.card(lx + i * (lw + lg) + 10, ry + 16 + j * 124, t, s, "#0e7490", lw - 20));
      });
    });
    return finish(b, frame, y + quarters.length * rowH);
  },

  "launch-checklist": () => {
    const b = new Builder();
    const { frame } = start(b, "Launch checklist", "Tick cards off as you go. Before launch day, decide together: go or no-go.");
    const phase = (y: number, t: string, c: string, items: [string, CardStatus][]) => {
      b.band(L, y, CW, 64, c, t, 22);
      return cardGrid(b, L, y + 84, CW, items, "#b91c1c");
    };
    let y = 190;
    const p1 = phase(y, "4 weeks before", "#fee2e2", [["Launch date and goal agreed", "done"], ["Landing page and waitlist", "todo"], ["Pricing final", "todo"], ["Press, partner and community list", "todo"]]);
    const p2y = p1 + 40;
    const p2 = phase(p2y, "1 week before", "#fecaca", [["Demo video and screenshots", "todo"], ["Emails and posts written", "todo"], ["Help pages and support answers", "todo"], ["Test sign-up and payment end to end", "todo"]]);
    const dy = p2 + 50;
    b.rule(W / 2, p2, W / 2, dy, "#b91c1c", true, 3);
    b.box(W / 2 - 160, dy, 320, 160, "Go or no-go?", "#fef3c7", INK, 20, "diamond");
    // No-go loops back to the week before
    b.rule(W / 2 + 160, dy + 80, W - 30, dy + 80, "#dc2626", false, 3);
    b.rule(W - 30, dy + 80, W - 30, p2y + 32, "#dc2626", false, 3);
    b.rule(W - 30, p2y + 32, L + CW, p2y + 32, "#dc2626", true, 3);
    b.text(W / 2 + 180, dy + 30, 400, "No-go: fix blockers, pick a new date", 15, "#dc2626");
    const p3y = dy + 220;
    b.rule(W / 2, dy + 160, W / 2, p3y, "#16a34a", true, 3);
    b.text(W / 2 + 14, dy + 170, 60, "Go", 15, "#16a34a");
    const p3 = phase(p3y, "Launch day", "#b91c1c", [["Publish and announce", "todo"], ["Watch sign-ups and errors", "todo"], ["Reply to every comment", "todo"], ["Thank the early users", "todo"]]);
    const p4 = phase(p3 + 40, "First 30 days", "#fca5a5", [["Interview ten new users", "todo"], ["Fix the top three issues", "todo"], ["Measure activation and conversion", "todo"], ["Retro: what to repeat next time", "todo"]]);
    return finish(b, frame, p4);
  },

  "kpi-dashboard": () => {
    const b = new Builder();
    const { frame } = start(b, "Start-up KPI dashboard", "Update the tiles every Monday and add a row to the table, so the trend is there when investors or the team ask.");
    let y = 190;
    const tiles = [
      ["Monthly recurring revenue", "€0", "Target: €___", "#dcfce7"], ["Active users", "0", "Weekly", "#dbeafe"], ["New sign-ups", "0", "This week", "#e0f2fe"],
      ["Conversion", "0%", "Sign-up to paying", "#fef3c7"], ["Churn", "0%", "Customers lost a month", "#fee2e2"], ["Acquisition cost", "€0", "To win one customer", "#ffedd5"],
      ["Lifetime value", "€0", "Revenue per customer", "#ede9fe"], ["Burn", "€0", "Spent a month", "#f1f5f9"], ["Runway", "0 months", "Cash ÷ burn", "#ccfbf1"],
    ];
    const tw = (CW - 40) / 3, th = 200;
    tiles.forEach(([t, v, h, c], i) => {
      const x = L + (i % 3) * (tw + 20), ty = y + Math.floor(i / 3) * (th + 20);
      b.band(x, ty, tw, th, c);
      b.text(x + 24, ty + 18, tw - 48, t, 17, "#334155");
      b.text(x + 24, ty + 56, tw - 48, v, 48, INK);
      b.text(x + 24, ty + 150, tw - 48, h, 14, MUTED);
    });
    y += 3 * (th + 20) + 40;
    heading(b, y, "Week by week");
    b.table(L, y + 50, CW, [["Week", "Revenue", "Active users", "Sign-ups", "Conversion", "Churn", "Cash"], ["1", "", "", "", "", "", ""], ["2", "", "", "", "", "", ""], ["3", "", "", "", "", "", ""], ["4", "", "", "", "", "", ""]]);
    y += 50 + 34 * 5 + 60;
    heading(b, y, "What moved the numbers");
    b.note(L, y + 50, "Up because…", Y.green, 170);
    b.note(L + 190, y + 50, "Down because…", Y.pink, 170);
    b.note(L + 380, y + 50, "Surprised by…", Y.yellow, 170);
    b.text(L + 640, y, 600, "Next experiments", 26, INK);
    b.card(L + 640, y + 50, "Experiment, the number it should move, and by when", "todo", "#334155", CW - 640);
    b.card(L + 640, y + 170, "Experiment, the number it should move, and by when", "todo", "#334155", CW - 640);
    return finish(b, frame, y + 280);
  },

  // ── From idea to launch, step by step ──
  "business-journey": () => {
    const b = new Builder();
    const { frame } = start(b, "Business model journey", "Seven steps from an idea to a launched business. Tick off the activities in each step, then answer the check before moving on.", "#f8fafc");
    const steps: { t: string; goal: string; acts: string[]; c: string }[] = [
      { t: "Idea", goal: "Agree why the business should exist, who it serves and a first promise to them.", acts: ["Purpose and stakeholders", "Empathy map", "Value Proposition Canvas"], c: "#0f766e" },
      { t: "First design", goal: "A rough first version of every part of the business model, written down.", acts: ["Offering and value map", "Business Model Canvas", "PESTEL and SWOT"], c: "#1e40af" },
      { t: "Prototype", goal: "Make the idea tangible (mock-up, landing page, storyboard) and watch people react.", acts: ["Customer journey map", "Mock-up or landing page", "Show it to five people"], c: "#7c3aed" },
      { t: "Experiment", goal: "Test the riskiest assumptions: do people want it, can we deliver it, will it pay?", acts: ["Experiment board", "Desirable?", "Feasible?", "Viable?"], c: "#be185d" },
      { t: "Detailed design", goal: "Work out every part and how they fit, and write the business plan.", acts: ["Business plan", "Pricing and monetization", "Go-to-market plan"], c: "#c2410c" },
      { t: "Pilot", goal: "Run a small, real version with a few customers in one market.", acts: ["Pilot plan", "Start-up KPI dashboard", "Adjust the model"], c: "#a16207" },
      { t: "Launch and scale", goal: "Roll it out to the whole market and grow what works.", acts: ["Launch checklist", "Sales pipeline and leads", "Marketing plan"], c: "#15803d" },
    ];
    let y = 190;
    const bx = 240, bw = W - L - bx, rowH = 320;
    const dots = steps.map((s, i) => {
      const dot = b.box(L + 10, y + 90, 120, 120, `${i + 1}`, s.c, s.c, 40, "ellipse");
      b.band(bx, y, bw, rowH - 30, "#ffffff");
      b.band(bx, y, 12, rowH - 30, s.c);
      b.text(bx + 36, y + 18, bw - 60, s.t, 26, INK);
      b.text(bx + 36, y + 60, bw - 60, s.goal, 15);
      cardGrid(b, bx + 36, y + 100, bw - 60, s.acts.map((a, j) => [a, i === 0 && j === 0 ? "doing" : "todo"] as [string, CardStatus]), s.c, 4);
      b.text(bx + 36, y + 232, bw - 60, "Before the next step: what do we still need to check?", 14, MUTED);
      y += rowH;
      return dot;
    });
    dots.slice(1).forEach((d, i) => b.line(dots[i], d, { stroke: "#94a3b8", weight: 3 }));
    b.band(L, y, CW, 120, "#ecfdf5");
    b.text(L + 24, y + 20, CW - 48, "Where a card names a template, add it next to this board from Templates → Start-up.", 16, "#065f46");
    return finish(b, frame, y + 120);
  },

  "purpose-stakeholders": () => {
    const b = new Builder();
    const { frame } = start(b, "Purpose and stakeholders", "Start with why, in plain sentences. Then map everyone your idea touches, and decide how closely to work with each.");
    let y = 190;
    heading(b, y, "Our purpose");
    y += 50;
    const qs = [
      { t: "What problem are we tackling?", c: "#fee2e2", n: Y.pink }, { t: "Why does it matter?", c: "#fef3c7", n: Y.yellow },
      { t: "How does our product help?", c: "#dcfce7", n: Y.green }, { t: "Who is it for?", c: "#dbeafe", n: Y.blue },
    ];
    const qw = (CW - 20) / 2;
    qs.forEach((q, i) => {
      const x = L + (i % 2) * (qw + 20), qy = y + Math.floor(i / 2) * 260;
      b.band(x, qy, qw, 240, q.c);
      b.text(x + 24, qy + 18, qw - 48, q.t, 22, INK);
      b.note(x + 24, qy + 66, "", q.n, 150);
      b.note(x + 190, qy + 66, "", q.n, 150);
    });
    y += 540;
    b.band(L, y, CW - 200, 110, "#0f766e", "Our purpose in one sentence", 22);
    b.note(L + CW - 170, y - 20, "Tagline", Y.yellow, 150);
    y += 200;
    heading(b, y, "Who it touches");
    b.text(L, y + 40, CW, "One note per person or organization. The closer to the middle, the more directly they use or shape what you make.", 15);
    y += 90;
    const rings = [
      { t: "Indirect: regulators, councils, certifiers, the press", w: CW, h: 860, c: "#f8fafc", s: "#cbd5e1", n: ["Regulator", "Certification"] },
      { t: "Direct: partners, suppliers, experts", w: 960, h: 620, c: "#eef2ff", s: "#a5b4fc", n: ["Tech partner", "Supplier"] },
      { t: "Users", w: 600, h: 380, c: "#ecfeff", s: "#67e8f9", n: ["User"] },
    ];
    const cx = W / 2, cy = y + 430;
    rings.forEach((r) => b.box(cx - r.w / 2, cy - r.h / 2, r.w, r.h, "", r.c, r.s, 16, "ellipse"));
    rings.forEach((r) => b.text(cx - 300, cy - r.h / 2 + 24, 600, r.t, 16, "#334155", "center"));
    b.box(cx - 110, cy - 50, 220, 100, "Our company", "#0f766e", "#0f766e", 18, "ellipse");
    b.note(L + 70, cy - 75, "Regulator", "#ffffff", 140);
    b.note(L + CW - 210, cy - 75, "Certification", "#ffffff", 140);
    b.note(cx - 440, cy + 60, "Tech partner", Y.violet, 130);
    b.note(cx + 310, cy + 60, "Supplier", Y.violet, 130);
    b.note(cx - 260, cy - 40, "User", Y.blue, 120);
    b.note(cx + 140, cy - 40, "User", Y.blue, 120);
    y += 900;
    heading(b, y, "How closely to work with them");
    const my = y + 100;
    matrix(b, 340, my, 920, { x: ["Low interest", "High interest"], y: ["Little influence", "Much influence"] }, [
      { title: "Keep satisfied", hint: "Powerful but not that interested", fill: "#fef9c3" },
      { title: "Manage closely", hint: "Powerful and interested: involve them", fill: "#dcfce7" },
      { title: "Monitor", hint: "Check in now and then", fill: "#f1f5f9" },
      { title: "Keep informed", hint: "Interested: send them updates", fill: "#dbeafe" },
    ], [[], ["Key partner"], [], ["Users"]]);
    return finish(b, frame, my + 920 + 90);
  },

  "offering-value": () => {
    const b = new Builder();
    const { frame } = start(b, "Offering and value map", "First, what you offer: the core and what comes with it. Then, for everyone involved, the value you create, miss and could still add.");
    let y = 190;
    heading(b, y, "Offering");
    y += 60;
    const cx = W / 2, cy = y + 330;
    const core = b.box(cx - 190, cy - 100, 380, 200, "Core offer\nThe one thing people pay for", "#1e40af", "#1e40af", 20, "ellipse");
    const extras = ["Add-on", "Service", "Community", "Integration", "Content", "Support"];
    extras.forEach((t, i) => {
      const a = (i / extras.length) * Math.PI * 2 - Math.PI / 2;
      const n = b.note(cx + Math.cos(a) * 470 - 75, cy + Math.sin(a) * 250 - 75, t, [Y.blue, Y.green, Y.yellow, Y.violet, Y.orange, Y.pink][i], 150);
      b.line(core, n, { stroke: "#64748b", arrowEnd: false, pattern: "dashed" });
    });
    b.text(L, cy + 350, CW, "Additional features and services around the core. Draw lines to show which ones depend on each other or on a partner.", 15);
    y = cy + 420;
    heading(b, y, "Value map");
    y += 70;
    const vcx = W / 2, vcy = y + 650;
    const rings = [
      { t: "Value we could still add", d: 1180, c: "#ecfdf5", s: "#86efac" },
      { t: "Value missed or destroyed", d: 860, c: "#fef2f2", s: "#fca5a5" },
      { t: "Value we create today", d: 540, c: "#eff6ff", s: "#93c5fd" },
    ];
    rings.forEach((r) => b.box(vcx - r.d / 2, vcy - r.d / 2, r.d, r.d, "", r.c, r.s, 16, "ellipse"));
    // A legend rather than labels on the rings, which the sector lines would cross
    rings.slice().reverse().forEach((r, i) => {
      b.box(L + i * 330, y - 10, 36, 36, "", r.c, r.s, 12, "ellipse");
      b.text(L + 50 + i * 330, y - 6, 270, r.t, 16, "#334155");
    });
    b.box(vcx - 100, vcy - 100, 200, 200, "Purpose", "#0f766e", "#0f766e", 20, "ellipse");
    const who = ["Customers", "Team", "Investors", "Partners and suppliers", "Society", "Environment"];
    who.forEach((t, i) => {
      const a = (i / who.length) * Math.PI * 2 - Math.PI / 2 + Math.PI / who.length;
      b.rule(vcx + Math.cos(a) * 100, vcy + Math.sin(a) * 100, vcx + Math.cos(a) * 590, vcy + Math.sin(a) * 590, "#cbd5e1", false, 2);
      const m = a + Math.PI / who.length;
      b.text(vcx + Math.cos(m) * 520 - 110, vcy + Math.sin(m) * 520 - 14, 220, t, 18, INK, "center");
    });
    b.note(vcx + 140, vcy - 150, "What customers gain", Y.blue, 120);
    b.note(vcx - 330, vcy + 180, "Data we don't use", Y.pink, 120);
    b.note(vcx + 300, vcy + 330, "Partner with…", Y.green, 120);
    return finish(b, frame, vcy + 640);
  },

  experiments: () => {
    const b = new Builder();
    const { frame } = start(b, "Experiment board", "Turn each risky assumption into a small, cheap test. Write the result down whatever it is, then decide what changes.");
    let y = 190;
    const lanes = [
      { t: "Desirable?", h: "Do people want it?", q: ["Will they sign up?", "Will they understand our story?"], c: "#be185d", f: "#fdf2f8", n: Y.pink },
      { t: "Feasible?", h: "Can we build and deliver it?", q: ["Does the service work?", "What's hard to deliver?"], c: "#1d4ed8", f: "#eff6ff", n: Y.blue },
      { t: "Viable?", h: "Can it make money?", q: ["What will they pay?", "What does it cost us?"], c: "#15803d", f: "#f0fdf4", n: Y.green },
    ];
    lanes.forEach((ln) => {
      b.band(L, y, CW, 380, ln.f);
      b.band(L, y, CW, 64, ln.c, `${ln.t} ${ln.h}`, 22);
      ln.q.forEach((q, i) => b.note(L + 24, y + 84 + i * 145, q, ln.n, 135));
      const exp = b.box(L + 240, y + 100, 420, 240, "Experiment\n\nWhat we'll do, with whom,\nand what result counts as a yes", "#ffffff", ln.c, 16);
      const ok = b.box(L + 740, y + 140, 220, 160, "Confirmed?", "#fef3c7", INK, 18, "diamond");
      const keep = b.box(L + 1040, y + 100, 200, 90, "Yes: build on it", "#dcfce7", "#16a34a", 15);
      const change = b.box(L + 1040, y + 250, 200, 90, "No: change the model", "#fee2e2", "#dc2626", 15);
      b.line(exp, ok, { stroke: ln.c });
      b.line(ok, keep, { stroke: "#16a34a" });
      b.line(ok, change, { stroke: "#dc2626" });
      y += 420;
    });
    heading(b, y, "Ways to test");
    y += 50;
    const ways = [
      ["Interview", "Talk to the people you want to serve and listen."], ["Landing page", "A page and short video with a sign-up button."],
      ["Concierge", "Do the service by hand for a few customers first."], ["Wizard of Oz", "People do behind the scenes what the product will automate."],
      ["Ad test", "Two versions of an ad; see which message gets clicks."], ["Paper prototype", "A booklet or mock-up to react to."],
      ["Watch in the field", "Observe what people really do and where."], ["Co-creation session", "Design it together with users and partners."],
      ["Online community", "Ask in a forum where your customers already talk."],
    ];
    const ww = (CW - 40) / 3;
    ways.forEach(([t, h], i) => {
      const x = L + (i % 3) * (ww + 20), wy = y + Math.floor(i / 3) * 150;
      b.box(x, wy, ww, 130, "", "#ffffff", "#cbd5e1");
      b.text(x + 20, wy + 16, ww - 40, t, 20, INK);
      b.text(x + 20, wy + 52, ww - 40, h, 14);
    });
    y += 3 * 150 + 40;
    heading(b, y, "Results log");
    b.table(L, y + 50, CW, [["Assumption", "Experiment", "Result", "What we learned", "Decision"], ["", "", "", "", ""], ["", "", "", "", ""], ["", "", "", "", ""]]);
    return finish(b, frame, y + 50 + 34 * 4);
  },

  "pestel-swot": () => {
    const b = new Builder();
    const { frame } = start(b, "PESTEL and SWOT strategies", "Look outside first (PESTEL), then at yourselves (SWOT), and turn where they meet into strategies.");
    let y = 190;
    heading(b, y, "Outside pressures");
    y += 50;
    const pestel = [
      ["Political", "#fee2e2", Y.pink], ["Economic", "#fef3c7", Y.yellow], ["Social", "#fce7f3", Y.pink],
      ["Technological", "#dbeafe", Y.blue], ["Environmental", "#dcfce7", Y.green], ["Legal", "#ede9fe", Y.violet],
    ];
    const pw = (CW - 40) / 3;
    pestel.forEach(([t, c, n], i) => {
      const x = L + (i % 3) * (pw + 20), py = y + Math.floor(i / 3) * 250;
      b.band(x, py, pw, 230, c);
      b.text(x + 24, py + 18, pw - 48, t, 22, INK);
      b.note(x + 24, py + 62, "", n, 140);
    });
    y += 520;
    b.rule(W / 2, y, W / 2, y + 70, "#334155", true, 3);
    b.text(W / 2 + 20, y + 16, 500, "These become opportunities and threats", 15, MUTED);
    y += 100;
    heading(b, y, "SWOT strategies");
    y += 50;
    const hw = 260, cw = (CW - hw - 40) / 2, ch = 300;
    b.band(L + hw + 20, y, cw, 90, "#ccfbf1", "Strengths\nwhat we do well", 18);
    b.band(L + hw + 40 + cw, y, cw, 90, "#ffe4e6", "Weaknesses\nwhere we fall short", 18);
    const rows = [
      { t: "Opportunities\nwhat we could use", c: "#dbeafe", cells: ["Use our strengths to take the opportunities", "Take the opportunities to fix our weaknesses"] },
      { t: "Threats\nwhat could hurt us", c: "#fef3c7", cells: ["Use our strengths to avoid the threats", "Protect ourselves where weaknesses meet threats"] },
    ];
    rows.forEach((r, i) => {
      const ry = y + 110 + i * (ch + 20);
      b.band(L, ry, hw, ch, r.c, r.t, 18);
      r.cells.forEach((cell, j) => {
        const x = L + hw + 20 + j * (cw + 20);
        b.band(x, ry, cw, ch, "#f8fafc");
        b.text(x + 20, ry + 16, cw - 40, cell, 15, "#334155");
        b.note(x + 20, ry + 110, "Strategy", "#ffffff", 150);
      });
    });
    y += 110 + 2 * (ch + 20) + 30;
    heading(b, y, "Actions");
    const end = cardGrid(b, L, y + 50, CW, [["Strategy, owner and date", "todo"], ["Strategy, owner and date", "todo"], ["Strategy, owner and date", "todo"]], "#0d9488", 3);
    return finish(b, frame, end);
  },
};
