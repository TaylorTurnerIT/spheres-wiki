/**
 * Scroll a jump target to the top of the viewport, then align once more after
 * nearby `content-visibility` blocks have taken their real height. The first
 * scroll alone can land far from the target. Shared by sphere anchors and the
 * catalog A–Z strip. A newer call cancels the pending scrolls of older ones,
 * so rapid jumps never snap back to an earlier target.
 */
let scrollToken = 0;

export function scrollToAnchor(target: HTMLElement): void {
  const token = ++scrollToken;
  const scroll = () => {
    if (token !== scrollToken) return;
    if (target.isConnected && typeof target.scrollIntoView === "function") {
      target.scrollIntoView({ block: "start" });
    }
  };
  if (typeof requestAnimationFrame !== "function") {
    scroll();
    return;
  }
  requestAnimationFrame(() => {
    scroll();
    requestAnimationFrame(() => requestAnimationFrame(scroll));
  });
}
