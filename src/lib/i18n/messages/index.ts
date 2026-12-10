// German and Spanish wording for every message, keyed by the English text: { "English": ["Deutsch", "Español"] }.
// Split by area only to keep the files readable; all are merged into one table.
import { APP } from "./app";
import { CATALOG } from "./catalog";
import { LANDING } from "./landing";
import { MATERIALS } from "./materials";
import { MODELS } from "./models";
import { TEMPLATES } from "./templates";

export type Catalog = Record<string, readonly [de: string, es: string]>;

export const MESSAGES: Catalog = { ...MATERIALS, ...TEMPLATES, ...CATALOG, ...LANDING, ...MODELS, ...APP };
