import {
  ASSISTANT_CONVERSATION_STORAGE_KEY, readSavedConversation, saveConversation,
} from './saved-conversation';

describe('the saved conversation', () => {
  const stored = () => localStorage.getItem(ASSISTANT_CONVERSATION_STORAGE_KEY);

  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('comes back with what was done in it', () => {
    const steps = new Map([[100, ['Looked up memberships', 'Opened a page']], [104, ['Opened a page']]]);
    saveConversation({ id: 7, steps });
    expect(readSavedConversation()).toEqual({ id: 7, steps });
  });

  it('is only its id when nothing was done', () => {
    saveConversation({ id: 7, steps: new Map() });
    expect(stored()).toBe('7');
    expect(readSavedConversation()).toEqual({ id: 7, steps: new Map() });
  });

  it('is forgotten whole', () => {
    saveConversation({ id: 7, steps: new Map([[100, ['Opened a page']]]) });
    saveConversation(null);
    expect(localStorage.length).toBe(0);
    expect(readSavedConversation()).toBeNull();
  });

  it('is none when what is kept has no id to go by', () => {
    for (const value of ['', 'x', '{', 'null', '0', '-1', '1.5', '[7]', '{"steps":{}}', '{"id":"7"}']) {
      localStorage.setItem(ASSISTANT_CONVERSATION_STORAGE_KEY, value);
      expect(readSavedConversation()).withContext(value).toBeNull();
    }
  });

  it('leaves out steps that are not text for a message', () => {
    for (const [steps, read] of [
      [null, []], ['x', []], [{ x: ['a'], 5: 'a', 6: [], 7: [1, '', 'a'] }, [[7, ['a']]]],
    ] as [unknown, [number, string[]][]][]) {
      localStorage.setItem(ASSISTANT_CONVERSATION_STORAGE_KEY, JSON.stringify({ id: 7, steps }));
      expect(readSavedConversation()).toEqual({ id: 7, steps: new Map(read) });
    }
  });
});
