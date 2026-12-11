// Puts the BY5 call-to-action wording from js/config.js (by5CtaText) on the page.
// One place to change it: the day BY5 ships this tool inside its app, set by5CtaText to
// "Get this free in BY5" (or similar). Until then keep it honest: BY5 does not include this tool.

/** Set the element's text to config.by5CtaText. Returns the text used ('' when none). */
export function applyBy5Cta(el, config) {
  const text = String((config && config.by5CtaText) || '').trim();
  if (el && text) el.textContent = text;
  return text;
}
