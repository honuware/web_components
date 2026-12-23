import { holdRoom } from './room-lock';

describe('holdRoom', () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

  it('gives a room to one at a time, and to the next when the first lets go', async () => {
    const name = `room-lock-spec-${Math.random()}`;
    const seen: string[] = [];
    const hold = (who: string) => holdRoom(name, {
      onHeld: () => seen.push(`${who} held`), onTaken: () => seen.push(`${who} taken`),
    });
    const releaseFirst = hold('first');
    await settle();
    const releaseSecond = hold('second');
    const releaseOther = holdRoom(`${name}-other`, { onHeld: () => seen.push('other held'), onTaken: () => seen.push('other taken') });
    await settle();
    expect(seen).toEqual(['first held', 'second taken', 'other held']);
    releaseFirst();
    await settle();
    expect(seen.slice(3)).toEqual(['second held']);
    releaseSecond();
    releaseOther();
  });

  it('gives the room at once where the browser has no locks', () => {
    spyOnProperty(navigator, 'locks').and.returnValue(undefined as unknown as LockManager);
    let held = 0;
    holdRoom('room-lock-spec', { onHeld: () => held++, onTaken: () => fail('taken') })();
    expect(held).toBe(1);
  });

  it('forgets one that stopped waiting', async () => {
    const name = `room-lock-spec-${Math.random()}`;
    const seen: string[] = [];
    const releaseFirst = holdRoom(name, { onHeld: () => undefined, onTaken: () => undefined });
    await settle();
    holdRoom(name, { onHeld: () => seen.push('held'), onTaken: () => seen.push('taken') })();
    await settle();
    releaseFirst();
    await settle();
    expect(seen).toEqual([]);
  });
});
