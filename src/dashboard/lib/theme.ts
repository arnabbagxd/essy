/** Calls back when light or dark mode changes, for drawings that read the colours themselves. */
export function onThemeChange(run: () => void): () => void {
  const seen = new MutationObserver(run);
  seen.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => seen.disconnect();
}
export const themeColor = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
