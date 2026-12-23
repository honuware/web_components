import { Clipboard } from '@angular/cdk/clipboard';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { HONUWARE_VIDEO_ACCESS, ManagedVideo, VideoShareLink } from '@honuware/ui/access';

export interface HwVideoShareDialogData {
  video: ManagedVideo;
  /** The site's page that opens a share link; the link's token goes after it. */
  sharePage: string;
}

interface ShareLinkRow {
  id: number;
  made: string;
  works: string;
}

const LINK_LENGTHS: readonly { days: number; label: string }[] = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 365, label: '1 year' },
  { days: 0, label: 'Always' },
];

/**
 * A video's share links: the ones that work, with **Turn off**, and a form for
 * a new one. The server sends a link's token once, when it's made, so its
 * address is shown then and kept nowhere: closing the dialog forgets it.
 */
@Component({
  selector: 'hw-video-share-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule,
    MatSelectModule, MatProgressSpinnerModule,
  ],
  templateUrl: './video-share-dialog.component.html',
  styleUrls: ['./video-share-dialog.component.scss'],
})
export class HwVideoShareDialogComponent {
  protected readonly data = inject<HwVideoShareDialogData>(MAT_DIALOG_DATA);
  protected readonly lengths = LINK_LENGTHS;
  protected readonly days = new FormControl(30, { nonNullable: true });

  protected readonly links = signal<ShareLinkRow[] | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly busy = signal(false);
  protected readonly created = signal<{ id: number; address: string } | null>(null);
  protected readonly status = signal('');
  protected readonly problem = signal('');

  /** A link opens the video only while it's on the site and not for managers alone. */
  protected readonly linksWork = this.data.video.status === 'ready' && this.data.video.visibility !== 'private';

  private readonly access = inject(HONUWARE_VIDEO_ACCESS);
  private readonly clipboard = inject(Clipboard);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly address = viewChild<ElementRef<HTMLInputElement>>('address');

  constructor() {
    this.load();
  }

  protected load(then: () => void = () => undefined): void {
    this.loadFailed.set(false);
    this.access.listVideoShareLinks(this.data.video.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (links) => {
        this.links.set(links.filter(stillWorks).map(rowOf));
        then();
      },
      error: () => {
        this.loadFailed.set(true);
        then();
      },
    });
  }

  protected create(): void {
    if (this.busy()) {
      return;
    }
    this.start();
    // If the dialog closes meanwhile, the token goes nowhere.
    this.access.createVideoShareLink(this.data.video.id, this.days.value)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: ({ id, token }) => {
          this.busy.set(false);
          this.created.set({ id, address: shareAddress(this.data.sharePage, token) });
          this.load();
          // It may be below the fold on a phone, and it's shown only this once.
          afterNextRender(() => this.address()?.nativeElement.focus(), { injector: this.injector });
        },
        error: () => {
          this.busy.set(false);
          this.problem.set("The link couldn't be created. Please try again.");
        },
      });
  }

  protected copy(address: string): void {
    this.status.set(this.clipboard.copy(address)
      ? 'Copied.' : "It couldn't be copied. Select the address and copy it yourself.");
  }

  protected turnOff(link: ShareLinkRow): void {
    if (this.busy()) {
      return;
    }
    this.start();
    this.access.revokeVideoShareLink(link.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        this.status.set('The link is turned off.');
        if (this.created()?.id === link.id) {
          this.created.set(null);
        }
        this.load(() => this.keepFocus());
      },
      error: () => {
        this.busy.set(false);
        this.problem.set("The link couldn't be turned off, so it still works. Please try again.");
        this.load(() => this.keepFocus());
      },
    });
  }

  /** The button that had the focus may have gone with its row. */
  private keepFocus(): void {
    afterNextRender(() => {
      if (document.activeElement === document.body) {
        this.host.nativeElement.querySelector<HTMLElement>('.share-dialog__create')?.focus();
      }
    }, { injector: this.injector });
  }

  private start(): void {
    this.busy.set(true);
    this.status.set('');
    this.problem.set('');
  }
}

function stillWorks(link: VideoShareLink): boolean {
  return link.revoked_at === null && (link.expires_at === null || link.expires_at > Date.now() * 1000);
}

function rowOf(link: VideoShareLink): ShareLinkRow {
  return {
    id: link.id,
    made: `Made ${dateText(link.created_at, { timeStyle: 'short' })}`,
    works: link.expires_at === null ? 'Always works' : `Works until ${dateText(link.expires_at)}`,
  };
}

function dateText(microseconds: number, options: Intl.DateTimeFormatOptions = {}): string {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', ...options }).format(new Date(microseconds / 1000));
}

function shareAddress(sharePage: string, token: string): string {
  return new URL(`${sharePage.replace(/\/+$/, '')}/${encodeURIComponent(token)}`, document.baseURI).toString();
}
