import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { Component, EventEmitter, Inject, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Subscription } from 'rxjs';
import {
  HONUWARE_SITE_THEME_ACCESS,
  SiteThemeAccess,
  ThemeBundleImportReport,
  ThemeBundleProblem,
} from '@honuware/ui/access';

import { refusalFrom } from '../theme-errors';

/**
 * The Theme file tab: saves the whole look as a .zip, and loads one. Choosing a
 * file only checks it and says what it would change; nothing changes until
 * that's confirmed. Not exported from the library.
 */
@Component({
  selector: 'hw-theme-file',
  standalone: true,
  imports: [
    NgTemplateOutlet, FormsModule, MatButtonModule, MatCheckboxModule, MatIconModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './theme-file.component.html',
  styleUrls: ['./theme-file.component.scss'],
})
export class ThemeFileComponent {
  @Output() applied = new EventEmitter<void>();

  downloading = false;
  downloadError = '';

  file: File | null = null;
  strict = false;
  checking = false;
  applying = false;
  error = '';
  /** What the chosen file would change. */
  report: ThemeBundleImportReport | null = null;
  /** What the last one applied did. */
  result: ThemeBundleImportReport | null = null;

  private check?: Subscription;

  constructor(
    @Inject(HONUWARE_SITE_THEME_ACCESS) private access: SiteThemeAccess,
    @Inject(DOCUMENT) private document: Document,
  ) {}

  download(): void {
    if (this.downloading) return;
    this.downloading = true;
    this.downloadError = '';
    this.access.downloadBundle().subscribe({
      next: (blob) => {
        this.downloading = false;
        const url = URL.createObjectURL(blob);
        const link = this.document.createElement('a');
        link.href = url;
        link.download = 'site-theme.zip';
        link.click();
        URL.revokeObjectURL(url);
      },
      error: (error) => {
        this.downloading = false;
        this.downloadError = refusalFrom(error, "The theme file couldn't be downloaded. Please try again.");
      },
    });
  }

  choose(input: HTMLInputElement): void {
    const file = input.files?.[0];
    // So choosing the same file again, once it's fixed, is a change.
    input.value = '';
    if (!file) return;
    this.file = file;
    this.result = null;
    this.checkFile();
  }

  setStrict(strict: boolean): void {
    this.strict = strict;
    // The answer on screen was to a different question.
    if (this.file) this.checkFile();
  }

  private checkFile(): void {
    if (!this.file) return;
    this.check?.unsubscribe();
    this.checking = true;
    this.error = '';
    this.report = null;
    this.check = this.access.validateBundle(this.file, { strict: this.strict }).subscribe({
      next: (report) => {
        this.checking = false;
        if (report.ok) this.report = report;
        else this.error = report.error || "That theme file doesn't fit this site.";
      },
      error: (error) => {
        this.checking = false;
        this.error = refusalFrom(error, "That theme file couldn't be read.");
      },
    });
  }

  apply(): void {
    if (!this.file || !this.report || this.applying) return;
    this.applying = true;
    this.error = '';
    this.access.applyBundle(this.file, { strict: this.strict }).subscribe({
      next: (report) => {
        this.applying = false;
        this.cancel();
        this.result = report;
        this.applied.emit();
      },
      error: (error) => {
        this.applying = false;
        this.error = refusalFrom(error, "That theme couldn't be applied. Please try again.");
      },
    });
  }

  cancel(): void {
    this.file = null;
    this.report = null;
    this.error = '';
  }

  /** The server's name for a part of the file, in words. */
  area(problem: ThemeBundleProblem): string {
    switch (problem.area) {
      case 'assets': return 'Images';
      case 'fonts': return 'Fonts';
      case 'content': return 'Words and links';
      case 'tokens': return 'Colors and sizes';
      default: return problem.area.startsWith('section:') ? 'Page content' : problem.area;
    }
  }
}
