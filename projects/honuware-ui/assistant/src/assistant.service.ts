import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Observable, Subscription, map, of, switchMap } from 'rxjs';

import { AssistantActionRunner } from './assistant-action-runner';
import { findCatalogRoute } from './assistant-catalog';
import { ASSISTANT_API, ASSISTANT_PAGE_CONTEXT } from './assistant-tokens';
import {
  AssistantActionFailure,
  AssistantCard,
  AssistantCatalog,
  AssistantCatalogRoute,
  AssistantConversation,
  AssistantFeedback,
  AssistantPageContext,
  AssistantPendingCard,
  AssistantReply,
  AssistantStatus,
  isShowChoicesAction,
  readCard,
} from './assistant.types';
import { AssistantDockService } from './dock/assistant-dock.service';
import { readSavedConversation, saveConversation } from './saved-conversation';

/** The longest message the server takes, in characters. */
export const ASSISTANT_LONGEST_MESSAGE = 2000;
/** The longest answer to "What went wrong?" it takes. */
export const ASSISTANT_LONGEST_NOTE = 1000;
/** How long a card waits for an answer. The server has the last word on it. */
export const ASSISTANT_CARD_LIFE_MS = 10 * 60 * 1000;

const MOST_FAILURES = 10;

const TRY_AGAIN = 'Something went wrong. Try again in a moment.';
const NOT_AVAILABLE = "The helpdesk isn't available to you.";
const NEW_CONVERSATION = 'Starting a new conversation.';

export interface AssistantUserEntry {
  kind: 'user';
  key: number;
  text: string;
}

export interface AssistantReplyEntry {
  kind: 'reply';
  key: number;
  messageId: number;
  text: string;
  steps: string[];
  choices: string[];
  feedback: AssistantFeedback | null;
  savingFeedback: boolean;
  /** What they wrote about a thumbs down has been sent. */
  noteSent: boolean;
}

/**
 * `closed`: it can't be answered any more, for the reason in `message`, and
 * what came of it may not be known.
 */
export type AssistantCardState =
  'waiting' | 'working' | 'done' | 'failed' | 'cancelled' | 'expired' | 'closed';

export interface AssistantCardEntry {
  kind: 'card';
  key: number;
  actionId: number;
  card: AssistantCard;
  state: AssistantCardState;
  message: string;
  expiresAtMs: number;
}

export interface AssistantNoticeEntry {
  kind: 'notice';
  key: number;
  text: string;
}

export type AssistantEntry =
  AssistantUserEntry | AssistantReplyEntry | AssistantCardEntry | AssistantNoticeEntry;

export type AssistantPhase = 'idle' | 'loading' | 'failed' | 'unavailable' | 'ready';

/**
 * The conversation: what has been said, the cards, and what the panel may do
 * next. It lives as long as the injector it's in, so moving between pages
 * leaves it alone, and `start` brings back the open one after a reload.
 */
@Injectable({ providedIn: 'root' })
export class AssistantService {
  private readonly api = inject(ASSISTANT_API);
  private readonly runner = inject(AssistantActionRunner);
  private readonly dock = inject(AssistantDockService);
  private readonly pageContext = inject(ASSISTANT_PAGE_CONTEXT, { optional: true });

  private readonly phaseNow = signal<AssistantPhase>('idle');
  private readonly statusNow = signal<AssistantStatus | null>(null);
  private readonly catalogNow = signal<AssistantCatalog | null>(null);
  private readonly entriesNow = signal<AssistantEntry[]>([]);
  private readonly workingNow = signal(false);
  private readonly acknowledgingNow = signal(false);
  private readonly problemNow = signal('');
  private readonly messagesLeftNow = signal<number | null>(null);
  private readonly anchorNow = signal<number | null>(null);
  /** What `problem` says when it's a limit the server turned a message away for. */
  private readonly limitProblemNow = signal('');

  readonly phase = this.phaseNow.asReadonly();
  readonly status = this.statusNow.asReadonly();
  readonly entries = this.entriesNow.asReadonly();
  /** A turn is on its way: the message or the card's answer has been sent. */
  readonly working = this.workingNow.asReadonly();
  readonly acknowledging = this.acknowledgingNow.asReadonly();
  /** What went wrong with the last thing they did, until they do the next. */
  readonly problem = this.problemNow.asReadonly();
  /** `problem` is a limit the server turned a message away for, in its words. */
  readonly toldOfLimit = computed(() => {
    const told = this.limitProblemNow();
    return told !== '' && this.problemNow() === told;
  });
  /** How many messages they can still send, or null when it isn't known. */
  readonly messagesLeft = this.messagesLeftNow.asReadonly();
  /** The entry to keep in view: the question, with its answer under it. */
  readonly anchorKey = this.anchorNow.asReadonly();
  /** What is typed and not sent yet. It outlives the panel being closed. */
  readonly draft = signal('');

  readonly displayName = computed(() => this.statusNow()?.display_name || 'Help');
  readonly needsNotice = computed(() => this.statusNow()?.notice?.needed ?? false);
  readonly canSend = computed(
    () => this.phaseNow() === 'ready' && !this.needsNotice() && !this.workingNow());
  /**
   * A limit stands in the way, as far as is known here. Someone may have raised
   * it since, and only the server knows: see {@link checkLimit}.
   */
  readonly limited = computed(() =>
    !!this.statusNow()?.limit || (this.messagesLeftNow() ?? 1) <= 0 || this.toldOfLimit());
  /** The last reply's choices, until something is said. */
  readonly choices = computed(() => {
    const entries = this.entriesNow();
    for (let index = entries.length - 1; index >= 0; index--) {
      const entry = entries[index];
      if (entry.kind === 'reply') return entry.choices;
      if (entry.kind === 'user') break;
    }
    return [];
  });

  private conversationId: number | null = null;
  /** What was done in it, by the message it was answered with: the server doesn't keep that. */
  private stepsDone: ReadonlyMap<number, readonly string[]> = new Map();
  private failures: AssistantActionFailure[] = [];
  private requests = new Subscription();
  private readonly cardTimers = new Map<number, ReturnType<typeof setTimeout>>();
  private lastKey = 0;
  private checkingLimit = false;
  private turnsSent = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /** Asks the server who may use it, and brings back the open conversation. Once. */
  start(): void {
    if (this.phaseNow() !== 'idle' && this.phaseNow() !== 'failed') return;
    this.phaseNow.set('loading');
    this.problemNow.set('');
    this.listen(this.api.getStatus(), (status) => {
      this.takeStatus(status);
      if (!status.available) return;
      this.loadCatalog();
      const saved = readSavedConversation();
      if (saved) this.loadConversation(saved.id);
      else this.phaseNow.set('ready');
    }, () => this.phaseNow.set('failed'));
  }

  /**
   * At sign-out: forgets everything, here and in the browser, and closes the
   * panel. It asks the server again when the next person opens it, not now, as
   * the sign-out may still be on its way.
   */
  reset(): void {
    this.stop();
    this.dock.close();
    this.phaseNow.set('idle');
    this.statusNow.set(null);
    this.catalogNow.set(null);
    this.workingNow.set(false);
    this.acknowledgingNow.set(false);
    this.messagesLeftNow.set(null);
    this.limitProblemNow.set('');
    this.draft.set('');
    this.forgetConversation();
  }

  /** The person pressed Got it. */
  acknowledgeNotice(): void {
    const notice = this.statusNow()?.notice;
    if (!notice?.needed || this.acknowledgingNow()) return;
    this.acknowledgingNow.set(true);
    this.problemNow.set('');
    this.listen(this.api.acknowledgeNotice(notice.version), () => {
      this.acknowledgingNow.set(false);
      this.statusNow.update((status) => status && { ...status, notice: { ...notice, needed: false } });
    }, (error) => {
      this.acknowledgingNow.set(false);
      if (codeOf(error) === 'assistant_notice_changed') {
        this.readStatusAgain('The notice has changed. Please read the new one.');
      } else {
        this.takeProblem(error);
      }
    });
  }

  /** What was typed. */
  sendDraft(): void {
    const text = this.draft();
    if (!this.mayBeSent(text)) return;
    this.draft.set('');
    this.send(text, () => this.draft.update((typed) => typed ? `${text}\n${typed}` : text));
  }

  /** One of the last reply's choices, as if it had been typed. */
  choose(choice: string): void {
    if (this.choices().includes(choice) && this.mayBeSent(choice)) this.send(choice);
  }

  /** Runs what the card says. Once, however often Confirm is pressed. */
  confirm(actionId: number): void {
    this.answerCard(actionId, true);
  }

  cancel(actionId: number): void {
    this.answerCard(actionId, false);
  }

  /** null takes their thumb back. */
  rate(messageId: number, feedback: AssistantFeedback | null, note = ''): void {
    const entry = this.entriesNow().find(
      (one): one is AssistantReplyEntry => one.kind === 'reply' && one.messageId === messageId);
    if (!entry || entry.savingFeedback) return;
    this.problemNow.set('');
    this.patchReply(messageId, { feedback, savingFeedback: true, noteSent: false });
    this.listen(this.api.sendFeedback(messageId, feedback, note.trim()), () => {
      this.patchReply(messageId, { savingFeedback: false, noteSent: note.trim() !== '' });
    }, (error) => {
      this.patchReply(messageId, { feedback: entry.feedback, savingFeedback: false });
      this.takeProblem(error);
    });
  }

  /**
   * Asks the server whether the limit still holds, so that what the panel says
   * of it goes once it has been raised or its time is up, and not only with the
   * next message. It asks nothing while no limit is known of.
   */
  checkLimit(): void {
    if (this.phaseNow() !== 'ready' || !this.limited() || this.workingNow() || this.checkingLimit) {
      return;
    }
    this.checkingLimit = true;
    const told = this.limitProblemNow();
    const turns = this.turnsSent;
    this.listen(this.api.getStatus(), (status) => {
      this.checkingLimit = false;
      // A turn sent meanwhile knows more than this answer does.
      if (turns !== this.turnsSent) return;
      // Only the limit was asked about. The notice is as it's known here: this answer may
      // have been read before Got it reached the server.
      const notice = this.statusNow()?.notice;
      this.takeStatus(status.available && notice ? { ...status, notice } : status);
      if (status.available && !status.limit && told !== '' && this.problemNow() === told) {
        this.problemNow.set('');
      }
    }, () => {
      // It says what it said. The next check asks again.
      this.checkingLimit = false;
    });
  }

  newConversation(): void {
    if (this.workingNow() || this.phaseNow() !== 'ready') return;
    this.forgetConversation();
  }

  /** The page a link in a reply goes to, or null when it's to be shown as text. */
  routeFor(path: string): AssistantCatalogRoute | null {
    return findCatalogRoute(this.catalogNow(), path);
  }

  /** Opens a link the way the assistant opens a page: a sheet gets out of the way first. */
  openLink(path: string): void {
    const route = this.routeFor(path);
    if (!route) return;
    this.problemNow.set('');
    void this.runner.run([{ type: 'open_page', route: route.name, path, state: {} }])
      .then((failures) => {
        if (failures.length) this.problemNow.set("That page couldn't be opened.");
      });
  }

  // ---- Sending ----

  private mayBeSent(text: string): boolean {
    return this.canSend() && text.trim() !== '' && [...text].length <= ASSISTANT_LONGEST_MESSAGE;
  }

  private send(text: string, giveBack: () => void = () => undefined): void {
    this.problemNow.set('');
    this.workingNow.set(true);
    this.turnsSent++;
    const asked: AssistantUserEntry = { kind: 'user', key: this.nextKey(), text };
    this.add(asked);
    this.anchorNow.set(asked.key);
    const failed = (error: unknown) => {
      this.workingNow.set(false);
      this.entriesNow.update((entries) => entries.filter((entry) => entry !== asked));
      giveBack();
      if (codeOf(error) === 'assistant_notice_required') this.readStatusAgain();
      else this.takeProblem(error);
    };
    const sent = this.failures;
    const post = () => this.conversation().pipe(
      switchMap((id) => this.api.sendMessage(id, text, this.collectPage(sent))));
    const took = (reply: AssistantReply) => this.takeReply(reply, asked, sent);
    this.listen(post(), took, (error) => {
      if (statusOf(error) !== 404 || this.conversationId === null) {
        failed(error);
        return;
      }
      // Deleted when its days were up. The message goes into a new one.
      this.rememberConversation(null);
      this.addNotice(NEW_CONVERSATION, asked);
      this.listen(post(), took, failed);
    });
  }

  private conversation(): Observable<number> {
    if (this.conversationId !== null) return of(this.conversationId);
    return this.api.startConversation().pipe(map(({ conversation_id }) => {
      this.rememberConversation(conversation_id);
      return conversation_id;
    }));
  }

  private answerCard(actionId: number, confirm: boolean): void {
    const card = this.findCard(actionId);
    if (card?.state !== 'waiting' || !this.canSend()) return;
    this.problemNow.set('');
    this.workingNow.set(true);
    this.turnsSent++;
    this.patchCard(actionId, { state: 'working' });
    this.anchorNow.set(card.key);
    const sent = this.failures;
    const page = this.collectPage(sent);
    this.listen(
      confirm ? this.api.confirmAction(actionId, page) : this.api.cancelAction(actionId, page),
      (reply) => {
        this.closeCard(actionId, reply.answered_card?.status ?? (confirm ? 'done' : 'cancelled'),
          reply.answered_card?.message);
        this.takeReply(reply, null, sent);
      },
      (error) => this.cardFailed(actionId, error));
  }

  private cardFailed(actionId: number, error: unknown): void {
    const code = codeOf(error);
    const status = statusOf(error);
    if (code === 'assistant_card_expired') {
      this.workingNow.set(false);
      this.closeCard(actionId, 'expired');
    } else if (code === 'assistant_card_answered' || status === 404) {
      this.workingNow.set(false);
      this.closeCard(actionId, 'closed', detailOf(error) || "This can't be answered any more.");
    } else if ((status >= 400 && status < 500) || code === 'assistant_busy') {
      this.workingNow.set(false);
      this.waitAgain(actionId);
      this.takeProblem(error);
    } else {
      this.findOutAbout(actionId);
    }
  }

  /** The answer got lost, so whether the card ran isn't known. The server says if it still waits. */
  private findOutAbout(actionId: number): void {
    const done = (waiting: boolean) => {
      this.workingNow.set(false);
      if (waiting) {
        this.waitAgain(actionId);
        this.problemNow.set(TRY_AGAIN);
      } else {
        this.closeCard(actionId, 'closed',
          "The answer didn't come back, so check whether this was done before you ask again.");
      }
    };
    if (this.conversationId === null) {
      done(true);
      return;
    }
    this.listen(this.api.getConversation(this.conversationId),
      (conversation) => done(conversation.card?.action_id === actionId),
      // Pressing again is safe: the server runs a card once.
      () => done(true));
  }

  // ---- Taking answers ----

  private takeReply(
    reply: AssistantReply, asked: AssistantUserEntry | null, sent: AssistantActionFailure[],
  ): void {
    this.workingNow.set(false);
    this.failures = this.failures.filter((failure) => !sent.includes(failure));
    if (reply.new_conversation && asked) this.addNotice(NEW_CONVERSATION, asked);
    this.rememberConversation(reply.conversation_id);
    if (reply.steps.length) this.rememberSteps(reply.message_id, reply.steps);
    if (asked) {
      // Typing instead of answering a card cancels it.
      for (const entry of this.entriesNow()) {
        if (entry.kind === 'card' && entry.state === 'waiting') {
          this.closeCard(entry.actionId, 'cancelled');
        }
      }
    }
    const choices = reply.actions.filter(isShowChoicesAction).flatMap((action) => action.choices);
    if (reply.text || reply.steps.length || choices.length) {
      this.add(this.replyEntry(reply.message_id, reply.text, reply.steps, choices));
    }
    if (reply.card) this.addCard(reply.card);
    if (reply.conversation_over) this.addNotice('Your next message starts a new conversation.');
    this.messagesLeftNow.set(reply.messages_left ?? this.messagesLeftNow());
    this.statusNow.update((status) => status && { ...status, limit: null });
    void this.runner.run(reply.actions).then((failures) => {
      // They may have started a new conversation meanwhile, or someone else may have signed in.
      if (this.conversationId === reply.conversation_id) {
        this.failures = [...this.failures, ...failures].slice(-MOST_FAILURES);
      }
    });
  }

  private takeStatus(status: AssistantStatus): void {
    this.statusNow.set(status);
    this.messagesLeftNow.set(status.messages_left ?? null);
    if (!status.available) this.phaseNow.set('unavailable');
  }

  private readStatusAgain(problem = ''): void {
    this.listen(this.api.getStatus(), (status) => {
      this.takeStatus(status);
      this.problemNow.set(problem);
    }, (error) => this.takeProblem(error));
  }

  private loadCatalog(): void {
    // Without it, links are plain text. Nothing else needs it.
    this.listen(this.api.getRoutes(), (catalog) => this.catalogNow.set(catalog), () => undefined);
  }

  private loadConversation(id: number): void {
    this.listen(this.api.getConversation(id), (conversation) => {
      if (conversation.open) this.showConversation(conversation);
      else this.rememberConversation(null);
      this.phaseNow.set('ready');
    }, (error) => {
      // Gone, or another person's who used this browser.
      if (statusOf(error) === 404) this.rememberConversation(null);
      else this.problemNow.set("Your earlier messages couldn't be loaded.");
      if (statusOf(error) !== 404) this.conversationId = id;
      this.phaseNow.set('ready');
    });
  }

  private showConversation(conversation: AssistantConversation): void {
    this.rememberConversation(conversation.conversation_id);
    const entries = conversation.messages.map((message) => ({
      id: message.id,
      entry: message.role === 'user'
        ? { kind: 'user', key: this.nextKey(), text: message.text } as const
        : {
          ...this.replyEntry(message.id, message.text, this.stepsDone.get(message.id)),
          feedback: message.feedback,
        },
    }));
    // An answer without words, only a card, isn't among the messages. What was done for it still is.
    const shown = new Set(entries.map(({ id }) => id));
    for (const [id, steps] of this.stepsDone) {
      if (!shown.has(id)) entries.push({ id, entry: this.replyEntry(id, '', steps) });
    }
    this.entriesNow.set(entries.sort((one, other) => one.id - other.id).map(({ entry }) => entry));
    if (conversation.card) this.addCard(conversation.card);
    this.anchorNow.set(this.entriesNow().at(-1)?.key ?? null);
  }

  private takeProblem(error: unknown): void {
    const status = statusOf(error);
    if (codeOf(error) === 'assistant_unavailable') {
      this.statusNow.set({ available: false });
      this.phaseNow.set('unavailable');
      this.problemNow.set(NOT_AVAILABLE);
    } else if (status === 401) {
      this.problemNow.set('You were signed out. Sign in to go on.');
    } else if (codeOf(error) === 'assistant_busy') {
      this.problemNow.set('Busy, try again in a moment.');
    } else {
      // The server's own words when it turned something away; its faults have none for people.
      this.problemNow.set((status >= 400 && status < 500 && detailOf(error)) || TRY_AGAIN);
      if (codeOf(error) === 'assistant_limit') this.limitProblemNow.set(this.problemNow());
    }
  }

  // ---- The page ----

  private collectPage(failures: AssistantActionFailure[]): AssistantPageContext {
    let page: AssistantPageContext = {};
    try {
      page = this.pageContext?.collect() ?? {};
    } catch {
      // The message matters more than where it was sent from.
    }
    return failures.length ? { ...page, failures } : page;
  }

  // ---- Entries ----

  private replyEntry(
    messageId: number, text: string, steps: readonly string[] = [], choices: string[] = [],
  ): AssistantReplyEntry {
    return {
      kind: 'reply', key: this.nextKey(), messageId, text, steps: [...steps], choices,
      feedback: null, savingFeedback: false, noteSent: false,
    };
  }

  private add(entry: AssistantEntry): void {
    this.entriesNow.update((entries) => [...entries, entry]);
  }

  /** At the end, or just before the message it's about. */
  private addNotice(text: string, before?: AssistantEntry): void {
    const notice: AssistantNoticeEntry = { kind: 'notice', key: this.nextKey(), text };
    this.entriesNow.update((entries) => {
      const at = before ? entries.indexOf(before) : -1;
      return at < 0 ? [...entries, notice] : [...entries.slice(0, at), notice, ...entries.slice(at)];
    });
  }

  private addCard(pending: AssistantPendingCard): void {
    // Counted from now rather than from `expires_us`: this computer's clock may be wrong.
    this.add({
      kind: 'card', key: this.nextKey(), actionId: pending.action_id, card: readCard(pending.card),
      state: 'waiting', message: '', expiresAtMs: Date.now() + ASSISTANT_CARD_LIFE_MS,
    });
    this.waitAgain(pending.action_id);
  }

  private findCard(actionId: number): AssistantCardEntry | undefined {
    return this.entriesNow().find(
      (entry): entry is AssistantCardEntry => entry.kind === 'card' && entry.actionId === actionId);
  }

  private waitAgain(actionId: number): void {
    const card = this.findCard(actionId);
    if (!card) return;
    this.patchCard(actionId, { state: 'waiting' });
    clearTimeout(this.cardTimers.get(actionId));
    this.cardTimers.set(actionId, setTimeout(() => {
      // While it's being answered, the server says whether it was in time.
      if (this.findCard(actionId)?.state === 'waiting') this.closeCard(actionId, 'expired');
    }, Math.max(0, card.expiresAtMs - Date.now())));
  }

  private closeCard(actionId: number, state: AssistantCardState, message = ''): void {
    clearTimeout(this.cardTimers.get(actionId));
    this.cardTimers.delete(actionId);
    this.patchCard(actionId, { state, message });
  }

  private patchCard(actionId: number, changes: Partial<AssistantCardEntry>): void {
    this.entriesNow.update((entries) => entries.map((entry) =>
      entry.kind === 'card' && entry.actionId === actionId ? { ...entry, ...changes } : entry));
  }

  private patchReply(messageId: number, changes: Partial<AssistantReplyEntry>): void {
    this.entriesNow.update((entries) => entries.map((entry) =>
      entry.kind === 'reply' && entry.messageId === messageId ? { ...entry, ...changes } : entry));
  }

  private nextKey(): number {
    return ++this.lastKey;
  }

  // ---- The rest ----

  private rememberConversation(id: number | null): void {
    // Another tab may have gone on in the same one.
    const saved = readSavedConversation();
    this.stepsDone = new Map([
      ...(id !== null && id === saved?.id ? saved.steps : []),
      ...(id !== null && id === this.conversationId ? this.stepsDone : []),
    ]);
    this.conversationId = id;
    saveConversation(id === null ? null : { id, steps: this.stepsDone });
  }

  private rememberSteps(messageId: number, steps: string[]): void {
    if (this.conversationId === null) return;
    this.stepsDone = new Map([...this.stepsDone, [messageId, steps]]);
    saveConversation({ id: this.conversationId, steps: this.stepsDone });
  }

  private forgetConversation(): void {
    this.cardTimers.forEach((timer) => clearTimeout(timer));
    this.cardTimers.clear();
    this.rememberConversation(null);
    this.failures = [];
    this.entriesNow.set([]);
    this.anchorNow.set(null);
    this.problemNow.set('');
  }

  private listen<T>(
    call: Observable<T>, next: (value: T) => void, error: (error: unknown) => void,
  ): void {
    this.requests.add(call.subscribe({ next, error }));
  }

  private stop(): void {
    this.runner.stop();
    this.requests.unsubscribe();
    this.requests = new Subscription();
    this.checkingLimit = false;
    this.cardTimers.forEach((timer) => clearTimeout(timer));
    this.cardTimers.clear();
  }
}

// ---- Reading an HttpErrorResponse ----

function statusOf(error: unknown): number {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : 0;
}

function problemMember(error: unknown, name: 'code' | 'detail'): string {
  const body = (error as { error?: unknown } | null)?.error;
  const value = typeof body === 'object' && body !== null
    ? (body as Record<string, unknown>)[name] : '';
  return typeof value === 'string' ? value : '';
}

function codeOf(error: unknown): string {
  return problemMember(error, 'code');
}

function detailOf(error: unknown): string {
  return problemMember(error, 'detail');
}
