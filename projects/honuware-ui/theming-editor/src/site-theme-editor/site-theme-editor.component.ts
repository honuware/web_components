import { DOCUMENT, NgStyle, NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ContentChildren,
  Inject,
  Input,
  OnInit,
  QueryList,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatTabsModule } from '@angular/material/tabs';
import { RouterLink } from '@angular/router';
import {
  HONUWARE_SITE_THEME_ACCESS,
  SiteThemeAccess,
  SiteThemeAdmin,
  SiteThemeField,
  SiteThemeFontFamily,
  SiteThemeGroup,
} from '@honuware/ui/access';
import { SiteBrandingService, isSafeThemeValue, isThemeProperty } from '@honuware/ui/theming';

import { ColorPickerComponent } from '../color-picker/color-picker.component';
import { resolveCssColor } from '../color-picker/css-color-names';
import { CONTRAST_PAIRS, READABLE_CONTRAST, contrastRatio, formatRatio } from '../contrast';
import { FONT_WEIGHTS, fontStack } from '../font-weights';
import { LoadProblemComponent } from '../load-problem/load-problem.component';
import { LoadProblem, loadProblemFrom, refusalFrom } from '../theme-errors';
import { resolveThemeValues } from '../theme-values';
import { ThemeFileComponent } from '../theme-file/theme-file.component';
import { arrangeContent, contentHint, contentLabel } from './content-fields';
import { SizeUnit, sizeIn, typedSize } from './font-size';
import { SiteThemeTabDirective } from './site-theme-tab.directive';

interface Contrast {
  ratio: string;
  readable: boolean;
  /** The other color, by its CSS name. */
  against: string;
}

type Section = 'brand' | 'copy' | 'colors' | 'fonts' | 'other' | 'file';

/**
 * Where an administrator changes a site's look: its words, colors and fonts,
 * and the whole of it as one file. Put it on a page only administrators reach;
 * the server refuses anyone else, and it says so.
 *
 * It needs `provideHonuwareTheming()`.
 */
@Component({
  selector: 'hw-site-theme-editor',
  standalone: true,
  imports: [
    NgStyle, NgTemplateOutlet, FormsModule, RouterLink, MatButtonModule, MatButtonToggleModule,
    MatFormFieldModule, MatIconModule, MatInputModule, MatProgressSpinnerModule, MatSelectModule,
    MatTabsModule, ColorPickerComponent, LoadProblemComponent, ThemeFileComponent,
  ],
  templateUrl: './site-theme-editor.component.html',
  styleUrls: ['./site-theme-editor.component.scss'],
})
export class SiteThemeEditorComponent implements OnInit {
  /** Content fields the app has no use for, by key, such as `site_membership_blurb`. */
  @Input() set hiddenFields(keys: readonly string[]) {
    this.hidden = keys;
    this.arrange();
  }

  /** The app's page with `hw-site-fonts-editor` on it, to link to. */
  @Input() fontsLink: string | null = null;

  @ContentChildren(SiteThemeTabDirective) extraTabs!: QueryList<SiteThemeTabDirective>;

  loading = true;
  problem: LoadProblem | null = null;
  saving = false;
  error = '';
  saved = false;
  tabIndex = 0;

  /** What's in each field, by key. */
  values: Record<string, string> = {};
  brandFields: SiteThemeField[] = [];
  copyFields: SiteThemeField[] = [];
  themeFields: SiteThemeField[] = [];
  fontFamilies: SiteThemeFontFamily[] = [];

  readonly colorGroups: { id: SiteThemeGroup; label: string; about: string }[] = [
    { id: 'brand', label: 'Brand', about: 'The colors that make the site yours.' },
    { id: 'surface', label: 'Surfaces and text', about: 'Pages, cards, text and the lines between them.' },
    {
      id: 'status', label: 'Status',
      about: 'What "done", "check this", "stopped" and "note" look like. The meanings are fixed; the shades are yours.',
    },
    { id: 'shell', label: 'Header and footer', about: 'The band at the top and bottom of every page.' },
    {
      id: 'palette', label: 'Color ramps',
      about: 'The shades the colors above are made from. Changing one changes every color that uses it.',
    },
  ];
  readonly weights = FONT_WEIGHTS.map(({ value, label }) => ({ value: String(value), label }));
  readonly neededContrast = READABLE_CONTRAST;
  readonly label = contentLabel;
  readonly hint = contentHint;

  sizeUnit: SizeUnit = 'rem';
  /** Shown as typed until it's left: "1.0" on the way to "1.05" isn't "1". */
  sizeBeingTyped: { key: string; text: string } | null = null;
  previewText: string;

  private hidden: readonly string[] = [];
  private admin: SiteThemeAdmin = { content: [], theme: [], font_families: [] };
  private stored: Record<string, string> = {};
  /** Each design value by its CSS name: the stylesheet's own, and with what's typed here. */
  private defaults: Record<string, string> = {};
  private effective: Record<string, string> = {};
  /** The design values with what's typed here, for the samples. */
  sampleStyle: Record<string, string> = {};
  contrasts: Record<string, Contrast> = {};

  constructor(
    @Inject(HONUWARE_SITE_THEME_ACCESS) private access: SiteThemeAccess,
    private branding: SiteBrandingService,
    @Inject(DOCUMENT) private document: Document,
  ) {
    this.previewText = branding.config.displayName || 'The quick brown fox';
  }

  ngOnInit(): void {
    this.load();
  }

  /** `quiet` leaves the page up meanwhile, with whatever it's saying. */
  load(quiet = false): void {
    this.loading = !quiet;
    this.problem = null;
    this.access.getTheme().subscribe({
      next: (admin) => {
        this.show(admin);
        this.loading = false;
      },
      error: (error) => {
        this.problem = loadProblemFrom(error);
        this.loading = false;
      },
    });
  }

  private show(admin: SiteThemeAdmin): void {
    this.admin = admin;
    this.fontFamilies = admin.font_families;
    // The names go into the samples' styles, so one that isn't a custom property
    // would restyle the page itself. The editor leaves that field out.
    this.themeFields = admin.theme.filter((field) => isThemeProperty(field.css_variable ?? ''));
    this.stored = Object.fromEntries([...admin.content, ...admin.theme].map((f) => [f.key, f.value]));
    this.values = { ...this.stored };
    this.arrange();
    this.defaults = resolveThemeValues(this.document, this.properties(), {});
    this.follow();
  }

  private arrange(): void {
    const { brand, copy } = arrangeContent(this.admin.content, this.hidden);
    this.brandFields = brand;
    this.copyFields = copy;
  }

  inGroup(group: SiteThemeGroup): SiteThemeField[] {
    return this.themeFields.filter((field) => field.group === group);
  }

  // ---- editing ----

  set(field: SiteThemeField, value: string): void {
    this.values[field.key] = value;
    this.saved = false;
    if (field.css_variable) this.follow();
  }

  /** Empty means "use the default". */
  reset(field: SiteThemeField): void {
    this.set(field, '');
  }

  /** Works out what the design values come to, so samples and contrast follow each change. */
  private follow(): void {
    const typed: Record<string, string> = {};
    for (const field of this.themeFields) {
      const value = this.values[field.key].trim();
      if (field.css_variable && field.type !== 'font' && value) typed[field.css_variable] = value;
    }
    this.effective = resolveThemeValues(this.document, this.properties(), typed);
    this.sampleStyle = Object.fromEntries(
      Object.entries(this.effective).filter(([, value]) => isSafeThemeValue(value)));
    for (const field of this.inGroup('font_role')) {
      const stack = this.roleStack(field);
      if (field.css_variable && isSafeThemeValue(stack)) this.sampleStyle[field.css_variable] = stack;
    }
    this.contrasts = Object.fromEntries(this.themeFields.flatMap((field) => {
      const contrast = this.contrastOf(field);
      return contrast ? [[field.key, contrast]] : [];
    }));
  }

  private properties(): string[] {
    return this.themeFields.flatMap((field) => field.css_variable ?? []);
  }

  private contrastOf(field: SiteThemeField): Contrast | null {
    const other = this.themeFields.find((f) => f.key === CONTRAST_PAIRS[field.key]);
    if (!other) return null;
    const [a, b] = [field, other].map((f) => resolveCssColor(this.effectiveValue(f)));
    if (!a || !b) return null;
    const ratio = contrastRatio(a, b);
    return {
      ratio: formatRatio(ratio), readable: ratio >= READABLE_CONTRAST, against: this.tokenName(other),
    };
  }

  /** The value in use: what's typed, or what the stylesheet makes of the rest. */
  effectiveValue(field: SiteThemeField): string {
    return this.values[field.key].trim() || this.effective[field.css_variable ?? ''] || '';
  }

  /** As a color and nothing else: a stored value can be anything. */
  colorOf(field: SiteThemeField): string {
    return resolveCssColor(this.effectiveValue(field));
  }

  /** The name a designer knows it by. */
  tokenName(field: SiteThemeField): string {
    return field.css_variable ?? field.key;
  }

  // ---- fonts ----

  stackOf(family: SiteThemeFontFamily): string {
    return fontStack(family.family, family.fallback);
  }

  roleStack(field: SiteThemeField): string {
    const chosen = this.values[field.key].trim();
    if (!chosen) return this.defaults[field.css_variable ?? ''] ?? '';
    return fontStack(chosen, this.fontFamilies.find((f) => f.family === chosen)?.fallback ?? '');
  }

  defaultFontLabel(field: SiteThemeField): string {
    const [first] = (this.defaults[field.css_variable ?? ''] ?? '').split(',');
    return this.defaultLabel(first.trim().replace(/^["']|["']$/g, ''));
  }

  defaultWeightLabel(field: SiteThemeField): string {
    const weight = this.defaults[field.css_variable ?? ''] ?? '';
    return this.defaultLabel(this.weights.find((w) => w.value === weight)?.label ?? weight);
  }

  private defaultLabel(name: string): string {
    return name ? `Use the default (${name})` : 'Use the default';
  }

  isListedWeight(value: string): boolean {
    return this.weights.some((weight) => weight.value === value);
  }

  isListedFamily(value: string): boolean {
    return this.fontFamilies.some((family) => family.family === value);
  }

  sizeShown(field: SiteThemeField): string {
    if (this.sizeBeingTyped?.key === field.key) return this.sizeBeingTyped.text;
    const value = this.values[field.key];
    return sizeIn(this.sizeUnit, value) ?? value;
  }

  sizePlaceholder(field: SiteThemeField): string {
    const value = this.defaults[field.css_variable ?? ''] ?? '';
    return sizeIn(this.sizeUnit, value) ?? value;
  }

  setSize(field: SiteThemeField, text: string): void {
    this.sizeBeingTyped = { key: field.key, text };
    this.set(field, typedSize(this.sizeUnit, text));
  }

  // ---- saving ----

  get section(): Section {
    const first: Section[] = ['brand', 'copy', 'colors', 'fonts'];
    if (this.tabIndex < first.length) return first[this.tabIndex];
    return this.tabIndex < first.length + (this.extraTabs?.length ?? 0) ? 'other' : 'file';
  }

  onTabChange(index: number): void {
    this.tabIndex = index;
    this.saved = false;
    this.error = '';
  }

  private sectionFields(): SiteThemeField[] {
    const isFont = (field: SiteThemeField) => field.group === 'font_role' || field.group === 'type_scale';
    switch (this.section) {
      case 'brand': return this.brandFields;
      case 'copy': return this.copyFields;
      case 'colors': return this.themeFields.filter((field) => !isFont(field));
      case 'fonts': return this.themeFields.filter(isFont);
      default: return [];
    }
  }

  /** What this tab would save: only what's changed, so another field can't stop it. */
  get changed(): SiteThemeField[] {
    return this.sectionFields().filter((field) => this.values[field.key] !== this.stored[field.key]);
  }

  save(): void {
    const fields = this.changed;
    if (this.saving || !fields.length) return;
    const content: Record<string, string> = {};
    const theme: Record<string, string> = {};
    const properties: Record<string, string> = {};
    for (const field of fields) {
      const value = this.values[field.key].trim();
      if (!field.css_variable) {
        content[field.key] = value;
        continue;
      }
      theme[field.key] = value;
      properties[field.css_variable] = field.type === 'font' && value ? this.roleStack(field) : value;
    }

    this.saving = true;
    this.error = '';
    this.saved = false;
    this.access.saveTheme({ content, theme }).subscribe({
      next: () => {
        this.saving = false;
        this.saved = true;
        // What was sent, not what's there now: it can be edited while it's saving.
        for (const [key, value] of Object.entries({ ...content, ...theme })) {
          if (this.values[key].trim() === value) this.values[key] = value;
          this.stored[key] = value;
        }
        // Show it at once, then the server's word for it, which is remembered
        // for the next visit.
        this.branding.applyTheme(properties);
        this.branding.applyContent(content);
        this.branding.refresh().subscribe();
      },
      error: (error) => {
        this.saving = false;
        this.error = refusalFrom(error, "Those changes couldn't be saved. Please try again.");
      },
    });
  }

  /** A theme file replaces everything, fonts and images too. */
  onFileApplied(): void {
    this.load(true);
    this.branding.refresh().subscribe();
  }
}
