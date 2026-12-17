import { Box, Clapperboard, ClipboardList, Layers, LayoutGrid, Library, MapPinned, Network, Palette, Pipette, Sparkles, type LucideIcon } from "lucide-react";

/** The board's plug-ins: tools for architects that open in a panel of their own from the Plug-ins button. */
export type PluginId = "bubbles" | "rooms" | "trace" | "site" | "materials" | "crit" | "precedents" | "render" | "movies" | "swatches" | "keystone";

/** The shelves of the plug-in marketplace, in the order they are shown. */
export type PluginCategory = "program" | "drawing" | "site" | "materials" | "review" | "visualize" | "media";

export const PLUGIN_CATEGORIES: { id: PluginCategory; name: string; description: string }[] = [
  { id: "program", name: "Program & planning", description: "From the brief to rooms, areas and how they relate." },
  { id: "drawing", name: "Drawing & plans", description: "Work over plans and compare their versions." },
  { id: "site", name: "Site & context", description: "Where the project sits: maps, north and the sun." },
  { id: "materials", name: "Materials & references", description: "Finishes, samples and the precedents behind the design." },
  { id: "review", name: "Review & presentation", description: "Pin work up, decide and keep a record." },
  { id: "visualize", name: "AI & visualization", description: "Renders and pictures made from your drawings." },
  { id: "media", name: "Film & media", description: "Movies and other references from outside architecture." },
];

export type PluginInfo = {
  id: PluginId;
  name: string;
  description: string;
  icon: LucideIcon;
  category: PluginCategory;
  /** What it does, one short line each, shown on its page in the marketplace. */
  points: string[];
  /** An outside account it uses, if any. */
  needs?: string;
  /** Its section on the public Extensions page. */
  learnMore: string;
};

export const PLUGINS: PluginInfo[] = [
  {
    id: "render", name: "AI render", icon: Sparkles, category: "visualize", learnMore: "/extensions#ai-render",
    description: "Turn a sketch, massing model or photo into renders in a chosen look, make variations, repaint marked parts and upscale.",
    points: [
      "Eight looks, from daylight and dusk to watercolor and collage",
      "Follow the drawing exactly, loosely, or in between",
      "Up to four options at once, then variations",
      "AI image nodes: press + on a picture or note to chain references, prompts and results on the board",
      "Circle a part with the pen and repaint just that part",
      "Upscale 2× with Magnific, for print",
    ],
    needs: "Renders with the studio's account, or your own Magnific",
  },
  {
    id: "bubbles", name: "Bubble diagram", icon: Network, category: "program", learnMore: "/extensions#bubble-diagram",
    description: "Rooms from a program as bubbles sized to their area, linked by how they relate, downloaded for Keystone's massing.",
    points: [
      "Paste the room program; each room becomes a bubble sized to its area",
      "Must be next to, nice to be near, or keep apart",
      "Send the program and adjacencies to Keystone, or download them",
    ],
  },
  {
    id: "keystone", name: "Keystone", icon: Box, category: "program", learnMore: "/extensions",
    description: "Bring a Keystone project onto the board: its live 3D model with the parts you choose, its room program as tables, and its boards.",
    points: [
      "Pick any project of your Keystone account",
      "The live 3D model with or without structure, facade, landscape and surroundings",
      "The room program and its areas by group as board tables",
      "A shortcut to send the project's boards and views here",
    ],
    needs: "Your own Keystone account",
  },
  {
    id: "rooms", name: "Room schedule", icon: ClipboardList, category: "program", learnMore: "/extensions#room-schedule",
    description: "Name measured rooms and keep a schedule of their areas, checked against the program.",
    points: [
      "Room tags with area and perimeter",
      "A schedule table that updates in one click",
      "Rooms more than 10% over or under the program are marked",
    ],
  },
  {
    id: "trace", name: "Tracing paper", icon: Layers, category: "drawing", learnMore: "/extensions#tracing-paper",
    description: "Lay plan versions over each other in colored lines, fade between them, or sketch on a sheet of trace.",
    points: [
      "Stack plans at the same real scale",
      "A color, opacity slider and hide button per layer",
      "Add a sheet of yellow trace to sketch on",
    ],
  },
  {
    id: "site", name: "Site analysis", icon: MapPinned, category: "site", learnMore: "/extensions#site-analysis",
    description: "A scaled site map, the sun path, a north arrow and the sun's angles through the year, for any address.",
    points: [
      "A north-up site map at its real scale, ready to measure",
      "The sun path for the site's latitude",
      "Daylight hours, noon sun height, sunrise and sunset bearings",
    ],
    needs: "Maps come from OpenStreetMap",
  },
  {
    id: "materials", name: "Material board", icon: Palette, category: "materials", learnMore: "/extensions#material-board",
    description: "Swatches with finish, supplier and cost, tags that place them on plans, and a finishes schedule.",
    points: [
      "A textured starter library: wood, stone, brick, metal, glass…",
      "Codes M01, M02… on every swatch",
      "A finishes schedule with how often each is used",
    ],
  },
  {
    id: "swatches", name: "Color swatches", icon: Pipette, category: "materials", learnMore: "/extensions#color-swatches",
    description: "Pull a palette from any picture, pick colors anywhere on the board with an eyedropper, and add them as swatches with HEX and RGB. With AI, pull a picture's materials out as texture swatches and cut out its furniture.",
    points: [
      "The 5 to 8 main colors of a photo, render or sample, as a strip under it",
      "An eyedropper for anything on the board, with a magnifier on phones",
      "Every swatch shows its HEX and RGB; tap to copy",
      "Picked colors join the color menus as board colors",
      "A picture's materials as texture swatches, and its furniture as cutouts",
    ],
  },
  {
    id: "crit", name: "Crit wall", icon: LayoutGrid, category: "review", learnMore: "/extensions#crit-wall",
    description: "Pin sheets up as a wall, stamp them approved, revise or question, and keep a decision log.",
    points: [
      "Approved, Revise or Question, with a note",
      "A decision log of every verdict, who gave it and when",
      "Present the wall frame by frame",
    ],
  },
  {
    id: "precedents", name: "Precedents", icon: Library, category: "materials", learnMore: "/extensions#precedents",
    description: "Clip reference pictures with their source, credit and tags, and arrange them by theme.",
    points: [
      "Project, architect, year, source and photo credit as the caption",
      "Tags on every precedent",
      "Arrange them in columns by tag",
    ],
  },
  {
    id: "movies", name: "Movies", icon: Clapperboard, category: "media", learnMore: "/extensions#movies",
    description: "Search movies or paste IMDb, Letterboxd or MUBI links, and add them as cards with the poster, ratings and details.",
    points: [
      "Search by title, or paste one or many IMDb, Letterboxd or MUBI links",
      "Ratings from IMDb, Letterboxd, MUBI, Rotten Tomatoes and Metacritic",
      "Release date, director, cinematography, awards, languages and running time",
      "Lay the board's movies out as a grid or a list, by title, year or rating",
    ],
    needs: "Your own free TMDB key (movie data and posters)",
  },
];

const IDS = new Set<string>(PLUGINS.map((p) => p.id));
export const isPluginId = (id: string): id is PluginId => IDS.has(id);

/** The plug-ins a workspace has, given the ones its admins took out. New plug-ins arrive added. */
export function addedPlugins(removed: readonly string[]): PluginId[] {
  return PLUGINS.filter((p) => !removed.includes(p.id)).map((p) => p.id);
}

/** A person's pinned plug-ins that this workspace has added, in the order they pinned them. */
export function pinnedShown(pinned: readonly string[], added?: readonly PluginId[]): PluginId[] {
  return pinned.filter((id): id is PluginId => isPluginId(id) && (!added || added.includes(id)));
}

/** The pins after pinning or unpinning one: new pins go last and unknown ids are dropped. */
export function togglePin(pinned: readonly string[], id: PluginId, pin: boolean): PluginId[] {
  const kept = pinned.filter((p): p is PluginId => isPluginId(p) && p !== id);
  return pin ? [...kept, id] : kept;
}
