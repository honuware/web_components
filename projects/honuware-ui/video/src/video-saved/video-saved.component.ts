import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, booleanAttribute, effect, inject, input,
  numberAttribute, signal, untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { HONUWARE_VIDEO_ACCESS, VideoSavedView, VideoSummary } from '@honuware/ui/access';
import { forkJoin } from 'rxjs';

import { refusalOf } from '../video-categories/video-categories.component';
import { HwVideoCardComponent } from '../video-card/video-card.component';
import { VideoSaves } from '../video-saves';

/**
 * **Saved**: the videos somebody signed in saved, and the views they named with
 * **Save this view** on the library, each a link back to that stack and search.
 * For a visitor it shows nothing and asks nothing.
 */
@Component({
  selector: 'hw-video-saved',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HwVideoCardComponent, RouterLink],
  templateUrl: './video-saved.component.html',
  styleUrls: ['./video-saved.component.scss'],
})
export class HwVideoSavedComponent {
  readonly signedIn = input(false, { transform: booleanAttribute });
  /** The site's page for one video; a card links to it with the video's ID after it. */
  readonly watchPage = input('/videos');
  /** The site's page with hw-video-library on it, which a saved view opens. */
  readonly libraryPage = input('/videos');
  readonly newDays = input(5, { transform: numberAttribute });
  /** The studio's time zone, for the day a card was added: the app's setting, which the server's Date uses too. */
  readonly timeZone = input('UTC');

  protected readonly saved = signal<{ videos: VideoSummary[]; views: VideoSavedView[] } | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly renaming = signal<number | null>(null);
  protected readonly status = signal('');
  protected readonly problem = signal('');

  private readonly access = inject(HONUWARE_VIDEO_ACCESS);
  private readonly saves = inject(VideoSaves);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  /** An answer can come once they have left the page: there's then nothing to load or focus. */
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    effect(() => {
      const signedIn = this.signedIn();
      untracked(() => {
        this.saved.set(null);
        if (signedIn) {
          this.load();
        }
      });
    });
  }

  protected load(): void {
    if (this.destroyRef.destroyed) {
      return;
    }
    this.loadFailed.set(false);
    forkJoin({ videos: this.access.listSavedVideos(), views: this.access.listSavedVideoViews() }).subscribe({
      next: (saved) => this.saved.set(saved),
      error: () => {
        this.saved.set(null);
        this.loadFailed.set(true);
      },
    });
  }

  /** What opens the library as the view was saved. */
  protected paramsOf(view: VideoSavedView): Record<string, string> {
    return { ...(view.stack ? { stack: view.stack } : {}), ...(view.search ? { q: view.search } : {}) };
  }

  protected remove(video: VideoSummary): void {
    this.clearMessages();
    this.access.unsaveVideo(video.id).subscribe({
      next: () => {
        this.status.set(`Removed ${video.title}.`);
        this.saves.changed.next();
        this.load();
        this.focusAfterRender('.video-saved__heading');
      },
      error: () => this.problem.set(`${video.title} couldn't be removed. Please try again.`),
    });
  }

  protected startRenaming(view: VideoSavedView): void {
    this.clearMessages();
    this.renaming.set(view.id);
    this.focusAfterRender(`[data-view="${view.id}"] input`);
  }

  protected stopRenaming(view: VideoSavedView): void {
    this.renaming.set(null);
    this.focusAfterRender(`[data-view="${view.id}"] [data-action=rename]`);
  }

  protected rename(event: Event, view: VideoSavedView, name: string): void {
    event.preventDefault();
    this.clearMessages();
    if (!name.trim()) {
      this.problem.set('Give the view a name.');
      return;
    }
    this.access.saveVideoView({ id: view.id, name: name.trim(), stack: view.stack, search: view.search }).subscribe({
      next: () => {
        this.status.set(`Renamed to ${name.trim()}.`);
        this.stopRenaming(view);
        this.load();
      },
      error: (error) => this.problem.set(refusalOf(error, `${view.name} couldn't be renamed. Please try again.`)),
    });
  }

  protected deleteView(view: VideoSavedView): void {
    this.clearMessages();
    const done = () => {
      this.status.set(`Deleted ${view.name}.`);
      this.load();
      this.focusAfterRender('.video-saved__views-heading');
    };
    this.access.deleteVideoView(view.id).subscribe({
      next: done,
      // Gone already comes to the same.
      error: (error) => (error?.status === 404 ? done() : this.problem.set(`${view.name} couldn't be deleted. Please try again.`)),
    });
  }

  private clearMessages(): void {
    this.status.set('');
    this.problem.set('');
  }

  private focusAfterRender(selector: string): void {
    if (this.destroyRef.destroyed) {
      return;
    }
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      { injector: this.injector },
    );
  }
}
