import { SiteThemeField } from '@honuware/ui/access';

import { arrangeContent, contentHint, contentLabel } from './content-fields';

const field = (key: string): SiteThemeField => ({ key, type: 'line', value: '', is_set: false });
const keys = (fields: SiteThemeField[]) => fields.map((f) => f.key);

describe('content-fields', () => {
  it('puts fields on their tab in its order, and one it does not know at the end of Copy', () => {
    const { brand, copy } = arrangeContent(
      ['site_new_thing', 'site_about_heading', 'site_logo_alt', 'site_hero_headline', 'site_browser_title'].map(field), []);
    expect(keys(brand)).toEqual(['site_browser_title', 'site_logo_alt']);
    expect(keys(copy)).toEqual(['site_hero_headline', 'site_about_heading', 'site_new_thing']);
  });

  it('leaves out the ones the app hides, known or not', () => {
    const { brand, copy } = arrangeContent(
      ['site_new_thing', 'site_logo_alt', 'site_hero_headline'].map(field), ['site_new_thing', 'site_logo_alt']);
    expect(keys(brand)).toEqual([]);
    expect(keys(copy)).toEqual(['site_hero_headline']);
  });

  it('never shows a raw key', () => {
    expect(contentLabel('site_browser_title')).toBe('Browser tab title');
    expect(contentLabel('site_new_thing')).toBe('New thing');
    expect(contentHint('site_address_lines')).toContain('One line per row');
    expect(contentHint('site_new_thing')).toBe('');
  });
});
