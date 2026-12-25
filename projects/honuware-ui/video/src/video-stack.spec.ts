import { VideoSummary } from '@honuware/ui/access';

import { filterVideosByStack, formatVideoStack, isNewVideo, parseVideoStack, suggestFromVideos } from './video-stack';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 24);

function video(id: number, filed: Partial<VideoSummary> = {}): VideoSummary {
  return { id, title: `Video ${id}`, description: '', duration_ms: null, poster_photo_id: null, visibility: 'public', ...filed };
}

const JENN = { person_id: 3, name: 'Jenn Bruyer' };
const PJ = { person_id: 4, name: 'PJ Perry' };
const ROPE = { id: 1, name: 'Rope' };
const FABRIC = { id: 2, name: 'Fabric' };
const HANDSTAND = { id: 7, name: 'Handstand' };
const BEGINNER = { id: 8, name: 'Beginner Handstand Progression' };

const VIDEOS = [
  video(1, { instructors: [JENN], category: ROPE, tags: [HANDSTAND, BEGINNER], added_at: (NOW - DAY) * 1000, saved: true }),
  video(2, { instructors: [JENN, PJ], category: FABRIC, tags: [HANDSTAND], added_at: (NOW - 30 * DAY) * 1000, finished: true }),
  video(3, { instructors: [PJ], category: ROPE, tags: [], added_at: null, saved: true }),
  video(4),
];

describe('the video stack', () => {
  it('is read from text and written back the same', () => {
    const text = 'instructor:3,4;tag:7;tag;new;unwatched;saved';
    const levels = parseVideoStack(text);
    expect(levels.map((level) => level.kind)).toEqual(['instructor', 'tag', 'tag', 'new', 'unwatched', 'saved']);
    expect(levels[0].ids).toEqual([3, 4]);
    expect(levels[2].ids).toEqual([]);
    expect(levels[5].ids).toEqual([]);
    expect(formatVideoStack(levels)).toBe(text);
    expect(parseVideoStack('')).toEqual([]);
    expect(parseVideoStack(null)).toEqual([]);
  });

  it('leaves out what is no filter, no ID, a repeat, or past the limits', () => {
    expect(formatVideoStack(parseVideoStack('colour:1;tag:x,7,0,-2,7,1.5;instructor:3;instructor:4;new:9;new;;tag:7')))
      .toBe('tag:7;instructor:3;new;tag:7');
    expect(formatVideoStack(parseVideoStack('saved:9;tag;saved;tag'))).toBe('saved;tag;tag');
    expect(parseVideoStack('tag;tag;tag;tag;tag;tag;tag;tag').length).toBe(6);
    const many = Array.from({ length: 30 }, (_, index) => index + 1).join(',');
    expect(parseVideoStack(`tag:${many}`)[0].ids.length).toBe(20);
  });

  it('keeps a choice that two Tag filters share, as the page does', () => {
    expect(formatVideoStack(parseVideoStack('tag:1,2;tag:2'))).toBe('tag:1,2;tag:2');
    expect(formatVideoStack(parseVideoStack('tag:1,2,1;tag:2,2'))).toBe('tag:1,2;tag:2');
  });

  it('leaves out names that every object has, which are no filters', () => {
    expect(parseVideoStack('constructor;toString:1;__proto__;hasOwnProperty;tag:7')).toEqual([{ kind: 'tag', ids: [7] }]);
  });

  it('keeps the videos with any choice of each filter', () => {
    const ids = (text: string) => filterVideosByStack(VIDEOS, parseVideoStack(text), 5, NOW).map(({ id }) => id);
    expect(ids('')).toEqual([1, 2, 3, 4]);
    expect(ids('instructor:3,4')).toEqual([1, 2, 3]);
    expect(ids('instructor:3,4;category:1')).toEqual([1, 3]);
    expect(ids('tag:7;tag:8')).toEqual([1]);
    expect(ids('category')).toEqual([1, 2, 3, 4]);
    expect(ids('new')).toEqual([1]);
    expect(ids('unwatched')).toEqual([1, 3, 4]);
    expect(ids('saved')).toEqual([1, 3]);
    expect(ids('saved;instructor:3')).toEqual([1]);
    expect(ids('category:1;saved;new')).toEqual([1]);
  });

  it('counts a video as new for the days it is given', () => {
    expect(isNewVideo(VIDEOS[1], 5, NOW)).toBeFalse();
    expect(isNewVideo(VIDEOS[1], 31, NOW)).toBeTrue();
    expect(isNewVideo(VIDEOS[3], 5, NOW)).toBeFalse();
  });

  it('suggests what the videos have, the most used first, less what an earlier filter of the kind chose', () => {
    const all = suggestFromVideos(VIDEOS, [], 'instructor', '', 10);
    expect(all).toEqual({ items: [{ id: 3, name: 'Jenn Bruyer', count: 2 }, { id: 4, name: 'PJ Perry', count: 2 }], total: 2 });
    const handstand = filterVideosByStack(VIDEOS, parseVideoStack('tag:7'));
    expect(suggestFromVideos(handstand, parseVideoStack('tag:7'), 'tag', '', 10).items).toEqual([{ ...BEGINNER, count: 1 }]);
    expect(suggestFromVideos(VIDEOS, [], 'tag', 'HAND', 1)).toEqual({ items: [{ ...HANDSTAND, count: 2 }], total: 2 });
    expect(suggestFromVideos(VIDEOS, [], 'tag', 'prog', 10).items.map(({ id }) => id)).toEqual([8]);
    expect(suggestFromVideos(VIDEOS, [], 'category', 'zzz', 10)).toEqual({ items: [], total: 2 });
  });
});
