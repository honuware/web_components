import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, OnInit, afterNextRender,
  computed, effect, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';

import {
  ASSISTANT_LONGEST_MESSAGE, AssistantCardEntry, AssistantService,
} from '../assistant.service';
import { AssistantCardComponent } from '../card/assistant-card.component';
import { AssistantTextComponent } from '../text/assistant-text.component';
import { AssistantFeedbackComponent } from './assistant-feedback.component';

const STILL_WORKING_AFTER_S = 15;
const COUNT_FROM = ASSISTANT_LONGEST_MESSAGE - 200;
const FEW_MESSAGES = 5;
/** How often it asks whether a limit it shows still holds, while it's in view. */
export const ASSISTANT_LIMIT_CHECK_MS = 30 * 1000;

/**
 * The conversation: the notice, the messages, the cards and the input. Its
 * header, and where it sits, are AssistantDockComponent's.
 */
@Component({
  selector: 'hw-assistant-panel',
  standalone: true,
  imports: [
    MatButtonModule, AssistantCardComponent, AssistantFeedbackComponent, AssistantTextComponent,
  ],
  templateUrl: './assistant-panel.component.html',
  styleUrls: ['./assistant-panel.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(focusin)': 'cameIn($event)',
    '(document:visibilitychange)': 'checkLimit()',
    '(window:focus)': 'checkLimit()',
  },
})
export class AssistantPanelComponent implements OnInit {
  /** The studio's privacy page, once it has one. It opens in a new tab. */
  readonly privacyPolicyUrl = input<string | null>(null);

  protected readonly assistant = inject(AssistantService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly log = viewChild<ElementRef<HTMLElement>>('log');
  private readonly message = viewChild<ElementRef<HTMLElement>>('message');
  private readonly noticeTitle = viewChild<ElementRef<HTMLElement>>('noticeTitle');
  private readonly messageInput = viewChild<ElementRef<HTMLTextAreaElement>>('messageInput');

  /** Someone opened the panel before it had anything to focus. */
  private readonly focusWanted = signal(false);

  protected readonly seconds = signal(0);
  protected readonly workingText = computed(() => {
    if (!this.assistant.working()) return '';
    return this.seconds() < STILL_WORKING_AFTER_S ? 'Thinking…' : 'Still working…';
  });

  private readonly length = computed(() => [...this.assistant.draft()].length);
  protected readonly tooLong = computed(() => this.length() > ASSISTANT_LONGEST_MESSAGE);
  protected readonly counter = computed(() => this.length() < COUNT_FROM ? ''
    : `${this.length().toLocaleString('en-US')} of ${ASSISTANT_LONGEST_MESSAGE.toLocaleString('en-US')} characters`);
  protected readonly sendable = computed(
    () => this.assistant.canSend() && this.assistant.draft().trim() !== '' && !this.tooLong());

  protected readonly noticeParagraphs = computed(() =>
    (this.assistant.status()?.notice?.text ?? '').split(/\n\s*\n/).filter((one) => one.trim()));

  protected readonly limitText = computed(() => {
    // The problem line says it already, and a check's answer would say it again here.
    if (this.assistant.toldOfLimit()) return '';
    const limit = this.assistant.status()?.limit;
    if (limit && limit.limit !== 'still_answering') return limit.message ?? '';
    const left = this.assistant.messagesLeft();
    if (left === null || left > FEW_MESSAGES) return '';
    if (left <= 0) return 'That was your last message for now.';
    return left === 1 ? '1 message left.' : `${left} messages left.`;
  });

  protected readonly footer = computed(() => {
    const status = this.assistant.status();
    const words = ['AI answers can be wrong. Check before you pay.'];
    const by = processorOf(status?.notice?.version);
    const days = status?.retention_days;
    if (days !== undefined) {
      words.push(`Conversations are kept for ${days} ${days === 1 ? 'day' : 'days'}`
        + `${by ? ` and processed by ${by}` : ''}.`);
    }
    return words.join(' ');
  });

  constructor() {
    this.countSecondsWhileWorking();
    this.askAboutTheLimitWhileItShows();
    this.keepTheQuestionInView();
    effect(() => {
      // What the keyboard is on goes when one of these changes, so it moves to what comes instead.
      this.assistant.phase();
      this.assistant.needsNotice();
      if (this.assistant.acknowledging()) return;
      if (this.host.nativeElement.contains(document.activeElement)) untracked(() => this.focus());
    });
    effect(() => {
      if (!this.focusWanted() || !this.focusTarget()) return;
      untracked(() => this.focusWanted.set(false));
      // Once it's drawn: the input is still off until then.
      afterNextRender(() => this.focusTarget()?.nativeElement.focus(), { injector: this.injector });
    });
    effect(() => {
      // A note that's been sent takes its form with it, and a card that expires its buttons.
      this.assistant.entries();
      if (!untracked(this.log)?.nativeElement.contains(document.activeElement)) return;
      afterNextRender(() => {
        if (!document.activeElement || document.activeElement === document.body) this.focusLog();
      }, { injector: this.injector });
    });
  }

  ngOnInit(): void {
    // Opened again: a limit it knew of may have been raised while it was closed.
    if (this.assistant.phase() === 'ready') this.checkLimit();
    else this.assistant.start();
  }

  /**
   * Moves the keyboard to where the person starts: the input, the notice before
   * it's read, or what the panel says when there's neither.
   */
  focus(): void {
    this.focusWanted.set(true);
  }

  protected gotIt(event: Event): void {
    // Safari doesn't focus a button that's pressed. From here it goes on to the input once
    // that's on, unless the person has gone back to the page by then.
    (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    this.assistant.acknowledgeNotice();
  }

  /** The keyboard came into the panel from the page. */
  protected cameIn(event: FocusEvent): void {
    const from = event.relatedTarget;
    if (!(from instanceof Node) || !this.host.nativeElement.contains(from)) this.checkLimit();
  }

  /** Not behind another tab or window: nobody reads it there, and coming back asks. */
  protected checkLimit(): void {
    if (document.visibilityState === 'visible') this.assistant.checkLimit();
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.sendable()) this.assistant.sendDraft();
  }

  /** Enter sends, and Shift+Enter starts a new line. */
  protected enter(event: Event): void {
    const key = event as KeyboardEvent;
    // Enter also picks a word in an input method's list. Safari has ended the
    // composition by then (WebKit bug 165004), and only the old key code tells.
    if (key.shiftKey || key.isComposing || key.keyCode === 229) return;
    this.submit(event);
  }

  protected choose(choice: string): void {
    if (!this.assistant.canSend()) return;
    this.focusLog();
    this.assistant.choose(choice);
  }

  protected answer(entry: AssistantCardEntry, confirm: boolean): void {
    if (!this.assistant.canSend()) return;
    this.focusLog();
    if (confirm) this.assistant.confirm(entry.actionId);
    else this.assistant.cancel(entry.actionId);
  }

  /** The button pressed is about to go, and the input would open a phone's keyboard. */
  private focusLog(): void {
    this.log()?.nativeElement.focus({ preventScroll: true });
  }

  private focusTarget(): ElementRef<HTMLElement> | undefined {
    if (this.assistant.phase() !== 'ready') return this.message();
    return this.assistant.needsNotice() ? this.noticeTitle() : this.messageInput();
  }

  private countSecondsWhileWorking(): void {
    let timer: ReturnType<typeof setInterval> | undefined;
    effect(() => {
      clearInterval(timer);
      if (!this.assistant.working()) return;
      untracked(() => this.seconds.set(0));
      timer = setInterval(() => this.seconds.update((seconds) => seconds + 1), 1000);
    });
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  /**
   * A limit can be raised (the studio's allowance, on its settings page) while
   * the panel sits open beside the page, with nothing done in it.
   */
  private askAboutTheLimitWhileItShows(): void {
    let timer: ReturnType<typeof setInterval> | undefined;
    effect(() => {
      clearInterval(timer);
      if (!this.assistant.limited()) return;
      timer = setInterval(() => this.checkLimit(), ASSISTANT_LIMIT_CHECK_MS);
    });
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  /**
   * Scrolls the last question to the top, so a long answer is read from its
   * start. Near the end the browser stops at the bottom, which shows it all.
   */
  private keepTheQuestionInView(): void {
    const said = computed(() => this.assistant.entries().length);
    effect(() => {
      said();
      this.assistant.working();
      const log = this.log()?.nativeElement;
      const key = untracked(() => this.assistant.anchorKey());
      if (!log || key === null) return;
      afterNextRender(() => {
        const entry = log.querySelector<HTMLElement>(`[data-key="${key}"]`);
        if (entry) log.scrollTop = entry.offsetTop - 12;
      }, { injector: this.injector });
    });
  }
}

/**
 * Who writes the answers. The server puts it in the last digit of the notice's
 * version (honuware's Assistant::NoticeVersion, which never renumbers them):
 * 0 is a stand-in on the site's own server.
 */
function processorOf(noticeVersion: number | undefined): string {
  switch ((noticeVersion ?? 0) % 10) {
    case 1: return 'Amazon Bedrock';
    case 2: return 'Anthropic, through Amazon Web Services';
    case 3: return 'Anthropic';
    default: return '';
  }
}
