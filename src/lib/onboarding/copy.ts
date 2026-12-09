/**
 * Every word the first-time onboarding shows (the welcome page, the sample board and the board tips), in one place so
 * it can be translated as a block: add a language next to `en` with the same keys, and pick it in `onboardingCopy`.
 * Strings with {placeholders} are filled in by `fill`.
 */
export const ONBOARDING_COPY = {
  en: {
    welcome: {
      title: "Welcome to {product}",
      intro: "Two quick questions and we'll set up your first board. You can change all of it later.",
      workspaceLabel: "Name your workspace",
      workspaceHint: "Your studio, company or class. It holds your boards, teams and members.",
      workspacePlaceholder: "Studio Lomas",
      focusLabel: "What do you design?",
      focusHint: "We'll start your first board with a template that fits.",
      sampleLabel: "Start with a sample board that shows the basics",
      submit: "Open my first board",
      submitEmpty: "Go to my boards",
      skip: "Skip for now",
      step: "Step {n} of {total}",
      next: "Next",
      back: "Back",
    },
    focus: {
      architecture: { name: "Architecture", hint: "Briefs, sites, plans and crits" },
      interior: { name: "Interiors", hint: "Spaces, materials and finishes" },
      product: { name: "Product", hint: "Objects, ideas and prototypes" },
      graphic: { name: "Graphic design", hint: "Brands, layouts and concepts" },
      other: { name: "Something else", hint: "A bit of everything" },
    },
    board: {
      title: "Welcome to {product}",
      frame: "Start here",
      heading: "Welcome to {product}",
      sub: "Six things to try. Everything on this board is yours to change or delete.",
      notes: [
        "Double-click (or double-tap) this note to write on it. Click outside to finish.",
        "Drag a note to move it. Drag a corner of a selection to resize it.",
        "Zoom with the wheel or a pinch. Pan with two fingers, or hold Space and drag.",
        "Pick a tool on the toolbar, then click the board to add it: notes, shapes, text, pens, tables.",
        "Draw a line between two shapes with the connector tool. It follows them when they move.",
        "Share, top right, invites your team. You'll see each other's cursors live.",
      ],
      templateNote: "Your {template} template is to the right. Fill it in, or add another from Templates on the toolbar.",
      tasksTitle: "Your first steps",
      tasks: ["Write on a sticky note", "Add a template", "Open a plug-in", "Invite someone to this board"],
    },
    tips: {
      of: "{n} of {total}",
      next: "Next",
      back: "Back",
      done: "Got it",
      skip: "Skip tips",
      close: "Close tips",
      steps: {
        toolbar: { title: "Your tools", body: "Sticky notes, shapes, text, pens, tables, documents and pictures. Pick one, then click the board to place it." },
        templates: { title: "Templates", body: "Ready-made boards for briefs, site analysis, crits, roadmaps and more. Add one to this board or start a new board from it." },
        plugins: { title: "Plug-ins", body: "Tracing paper, bubble diagrams, site analysis, AI render and more. Pin the ones you use so they sit on the toolbar." },
        chat: { title: "Board chat", body: "Talk with everyone on this board, send voice messages, and start a voice or video call from the phone button." },
        chatPhone: { title: "Chat, comments and more", body: "Board chat, comments, voting and the board menu are under this button. Calls are the phone button next to it." },
        share: { title: "Share", body: "Invite your team or send a link. Everyone edits together and sees each other's cursors." },
      },
      menu: "Show tips again",
    },
  },
};

export type OnboardingCopy = (typeof ONBOARDING_COPY)["en"];

/** The copy for a language, falling back to English for languages without a translation yet. */
export function onboardingCopy(lang?: string | null): OnboardingCopy {
  const key = (lang ?? "en").slice(0, 2).toLowerCase() as keyof typeof ONBOARDING_COPY;
  return ONBOARDING_COPY[key] ?? ONBOARDING_COPY.en;
}

/** Fills {name} placeholders: fill("Step {n}", { n: 2 }) is "Step 2". */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));
}
