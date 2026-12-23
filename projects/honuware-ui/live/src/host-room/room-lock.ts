export interface RoomLockEvents {
  /** The room is this window's. */
  onHeld: () => void;
  /** Another window has it. `onHeld` follows by itself if that one closes. */
  onTaken: () => void;
}

/**
 * Lets one window at a time have a room, among all the windows of this browser.
 * The browser gives it up for a window that closes or crashes, so it's never
 * left locked. Answers how to give it up.
 */
export function holdRoom(name: string, events: RoomLockEvents): () => void {
  if (!navigator.locks) {
    // Only on a page that isn't secure, which has no camera either.
    events.onHeld();
    return () => undefined;
  }
  const waiting = new AbortController();
  let giveUp!: () => void;
  const givenUp = new Promise<void>((resolve) => (giveUp = resolve));
  let isDone = false;
  const hold = (): Promise<void> => {
    if (!isDone) {
      events.onHeld();
    }
    return givenUp;
  };
  void navigator.locks.request(name, { ifAvailable: true }, (lock) => {
    if (lock) {
      return hold();
    }
    if (!isDone) {
      events.onTaken();
      // Not returned: it would wait for a lock that this very answer gives back.
      navigator.locks.request(name, { signal: waiting.signal }, hold).catch(() => undefined);
    }
    return undefined;
  });
  return () => {
    isDone = true;
    giveUp();
    waiting.abort();
  };
}
