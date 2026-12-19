"use client";
import { useEffect } from "react";

/** What gets a leaving motion: the same things that arrive with one (see "Small motion" in globals.css). */
const LEAVES = ".m-pop, .m-panel, .m-scrim, .m-toast";
/** How long a thing takes to leave; a little quicker than it arrives. Must match `.m-leaving` in globals.css. */
const LEAVE_MS = 130;

/**
 * Menus, panels, dialogs and toasts fade away instead of vanishing. They are rendered only while open, in some sixty
 * places, so nothing is left to animate once React has taken one out. Here, when such an element is removed, a lifeless
 * copy of it is put back in its place for a moment and faded out: it looks the same (scroll positions, typed text and
 * drawn canvases are carried over), can't be clicked, focused or found by the page's own lookups, and is taken away when
 * the fade ends. Only things that float over the page are copied, so nothing underneath moves.
 */
export function LeaveMotion() {
  useEffect(() => {
    // Where each scrolled element is: a removed element no longer knows.
    const scrolled = new WeakMap<Element, { top: number; left: number }>();
    const onScroll = (e: Event) => {
      const t = e.target;
      if (t instanceof Element) scrolled.set(t, { top: t.scrollTop, left: t.scrollLeft });
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });

    const ghost = (gone: HTMLElement, parent: Node, before: Node | null) => {
      const copy = gone.cloneNode(true) as HTMLElement;
      const from = [gone, ...gone.querySelectorAll<HTMLElement>("*")], to = [copy, ...copy.querySelectorAll<HTMLElement>("*")];
      const scrolls: [HTMLElement, { top: number; left: number }][] = [];
      for (let i = 0; i < from.length; i++) {
        const a = from[i], b = to[i];
        if (!b) break;
        // Nothing of the page's own should find the copy, and nothing in it should load or play again.
        b.removeAttribute("id");
        for (const name of b.getAttributeNames()) if (name.startsWith("data-")) b.removeAttribute(name);
        if (b instanceof HTMLIFrameElement) { b.removeAttribute("src"); b.removeAttribute("srcdoc"); }
        if (b instanceof HTMLMediaElement) { b.removeAttribute("autoplay"); b.muted = true; }
        if (a instanceof HTMLInputElement && b instanceof HTMLInputElement) { b.removeAttribute("name"); b.value = a.value; b.checked = a.checked; }
        else if (a instanceof HTMLTextAreaElement && b instanceof HTMLTextAreaElement) b.value = a.value;
        else if (a instanceof HTMLSelectElement && b instanceof HTMLSelectElement) b.selectedIndex = a.selectedIndex;
        else if (a instanceof HTMLCanvasElement && b instanceof HTMLCanvasElement && a.width && a.height) {
          try { b.getContext("2d")?.drawImage(a, 0, 0); } catch { /* a canvas that can't be read stays blank */ }
        }
        const s = scrolled.get(a);
        if (s && (s.top || s.left)) scrolls.push([b, s]);
      }
      copy.classList.add("m-leaving");
      copy.setAttribute("aria-hidden", "true");
      copy.inert = true;
      try { parent.insertBefore(copy, before && before.parentNode === parent ? before : null); } catch { return; }
      // Something in the flow of the page would push its neighbours about on its way out: only what floats is shown leaving.
      const pos = getComputedStyle(copy).position;
      if (pos !== "absolute" && pos !== "fixed") { copy.remove(); return; }
      for (const [el, s] of scrolls) { el.scrollTop = s.top; el.scrollLeft = s.left; }
      const done = () => copy.remove();
      copy.addEventListener("animationend", (e) => { if (e.target === copy) done(); });
      setTimeout(done, LEAVE_MS + 120);
    };

    const mo = new MutationObserver((records) => {
      for (const r of records) {
        if (!r.removedNodes.length || !(r.target as Node).isConnected) continue;
        for (const n of r.removedNodes) {
          if (!(n instanceof HTMLElement) || n.isConnected || n.classList.contains("m-leaving")) continue;
          // Some menus sit in a wrapper that places them: the wrapper goes, and leaves, with its menu.
          if (!n.matches(LEAVES) && !n.querySelector(`:scope > :is(${LEAVES})`)) continue;
          ghost(n, r.target, r.nextSibling);
        }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { mo.disconnect(); document.removeEventListener("scroll", onScroll, { capture: true }); };
  }, []);
  return null;
}
