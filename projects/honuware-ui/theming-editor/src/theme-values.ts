import { isSafeThemeValue } from '@honuware/ui/theming';

/**
 * What the app's stylesheet makes of these custom properties when only
 * `overrides` are set: a role that points at a ramp's step follows the step.
 *
 * The page's own overrides are written on `<html>`, so they're taken off, the
 * browser is asked, and they're put back before it can draw anything.
 */
export function resolveThemeValues(
  document: Document, properties: string[], overrides: Record<string, string>,
): Record<string, string> {
  const root = document.documentElement;
  const before = root.style.cssText;
  // Without this, anything with a color transition would start one.
  const still = document.createElement('style');
  still.textContent = '*, ::before, ::after { transition: none !important; }';
  document.head.appendChild(still);
  try {
    for (const property of properties) root.style.removeProperty(property);
    for (const [property, value] of Object.entries(overrides)) {
      if (isSafeThemeValue(value)) root.style.setProperty(property, value);
    }
    const computed = getComputedStyle(root);
    return Object.fromEntries(
      properties.map((property) => [property, computed.getPropertyValue(property).trim()]));
  } finally {
    root.style.cssText = before;
    // Reading a color settles the old values while transitions are still off.
    void getComputedStyle(root).color;
    still.remove();
  }
}
