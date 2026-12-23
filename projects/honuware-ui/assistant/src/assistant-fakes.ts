// What this entry point's specs share. Not exported from public-api.ts.
import { Observable, of, throwError } from 'rxjs';

import {
  AssistantAnchorsAdapter, AssistantApi, AssistantCartAdapter, AssistantFormsAdapter,
  AssistantNavigationAdapter, AssistantPageContextCollector,
} from './assistant-tokens';
import {
  AssistantCatalog, AssistantConversation, AssistantFeedback, AssistantPageContext, AssistantReply,
  AssistantStatus,
} from './assistant.types';

export const NOTICE_TEXT = [
  'Helper is an AI assistant for Test Studio and this website.',
  'AI answers can be wrong. Check before you pay.',
  'Conversations are kept for 45 days, then deleted.',
].join('\n\n');

export function fakeStatus(changes: Partial<AssistantStatus> = {}): AssistantStatus {
  return {
    available: true,
    display_name: 'Helper',
    retention_days: 45,
    share_flagged: true,
    notice: { needed: false, version: 11, text: NOTICE_TEXT },
    limit: null,
    messages_left: 30,
    ...changes,
  };
}

export function fakeReply(changes: Partial<AssistantReply> = {}): AssistantReply {
  return {
    conversation_id: 7,
    new_conversation: false,
    conversation_over: false,
    message_id: 100,
    text: 'Hello.',
    steps: [],
    actions: [],
    card: null,
    messages_left: 29,
    ...changes,
  };
}

export const FAKE_CATALOG: AssistantCatalog = {
  routes: [
    { name: 'calendar', title: 'Calendar', path: '/calendar', anchors: [], parameters: [
      { name: 'date', type: 'date', in: 'query', required: false },
    ] },
    { name: 'service_booking', title: 'Book a service', path: '/services/:id', anchors: [], parameters: [
      { name: 'id', type: 'id', in: 'path', required: true },
      { name: 'forPersonId', type: 'id', in: 'state', required: false },
    ] },
    { name: 'desk', title: 'Desk', path: '/desk', anchors: [], parameters: [
      { name: 'person', type: 'id', in: 'state', required: true },
    ] },
    { name: 'post', title: 'A post', path: '/blog/:slug', anchors: [], parameters: [
      { name: 'slug', type: 'text', in: 'path', required: true },
    ] },
    { name: 'new_post', title: 'Write a post', path: '/blog/new', anchors: [], parameters: [] },
    { name: 'search', title: 'Search', path: '/search', anchors: [], parameters: [
      { name: 'q', type: 'text', in: 'query', required: true },
    ] },
  ],
  forms: [],
};

/** An HttpErrorResponse's parts, as the panel reads them. */
export function httpError(status: number, code = '', detail = ''): Observable<never> {
  return throwError(() => ({ status, error: { type: 'x', status, code, detail } }));
}

/** Answers at once with the field for each call. Set one to a Subject to hold an answer back. */
export class FakeAssistantApi implements AssistantApi {
  status: Observable<AssistantStatus> = of(fakeStatus());
  acknowledged: Observable<unknown> = of({});
  started: Observable<{ conversation_id: number }> = of({ conversation_id: 7 });
  conversation: Observable<AssistantConversation> = httpError(404);
  reply: Observable<AssistantReply> = of(fakeReply());
  answered: Observable<AssistantReply> = of(fakeReply());
  rated: Observable<unknown> = of({});
  routes: Observable<AssistantCatalog> = of(FAKE_CATALOG);

  /** Every call, by name with what it was given. */
  readonly calls: [string, ...unknown[]][] = [];

  named(name: string): [string, ...unknown[]][] {
    return this.calls.filter((call) => call[0] === name);
  }

  getStatus() {
    return this.note(this.status, 'getStatus');
  }
  acknowledgeNotice(version: number) {
    return this.note(this.acknowledged, 'acknowledgeNotice', version);
  }
  startConversation() {
    return this.note(this.started, 'startConversation');
  }
  getConversation(id: number) {
    return this.note(this.conversation, 'getConversation', id);
  }
  sendMessage(id: number, text: string, page: AssistantPageContext) {
    return this.note(this.reply, 'sendMessage', id, text, page);
  }
  confirmAction(id: number, page: AssistantPageContext) {
    return this.note(this.answered, 'confirmAction', id, page);
  }
  cancelAction(id: number, page: AssistantPageContext) {
    return this.note(this.answered, 'cancelAction', id, page);
  }
  sendFeedback(id: number, feedback: AssistantFeedback | null, note: string) {
    return this.note(this.rated, 'sendFeedback', id, feedback, note);
  }
  getRoutes() {
    return this.note(this.routes, 'getRoutes');
  }

  private note<T>(answer: Observable<T>, ...call: [string, ...unknown[]]): Observable<T> {
    this.calls.push(call);
    return answer;
  }
}

/** Every adapter at once. `done` says what was asked of them, in order. */
export class FakeAdapters implements
  AssistantNavigationAdapter, AssistantCartAdapter, AssistantFormsAdapter, AssistantAnchorsAdapter,
  AssistantPageContextCollector {
  readonly done: string[] = [];
  page: AssistantPageContext = { route: 'calendar', title: 'Calendar', path: '/calendar' };
  /** What happens in place of the named kind of action. */
  readonly instead: Partial<Record<'open' | 'cart' | 'fill' | 'point', () => Promise<void>>> = {};

  openPage(action: { path: string }) {
    return this.act('open', action.path);
  }
  addToCart(action: { lines: unknown[] }) {
    return this.act('cart', String(action.lines.length));
  }
  fillForm(action: { form: string }) {
    return this.act('fill', action.form);
  }
  pointTo(action: { anchor: string }) {
    return this.act('point', action.anchor);
  }
  collect() {
    return this.page;
  }

  private act(kind: 'open' | 'cart' | 'fill' | 'point', what: string): Promise<void> {
    this.done.push(`${kind} ${what}`);
    return this.instead[kind]?.() ?? Promise.resolve();
  }
}
