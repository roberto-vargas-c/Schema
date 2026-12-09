import { tr } from "@/lib/i18n";
import { PLUGINS, PLUGIN_CATEGORIES, type PluginInfo } from "./registry";

/** The plug-ins with their names, descriptions and points in the page's language. */
export const localizedPlugins = (): PluginInfo[] =>
  PLUGINS.map((p) => ({ ...p, name: tr(p.name), description: tr(p.description), points: p.points.map((x) => tr(x)), needs: p.needs && tr(p.needs) }));

/** The marketplace shelves in the page's language. */
export const localizedCategories = () => PLUGIN_CATEGORIES.map((c) => ({ ...c, name: tr(c.name), description: tr(c.description) }));
