/**
 * The small part of Markdown a reply may use: paragraphs, bold, italics, lists,
 * inline code and links. It's parsed into plain data that a template prints, so
 * HTML in a reply is only ever text. Whether a link is one is the caller's to
 * decide (AssistantTextComponent checks it against the catalog).
 */
export type AssistantInline =
  | { type: 'text' | 'code'; text: string }
  | { type: 'bold' | 'italic'; children: AssistantInline[] }
  | { type: 'link'; text: string; path: string }
  | { type: 'break' };

export type AssistantBlock =
  | { type: 'paragraph'; children: AssistantInline[] }
  | { type: 'list'; ordered: boolean; start: number; items: AssistantInline[][] };

const BULLET = /^\s{0,8}[-*+]\s+(.*)$/;
const NUMBERED = /^\s{0,8}(\d{1,4})[.)]\s+(.*)$/;
const LINK = /^!?\[([^[\]]+)\]\(((?:[^()\s]|\([^()\s]*\))*)\)/;

export function parseAssistantMarkdown(source: string): AssistantBlock[] {
  const blocks: AssistantBlock[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; start: number; items: string[] } | null = null;

  const flush = () => {
    if (paragraph.length) {
      blocks.push({ type: 'paragraph', children: parseLines(paragraph) });
      paragraph = [];
    }
    if (list) {
      const { ordered, start, items } = list;
      blocks.push({ type: 'list', ordered, start, items: items.map((item) => parseInline(item)) });
      list = null;
    }
  };

  let blankBefore = false;
  for (const line of source.replace(/\r\n?/g, '\n').split('\n')) {
    if (line.trim() === '') {
      // A list goes on after a blank line, if another item follows it.
      if (paragraph.length) flush();
      blankBefore = true;
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    if (bullet || numbered) {
      const ordered = numbered !== null;
      if (paragraph.length || (list && list.ordered !== ordered)) flush();
      list ??= { ordered, start: numbered ? Number(numbered[1]) : 1, items: [] };
      list.items.push(numbered ? numbered[2] : bullet![1]);
    } else if (list && !blankBefore) {
      // A list item that runs on to the next line.
      list.items[list.items.length - 1] += ' ' + line.trim();
    } else {
      if (list) flush();
      paragraph.push(line.trim());
    }
    blankBefore = false;
  }
  flush();
  return blocks;
}

function parseLines(lines: string[]): AssistantInline[] {
  return lines.flatMap((line, index): AssistantInline[] =>
    index ? [{ type: 'break' }, ...parseInline(line)] : parseInline(line));
}

function parseInline(source: string): AssistantInline[] {
  const out: AssistantInline[] = [];
  let text = '';
  const push = (inline: AssistantInline) => {
    if (text) out.push({ type: 'text', text });
    text = '';
    out.push(inline);
  };

  let at = 0;
  while (at < source.length) {
    const char = source[at];
    if (char === '`') {
      const end = source.indexOf('`', at + 1);
      if (end > at + 1) {
        push({ type: 'code', text: source.slice(at + 1, end) });
        at = end + 1;
        continue;
      }
    } else if (char === '[' || (char === '!' && source[at + 1] === '[')) {
      const link = LINK.exec(source.slice(at));
      if (link) {
        // There are no pictures: one is only its description.
        if (char === '!') text += link[1];
        else push({ type: 'link', text: link[1].replace(/\*\*|`/g, ''), path: link[2] });
        at += link[0].length;
        continue;
      }
    } else if (char === '*' || char === '_') {
      const mark = source[at + 1] === char ? char + char : char;
      const end = closing(source, at, mark);
      if (end > 0) {
        push({
          type: mark.length === 2 ? 'bold' : 'italic',
          children: parseInline(source.slice(at + mark.length, end)),
        });
        at = end + mark.length;
        continue;
      }
      text += mark;
      at += mark.length;
      continue;
    }
    text += char;
    at++;
  }
  if (text) out.push({ type: 'text', text });
  return out;
}

/** Where the emphasis `mark` opens at `at` closes, or -1 when it doesn't open one. */
function closing(source: string, at: number, mark: string): number {
  const first = at + mark.length;
  const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);
  if (first >= source.length || /\s/.test(source[first])) return -1;
  // some_field_name isn't emphasis.
  if (mark[0] === '_' && isWord(source[at - 1])) return -1;
  for (let end = source.indexOf(mark, first + 1); end > 0; end = source.indexOf(mark, end + 1)) {
    if (mark.length === 1 && source[end + 1] === mark) {
      end++;  // that's bold, inside this
      continue;
    }
    if (/\s/.test(source[end - 1])) continue;
    if (mark[0] === '_' && isWord(source[end + mark.length])) continue;
    // ***both***: the last two close the bold.
    if (mark.length === 2 && source[end + 2] === mark[0]) end++;
    return end;
  }
  return -1;
}
