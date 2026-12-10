// A way for other board tools (the camera tool, AI image nodes) to get a picture of a 3D model as it is being looked at.
// A model that isn't open is drawn on the board as its poster, an ordinary picture, so a screenshot of the board already
// has it; an open one registers itself here while it is open.

type Capture = (width?: number, height?: number, background?: string | null) => Promise<Blob>;
const open = new Map<string, Capture>();

/** Called by the viewer while a model is open. Returns the function that takes it away again. */
export function registerModelCapture(id: string, capture: Capture) {
  open.set(id, capture);
  return () => { if (open.get(id) === capture) open.delete(id); };
}

/**
 * The current view of an open model (by its item id): a JPEG on `background` (white unless given), or with `null` a WebP on
 * a see-through background. Null when that model isn't open.
 */
export function captureModelView(id: string, width?: number, height?: number, background: string | null = "#ffffff"): Promise<Blob> | null {
  return open.get(id)?.(width, height, background) ?? null;
}
