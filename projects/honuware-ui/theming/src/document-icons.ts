const HOME_SCREEN_ICON_URL = '/api/site_icon/192';

/** The attributes changed here, so each can go back to what the page came with. */
const CHANGED = ['href', 'type', 'sizes', 'content'] as const;

/**
 * The parts of a site's look a browser shows outside the page: the tab icon,
 * the home-screen icon and the color of a phone's own bar. Each remembers what
 * the page came with, and goes back to it when the site has none.
 */
export class DocumentIcons {
  private favicon = '';
  private homeScreenIcon = '';
  private readonly bundled = new Map<Element, (string | null)[]>();
  private readonly added = new Set<Element>();

  constructor(private document: Document) {}

  /**
   * A broken icon link shows nothing, and says nothing, so the bundled icon
   * stays until the site's has loaded. The address has been checked already.
   */
  setFavicon(url: string): void {
    if (url === this.favicon) return;
    this.favicon = url;
    this.restore('link[rel~="icon"]');
    if (!url) return;
    this.whenLoaded(url, () => {
      if (url !== this.favicon) return;
      // Every one: a browser may pick any of them.
      for (const link of this.find('link[rel~="icon"]', 'link', { rel: 'icon' })) {
        this.change(link, { href: url, type: null, sizes: null });
      }
    });
  }

  /**
   * The server makes the icon from a PNG or JPEG it holds, and answers 404 for
   * any other logo, so nothing is asked for those.
   */
  setHomeScreenIcon(logoUrl: string): void {
    const logo = /^\/api\/site_asset\/[^?]+\.(png|jpe?g)(\?.*)?$/i.test(logoUrl) ? logoUrl : '';
    if (logo === this.homeScreenIcon) return;
    this.homeScreenIcon = logo;
    this.restore('link[rel="apple-touch-icon"]');
    if (!logo) return;
    this.whenLoaded(HOME_SCREEN_ICON_URL, () => {
      if (logo !== this.homeScreenIcon) return;
      const links = this.find('link[rel="apple-touch-icon"]', 'link', { rel: 'apple-touch-icon' });
      for (const link of links) this.change(link, { href: HOME_SCREEN_ICON_URL, sizes: '192x192' });
    });
  }

  setThemeColor(color: string): void {
    if (!color) {
      this.restore('meta[name="theme-color"]');
      return;
    }
    for (const tag of this.find('meta[name="theme-color"]', 'meta', { name: 'theme-color' })) {
      this.change(tag, { content: color });
    }
  }

  /** The page's tags, or a new one when it has none. */
  private find(selector: string, tag: string, attributes: Record<string, string>): Element[] {
    const found = Array.from(this.document.head.querySelectorAll(selector));
    if (found.length) return found;
    const made = this.document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, value);
    this.document.head.appendChild(made);
    this.added.add(made);
    return [made];
  }

  private change(element: Element, attributes: Record<string, string | null>): void {
    if (!this.bundled.has(element)) {
      this.bundled.set(element, CHANGED.map((name) => element.getAttribute(name)));
    }
    for (const [name, value] of Object.entries(attributes)) this.write(element, name, value);
  }

  private restore(selector: string): void {
    for (const element of Array.from(this.document.head.querySelectorAll(selector))) {
      const before = this.bundled.get(element);
      this.bundled.delete(element);
      if (this.added.delete(element)) {
        element.remove();
      } else if (before) {
        CHANGED.forEach((name, i) => this.write(element, name, before[i]));
      }
    }
  }

  private write(element: Element, name: string, value: string | null): void {
    if (value === null) element.removeAttribute(name);
    else element.setAttribute(name, value);
  }

  private whenLoaded(url: string, then: () => void): void {
    const probe = this.document.createElement('img');
    probe.addEventListener('load', then);
    probe.src = url;
  }
}
