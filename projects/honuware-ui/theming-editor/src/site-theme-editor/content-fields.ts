import { SiteThemeField } from '@honuware/ui/access';

interface ContentField {
  label: string;
  hint?: string;
}

const IMAGE_HINT = 'An https:// address, or /api/site_asset/ and the name of an image from a theme file.';

const BRAND: Record<string, ContentField> = {
  site_browser_title: { label: 'Browser tab title' },
  site_logo_alt: { label: 'Logo description', hint: 'What the logo is, for someone who can\'t see it.' },
  site_favicon_url: {
    label: 'Browser tab icon',
    hint: `Square, at least 32 by 32 pixels. ${IMAGE_HINT} Blank uses the built-in icon.`,
  },
  site_contact_email: { label: 'Contact email' },
  site_address_lines: { label: 'Address', hint: 'One line per row.' },
  site_social_links: { label: 'Social links', hint: 'One per row: the name, a |, then the address.' },
};

const COPY: Record<string, ContentField> = {
  site_hero_headline: { label: 'Home page headline' },
  site_hero_subline: { label: 'Line under the headline' },
  site_hero_image_url: { label: 'Home page image', hint: IMAGE_HINT },
  site_tagline_lines: { label: 'Tagline', hint: 'One line per row.' },
  site_tagline_image_url: {
    label: 'Tagline image', hint: `Shown in place of the written tagline. ${IMAGE_HINT}`,
  },
  site_about_heading: { label: 'About page heading' },
  site_about_markdown: { label: 'About page text', hint: 'Markdown: **bold**, # Heading, - list.' },
  site_start_intro: { label: 'Getting started introduction' },
  site_membership_blurb: { label: 'Membership description' },
};

/**
 * The content fields of the Brand and Copy tabs, in order. One this library
 * doesn't know goes at the end of Copy: whatever the server has can be edited.
 */
export function arrangeContent(
  fields: SiteThemeField[], hidden: readonly string[],
): { brand: SiteThemeField[]; copy: SiteThemeField[] } {
  const shown = fields.filter((field) => !hidden.includes(field.key));
  const pick = (keys: string[]) =>
    keys.flatMap((key) => shown.find((field) => field.key === key) ?? []);
  const others = shown.filter((field) => !(field.key in BRAND) && !(field.key in COPY));
  return { brand: pick(Object.keys(BRAND)), copy: [...pick(Object.keys(COPY)), ...others] };
}

export function contentLabel(key: string): string {
  const known = BRAND[key] ?? COPY[key];
  if (known) return known.label;
  const words = key.replace(/^site_/, '').replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function contentHint(key: string): string {
  return (BRAND[key] ?? COPY[key])?.hint ?? '';
}
