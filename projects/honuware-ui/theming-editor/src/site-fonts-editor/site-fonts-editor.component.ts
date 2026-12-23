import { Component, Inject, Input, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatTabsModule } from '@angular/material/tabs';
import { RouterLink } from '@angular/router';
import { from } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import {
  HONUWARE_SITE_THEME_ACCESS,
  SiteFontFaceAdmin,
  SiteFontFamilyAdmin,
  SiteFontSourceAdmin,
  SiteFonts,
  SiteFontsAdmin,
  SiteThemeAccess,
} from '@honuware/ui/access';
import { SiteBrandingService } from '@honuware/ui/theming';

import { FONT_WEIGHTS, fontStack } from '../font-weights';
import { LoadProblemComponent } from '../load-problem/load-problem.component';
import { LoadProblem, loadProblemFrom, refusalFrom } from '../theme-errors';
import { FONT_SERVICES, FontService } from './font-services';

/** A family on the page, with what its own "Add a font file" is set to. */
interface FamilyRow {
  family: SiteFontFamilyAdmin;
  faces: SiteFontFaceAdmin[];
  /**
   * `cdn` only: the service it comes from. The service itself and not its key,
   * which two services can share while one of them is being typed.
   */
  source: SiteFontSourceAdmin | null;
  /** Its name on the server, or '' when it isn't there yet. */
  savedName: string;
  weight: number;
  style: 'normal' | 'italic';
  uploading: boolean;
  error: string;
}

const NO_FONTS: SiteFonts = { preconnects: [], stylesheets: [], faces: [] };

/**
 * The fonts a site has: the services they come from, the families, and font
 * files of the site's own, each shown in the real typeface. Which font does
 * which job is chosen in `hw-site-theme-editor`. Put it on a page only
 * administrators reach; the server refuses anyone else, and it says so.
 *
 * It needs `provideHonuwareTheming()`.
 */
@Component({
  selector: 'hw-site-fonts-editor',
  standalone: true,
  imports: [
    FormsModule, RouterLink, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatProgressSpinnerModule, MatSelectModule, MatTabsModule, LoadProblemComponent,
  ],
  templateUrl: './site-fonts-editor.component.html',
  styleUrls: ['./site-fonts-editor.component.scss'],
})
export class SiteFontsEditorComponent implements OnInit, OnDestroy {
  /** The app's page with `hw-site-theme-editor` on it, to link to. */
  @Input() themeLink: string | null = null;

  loading = true;
  problem: LoadProblem | null = null;
  saving = false;
  error = '';
  saved = false;
  /** Something has changed since the last save was sent. */
  changedSince = false;

  sources: SiteFontSourceAdmin[] = [];
  rows: FamilyRow[] = [];

  readonly services = FONT_SERVICES;
  readonly weights = FONT_WEIGHTS;
  newService: FontService = FONT_SERVICES[0];
  previewText: string;

  private maxFaceBytes = 0;

  constructor(
    @Inject(HONUWARE_SITE_THEME_ACCESS) private access: SiteThemeAccess,
    private branding: SiteBrandingService,
  ) {
    this.previewText = `${branding.config.displayName || 'The quick brown fox'} 0123456789`;
  }

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.branding.applyFonts(NO_FONTS);
  }

  load(): void {
    this.loading = true;
    this.problem = null;
    this.access.getFonts().subscribe({
      next: (fonts) => {
        this.show(fonts);
        this.loading = false;
      },
      error: (error) => {
        this.problem = loadProblemFrom(error);
        this.loading = false;
      },
    });
  }

  private show(fonts: SiteFontsAdmin): void {
    this.maxFaceBytes = fonts.max_face_bytes;
    this.sources = fonts.sources.map((source) => ({ ...source }));
    this.rows = fonts.families.map((family) => this.rowFor(
      { ...family },
      // An older server gives only the service's row id.
      this.sources.find((s) => (family.source_key
        ? s.source_key === family.source_key
        : s.id && s.id === family.font_source_id)) ?? null,
    ));
    this.preview();
  }

  private rowFor(family: SiteFontFamilyAdmin, source: SiteFontSourceAdmin | null): FamilyRow {
    return {
      family, source, faces: [...(family.faces ?? [])], savedName: family.id ? family.family : '',
      weight: 400, style: 'normal', uploading: false, error: '',
    };
  }

  // ---- font services ----

  addSource(): void {
    const { source } = this.newService;
    let key = source.source_key;
    for (let n = 2; this.sources.some((s) => s.source_key === key); n++) key = `${source.source_key}-${n}`;
    this.sources.push({ ...source, source_key: key });
    this.edited();
  }

  /** A family can't come from a service that isn't there, so its families go to "on the visitor's device". */
  removeSource(source: SiteFontSourceAdmin): void {
    this.sources = this.sources.filter((s) => s !== source);
    for (const row of this.rows) {
      if (row.source !== source) continue;
      row.family.source_kind = 'system';
      this.onKindChange(row);
    }
    this.edited();
  }

  specExample({ source }: FamilyRow): string {
    return (this.services.find((s) => s.source.base_url === source?.base_url) ?? this.services[2]).specExample;
  }

  // ---- families ----

  addFamily(): void {
    this.rows.push(this.rowFor({
      family: '',
      fallback: 'sans-serif',
      source_kind: this.sources.length ? 'cdn' : 'uploaded',
      spec: '',
    }, this.sources[0] ?? null));
    this.edited();
  }

  removeFamily(row: FamilyRow): void {
    this.rows = this.rows.filter((r) => r !== row);
    this.edited();
  }

  onKindChange(row: FamilyRow): void {
    if (row.family.source_kind === 'cdn') {
      row.source ??= this.sources[0] ?? null;
    } else {
      row.source = null;
      row.family.spec = '';
    }
  }

  /** Why nothing can be shown in this font yet, or ''. */
  missing({ family, source, faces }: FamilyRow): string {
    if (!family.family.trim()) return 'Give this font a name.';
    if (family.source_kind === 'cdn' && !(source && family.spec?.trim())) {
      return 'Say which service this font comes from, and which weights.';
    }
    if (family.source_kind === 'uploaded' && !faces.length) return 'This font has no files yet.';
    return '';
  }

  /** The server knows a family by its name, so a new name is a new family. */
  losesFiles(row: FamilyRow): boolean {
    const name = row.family.family.trim();
    return !!row.savedName && row.faces.length > 0 && !!name && name !== row.savedName;
  }

  /** The usual fallbacks, and the family's own if it's another. */
  fallbacksFor({ fallback }: SiteFontFamilyAdmin): string[] {
    const usual = ['sans-serif', 'serif', 'monospace', 'cursive', 'system-ui'];
    return !fallback || usual.includes(fallback) ? usual : [fallback, ...usual];
  }

  stackOf(family: SiteFontFamilyAdmin): string {
    return fontStack(family.family, family.fallback);
  }

  /** Something has changed since it was saved. */
  edited(): void {
    this.saved = false;
    this.changedSince = true;
  }

  // ---- font files ----

  faceLabel(face: SiteFontFaceAdmin): string {
    const weight = this.weights.find((w) => String(w.value) === face.weight)?.label ?? face.weight;
    return face.style === 'italic' ? `${weight}, italic` : weight;
  }

  addFace(row: FamilyRow, input: HTMLInputElement): void {
    const file = input.files?.[0];
    // So choosing the same file again is a change.
    input.value = '';
    if (!file) return;
    row.error = '';
    if (!row.family.id) {
      row.error = 'Save this font first, then add a file to it.';
      return;
    }
    if (this.maxFaceBytes && file.size > this.maxFaceBytes) {
      row.error = `That file is larger than ${Math.floor(this.maxFaceBytes / 104857.6) / 10} MB, the most a font file can be.`;
      return;
    }

    const id = Number(row.family.id);
    const { weight, style } = row;
    row.uploading = true;
    from(file.arrayBuffer()).pipe(
      switchMap((data) => this.access.uploadFontFace(id, weight, style, data)),
    ).subscribe({
      next: (face) => {
        row.uploading = false;
        row.faces.push({
          id: String(face.id), weight: String(face.weight), style: face.style, format: face.format,
        });
        this.facesChanged();
      },
      error: (error) => {
        row.uploading = false;
        row.error = refusalFrom(error, "That file couldn't be added. Please try again.");
      },
    });
  }

  removeFace(row: FamilyRow, face: SiteFontFaceAdmin): void {
    row.error = '';
    this.access.deleteFontFace(Number(face.id)).subscribe({
      next: () => {
        row.faces = row.faces.filter((f) => f.id !== face.id);
        this.facesChanged();
      },
      error: (error) => {
        row.error = refusalFrom(error, "That file couldn't be removed. Please try again.");
      },
    });
  }

  /** Files are saved as they're added and removed, so the site changes with them. */
  private facesChanged(): void {
    this.preview();
    this.branding.refresh().subscribe();
  }

  /** Loads every font listed, by the code that loads a visitor's, so each sample is the real one. */
  private preview(): void {
    const fonts: SiteFonts = { preconnects: [], stylesheets: [], faces: [] };
    for (const source of this.sources) {
      const specs = this.rows
        .filter((row) => row.family.source_kind === 'cdn' && row.source === source)
        .flatMap(({ family }) => family.spec?.trim() || []);
      if (!specs.length) continue;
      const query = [...specs, source.query_suffix.trim()].filter((part) => part).join('&');
      fonts.stylesheets.push(`${source.base_url}?${query}`);
      for (const line of source.preconnect_lines.split('\n')) {
        const [href, crossorigin] = line.split('|').map((part) => part.trim());
        if (href) fonts.preconnects.push({ href, crossorigin: crossorigin === 'true' });
      }
    }
    for (const row of this.rows) {
      // Under the name its files are saved with, until a new one is saved.
      const family = row.savedName || row.family.family;
      fonts.faces.push(...row.faces.map((face) => ({
        family, weight: Number(face.weight), style: face.style, format: face.format,
        url: `/api/site_font_face/${face.id}`,
      })));
    }
    this.branding.applyFonts(fonts);
  }

  // ---- saving ----

  save(): void {
    if (this.saving) return;
    this.error = '';
    this.saved = false;
    // Left out of the save, a font that's on the server would be removed.
    const cleared = this.rows.find((row) => row.savedName && !row.family.family.trim());
    if (cleared) {
      this.error = `"${cleared.savedName}" needs a name. To take it off your site, use "Remove this font".`;
      return;
    }
    const rows = this.rows.filter(({ family }) => family.family.trim());
    const names = rows.map(({ family }) => family.family.trim());
    const twice = names.find((name, i) => names.indexOf(name) !== i);
    if (twice) {
      this.error = `Two fonts are both called "${twice}".`;
      return;
    }

    // Copies, and the names and keys as sent: the page can be edited while it's saving.
    const sources = this.sources.map((source) => ({ source, key: source.source_key }));
    this.saving = true;
    this.changedSince = false;
    this.access.saveFonts({
      sources: this.sources.map((source) => ({ ...source })),
      families: rows.map(({ family, source }) => ({
        family: family.family.trim(),
        fallback: family.fallback.trim(),
        source_kind: family.source_kind,
        source_key: family.source_kind === 'cdn' ? source?.source_key ?? '' : '',
        spec: family.source_kind === 'cdn' ? family.spec?.trim() : '',
      })),
    }).subscribe({
      next: () => {
        this.saved = true;
        rows.forEach((row, i) => {
          if (row.family.family.trim() === names[i]) row.family.family = names[i];
          if (row.savedName === names[i]) return;
          // A new font to the server, so it has none of the old one's files.
          row.savedName = names[i];
          row.family.id = undefined;
          row.faces = [];
        });
        this.readIds(rows, sources);
        this.branding.refresh().subscribe();
      },
      error: (error) => {
        this.saving = false;
        this.error = refusalFrom(error, "Those fonts couldn't be saved. Please try again.");
      },
    });
  }

  /**
   * Reads the fonts again after a save, for the ids that font files are added
   * to. It's still saving until they're here. Only the ids and files are taken,
   * so what's been typed since stays.
   */
  private readIds(rows: FamilyRow[], sources: { source: SiteFontSourceAdmin; key: string }[]): void {
    this.access.getFonts().subscribe({
      next: (fonts) => {
        this.maxFaceBytes = fonts.max_face_bytes;
        for (const { source, key } of sources) {
          source.id = fonts.sources.find((s) => s.source_key === key)?.id;
        }
        for (const row of rows) {
          const family = fonts.families.find((f) => f.family === row.savedName);
          row.family.id = family?.id;
          row.faces = [...(family?.faces ?? [])];
        }
        this.saving = false;
        this.preview();
      },
      error: () => {
        this.saving = false;
        this.error = "Your fonts are saved, but they couldn't be read again. "
          + 'Save again before you add a file to a new font.';
      },
    });
  }
}
