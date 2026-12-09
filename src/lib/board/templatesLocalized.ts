import { tr } from "@/lib/i18n";
import { TEMPLATE_GROUPS, type TemplateInfo } from "./templates";

/** A built-in template with its name and description in the page's language; the English name still matches searches. */
export const localizeTemplate = (t: TemplateInfo): TemplateInfo =>
  ({ ...t, name: tr(t.name), description: tr(t.description), keywords: [t.keywords, t.name].filter(Boolean).join(" ") });

/** The gallery's groups and categories in the page's language. */
export const localizedGroups = () =>
  TEMPLATE_GROUPS.map((g) => ({ title: tr(g.title), items: g.items.map((c) => ({ ...c, name: tr(c.name) })) }));
