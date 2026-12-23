import { AssistantInline, parseAssistantMarkdown } from './assistant-markdown';

describe('parseAssistantMarkdown', () => {
  const text = (words: string): AssistantInline => ({ type: 'text', text: words });
  /** The inside of a reply that is one paragraph. */
  const inline = (source: string): AssistantInline[] => {
    const blocks = parseAssistantMarkdown(source);
    expect(blocks.length).withContext(source).toBe(1);
    const [block] = blocks;
    return block.type === 'paragraph' ? block.children : [];
  };

  it('splits paragraphs at blank lines, and keeps line breaks inside one', () => {
    expect(parseAssistantMarkdown('One\nTwo\r\n\r\n\nThree')).toEqual([
      { type: 'paragraph', children: [text('One'), { type: 'break' }, text('Two')] },
      { type: 'paragraph', children: [text('Three')] },
    ]);
    expect(parseAssistantMarkdown('')).toEqual([]);
  });

  it('reads bold, italics and code', () => {
    expect(inline('a **b** *c* __d__ _e_ `f*g*`')).toEqual([
      text('a '), { type: 'bold', children: [text('b')] }, text(' '),
      { type: 'italic', children: [text('c')] }, text(' '),
      { type: 'bold', children: [text('d')] }, text(' '),
      { type: 'italic', children: [text('e')] }, text(' '), { type: 'code', text: 'f*g*' },
    ]);
  });

  it('reads one inside the other', () => {
    expect(inline('**a *b* c**')).toEqual([{
      type: 'bold', children: [text('a '), { type: 'italic', children: [text('b')] }, text(' c')],
    }]);
    expect(inline('*a **b** c*')).toEqual([{
      type: 'italic', children: [text('a '), { type: 'bold', children: [text('b')] }, text(' c')],
    }]);
    expect(inline('***both***')).toEqual([
      { type: 'bold', children: [{ type: 'italic', children: [text('both')] }] },
    ]);
  });

  it('leaves marks that mean nothing as they are', () => {
    for (const plain of ['2 * 3 * 4', 'some_field_name', '**open', 'a ` b', '5* rating', '[label]', '[a] (b)']) {
      expect(inline(plain)).withContext(plain).toEqual([text(plain)]);
    }
  });

  it('reads lists', () => {
    expect(parseAssistantMarkdown('Times:\n- **2 PM**\n- 3 PM\n  or later\n\nThen:\n3. Press Pay\n4. Done')).toEqual([
      { type: 'paragraph', children: [text('Times:')] },
      { type: 'list', ordered: false, start: 1, items: [
        [{ type: 'bold', children: [text('2 PM')] }], [text('3 PM or later')],
      ] },
      { type: 'paragraph', children: [text('Then:')] },
      { type: 'list', ordered: true, start: 3, items: [[text('Press Pay')], [text('Done')]] },
    ]);
  });

  it('keeps a list together over blank lines', () => {
    expect(parseAssistantMarkdown('1. a\n\n2. b')).toEqual([
      { type: 'list', ordered: true, start: 1, items: [[text('a')], [text('b')]] },
    ]);
  });

  it('reads links, and has no pictures', () => {
    expect(inline('See [the **calendar**](/calendar).')).toEqual([
      text('See '), { type: 'link', text: 'the calendar', path: '/calendar' }, text('.'),
    ]);
    expect(inline('![a cat](https://evil.example/cat.png)')).toEqual([text('a cat')]);
  });

  it('keeps HTML as text', () => {
    const html = '<img src=x onerror=alert(1)><b>hi</b>';
    expect(inline(html)).toEqual([text(html)]);
  });

  it('gets through a long run of marks quickly', () => {
    const start = performance.now();
    parseAssistantMarkdown('**a '.repeat(3000));
    parseAssistantMarkdown('['.repeat(10000));
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
