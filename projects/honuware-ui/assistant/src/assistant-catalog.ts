import {
  AssistantCatalog,
  AssistantCatalogRoute,
  AssistantCatalogValue,
  isSitePath,
} from './assistant.types';

const LONGEST_TEXT = 200;

/** Whether `text` is one of these values, by the server's own rules. */
export function fitsCatalogValue(value: AssistantCatalogValue, text: string): boolean {
  switch (value.type) {
    case 'id':
      return /^\d{1,18}$/.test(text);
    case 'number':
      return /^-?\d{1,18}$/.test(text);
    case 'text':
      return [...text].length <= LONGEST_TEXT;
    case 'date':
      return isDate(text);
    case 'time':
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(text);
    case 'flag':
      return text === 'true' || text === 'false';
    case 'choice':
      return value.choices?.includes(text) ?? false;
    default:
      return false;
  }
}

/**
 * The page of the catalog that `path` is an address of, or null when it is none
 * of them: another site's, a page this person can't open, one with a value the
 * page doesn't take, or one that needs something an address can't carry.
 */
export function findCatalogRoute(
  catalog: AssistantCatalog | null, path: string,
): AssistantCatalogRoute | null {
  // No matrix parameters or outlets either: the router reads those in an
  // address, and the catalog doesn't know them.
  if (!catalog || !isSitePath(path) || /[;()#]/.test(path)) return null;
  const mark = path.indexOf('?');
  const address = mark < 0 ? path : path.slice(0, mark);
  const query = mark < 0 ? '' : path.slice(mark + 1);
  const matches = catalog.routes.filter(
    (route) => matchesAddress(route, address) && takesQuery(route, query));
  // "/events/new" is its own page before it is an "/events/:id".
  return matches.sort((a, b) => pathParameters(a) - pathParameters(b))[0] ?? null;
}

function matchesAddress(route: AssistantCatalogRoute, address: string): boolean {
  const expected = segments(route.path);
  const actual = segments(address);
  if (address.includes('//') || expected.length !== actual.length) return false;
  return expected.every((segment, index) => {
    if (!segment.startsWith(':')) return segment === actual[index];
    const parameter = route.parameters.find(
      (one) => one.in === 'path' && one.name === segment.slice(1));
    const value = decoded(actual[index]);
    return parameter !== undefined && value !== null && value !== '.' && value !== '..'
      && fitsCatalogValue(parameter, value);
  });
}

function takesQuery(route: AssistantCatalogRoute, query: string): boolean {
  const given = new URLSearchParams(query);
  const names = [...given.keys()];
  if (new Set(names).size !== names.length) return false;
  const allFit = names.every((name) => {
    const parameter = route.parameters.find((one) => one.in === 'query' && one.name === name);
    return parameter !== undefined && fitsCatalogValue(parameter, given.get(name) ?? '');
  });
  return allFit && route.parameters.every(
    (one) => !one.required || one.in === 'path' || (one.in === 'query' && given.has(one.name)));
}

function pathParameters(route: AssistantCatalogRoute): number {
  return segments(route.path).filter((segment) => segment.startsWith(':')).length;
}

function segments(path: string): string[] {
  return path.split('/').filter((segment) => segment !== '');
}

function decoded(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

function isDate(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  // Date.UTC reads years 0 to 99 as 1900 on; no page takes one.
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}
