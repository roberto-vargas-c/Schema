// Pictures over the board's file limit: they can be made smaller to fit (high or medium quality), or the original can be
// kept in a folder on the board to download. What each picture allows is worked out here.

export type HeavyChoice = "high" | "medium" | "folder";

/** Whether a file is a picture, by its type or its name (browsers give some formats no type). */
export function isPicture(f: { name: string; type: string }) {
  return /^image\//.test(f.type) || /\.(png|jpe?g|gif|webp|avif|bmp|svg|tiff?|heic|heif)$/i.test(f.name);
}

/**
 * What can be done with a picture over the limit. GIFs and SVGs can't be made smaller here (they'd lose their animation
 * or sharpness), and an original is only kept where the deployment stores files that large (`keepMaxBytes`).
 */
export function heavyPictureOptions(f: { name: string; type: string; size: number }, limits: { maxBytes: number; keepMaxBytes: number }) {
  const fixed = /^image\/(gif|svg\+xml)$/.test(f.type) || /\.(gif|svg)$/i.test(f.name);
  return { reduce: !fixed, keep: limits.keepMaxBytes > limits.maxBytes && f.size <= limits.keepMaxBytes };
}

/** What a choice does with each picture: made smaller, kept in the folder, or left out. */
export function splitHeavyPictures<F extends { name: string; type: string; size: number }>(files: F[], choice: HeavyChoice | null, limits: { maxBytes: number; keepMaxBytes: number }) {
  const reduce: F[] = [], keep: F[] = [], left: F[] = [];
  for (const f of files) {
    const can = heavyPictureOptions(f, limits);
    if (choice === "folder" && can.keep) keep.push(f);
    else if ((choice === "high" || choice === "medium") && can.reduce) reduce.push(f);
    else left.push(f);
  }
  return { reduce, keep, left };
}
