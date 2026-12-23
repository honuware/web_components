import { readStored, store } from './browser-storage';

describe('browser storage', () => {
  it('keeps and forgets', () => {
    store('hw.test', 'a');
    expect(readStored('hw.test')).toBe('a');
    store('hw.test', null);
    expect(readStored('hw.test')).toBeNull();
  });

  it('does without a storage that refuses', () => {
    spyOn(Storage.prototype, 'getItem').and.throwError('denied');
    spyOn(Storage.prototype, 'setItem').and.throwError('denied');
    expect(() => store('hw.test', 'a')).not.toThrow();
    expect(readStored('hw.test')).toBeNull();
  });
});
