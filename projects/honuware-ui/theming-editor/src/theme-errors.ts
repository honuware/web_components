/** Why an editor has nothing to show. */
export type LoadProblem = 'failed' | 'signed-out' | 'not-allowed';

export function loadProblemFrom(error: unknown): LoadProblem {
  const status = (error as { status?: unknown } | null)?.status;
  return status === 401 ? 'signed-out' : status === 403 ? 'not-allowed' : 'failed';
}

/**
 * What to say when a request is refused: the server's own words when it has
 * them, because they name the setting that's wrong, else `otherwise`.
 */
export function refusalFrom(error: unknown, otherwise: string): string {
  switch (loadProblemFrom(error)) {
    case 'signed-out': return "You're signed out. Sign in again, then try again.";
    case 'not-allowed': return 'Only an administrator can do this.';
  }
  return reasonIn((error as { error?: unknown } | null)?.error) || otherwise;
}

function reasonIn(body: unknown): string {
  if (typeof body === 'string') return reasonIn(firstObject(body));
  if (typeof body !== 'object' || body === null) return '';
  const { detail, error, title } = body as Record<string, unknown>;
  return [detail, error, title].find((text): text is string => typeof text === 'string' && !!text) ?? '';
}

// A refused theme file is answered with two JSON objects, one after the other
// (the problem, then the report), which arrive as text.
function firstObject(text: string): unknown {
  for (let end = text.indexOf('}'); end >= 0; end = text.indexOf('}', end + 1)) {
    try {
      return JSON.parse(text.slice(0, end + 1));
    } catch {
      // Not the end of the object yet.
    }
  }
  return null;
}
