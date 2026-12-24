import { readStored, store } from './browser-storage';

/** Where the open conversation is kept, so a reload finds it again. */
export const ASSISTANT_CONVERSATION_STORAGE_KEY = 'hw.assistant.conversation';

/**
 * The open conversation as this browser remembers it. The server keeps its
 * words, but not what the helpdesk did for each answer, so that is kept here.
 */
export interface SavedConversation {
  id: number;
  /** What it did ("Looked up openings"), by the id of the message it answered with. */
  steps: ReadonlyMap<number, readonly string[]>;
}

/** The one kept, or null when there is none that can be read. */
export function readSavedConversation(): SavedConversation | null {
  let saved: unknown;
  try {
    saved = JSON.parse(readStored(ASSISTANT_CONVERSATION_STORAGE_KEY) ?? 'null');
  } catch {
    return null;
  }
  // Only its id, when nothing was done in it.
  const { id, steps } = isObject(saved) ? saved : { id: saved, steps: null };
  if (!isId(id)) return null;
  const read = new Map<number, readonly string[]>();
  for (const [messageId, labels] of Object.entries(isObject(steps) ? steps : {})) {
    const texts = Array.isArray(labels)
      ? labels.filter((label): label is string => typeof label === 'string' && label !== '') : [];
    if (isId(Number(messageId)) && texts.length) read.set(Number(messageId), texts);
  }
  return { id, steps: read };
}

/**
 * Keeps this one, or with null forgets it. All of it is under one key, so that
 * whoever removes the key at sign-out leaves nothing of it behind.
 */
export function saveConversation(conversation: SavedConversation | null): void {
  let value: string | null = null;
  if (conversation) {
    const { id, steps } = conversation;
    value = JSON.stringify(steps.size ? { id, steps: Object.fromEntries(steps) } : id);
  }
  store(ASSISTANT_CONVERSATION_STORAGE_KEY, value);
}

function isId(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
