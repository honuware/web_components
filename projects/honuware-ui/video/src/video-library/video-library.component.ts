import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, booleanAttribute, inject, input, numberAttribute, output, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import {
  HONUWARE_VIDEO_ACCESS, VideoLibraryGroup, VideoLibraryKind, VideoLibraryQuery, VideoNamedId, VideoSummary,
} from '@honuware/ui/access';
import { BehaviorSubject, Observable, Subscription, of, throwError } from 'rxjs';
import { catchError, filter, map, switchMap } from 'rxjs/operators';

import { HwVideoCardComponent } from '../video-card/video-card.component';
import { HwVideoFilterStackComponent, VideoStackFilter, VideoStackSuggest } from '../video-filter-stack/video-filter-stack.component';
import { HwVideoTranscriptSearchComponent } from '../video-transcript-search/video-transcript-search.component';
import {
  MAX_STACK_CHOICES, VIDEO_STACK_LABELS, VideoStackKind, VideoStackLevel, formatVideoStack, isGroupingKind, parseVideoStack,
} from '../video-stack';
import { VideoSaves } from '../video-saves';

/** The year, month and day picked in a group; each is optional, a day needs its month and a month its year. */
interface DateChoice {
  year: number | null;
  month: number | null;
  day: number | null;
}

const NO_DATE: DateChoice = { year: null, month: null, day: null };
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
];
const MAX_SEARCH_LENGTH = 100;

/** A stack the server is being asked about. */
interface AskedStack {
  levels: VideoStackLevel[];
  open: Map<string, DateChoice>;
  /** A change the visitor made, which Back undoes. */
  push: boolean;
  /** The address's own text when that is where the stack came from. */
  fromAddress?: string;
}

/** A filter once the server has said what its choices are. */
interface SettledLevel {
  kind: VideoStackKind;
  picked: VideoNamedId[];
  /** What the server is asked with: the picks, or every choice for a filter with nothing picked. */
  ids: number[];
  /** How many choices there are, for a filter with nothing picked: more than `ids` when the server takes no more. */
  total?: number;
}

/** A group on the page: one choice of a filter, under the groups opened above it. The root is the whole library. */
class LibraryNode {
  /** The opened IDs from the top, `3.1`; empty for the root. */
  readonly key: string;
  readonly open = signal(false);
  readonly failed = signal(false);
  /** The groups under it, for one that isn't innermost. */
  readonly children = signal<LibraryNode[] | null>(null);
  // An innermost group has its own date and its own page of videos.
  readonly years = signal<VideoLibraryGroup[]>([]);
  readonly months = signal<VideoLibraryGroup[]>([]);
  readonly days = signal<VideoLibraryGroup[]>([]);
  readonly date = signal<DateChoice>(NO_DATE);
  readonly videos = signal<VideoSummary[] | null>(null);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly turning = signal(false);
  loaded = false;
  /** The only group of its level, which opens by itself. */
  single = false;
  readonly requests: Partial<Record<'groups' | 'dates' | 'videos', Subscription>> = {};

  constructor(
    readonly path: readonly number[],
    readonly name: string,
    readonly count: number,
    readonly innermost: boolean,
    /** The tag of the last Tag group it is in or under, for the watch page's **Next in**. */
    readonly tagId: number | null,
  ) {
    this.key = path.join('.');
  }
}

/**
 * The videos page: a stack of filters from left to right, which turns the
 * library into nested groups that open, each innermost one with its own
 * optional year, month and day and its own pages of cards. With no filter it is
 * the plain list, newest first, with Date above it.
 *
 * The stack, the search and the open groups are in the page's address
 * (`stack`, `q` and `open`), so Back works and a view can be shared. Every
 * group, count and choice comes from the server, which counts only what the
 * visitor may watch.
 */
@Component({
  selector: 'hw-video-library',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HwVideoCardComponent, HwVideoFilterStackComponent, HwVideoTranscriptSearchComponent, NgTemplateOutlet],
  templateUrl: './video-library.component.html',
  styleUrls: ['./video-library.component.scss'],
})
export class HwVideoLibraryComponent implements OnInit {
  /** The site's page for one video; a card links to it with the video's ID after it. */
  readonly watchPage = input('/videos');
  /** How many cards a group shows at a time, up to 100. */
  readonly pageSize = input(12, { transform: numberAttribute });
  /**
   * Somebody is signed in: Haven't Watched, Saved and **Save this view** are
   * offered. Show the page once this is known: a Haven't Watched or Saved filter
   * in the address is left out for a visitor.
   */
  readonly signedIn = input(false, { transform: booleanAttribute });
  /** How many days a video counts as new: the app's setting, for the mark on a card. */
  readonly newDays = input(5, { transform: numberAttribute });
  /** The studio's time zone, for the day a card was added: the app's setting, which the server's Date uses too. */
  readonly timeZone = input('UTC');
  /**
   * A search also looks through what is said in the videos, and lists the lines
   * above them. For a server with honuware's transcript routes, and a watch page
   * that gives `hw-video-watch` the address's `t` as `startAt`.
   */
  readonly searchTranscripts = input(false, { transform: booleanAttribute });
  /** A view was saved, with its ID. */
  readonly viewSaved = output<number>();

  protected readonly filters = signal<VideoStackFilter[]>([]);
  /** The search that is applied, which the box starts from. */
  protected readonly search = signal('');
  protected readonly root = signal<LibraryNode | null>(null);
  protected readonly failed = signal(false);
  /** Choices taken out because an earlier filter changed. */
  protected readonly notice = signal('');
  /** Filters that can't group by every choice they have, as the server takes only so many. */
  protected readonly limited = signal('');
  /** How many videos the stack and the search leave; read out once when it changes. */
  protected readonly countText = signal('');
  /** With a Saved filter that leaves nothing: whether that's because nothing is saved. Null until the server has said. */
  protected readonly savedNothing = signal<boolean | null>(null);
  protected readonly naming = signal(false);
  protected readonly viewStatus = signal('');
  protected readonly viewProblem = signal('');
  protected readonly monthNames = MONTHS;

  /**
   * A filter's choices are what the filters to its left leave; the search
   * doesn't narrow them. They wait for a stack that is being settled, and are
   * asked for again after each, for a filter that is open.
   */
  protected readonly suggest: VideoStackSuggest = (left, kind, text, limit) => this.settled.pipe(
    filter((levels): levels is VideoStackLevel[] => levels !== null),
    switchMap((levels) => {
      // The server takes no filter without choices, which is what one with nothing picked is when settling failed.
      const before = levels.slice(0, left.length).filter((level) => level.ids.length > 0 || !isGroupingKind(level.kind));
      return this.access.listVideoLibrarySuggestions({ stack: formatVideoStack(before) }, kind, text, limit);
    }));

  private readonly access = inject(HONUWARE_VIDEO_ACCESS);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** The filters as the server is asked: each with its picks, or every choice. */
  private effective: VideoStackLevel[] = [];
  /** The same for the filters' choices, or null while a stack is being settled. */
  private readonly settled = new BehaviorSubject<VideoStackLevel[] | null>(null);
  private groupingKinds: VideoLibraryKind[] = [];
  /** The stack as the address has it: picks only. Null until the first stack is settled. */
  private addressStack: string | null = null;
  /** The groups the address says are open, each with its date. */
  private openState = new Map<string, DateChoice>();
  /** What the address holds now, to write it only when it changes. */
  private written = '';
  /** Names seen so far, to say which choice was taken out. */
  private readonly names = new Map<string, string>();
  private settling: Subscription | undefined;
  /** What is being settled, or failed to and can be tried again. Null once the page shows it. */
  private asked: AskedStack | null = null;
  private tree = new Subscription();
  private counting = new Subscription();
  /** The server has said how many videos there are and, with a Saved filter that leaves none, whether any are saved. */
  private counted = false;

  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.settling?.unsubscribe();
      this.tree.unsubscribe();
    });
    inject(VideoSaves).changed.pipe(takeUntilDestroyed()).subscribe(() => this.onSavesChanged());
  }

  // Not in the constructor: the first address is read at once, and needs the inputs.
  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => this.onAddress(params));
  }

  // --- What the visitor does ---

  protected onFiltersChange(filters: VideoStackFilter[]): void {
    // Shown at once, and settled with the server: names, and what no longer matches.
    this.filters.set(filters);
    for (const { kind, picked } of filters) {
      picked.forEach(({ id, name }) => this.names.set(`${kind}:${id}`, name));
    }
    // The groups are another stack's now.
    this.setStack({
      levels: filters.map(({ kind, picked }) => ({ kind, ids: picked.map(({ id }) => id) })), open: new Map(), push: true,
    });
  }

  protected submitSearch(event: Event, text: string): void {
    event.preventDefault();
    const search = text.trim().slice(0, MAX_SEARCH_LENGTH);
    if (search === this.search()) {
      return;
    }
    this.search.set(search);
    if (this.asked && this.failed()) {
      // There are no filters to search with until the ones that failed are settled: try them again.
      this.writeAddress(false);
      this.setStack({ ...this.asked, push: false });
      return;
    }
    this.buildTree();
    this.writeAddress(false);
  }

  protected toggle(node: LibraryNode): void {
    if (node.open()) {
      node.open.set(false);
      for (const key of [...this.openState.keys()]) {
        if (key === node.key || key.startsWith(`${node.key}.`)) {
          this.openState.delete(key);
        }
      }
    } else {
      this.recordOpen(node);
      this.openNode(node);
    }
    this.writeAddress(false);
  }

  /** Picks a year, a month or a day in one group, and clears what is under it. */
  protected pickDate(node: LibraryNode, part: keyof DateChoice, value: string): void {
    const picked = Number(value) || null;
    const { year, month } = node.date();
    const date: DateChoice = part === 'year' ? { year: picked, month: null, day: null }
      : part === 'month' ? { year, month: picked, day: null } : { year, month, day: picked };
    this.setDate(node, date);
    this.writeAddress(false);
  }

  protected canTurnTo(node: LibraryNode, page: number): boolean {
    return !node.turning() && page >= 1 && page <= this.pageCount(node);
  }

  protected turnTo(node: LibraryNode, page: number): void {
    if (this.canTurnTo(node, page)) {
      this.loadVideos(node, page);
    }
  }

  protected pageCount(node: LibraryNode): number {
    return Math.max(1, Math.ceil(node.total() / this.pageSize()));
  }

  protected retry(node: LibraryNode): void {
    this.loadNode(node);
    if (!this.counted) {
      // The count, or whether anything is saved, most likely failed with it.
      this.countVideos();
    }
  }

  protected retryAll(): void {
    if (this.asked) {
      this.setStack(this.asked);
    }
  }

  protected saveView(event: Event, name: string): void {
    event.preventDefault();
    this.viewProblem.set('');
    if (!name.trim()) {
      this.viewProblem.set('Give the view a name.');
      return;
    }
    this.access.saveVideoView({ name: name.trim(), stack: this.addressStack ?? '', search: this.search() }).subscribe({
      next: (id) => {
        this.naming.set(false);
        this.viewStatus.set(`Saved as ${name.trim()}.`);
        this.viewSaved.emit(id);
      },
      error: (error) => this.viewProblem.set(
        error?.status === 400 && typeof error.error?.detail === 'string' ? error.error.detail : "The view couldn't be saved. Please try again."),
    });
  }

  protected startNaming(): void {
    this.viewStatus.set('');
    this.viewProblem.set('');
    this.naming.set(true);
  }

  /** What a Saved filter leaves may be out of date, and the choices and counts of the filters with it. */
  private onSavesChanged(): void {
    const asked: AskedStack = this.asked ?? { levels: parseVideoStack(this.addressStack), open: this.openState, push: false };
    if (hasSaved(asked.levels)) {
      this.setStack(asked);
    }
  }

  protected savedFilterOn(): boolean {
    return hasSaved(this.filters());
  }

  // --- The address ---

  private onAddress(params: ParamMap): void {
    const stack = params.get('stack') ?? '';
    const search = (params.get('q') ?? '').trim().slice(0, MAX_SEARCH_LENGTH);
    const open = parseOpenGroups(params.get('open'));
    const text = addressText(stack, search, formatOpenGroups(open));
    if (text === this.written) {
      // What the page wrote there itself.
      return;
    }
    this.written = text;
    // A stack still being settled isn't the one on the page: the address now asks for this one instead.
    if (this.asked || stack !== this.addressStack) {
      this.search.set(search);
      this.setStack({ levels: parseVideoStack(stack), open, push: false, fromAddress: stack });
    } else if (search !== this.search()) {
      this.search.set(search);
      this.openState = open;
      this.buildTree();
    } else if (formatOpenGroups(open) !== formatOpenGroups(this.openState)) {
      // Back or Forward between two views of one stack: open and close what differs.
      this.openState = open;
      const root = this.root();
      if (root) {
        this.applyOpen(root);
      }
    }
  }

  private writeAddress(replace: boolean): void {
    const stack = this.addressStack ?? '';
    const open = formatOpenGroups(this.openState);
    const text = addressText(stack, this.search(), open);
    if (text === this.written) {
      return;
    }
    this.written = text;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { stack: stack || null, q: this.search() || null, open: open || null },
      queryParamsHandling: 'merge',
      replaceUrl: replace,
    });
  }

  // --- Settling the stack with the server ---

  /**
   * Asks the server about each filter in turn, left to right, as each depends
   * on those before it. An address the stack came from is corrected, in place,
   * when it differs.
   */
  private setStack(asked: AskedStack): void {
    const { levels, open, push, fromAddress } = asked;
    this.settling?.unsubscribe();
    this.asked = asked;
    this.settled.next(null);
    this.failed.set(false);
    const dropped: string[] = [];
    this.settling = this.settle(levels, 0, [], dropped).subscribe({
      next: (settled) => {
        this.asked = null;
        this.effective = settled.map(({ kind, ids }) => ({ kind, ids }));
        this.groupingKinds = settled.map(({ kind }) => kind).filter(isGroupingKind);
        const filters = settled.map(({ kind, picked }) => ({ kind, picked }));
        if (JSON.stringify(filters) !== JSON.stringify(this.filters())) {
          this.filters.set(filters);
        }
        this.addressStack = formatVideoStack(filters.map(({ kind, picked }) => ({ kind, ids: picked.map(({ id }) => id) })));
        this.notice.set(dropped.length > 0 ? `Taken out, as no videos match now: ${dropped.join(', ')}.` : '');
        this.limited.set(settled.filter(({ ids, total }) => total !== undefined && total > ids.length).map(({ kind, ids, total }) =>
          `${VIDEO_STACK_LABELS[kind]} has ${total} choices. Only videos with one of its ${ids.length} most used are shown and counted. `
          + 'Pick choices in the filter to see the others.').join(' '));
        this.openState = open;
        this.settled.next(this.effective);
        this.buildTree();
        this.writeAddress(!push);
      },
      error: () => {
        // What a search or a saved view is then of.
        this.addressStack = fromAddress ?? formatVideoStack(levels);
        this.openState = open;
        // The groups and the count are the stack's before, and so is an answer still to come.
        this.tree.unsubscribe();
        this.root.set(null);
        this.countText.set('');
        this.limited.set('');
        this.failed.set(true);
        this.settled.next(levels);
      },
    });
  }

  private settle(levels: VideoStackLevel[], index: number, settled: SettledLevel[], dropped: string[]): Observable<SettledLevel[]> {
    if (index === levels.length) {
      return of(settled);
    }
    const { kind, ids } = levels[index];
    const next = (level: SettledLevel | null) => this.settle(levels, index + 1, level ? [...settled, level] : settled, dropped);
    if (!isGroupingKind(kind)) {
      // Haven't Watched and Saved mean nothing for a visitor.
      return next((kind === 'unwatched' || kind === 'saved') && !this.signedIn() ? null : { kind, picked: [], ids: [] });
    }
    const left = formatVideoStack(settled);
    // Nothing picked: it groups by every choice the filters before it leave, up to the most the server takes.
    const everyChoice = () => this.access.listVideoLibrarySuggestions({ stack: left }, kind, '', MAX_STACK_CHOICES).pipe(
      switchMap(({ items, total }) => {
        items.forEach(({ id, name }) => this.names.set(`${kind}:${id}`, name));
        if (items.length === 0) {
          dropped.push(VIDEO_STACK_LABELS[kind]);
        }
        return next(items.length > 0 ? { kind, picked: [], ids: items.map(({ id }) => id), total } : null);
      }));
    if (ids.length === 0) {
      return everyChoice();
    }
    return this.chosenGroups(kind, ids, left).pipe(switchMap((groups) => {
      for (const id of ids.filter((picked) => !groups.some((group) => group.id === picked))) {
        // One the address named and nobody has seen is left out without a word.
        const name = this.names.get(`${kind}:${id}`);
        if (name) {
          dropped.push(name);
        }
      }
      const picked = groups.map(({ id, name }) => ({ id, name }));
      picked.forEach(({ id, name }) => this.names.set(`${kind}:${id}`, name));
      // With none of its picks left, the filter goes too.
      return next(picked.length > 0 ? { kind, picked, ids: picked.map(({ id }) => id) } : null);
    }));
  }

  /**
   * The picked choices that still have videos under the filters to the left,
   * with their names. A filter's place doesn't change what it leaves, so this
   * one is asked as the first, whose groups the server then gives. A choice that
   * is gone, or that the visitor may not see, is refused by name: it is left
   * out and the rest asked again.
   */
  private chosenGroups(kind: VideoLibraryKind, ids: number[], left: string): Observable<VideoLibraryGroup[]> {
    return this.access.listVideoLibraryGroups({ stack: `${kind}:${ids.join(',')}${left ? `;${left}` : ''}` }).pipe(
      map(({ groups }) => groups),
      catchError((error) => {
        const gone = /^There is no (instructor|category|tag) (\d+)\.$/
          .exec(error?.status === 400 && typeof error.error?.detail === 'string' ? error.error.detail : '');
        const rest = gone && gone[1] === kind ? ids.filter((id) => id !== Number(gone[2])) : ids;
        if (rest.length === ids.length) {
          return throwError(() => error);
        }
        return rest.length > 0 ? this.chosenGroups(kind, rest, left) : of([]);
      }));
  }

  // --- The groups ---

  private buildTree(): void {
    this.tree.unsubscribe();
    this.tree = new Subscription();
    const root = new LibraryNode([], '', 0, this.groupingKinds.length === 0, null);
    root.open.set(true);
    this.root.set(root);
    this.loadNode(root);
    this.countVideos();
  }

  /** Asks how many videos the stack and the search leave, in place of a count still to come. */
  private countVideos(): void {
    this.counting.unsubscribe();
    this.counting = new Subscription();
    this.tree.add(this.counting);
    this.counted = false;
    this.savedNothing.set(null);
    const query: VideoLibraryQuery = { stack: formatVideoStack(this.effective), open: '', search: this.search(), ...NO_DATE };
    this.counting.add(this.access.listVideoLibraryVideos(query, 1, 1).subscribe({
      next: ({ total }) => {
        this.countText.set(total === 1 ? '1 video' : `${total} videos`);
        if (total === 0 && hasSaved(this.effective)) {
          this.askWhetherAnyAreSaved();
        } else {
          this.savedNothing.set(false);
          this.counted = true;
        }
      },
      // The groups say what went wrong.
      error: () => {
        this.countText.set('');
        this.savedNothing.set(false);
      },
    }));
  }

  private askWhetherAnyAreSaved(): void {
    this.counting.add(this.access.listVideoLibraryVideos({ stack: 'saved' }, 1, 1).subscribe({
      next: ({ total }) => {
        this.savedNothing.set(total === 0);
        this.counted = true;
      },
      error: () => this.savedNothing.set(false),
    }));
  }

  private question(node: LibraryNode, date: DateChoice = NO_DATE): VideoLibraryQuery {
    return { stack: formatVideoStack(this.effective), open: node.path.join(';'), search: this.search(), ...date };
  }

  /** Asks for `request` in the node's `slot`, in place of whatever was asked there before: only the latest answer is used. */
  private ask<T>(node: LibraryNode, slot: 'groups' | 'dates' | 'videos', request: Observable<T>, next: (answer: T) => void): void {
    node.requests[slot]?.unsubscribe();
    const subscription = request.subscribe({ next, error: () => node.failed.set(true) });
    node.requests[slot] = subscription;
    this.tree.add(subscription);
  }

  private openNode(node: LibraryNode): void {
    node.open.set(true);
    if (!node.loaded) {
      this.loadNode(node);
    }
  }

  /** Puts a group among the open ones as it shows: with the date it kept while it was closed, and what is open under it. */
  private recordOpen(node: LibraryNode): void {
    const date = node.date();
    // One that opens by itself is in the address only for its date.
    if (date.year !== null || !node.single) {
      this.openState.set(node.key, date);
    }
    (node.children() ?? []).filter((child) => child.open()).forEach((child) => this.recordOpen(child));
  }

  private loadNode(node: LibraryNode): void {
    node.loaded = true;
    node.failed.set(false);
    if (node.innermost) {
      node.date.set(this.openState.get(node.key) ?? NO_DATE);
      this.loadDates(node);
      this.loadVideos(node, 1);
      return;
    }
    this.ask(node, 'groups', this.access.listVideoLibraryGroups(this.question(node)), ({ groups }) => {
      const depth = node.path.length;
      const innermost = depth + 1 === this.groupingKinds.length;
      const children = groups.map((group) => new LibraryNode(
        [...node.path, group.id], group.name, group.count, innermost, this.groupingKinds[depth] === 'tag' ? group.id : node.tagId));
      node.children.set(children);
      for (const child of children) {
        child.single = children.length === 1;
        if (child.single || this.openState.has(child.key)) {
          this.openNode(child);
        }
      }
    });
  }

  /** Opens and closes what is loaded to match the address, and gives each innermost group its date. */
  private applyOpen(node: LibraryNode): void {
    if (node.innermost) {
      const date = this.openState.get(node.key) ?? NO_DATE;
      if (node.loaded && !sameDate(date, node.date())) {
        this.setDate(node, date);
      }
      return;
    }
    for (const child of node.children() ?? []) {
      if (child.single || this.openState.has(child.key)) {
        this.openNode(child);
        this.applyOpen(child);
      } else {
        child.open.set(false);
      }
    }
  }

  private setDate(node: LibraryNode, date: DateChoice): void {
    node.date.set(date);
    // Both questions are asked again, so a failure of the ones before is over.
    node.failed.set(false);
    // The root is always open, and so is a group that opened by itself: only a date puts them in the address.
    if (date.year === null && (node.path.length === 0 || node.single)) {
      this.openState.delete(node.key);
    } else {
      this.openState.set(node.key, date);
    }
    this.loadDates(node);
    this.loadVideos(node, 1);
  }

  /** The years with videos, then the months of the picked year, then the days of the picked month. */
  private loadDates(node: LibraryNode): void {
    const base = this.question(node);
    const { year, month, day } = node.date();
    // A date the address named that has no videos (any more) is left out.
    const leaveOut = (date: DateChoice) => {
      this.setDate(node, date);
      this.writeAddress(true);
    };
    this.ask(node, 'dates', this.access.listVideoLibraryGroups(base), ({ groups: years }) => {
      node.years.set(years);
      if (year === null || !years.some(({ id }) => id === year)) {
        node.months.set([]);
        node.days.set([]);
        return year === null ? undefined : leaveOut(NO_DATE);
      }
      this.ask(node, 'dates', this.access.listVideoLibraryGroups({ ...base, year }), ({ groups: months }) => {
        node.months.set(months);
        if (month === null || !months.some(({ id }) => id === month)) {
          node.days.set([]);
          return month === null ? undefined : leaveOut({ year, month: null, day: null });
        }
        this.ask(node, 'dates', this.access.listVideoLibraryGroups({ ...base, year, month }), ({ groups: days }) => {
          node.days.set(days);
          if (day !== null && !days.some(({ id }) => id === day)) {
            leaveOut({ year, month, day: null });
          }
        });
      });
    });
  }

  private loadVideos(node: LibraryNode, page: number): void {
    node.turning.set(true);
    this.ask(node, 'videos', this.access.listVideoLibraryVideos(this.question(node, node.date()), page, this.pageSize()),
      ({ items, total }) => {
        node.total.set(total);
        if (items.length === 0 && page > 1) {
          // Videos went away while this was open: go to the last page there is.
          this.loadVideos(node, Math.min(page - 1, this.pageCount(node)));
          return;
        }
        node.page.set(page);
        node.videos.set(items);
        node.turning.set(false);
      });
  }
}

function hasSaved(levels: readonly { kind: VideoStackKind }[]): boolean {
  return levels.some(({ kind }) => kind === 'saved');
}

function sameDate(a: DateChoice, b: DateChoice): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

function addressText(stack: string, search: string, open: string): string {
  return JSON.stringify([stack, search, open]);
}

/**
 * The open groups as the address holds them: each its opened IDs from the top,
 * and its date after an `@` when it has one, `3_3.1@2026-3_4`. The whole
 * library's own date is `@2026`.
 */
function formatOpenGroups(open: ReadonlyMap<string, DateChoice>): string {
  return [...open].map(([key, { year, month, day }]) => {
    const date = [year, month, day].filter((part) => part !== null).join('-');
    return date ? `${key}@${date}` : key;
  }).filter((entry) => entry).sort().join('_');
}

/**
 * Reads that back. Whatever isn't a group or a date is left out. There is no
 * limit on how many: only groups the server gives are opened, and one left out
 * here would close by itself as the page reads its own address.
 */
function parseOpenGroups(text: string | null): Map<string, DateChoice> {
  const open = new Map<string, DateChoice>();
  for (const entry of (text ?? '').split('_')) {
    const match = /^(\d{1,15}(?:\.\d{1,15}){0,5})?(?:@(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?)?$/.exec(entry);
    if (match && entry) {
      const [year, month, day] = match.slice(2, 5).map((part) => (part ? Number(part) : null));
      // Only a date there can be, or the server refuses the whole question.
      const validYear = year !== null && year >= 1970 ? year : null;
      const validMonth = validYear !== null && month !== null && month >= 1 && month <= 12 ? month : null;
      const validDay = validMonth !== null && day !== null && day >= 1
        && day <= new Date(Date.UTC(validYear!, validMonth, 0)).getUTCDate() ? day : null;
      open.set(match[1] ?? '', { year: validYear, month: validMonth, day: validDay });
    }
  }
  return open;
}
