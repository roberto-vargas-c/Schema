// The Rhino plug-in's installers (rhino/ in this repository), offered on the profile page. They are Rhino packages
// (.yak): dragged onto a Rhino window, Rhino installs them. rhino/pack.sh builds them into public/downloads.

/** The plug-in's version: the <Version> of rhino/SchemaRhino/SchemaRhino.csproj. */
export const RHINO_PLUGIN_VERSION = "1.0.0";

/** One installer per Rhino version; the file name is the one Rhino's package manager expects. */
export const RHINO_DOWNLOADS = [8, 9].map((rhino) => {
  const file = `schematrace-${RHINO_PLUGIN_VERSION}-rh${rhino}_0-any.yak`;
  return { rhino, file, href: `/downloads/${file}` };
});
