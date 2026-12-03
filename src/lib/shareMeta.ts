import type { Metadata } from "next";

/** The public site's name as it reads in link previews. */
export const SITE_NAME = "Schematrace";

/** The link preview picture (made by scripts/make-icons.py): the logo small and centred on a
 *  1200x630 white card. Apps that crop it to a square thumbnail (WhatsApp, iMessage) still get
 *  a margin round the logo, instead of the bare icon stretched edge to edge. Bump ?v= when the
 *  picture changes, so chat apps fetch it again. */
const IMAGE = { url: "/og.png?v=1", width: 1200, height: 630, alt: SITE_NAME, type: "image/png" };

/** Site-wide Open Graph and Twitter tags, for the root layout. */
export const SHARE_DEFAULTS: Pick<Metadata, "openGraph" | "twitter"> = {
  openGraph: { type: "website", siteName: SITE_NAME, images: [IMAGE] },
  twitter: { card: "summary_large_image", images: [IMAGE] },
};

/** A page's title and description, plus the share tags with its own title. A page's
 *  `openGraph` and `twitter` replace the layout's whole, so this repeats the picture. */
export function shareMeta(title: string, description: string): Metadata {
  return {
    title,
    description,
    openGraph: { ...SHARE_DEFAULTS.openGraph, title, description },
    twitter: { ...SHARE_DEFAULTS.twitter, title, description },
  };
}
