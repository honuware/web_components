import {
  REMEMBERED_RETURN_URL_KEY,
  forgetReturnUrl,
  readRememberedReturnUrl,
  rememberReturnUrl,
} from './remembered-return-url';

describe('remembered return URL', () => {
  // Through the wrapped helper: one test below spies removeItem to throw, and
  // its spies are still in place when afterEach runs.
  afterEach(() => forgetReturnUrl());

  it('keeps a path until it is forgotten', () => {
    rememberReturnUrl('/my/sharing');
    expect(readRememberedReturnUrl()).toBe('/my/sharing');
    expect(localStorage.getItem(REMEMBERED_RETURN_URL_KEY)).toBe('/my/sharing');

    forgetReturnUrl();
    expect(readRememberedReturnUrl()).toBeNull();
  });

  it('forgets instead of keeping "/" or nothing', () => {
    rememberReturnUrl('/my/sharing');
    rememberReturnUrl('/');
    expect(readRememberedReturnUrl()).toBeNull();

    rememberReturnUrl('/my/sharing');
    rememberReturnUrl('');
    expect(readRememberedReturnUrl()).toBeNull();
  });

  it('reads null when nothing was kept', () => {
    expect(readRememberedReturnUrl()).toBeNull();
  });

  // A private window or blocked site data: storage throws. Sign-in still
  // works; it just lands on the default page.
  it('survives storage that throws', () => {
    spyOn(Storage.prototype, 'setItem').and.throwError('QuotaExceededError');
    spyOn(Storage.prototype, 'getItem').and.throwError('SecurityError');
    spyOn(Storage.prototype, 'removeItem').and.throwError('SecurityError');

    expect(() => rememberReturnUrl('/my/sharing')).not.toThrow();
    expect(readRememberedReturnUrl()).toBeNull();
    expect(() => forgetReturnUrl()).not.toThrow();
  });
});
