// German and Spanish wording for every message, keyed by the English text: { "English": ["Deutsch", "Español"] }.
// Split by area only to keep the files readable; all are merged into one table.
import { APP } from "./app";
import { CATALOG } from "./catalog";
import { LANDING } from "./landing";
import { MATERIALS } from "./materials";
import { MODELS } from "./models";
import { SLIDES } from "./slides";
import { TEMPLATES } from "./templates";

export type Catalog = Record<string, readonly [de: string, es: string]>;

// SLIDES comes first, so wording the app already has for a shared word (Agenda, Medium, Next) is kept.
export const MESSAGES: Catalog = { ...SLIDES, ...MATERIALS, ...TEMPLATES, ...CATALOG, ...LANDING, ...MODELS, ...APP };
