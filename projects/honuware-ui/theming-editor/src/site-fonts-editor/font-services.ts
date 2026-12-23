import { SiteFontSourceAdmin } from '@honuware/ui/access';

/** A font service's details, filled in ready to add. All of them can be edited after. */
export interface FontService {
  label: string;
  hint: string;
  source: Omit<SiteFontSourceAdmin, 'id'>;
  /** How this service writes a family and its weights. */
  specExample: string;
}

export const FONT_SERVICES: readonly FontService[] = [
  {
    label: 'Google Fonts',
    hint: 'Every family is free to use. Visitors\' browsers ask Google for the files.',
    source: {
      source_key: 'google',
      display_name: 'Google Fonts',
      base_url: 'https://fonts.googleapis.com/css2',
      query_suffix: 'display=swap',
      preconnect_lines: 'https://fonts.googleapis.com|false\nhttps://fonts.gstatic.com|true',
    },
    specExample: 'family=Barlow:ital,wght@0,400;0,700;1,400',
  },
  {
    label: 'Bunny Fonts',
    hint: 'The same families as Google Fonts, from a service that sets no cookies.',
    source: {
      source_key: 'bunny',
      display_name: 'Bunny Fonts',
      base_url: 'https://fonts.bunny.net/css',
      query_suffix: 'display=swap',
      preconnect_lines: 'https://fonts.bunny.net|true',
    },
    specExample: 'family=Barlow:400,700',
  },
  {
    label: 'Something else',
    hint: 'Any service that gives a CSS stylesheet over https.',
    source: {
      source_key: 'fonts',
      display_name: '',
      base_url: 'https://',
      query_suffix: '',
      preconnect_lines: '',
    },
    specExample: 'family=YourFont:wght@400;700',
  },
];
