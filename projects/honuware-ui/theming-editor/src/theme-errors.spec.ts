import { loadProblemFrom, refusalFrom } from './theme-errors';

describe('theme-errors', () => {
  it("tells signed out, not allowed and everything else apart", () => {
    expect(loadProblemFrom({ status: 401 })).toBe('signed-out');
    expect(loadProblemFrom({ status: 403 })).toBe('not-allowed');
    expect(loadProblemFrom({ status: 500 })).toBe('failed');
    expect(loadProblemFrom(null)).toBe('failed');
  });

  it("gives the server's reason when there is one", () => {
    expect(refusalFrom({ status: 400, error: { title: 'Bad', detail: 'primary: no.' } }, 'x')).toBe('primary: no.');
    expect(refusalFrom({ status: 400, error: { title: 'Bad' } }, 'x')).toBe('Bad');
    expect(refusalFrom({ status: 500, error: null }, 'Try again.')).toBe('Try again.');
    expect(refusalFrom(new Error('boom'), 'Try again.')).toBe('Try again.');
    expect(refusalFrom({ status: 502, error: '<html>{}</html>' }, 'Try again.')).toBe('Try again.');
  });

  it('reads the reason from the two objects a refused theme file is answered with', () => {
    const body = JSON.stringify({ detail: 'It has "}" in it.', more: { a: 1 } }) + JSON.stringify({ ok: false });
    expect(refusalFrom({ status: 400, error: body }, 'x')).toBe('It has "}" in it.');
  });

  it('says to sign in, or who may do it, whatever the server said', () => {
    expect(refusalFrom({ status: 401, error: { detail: 'Login required' } }, 'x')).toContain('Sign in again');
    expect(refusalFrom({ status: 403, error: { detail: 'Admin required' } }, 'x')).toContain('administrator');
  });
});
