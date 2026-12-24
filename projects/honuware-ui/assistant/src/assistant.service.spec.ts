import { TestBed, discardPeriodicTasks, fakeAsync, flush, tick } from '@angular/core/testing';
import { Subject, of } from 'rxjs';

import { FakeAdapters, FakeAssistantApi, fakeReply, fakeStatus, httpError } from './assistant-fakes';
import {
  ASSISTANT_API, ASSISTANT_NAVIGATION, ASSISTANT_PAGE_CONTEXT, AssistantActionError,
} from './assistant-tokens';
import {
  ASSISTANT_CARD_LIFE_MS, AssistantCardEntry, AssistantReplyEntry, AssistantService,
} from './assistant.service';
import { AssistantConversation, AssistantReply, AssistantStatus } from './assistant.types';
import { ASSISTANT_CONVERSATION_STORAGE_KEY } from './saved-conversation';

const CARD = { action_id: 5, card: { title: 'Change it' }, expires_us: 0 };
const OPEN = { type: 'open_page', route: 'calendar', path: '/calendar', state: {} };

describe('AssistantService', () => {
  let api: FakeAssistantApi;
  let adapters: FakeAdapters;
  let assistant: AssistantService;

  const savedId = () => localStorage.getItem(ASSISTANT_CONVERSATION_STORAGE_KEY);
  /** The conversation, a line each. */
  const said = () => assistant.entries().map((entry) => {
    switch (entry.kind) {
      case 'user': return `user: ${entry.text}`;
      case 'reply': return `reply: ${entry.text}`;
      case 'notice': return `notice: ${entry.text}`;
      case 'card': return `card: ${entry.state}`;
    }
  });
  const card = () => assistant.entries().find((one): one is AssistantCardEntry => one.kind === 'card')!;
  const reply = () => assistant.entries().find((one): one is AssistantReplyEntry => one.kind === 'reply')!;
  const send = (text: string) => {
    assistant.draft.set(text);
    assistant.sendDraft();
  };

  const setUp = () => {
    api = new FakeAssistantApi();
    adapters = new FakeAdapters();
    TestBed.configureTestingModule({
      providers: [
        { provide: ASSISTANT_API, useValue: api },
        { provide: ASSISTANT_NAVIGATION, useValue: adapters },
        { provide: ASSISTANT_PAGE_CONTEXT, useValue: adapters },
      ],
    });
    assistant = TestBed.inject(AssistantService);
  };

  beforeEach(() => {
    localStorage.clear();
    setUp();
  });

  afterEach(() => localStorage.clear());

  describe('starting', () => {
    it('is ready with nothing said, and asks only once', () => {
      assistant.start();
      assistant.start();
      expect(assistant.phase()).toBe('ready');
      expect(assistant.displayName()).toBe('Helper');
      expect(assistant.entries()).toEqual([]);
      expect(api.named('getStatus').length).toBe(1);
      expect(api.named('getConversation').length).toBe(0);
    });

    it('can be tried again when it fails', () => {
      api.status = httpError(500);
      assistant.start();
      expect(assistant.phase()).toBe('failed');
      api.status = of(fakeStatus());
      assistant.start();
      expect(assistant.phase()).toBe('ready');
    });

    it('says when it is not for this person, and asks nothing more', () => {
      api.status = of({ available: false });
      assistant.start();
      expect(assistant.phase()).toBe('unavailable');
      expect(assistant.displayName()).toBe('Help');
      expect(api.calls.length).toBe(1);
    });

    it('brings back the open conversation, with its waiting card', fakeAsync(() => {
      localStorage.setItem(ASSISTANT_CONVERSATION_STORAGE_KEY, '7');
      const held = new Subject<AssistantConversation>();
      api.conversation = held;
      assistant.start();
      expect(assistant.canSend()).toBeFalse();
      held.next({
        conversation_id: 7, open: true, card: CARD, messages: [
          { id: 1, role: 'user', text: 'Hi', created_us: 1, feedback: null },
          { id: 2, role: 'assistant', text: 'Hello', created_us: 2, feedback: 'down' },
        ],
      });
      expect(said()).toEqual(['user: Hi', 'reply: Hello', 'card: waiting']);
      expect(reply().feedback).toBe('down');
      expect(assistant.anchorKey()).toBe(card().key);
      send('More');
      expect(api.named('sendMessage')[0][1]).toBe(7);
      flush();
    }));

    it('forgets a conversation that is over or gone', () => {
      for (const conversation of [
        of({ conversation_id: 7, open: false, card: null, messages: [] }), httpError(404),
      ]) {
        assistant.reset();
        localStorage.setItem(ASSISTANT_CONVERSATION_STORAGE_KEY, '7');
        api.conversation = conversation;
        assistant.start();
        expect(assistant.phase()).toBe('ready');
        expect(assistant.problem()).toBe('');
        expect(savedId()).toBeNull();
      }
    });

    it('goes on with a conversation it could not show', () => {
      localStorage.setItem(ASSISTANT_CONVERSATION_STORAGE_KEY, '9');
      api.conversation = httpError(500);
      assistant.start();
      expect(assistant.problem()).toContain("couldn't be loaded");
      send('Hi');
      expect(api.named('sendMessage')[0][1]).toBe(9);
    });

    describe('after a reload', () => {
      /** The page is loaded again: nothing is left but what the browser and the server kept. */
      const reload = (messages: AssistantConversation['messages'], waiting = false) => {
        TestBed.resetTestingModule();
        setUp();
        api.conversation = of({ conversation_id: 7, open: true, card: waiting ? CARD : null, messages });
        assistant.start();
      };
      const message = (id: number, role: 'user' | 'assistant', text: string) =>
        ({ id, role, text, created_us: id, feedback: null });
      const done = () => assistant.entries().map((entry) =>
        entry.kind === 'reply' ? `${entry.text} [${entry.steps.join(' · ')}]` : entry.kind);
      const replyWith = (changes: Partial<AssistantReply>) => {
        api.reply = of(fakeReply(changes));
        send('Hi');
      };

      it('still says what was done for each answer', () => {
        assistant.start();
        replyWith({ message_id: 2, text: 'Here.', steps: ['Looked up memberships', 'Opened a page'] });
        replyWith({ message_id: 4, text: 'Hello.' });
        replyWith({ message_id: 6, text: 'There.', steps: ['Opened a page'] });
        const before = done();
        const messages = [
          message(1, 'user', 'Hi'), message(2, 'assistant', 'Here.'), message(3, 'user', 'Hi'),
          message(4, 'assistant', 'Hello.'), message(5, 'user', 'Hi'), message(6, 'assistant', 'There.'),
        ];
        reload(messages);
        expect(done()).toEqual([
          'user', 'Here. [Looked up memberships · Opened a page]', 'user', 'Hello. []',
          'user', 'There. [Opened a page]',
        ]);
        expect(done()).toEqual(before);
        reload(messages);
        expect(done()).withContext('a second reload').toEqual(before);
      });

      it('says it where an answer was only a card', fakeAsync(() => {
        assistant.start();
        replyWith({ message_id: 2, text: '', steps: ['Looked up classes'], card: CARD });
        reload([message(1, 'user', 'Hi')], true);
        expect(done()).toEqual(['user', ' [Looked up classes]', 'card']);
        reload([message(1, 'user', 'Hi'), message(3, 'user', 'No'), message(4, 'assistant', 'Fine.')]);
        expect(done()).toEqual(['user', ' [Looked up classes]', 'user', 'Fine. []']);
        flush();
      }));

      it('says what was done in another tab too', () => {
        assistant.start();
        replyWith({ message_id: 2, steps: ['Opened a page'] });
        // The other tab was opened on the same conversation, and went on in it.
        localStorage.setItem(ASSISTANT_CONVERSATION_STORAGE_KEY,
          '{"id":7,"steps":{"2":["Opened a page"],"4":["Looked up classes"]}}');
        replyWith({ message_id: 6, steps: ['Pointed it out'] });
        reload([2, 4, 6].map((id) => message(id, 'assistant', 'Ok')));
        expect(done()).toEqual(['Ok [Opened a page]', 'Ok [Looked up classes]', 'Ok [Pointed it out]']);
      });

      it('says nothing of an earlier conversation', () => {
        assistant.start();
        replyWith({ message_id: 2, steps: ['Opened a page'] });
        replyWith({ conversation_id: 8, new_conversation: true, message_id: 4 });
        expect(savedId()).toBe('8');
        replyWith({ conversation_id: 8, message_id: 6, steps: ['Looked up classes'] });
        assistant.newConversation();
        expect(savedId()).toBeNull();
        replyWith({ conversation_id: 9, message_id: 8 });
        expect(savedId()).toBe('9');
      });
    });

    it('works without the catalog', () => {
      api.routes = httpError(500);
      assistant.start();
      expect(assistant.phase()).toBe('ready');
      expect(assistant.routeFor('/calendar')).toBeNull();
    });
  });

  describe('the notice', () => {
    const notice = { needed: true, version: 11, text: 'Read me' };

    it('stops messages until Got it, and is recorded with its version, once', () => {
      api.status = of(fakeStatus({ notice }));
      const held = new Subject<unknown>();
      api.acknowledged = held;
      assistant.start();
      expect(assistant.needsNotice()).toBeTrue();
      send('Hi');
      expect(api.named('sendMessage')).toEqual([]);
      assistant.acknowledgeNotice();
      assistant.acknowledgeNotice();
      expect(api.named('acknowledgeNotice')).toEqual([['acknowledgeNotice', 11]]);
      held.next({});
      expect(assistant.needsNotice()).toBeFalse();
      expect(assistant.canSend()).toBeTrue();
      assistant.acknowledgeNotice();
      expect(api.named('acknowledgeNotice').length).toBe(1);
    });

    it('shows the new one when it changed meanwhile', () => {
      api.status = of(fakeStatus({ notice }));
      assistant.start();
      api.acknowledged = httpError(409, 'assistant_notice_changed');
      api.status = of(fakeStatus({ notice: { needed: true, version: 21, text: 'Read this' } }));
      assistant.acknowledgeNotice();
      expect(assistant.status()?.notice?.text).toBe('Read this');
      expect(assistant.problem()).toContain('has changed');
      assistant.acknowledgeNotice();
      expect(api.named('acknowledgeNotice')[1]).toEqual(['acknowledgeNotice', 21]);
    });

    it('comes back when the server wants it before a message, which is kept', () => {
      assistant.start();
      api.reply = httpError(409, 'assistant_notice_required');
      api.status = of(fakeStatus({ notice }));
      send('Hi');
      expect(assistant.needsNotice()).toBeTrue();
      expect(assistant.draft()).toBe('Hi');
    });

    it('stays when Got it could not be recorded', () => {
      api.status = of(fakeStatus({ notice }));
      api.acknowledged = httpError(500);
      assistant.start();
      assistant.acknowledgeNotice();
      expect(assistant.needsNotice()).toBeTrue();
      expect(assistant.acknowledging()).toBeFalse();
      expect(assistant.problem()).toContain('went wrong');
    });
  });

  describe('sending', () => {
    beforeEach(() => assistant.start());

    it('starts a conversation, then goes on in it, with the page they are on', () => {
      send('Hi');
      send('Again');
      expect(api.calls.slice(2)).toEqual([
        ['startConversation'],
        ['sendMessage', 7, 'Hi', adapters.page],
        ['sendMessage', 7, 'Again', adapters.page],
      ]);
      expect(savedId()).toBe('7');
      expect(said()).toEqual(['user: Hi', 'reply: Hello.', 'user: Again', 'reply: Hello.']);
      expect(assistant.draft()).toBe('');
      expect(assistant.messagesLeft()).toBe(29);
    });

    it('sends one message at a time', () => {
      const held = new Subject<AssistantReply>();
      api.reply = held;
      send('Hi');
      expect(assistant.working()).toBeTrue();
      send('Again');
      expect(assistant.draft()).toBe('Again');
      assistant.newConversation();
      expect(said()).toEqual(['user: Hi']);
      held.next(fakeReply());
      expect(assistant.working()).toBeFalse();
      expect(api.named('sendMessage').length).toBe(1);
    });

    it('sends nothing blank or over 2,000 characters, counted as people do', () => {
      for (const text of ['', ' \n ', 'a'.repeat(2001)]) {
        send(text);
        expect(assistant.draft()).toBe(text);
      }
      expect(api.named('sendMessage')).toEqual([]);
      send('🧘'.repeat(2000));
      expect(api.named('sendMessage').length).toBe(1);
    });

    it('gives a message that was not taken back, above what was typed since', () => {
      const held = new Subject<AssistantReply>();
      api.reply = held;
      send('Hi');
      assistant.draft.set('and more');
      held.error({ status: 0 });
      expect(assistant.draft()).toBe('Hi\nand more');
      expect(assistant.entries()).toEqual([]);
      expect(assistant.canSend()).toBeTrue();
    });

    it('says why, in words for people', () => {
      const cases: [number, string, string, string][] = [
        [429, 'assistant_limit', "You've sent today's 30 messages.", "You've sent today's 30 messages."],
        [503, 'assistant_busy', 'Busy', 'Busy, try again in a moment.'],
        [500, '', 'pq: relation missing', 'Something went wrong. Try again in a moment.'],
        [401, '', 'Login required', 'You were signed out. Sign in to go on.'],
      ];
      for (const [status, code, detail, words] of cases) {
        api.reply = httpError(status, code, detail);
        send('Hi');
        expect(assistant.problem()).withContext(String(status)).toBe(words);
      }
      api.reply = of(fakeReply());
      send('Hi');
      expect(assistant.problem()).toBe('');
    });

    it('closes when it is switched off meanwhile', () => {
      api.reply = httpError(403, 'assistant_unavailable');
      send('Hi');
      expect(assistant.phase()).toBe('unavailable');
    });

    it('goes into a new conversation when the old one was deleted', () => {
      send('Hi');
      api.started = of({ conversation_id: 8 });
      const answers = [httpError(404), of(fakeReply({ conversation_id: 8 }))];
      spyOn(api, 'sendMessage').and.callFake(() => answers.shift()!);
      send('Again');
      expect(api.sendMessage).toHaveBeenCalledTimes(2);
      expect(said().slice(2)).toEqual(
        ['notice: Starting a new conversation.', 'user: Again', 'reply: Hello.']);
      expect(savedId()).toBe('8');
    });

    it('follows the server into a new conversation, and says so', () => {
      api.reply = of(fakeReply({ conversation_id: 12, new_conversation: true }));
      send('Hi');
      expect(said()).toEqual(['notice: Starting a new conversation.', 'user: Hi', 'reply: Hello.']);
      expect(savedId()).toBe('12');
    });

    it('says when the next message starts a new one', () => {
      api.reply = of(fakeReply({ conversation_over: true }));
      send('Hi');
      expect(said().at(-1)).toContain('Your next message starts a new conversation');
    });

    it('sends without the page when it cannot be read', () => {
      spyOn(adapters, 'collect').and.throwError('no page');
      send('Hi');
      expect(api.named('sendMessage')[0][3]).toEqual({});
    });
  });

  describe('page actions', () => {
    beforeEach(() => assistant.start());

    it('run after the reply is shown', fakeAsync(() => {
      let shown: string[] = [];
      adapters.instead.open = async () => { shown = said(); };
      api.reply = of(fakeReply({ actions: [OPEN], steps: ['Opened a page'] }));
      send('Open it');
      flush();
      expect(adapters.done).toEqual(['open /calendar']);
      expect(shown).toEqual(['user: Open it', 'reply: Hello.']);
      expect(reply().steps).toEqual(['Opened a page']);
    }));

    it('that failed are told with the next message, until one is taken', fakeAsync(() => {
      adapters.instead.open = () => Promise.reject(new AssistantActionError('No such page.'));
      api.reply = of(fakeReply({ actions: [OPEN] }));
      send('Open it');
      flush();
      const failures = [{ action: 'open_page calendar', reason: 'No such page.' }];
      api.reply = httpError(503, 'assistant_busy');
      send('And?');
      api.reply = of(fakeReply());
      assistant.sendDraft();
      send('Thanks');
      const pages = api.named('sendMessage').map((call) => call[3] as { failures?: unknown });
      expect(pages.map((page) => page.failures)).toEqual([undefined, failures, failures, undefined]);
    }));

    it("that failed for someone who signed out aren't told for the next person", fakeAsync(() => {
      adapters.instead.open = () => Promise.reject(new Error());
      api.reply = of(fakeReply({ actions: [OPEN] }));
      send('Open it');
      assistant.reset();
      flush();
      api.reply = of(fakeReply());
      assistant.start();
      send('Hi');
      expect(api.named('sendMessage')[1][3]).toEqual(adapters.page);
    }));

    it("that failed in an earlier conversation aren't told in a new one", fakeAsync(() => {
      adapters.instead.open = () => Promise.reject(new AssistantActionError('No such page.'));
      api.reply = of(fakeReply({ actions: [OPEN] }));
      send('Open it');
      flush();
      assistant.newConversation();
      // And one that only fails once the new conversation has begun.
      let fail = () => undefined as void;
      adapters.instead.open = () => new Promise<void>((_, reject) => { fail = () => reject(new Error()); });
      send('Open it');
      tick();
      assistant.newConversation();
      api.started = of({ conversation_id: 8 });
      api.reply = of(fakeReply({ conversation_id: 8 }));
      send('Hi');
      fail();
      flush();
      send('Again');
      expect(api.named('sendMessage').map((call) => call[3])).toEqual(Array(4).fill(adapters.page));
    }));

    it('still to run at sign-out are dropped', fakeAsync(() => {
      let opened = () => undefined as void;
      adapters.instead.open = () => new Promise<void>((resolve) => { opened = resolve; });
      api.reply = of(fakeReply({ actions: [OPEN, { ...OPEN, path: '/desk' }] }));
      send('Open both');
      tick();
      expect(adapters.done).toEqual([`open ${OPEN.path}`]);
      assistant.reset();
      opened();
      flush();
      expect(adapters.done).toEqual([`open ${OPEN.path}`]);
    }));

    it('offers choices until something is said, and sends the one pressed', () => {
      api.reply = of(fakeReply({ actions: [{ type: 'show_choices', choices: ['2 PM', '3 PM'] }] }));
      send('When?');
      expect(assistant.choices()).toEqual(['2 PM', '3 PM']);
      assistant.choose('4 PM');
      expect(api.named('sendMessage').length).toBe(1);
      assistant.draft.set('typing');
      api.reply = httpError(503, 'assistant_busy');
      assistant.choose('2 PM');
      expect(api.named('sendMessage')[1][2]).toBe('2 PM');
      // Not taken: the choices are back, and what was being typed is untouched.
      expect(assistant.choices()).toEqual(['2 PM', '3 PM']);
      expect(assistant.draft()).toBe('typing');
      api.reply = of(fakeReply());
      assistant.choose('3 PM');
      expect(assistant.choices()).toEqual([]);
    });

    it('opens a link of the catalog, and says when it could not', fakeAsync(() => {
      assistant.openLink('/manage');
      flush();
      expect(adapters.done).toEqual([]);
      assistant.openLink('/calendar');
      flush();
      expect(adapters.done).toEqual(['open /calendar']);
      expect(assistant.problem()).toBe('');
      adapters.instead.open = () => Promise.reject(new Error());
      assistant.openLink('/calendar');
      flush();
      expect(assistant.problem()).toContain("couldn't be opened");
    }));
  });

  describe('cards', () => {
    beforeEach(() => {
      assistant.start();
      api.reply = of(fakeReply({ text: '', card: CARD }));
    });

    it('confirm once, however often it is pressed', fakeAsync(() => {
      send('Change it');
      const held = new Subject<AssistantReply>();
      api.answered = held;
      assistant.confirm(5);
      assistant.confirm(5);
      assistant.cancel(5);
      expect(said()).toEqual(['user: Change it', 'card: working']);
      held.next(fakeReply({ text: 'Changed.', answered_card: { status: 'done', message: '' } }));
      assistant.confirm(5);
      expect(api.calls.filter((call) => /Action$/.test(call[0])))
        .toEqual([['confirmAction', 5, adapters.page]]);
      expect(said()).toEqual(['user: Change it', 'card: done', 'reply: Changed.']);
      flush();
    }));

    it('cancel', fakeAsync(() => {
      send('Change it');
      api.answered = of(fakeReply({ answered_card: { status: 'cancelled', message: '' } }));
      assistant.cancel(5);
      expect(api.named('cancelAction').length).toBe(1);
      expect(card().state).toBe('cancelled');
      flush();
    }));

    it("show the site's refusal", fakeAsync(() => {
      send('Change it');
      api.answered = of(fakeReply({ answered_card: { status: 'failed', message: 'The class is full.' } }));
      assistant.confirm(5);
      expect(card().state).toBe('failed');
      expect(card().message).toBe('The class is full.');
      flush();
    }));

    it('are cancelled by typing instead, once the message is taken', fakeAsync(() => {
      send('Change it');
      api.reply = httpError(503, 'assistant_busy');
      send('No');
      expect(card().state).toBe('waiting');
      api.reply = of(fakeReply());
      assistant.sendDraft();
      expect(card().state).toBe('cancelled');
      flush();
    }));

    it('expire after ten minutes', fakeAsync(() => {
      send('Change it');
      tick(ASSISTANT_CARD_LIFE_MS - 1);
      expect(card().state).toBe('waiting');
      tick(1);
      expect(card().state).toBe('expired');
      assistant.confirm(5);
      expect(api.named('confirmAction')).toEqual([]);
    }));

    it('are left to the server when their time runs out while they are answered', fakeAsync(() => {
      send('Change it');
      const held = new Subject<AssistantReply>();
      api.answered = held;
      assistant.confirm(5);
      tick(ASSISTANT_CARD_LIFE_MS);
      expect(card().state).toBe('working');
      held.error({ status: 503, error: { code: 'assistant_busy' } });
      tick(0);
      expect(card().state).toBe('expired');
    }));

    it('say what the server says of one that cannot be answered', fakeAsync(() => {
      const cases: [number, string, string, string][] = [
        [409, 'assistant_card_expired', 'This has expired. Ask again.', 'expired'],
        [409, 'assistant_card_answered', 'This was already answered.', 'closed'],
        [404, '', 'There is no such card.', 'closed'],
        [503, 'assistant_busy', '', 'waiting'],
        [429, 'assistant_limit', 'Resting.', 'waiting'],
      ];
      for (const [status, code, detail, state] of cases) {
        assistant.newConversation();
        send('Change it');
        api.answered = httpError(status, code, detail);
        assistant.confirm(5);
        expect(card().state).withContext(code || String(status)).toBe(state as never);
        expect(assistant.canSend()).toBeTrue();
      }
      flush();
    }));

    it('ask the server what became of one when the answer is lost', fakeAsync(() => {
      const after = (pending: typeof CARD | null) => {
        assistant.newConversation();
        send('Change it');
        api.answered = httpError(0);
        api.conversation = of({ conversation_id: 7, open: true, messages: [], card: pending });
        assistant.confirm(5);
        return card();
      };
      expect(after(CARD).state).toBe('waiting');
      expect(assistant.problem()).toContain('Try again');
      const gone = after(null);
      expect(gone.state).toBe('closed');
      expect(gone.message).toContain('check whether this was done');
      flush();
    }));
  });

  describe('feedback', () => {
    beforeEach(() => {
      assistant.start();
      send('Hi');
    });

    it('is sent, with a note after a thumbs down, and can be taken back', () => {
      assistant.rate(100, 'down');
      expect(reply().noteSent).toBeFalse();
      assistant.rate(100, 'down', ' wrong price ');
      expect(reply().noteSent).toBeTrue();
      assistant.rate(100, null);
      expect(reply().feedback).toBeNull();
      expect(api.named('sendFeedback')).toEqual([
        ['sendFeedback', 100, 'down', ''], ['sendFeedback', 100, 'down', 'wrong price'],
        ['sendFeedback', 100, null, ''],
      ]);
    });

    it('goes back to what it was when it fails, one at a time', () => {
      const held = new Subject<unknown>();
      api.rated = held;
      assistant.rate(100, 'up');
      assistant.rate(100, 'down');
      expect(api.named('sendFeedback').length).toBe(1);
      expect(reply().feedback).toBe('up');
      held.error({ status: 500 });
      expect(reply().feedback).toBeNull();
      expect(reply().savingFeedback).toBeFalse();
      expect(assistant.problem()).toContain('went wrong');
    });
  });

  describe('a limit', () => {
    const RESTING = { limit: 'budget', message: 'The helpdesk is resting. More on the 1st.' };
    const startWith = (status: Partial<AssistantStatus>) => {
      api.status = of(fakeStatus(status));
      assistant.start();
    };

    it('goes when the server says it has been raised', () => {
      startWith({ limit: RESTING, messages_left: 0 });
      expect(assistant.limited()).toBeTrue();
      api.status = of(fakeStatus({ messages_left: 12 }));
      assistant.checkLimit();
      expect(assistant.status()?.limit).toBeNull();
      expect(assistant.messagesLeft()).toBe(12);
      expect(assistant.limited()).toBeFalse();
      expect(api.named('getStatus').length).toBe(2);
    });

    it('stays while the server says it holds', () => {
      startWith({ limit: RESTING });
      assistant.checkLimit();
      expect(assistant.status()?.limit).toEqual(RESTING);
      expect(assistant.limited()).toBeTrue();
    });

    it('is not asked about when none is known of', () => {
      startWith({ messages_left: 1 });
      expect(assistant.limited()).toBeFalse();
      assistant.checkLimit();
      expect(api.named('getStatus').length).toBe(1);
    });

    it('is asked about when no messages are left', () => {
      startWith({ messages_left: 0 });
      expect(assistant.limited()).toBeTrue();
      api.status = of(fakeStatus({ messages_left: 30 }));
      assistant.checkLimit();
      expect(assistant.messagesLeft()).toBe(30);
    });

    it('that turned a message away goes with what was said of it', () => {
      assistant.start();
      api.reply = httpError(429, 'assistant_limit', 'The helpdesk is resting. More on the 1st.');
      send('Hi');
      expect(assistant.problem()).toBe('The helpdesk is resting. More on the 1st.');
      expect(assistant.limited()).toBeTrue();
      api.status = of(fakeStatus({ limit: RESTING }));
      assistant.checkLimit();
      expect(assistant.problem()).toBe('The helpdesk is resting. More on the 1st.');
      api.status = of(fakeStatus());
      assistant.checkLimit();
      expect(assistant.problem()).toBe('');
      expect(assistant.limited()).toBeFalse();
      expect(assistant.draft()).toBe('Hi');
    });

    it('leaves another problem alone', () => {
      startWith({ limit: RESTING });
      api.reply = httpError(503, 'assistant_busy');
      send('Hi');
      api.status = of(fakeStatus());
      assistant.checkLimit();
      expect(assistant.problem()).toBe('Busy, try again in a moment.');
      expect(assistant.limited()).toBeFalse();
    });

    it('is asked about once at a time, and again after an answer that failed', () => {
      startWith({ limit: RESTING });
      const held = new Subject<AssistantStatus>();
      api.status = held;
      assistant.checkLimit();
      assistant.checkLimit();
      expect(api.named('getStatus').length).toBe(2);
      held.error({ status: 500 });
      expect(assistant.status()?.limit).toEqual(RESTING);
      expect(assistant.problem()).toBe('');
      api.status = of(fakeStatus());
      assistant.checkLimit();
      expect(assistant.limited()).toBeFalse();
    });

    it('is not asked about while a message is on its way, nor before it is ready', () => {
      assistant.checkLimit();
      expect(api.calls).toEqual([]);
      startWith({ limit: RESTING });
      api.reply = new Subject<AssistantReply>();
      send('Hi');
      assistant.checkLimit();
      expect(api.named('getStatus').length).toBe(1);
    });

    it('keeps what a reply said when the answer about it comes later', () => {
      startWith({ limit: RESTING });
      const held = new Subject<AssistantStatus>();
      api.status = held;
      assistant.checkLimit();
      api.reply = of(fakeReply({ messages_left: 3 }));
      send('Hi');
      held.next(fakeStatus({ limit: RESTING, messages_left: 0 }));
      expect(assistant.status()?.limit).toBeNull();
      expect(assistant.messagesLeft()).toBe(3);
    });

    it('keeps what the answer to a card said when the answer about it comes later', fakeAsync(() => {
      for (const confirm of [true, false]) {
        assistant.reset();
        startWith({});
        api.reply = of(fakeReply({ card: CARD, messages_left: 0 }));
        send('Change it');
        expect(assistant.limited()).toBeTrue();
        const held = new Subject<AssistantStatus>();
        api.status = held;
        assistant.checkLimit();
        api.answered = of(fakeReply({ text: 'Done.', messages_left: 4 }));
        if (confirm) assistant.confirm(5);
        else assistant.cancel(5);
        held.next(fakeStatus({ limit: RESTING, messages_left: 0 }));
        expect(assistant.status()?.limit).withContext(String(confirm)).toBeNull();
        expect(assistant.messagesLeft()).withContext(String(confirm)).toBe(4);
      }
      flush();
    }));

    it('leaves the notice acknowledged when the answer about it was read before Got it', () => {
      const notice = { needed: true, version: 11, text: 'Read me' };
      startWith({ notice, limit: RESTING });
      const held = new Subject<AssistantStatus>();
      api.status = held;
      assistant.checkLimit();
      assistant.acknowledgeNotice();
      expect(assistant.needsNotice()).toBeFalse();
      held.next(fakeStatus({ notice, messages_left: 12 }));
      expect(assistant.needsNotice()).toBeFalse();
      expect(assistant.canSend()).toBeTrue();
      // What was asked about is still taken.
      expect(assistant.status()?.limit).toBeNull();
      expect(assistant.messagesLeft()).toBe(12);
    });

    it('closes the helpdesk when it has been switched off meanwhile', () => {
      startWith({ limit: RESTING });
      api.status = of({ available: false });
      assistant.checkLimit();
      expect(assistant.phase()).toBe('unavailable');
    });

    it('can be asked about again after sign-out cut an answer off', () => {
      startWith({ limit: RESTING });
      api.status = new Subject<AssistantStatus>();
      assistant.checkLimit();
      assistant.reset();
      startWith({ limit: RESTING });
      api.status = of(fakeStatus());
      assistant.checkLimit();
      expect(assistant.limited()).toBeFalse();
    });
  });

  it('starts a new conversation with the next message', () => {
    assistant.start();
    send('Hi');
    assistant.newConversation();
    expect(assistant.entries()).toEqual([]);
    expect(savedId()).toBeNull();
    send('Hello');
    expect(api.named('startConversation').length).toBe(2);
  });

  it('forgets everything at sign-out, and an answer on its way', fakeAsync(() => {
    assistant.start();
    api.reply = of(fakeReply({ steps: ['Opened a page'] }));
    send('Hello');
    const held = new Subject<AssistantReply>();
    api.reply = held;
    send('Hi');
    assistant.draft.set('typing');
    assistant.reset();
    held.next(fakeReply({ actions: [OPEN] }));
    flush();
    expect(assistant.phase()).toBe('idle');
    expect(assistant.status()).toBeNull();
    expect(assistant.entries()).toEqual([]);
    expect(assistant.draft()).toBe('');
    expect(assistant.working()).toBeFalse();
    expect(adapters.done).toEqual([]);
    expect(savedId()).toBeNull();
    discardPeriodicTasks();
  }));

  it('ignores a status that comes after sign-out', () => {
    const held = new Subject<AssistantStatus>();
    api.status = held;
    assistant.start();
    assistant.reset();
    held.next(fakeStatus());
    expect(assistant.phase()).toBe('idle');
  });
});
