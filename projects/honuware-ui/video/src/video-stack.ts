import { VideoLibraryGroup, VideoLibraryKind, VideoLibrarySuggestions, VideoNamedId, VideoSummary } from '@honuware/ui/access';

// The filter stack as text and as a list, and the same questions answered from
// a list of videos already on the page (the manage list filters that way; the
// videos page asks the server, which knows what the viewer may watch).

/** A filter's kind. `new`, `unwatched` and `saved` narrow and take no choices. */
export type VideoStackKind = VideoLibraryKind | 'new' | 'unwatched' | 'saved';

export interface VideoStackLevel {
  kind: VideoStackKind;
  /** The choices; empty for a filter with nothing picked, which groups by every choice. */
  ids: number[];
}

export const VIDEO_STACK_LABELS: Readonly<Record<VideoStackKind, string>> = {
  instructor: 'Instructor',
  category: 'Category',
  tag: 'Tag',
  new: 'New Videos',
  unwatched: "Haven't Watched",
  saved: 'Saved',
};

/** The server's limits. */
export const MAX_STACK_LEVELS = 6;
export const MAX_STACK_CHOICES = 20;

const MICROSECONDS_PER_DAY = 24 * 60 * 60 * 1_000_000;

export function isGroupingKind(kind: string): kind is VideoLibraryKind {
  return kind === 'instructor' || kind === 'category' || kind === 'tag';
}

/**
 * Reads a stack from an address. Whatever isn't a filter or an ID is left out,
 * as are a second filter of any kind but Tag, a choice given twice in one filter
 * and anything past the limits, so an address somebody typed can't make a
 * question the server refuses. Two Tag filters may share a choice, as they may on
 * the page.
 */
export function parseVideoStack(text: string | null | undefined): VideoStackLevel[] {
  const levels: VideoStackLevel[] = [];
  for (const part of (text ?? '').split(';')) {
    const [name, idText = ''] = part.split(':', 2);
    const kind = name.trim();
    // Not `in`: every object has a `constructor`.
    if (!Object.keys(VIDEO_STACK_LABELS).includes(kind) || (kind !== 'tag' && levels.some((level) => level.kind === kind))
        || levels.length === MAX_STACK_LEVELS) {
      continue;
    }
    const ids: number[] = [];
    if (isGroupingKind(kind)) {
      for (const candidate of idText.split(',')) {
        const id = /^[1-9]\d{0,14}$/.test(candidate) ? Number(candidate) : 0;
        if (id && !ids.includes(id) && ids.length < MAX_STACK_CHOICES) {
          ids.push(id);
        }
      }
    }
    levels.push({ kind: kind as VideoStackKind, ids });
  }
  return levels;
}

/** `instructor:3,4;category;new`: a filter with nothing picked is its kind alone. */
export function formatVideoStack(levels: readonly VideoStackLevel[]): string {
  return levels.map(({ kind, ids }) => (ids.length > 0 ? `${kind}:${ids.join(',')}` : kind)).join(';');
}

/** The IDs and names a video has of a kind. */
export function videoChoices(video: VideoSummary, kind: VideoLibraryKind): { id: number; name: string }[] {
  switch (kind) {
    case 'instructor':
      return (video.instructors ?? []).map(({ person_id, name }) => ({ id: person_id, name }));
    case 'category':
      return video.category ? [video.category] : [];
    case 'tag':
      return video.tags ?? [];
  }
}

/** Whether a video was added in the last `newDays` days. */
export function isNewVideo(video: VideoSummary, newDays: number, now = Date.now()): boolean {
  return typeof video.added_at === 'number' && video.added_at >= now * 1000 - newDays * MICROSECONDS_PER_DAY;
}

/** The year, month and day picked in a Date filter; a day needs its month and a month its year. */
export interface VideoDateChoice {
  year: number | null;
  month: number | null;
  day: number | null;
}

/** What a Date filter shows and leaves: the years with videos, then the months of the year, then the days of the month. */
export interface VideosByDate<T extends VideoSummary> {
  /** The date picked, less any part that has no videos. */
  date: VideoDateChoice;
  years: VideoLibraryGroup[];
  months: VideoLibraryGroup[];
  days: VideoLibraryGroup[];
  videos: T[];
}

/**
 * Narrows `videos` by when they were added: the day it was in `timeZone`, the
 * studio's, as the server counts it and a card says it.
 */
export function narrowByDate<T extends VideoSummary>(videos: readonly T[], picked: VideoDateChoice, timeZone = 'UTC'): VideosByDate<T> {
  const format = new Intl.DateTimeFormat('en-US', {
    calendar: 'gregory', numberingSystem: 'latn', timeZone: timeZone || 'UTC', year: 'numeric', month: 'numeric', day: 'numeric',
  });
  const left: VideosByDate<T> = { date: { year: null, month: null, day: null }, years: [], months: [], days: [], videos: [...videos] };
  const parts = [
    { part: 'year', groups: 'years' },
    { part: 'month', groups: 'months' },
    { part: 'day', groups: 'days' },
  ] as const;
  for (const { part, groups } of parts) {
    // One that was never on the site has no date.
    const partOf = (video: T) => (typeof video.added_at === 'number'
      ? Number(format.formatToParts(new Date(video.added_at / 1000)).find(({ type }) => type === part)!.value) : null);
    const counts = new Map<number, number>();
    for (const id of left.videos.map(partOf)) {
      if (id !== null) {
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
    left[groups] = [...counts].sort(([a], [b]) => b - a).map(([id, count]) => ({ id, name: String(id), count }));
    const value = picked[part];
    if (value === null || !counts.has(value)) {
      break;
    }
    left.date[part] = value;
    left.videos = left.videos.filter((video) => partOf(video) === value);
  }
  return left;
}

/**
 * The videos a stack leaves. Within a filter any choice matches, and each filter
 * narrows the one before it; one with nothing picked narrows nothing.
 */
export function filterVideosByStack<T extends VideoSummary>(
  videos: readonly T[], levels: readonly VideoStackLevel[], newDays = 5, now = Date.now(),
): T[] {
  return videos.filter((video) => levels.every((level) => {
    switch (level.kind) {
      case 'new':
        return isNewVideo(video, newDays, now);
      case 'unwatched':
        return !video.finished;
      case 'saved':
        return !!video.saved;
      default:
        return level.ids.length === 0 || videoChoices(video, level.kind).some(({ id }) => level.ids.includes(id));
    }
  }));
}

/**
 * Takes out of each filter the choices that the filters before it leave no
 * videos for, and a filter with nothing left to choose, as the videos page does
 * with the server. `dropped` is what was taken out, by name.
 */
export function dropUnmatchedChoices<T extends { kind: VideoStackKind; picked: VideoNamedId[] }>(
  videos: readonly VideoSummary[], filters: readonly T[], newDays = 5,
): { filters: T[]; dropped: string[] } {
  const kept: T[] = [];
  const dropped: string[] = [];
  let left = videos;
  for (const filter of filters) {
    const { kind, picked } = filter;
    let matching = picked;
    if (isGroupingKind(kind)) {
      const choices = new Set(left.flatMap((video) => videoChoices(video, kind)).map(({ id }) => id));
      matching = picked.filter(({ id }) => choices.has(id));
      dropped.push(...picked.filter(({ id }) => !choices.has(id)).map(({ name }) => name));
      if (picked.length === 0 && choices.size === 0) {
        dropped.push(VIDEO_STACK_LABELS[kind]);
      }
      if (choices.size === 0 || (picked.length > 0 && matching.length === 0)) {
        continue;
      }
    }
    kept.push({ ...filter, picked: matching });
    left = filterVideosByStack(left, [{ kind, ids: matching.map(({ id }) => id) }], newDays);
  }
  return { filters: kept, dropped };
}

/**
 * The choices for one more filter of `kind` among `videos`, less any chosen in
 * an earlier filter of that kind, as the server suggests them: the typed text
 * matches anywhere in a name, names with a word that starts with it come first,
 * then the most used.
 */
export function suggestFromVideos(
  videos: readonly VideoSummary[], levels: readonly VideoStackLevel[], kind: VideoLibraryKind, text: string, limit: number,
): VideoLibrarySuggestions {
  const taken = new Set(levels.filter((level) => level.kind === kind).flatMap((level) => level.ids));
  const choices = new Map<number, VideoLibraryGroup>();
  for (const video of videos) {
    for (const { id, name } of videoChoices(video, kind)) {
      if (!taken.has(id)) {
        const choice = choices.get(id) ?? { id, name, count: 0 };
        choice.count++;
        choices.set(id, choice);
      }
    }
  }
  const typed = text.trim().toLowerCase();
  const startsAWord = (name: string) => name.toLowerCase().startsWith(typed) || name.toLowerCase().includes(` ${typed}`);
  const items = [...choices.values()]
    .filter(({ name }) => name.toLowerCase().includes(typed))
    .sort((a, b) => Number(startsAWord(b.name)) - Number(startsAWord(a.name))
      || b.count - a.count || a.name.localeCompare(b.name) || a.id - b.id)
    .slice(0, limit);
  return { items, total: choices.size };
}
