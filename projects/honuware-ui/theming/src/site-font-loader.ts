import { SiteFonts } from '@honuware/ui/access';

import { fontFaceRule, isSafeFontUrl } from './theme-safety';

/** The site's own fonts, or the ones a font page is previewing. */
export type FontBatch = 'site' | 'preview';

/**
 * Loads fonts by adding to `<head>`: a preconnect per host, a stylesheet per
 * font service, and one `<style>` of `@font-face` rules for uploaded files. An
 * address that isn't allowed costs that font, never the page.
 */
export class SiteFontLoader {
  private readonly nodes: Record<FontBatch, Map<string, HTMLElement>> = {
    site: new Map(), preview: new Map(),
  };

  constructor(private document: Document) {}

  /** Makes the batch exactly these fonts: adds what's new, removes what's gone. */
  show(batch: FontBatch, fonts: SiteFonts): void {
    const wanted = this.nodesFor(fonts);
    const own = this.nodes[batch];
    for (const [key, make] of wanted) {
      if (own.get(key)?.isConnected || this.alreadyThere(batch, key)) continue;
      const node = make();
      node.setAttribute('data-hw-theming', batch);
      this.document.head.appendChild(node);
      own.set(key, node);
    }
    for (const [key, node] of [...own]) {
      if (wanted.has(key)) continue;
      node.remove();
      own.delete(key);
    }
  }

  private nodesFor(fonts: SiteFonts): Map<string, () => HTMLElement> {
    const nodes = new Map<string, () => HTMLElement>();
    for (const { href, crossorigin } of fonts.preconnects) {
      if (!isSafeFontUrl(href)) continue;
      nodes.set(`preconnect ${href}`, () => {
        const link = this.link('preconnect', href);
        // Font files are fetched without cookies, which needs a connection of its own.
        if (crossorigin === true) link.crossOrigin = 'anonymous';
        return link;
      });
    }
    for (const href of fonts.stylesheets) {
      if (isSafeFontUrl(href)) nodes.set(`stylesheet ${href}`, () => this.link('stylesheet', href));
    }
    const rules = fonts.faces.map(fontFaceRule).filter((rule) => rule).join('\n');
    if (rules) {
      nodes.set(`faces ${rules}`, () => {
        const style = this.document.createElement('style');
        style.textContent = rules;
        return style;
      });
    }
    return nodes;
  }

  private link(rel: string, href: string): HTMLLinkElement {
    const link = this.document.createElement('link');
    link.rel = rel;
    link.href = href;
    return link;
  }

  // The page may have come with the link already (the server can write them into
  // it). The site's fonts don't rely on a preview's, which can go at any time.
  private alreadyThere(batch: FontBatch, key: string): boolean {
    if (batch === 'preview' && this.nodes.site.has(key)) return true;
    const [rel, href] = key.split(' ', 2);
    return rel !== 'faces'
      && Array.from(this.document.head.querySelectorAll<HTMLLinkElement>(`link[rel="${rel}"]`))
        .some((link) => !link.hasAttribute('data-hw-theming') && link.getAttribute('href') === href);
  }
}
