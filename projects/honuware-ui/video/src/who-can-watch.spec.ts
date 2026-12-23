import { VideoVisibility } from '@honuware/ui/access';
import { WHO_CAN_WATCH, whoCanWatchLabel } from './who-can-watch';

describe('WHO_CAN_WATCH', () => {
  it('names every visibility the server has', () => {
    expect(WHO_CAN_WATCH.map(({ visibility, label }) => [visibility, label])).toEqual([
      ['private', 'Only managers'],
      ['link', 'Anyone with a share link'],
      ['signed_in', 'Anyone signed in'],
      ['permission', 'People with a permission'],
      ['public', 'Everyone'],
    ]);
    expect(whoCanWatchLabel('signed_in')).toBe('Anyone signed in');
  });

  it('shows one it does not know as the server names it', () => {
    expect(whoCanWatchLabel('invited' as VideoVisibility)).toBe('invited');
  });
});
