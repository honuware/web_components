import { Injectable, inject } from '@angular/core';

import {
  ASSISTANT_ANCHORS,
  ASSISTANT_CART,
  ASSISTANT_FORMS,
  ASSISTANT_NAVIGATION,
  AssistantActionError,
} from './assistant-tokens';
import {
  AssistantActionFailure,
  isAddToCartAction,
  isFillFormAction,
  isOpenPageAction,
  isPointToAction,
  isShowChoicesAction,
} from './assistant.types';
import { AssistantDockService } from './dock/assistant-dock.service';

/** How long one action may take before the next one goes ahead without it. */
export const ASSISTANT_ACTION_TIMEOUT_MS = 10_000;

const NOT_HERE = "This site can't do that.";

interface Step {
  /** What the assistant hears it called. */
  name: string;
  /** It happens on whatever page is open, so it needs the one before it to have opened. */
  onThePage?: boolean;
  opensAPage?: boolean;
  /** Absent for an action this version doesn't know. */
  run?: () => Promise<void>;
}

/** Carries out a reply's page actions, in order, through the app's adapters. */
@Injectable({ providedIn: 'root' })
export class AssistantActionRunner {
  private readonly dock = inject(AssistantDockService);
  private readonly navigation = inject(ASSISTANT_NAVIGATION);
  private readonly cart = inject(ASSISTANT_CART, { optional: true });
  private readonly forms = inject(ASSISTANT_FORMS, { optional: true });
  private readonly anchors = inject(ASSISTANT_ANCHORS, { optional: true });

  private last: Promise<unknown> = Promise.resolve();
  private stops = 0;

  /**
   * Resolves, never rejects, with the actions that failed. One that fails
   * doesn't stop the rest, except that nothing is filled in or pointed at when
   * the page it's on didn't open. A second reply's actions wait for the first's.
   */
  run(actions: readonly unknown[]): Promise<AssistantActionFailure[]> {
    const steps = actions.filter((action) => !isShowChoicesAction(action))
      .map((action) => this.stepFor(action));
    if (!steps.length) return Promise.resolve([]);
    const stops = this.stops;
    const result = this.last.then(() => this.runAll(steps, () => this.stops !== stops));
    this.last = result;
    return result;
  }

  /**
   * At sign-out: nothing that hasn't started yet will. What an adapter is
   * already doing can't be called back, but nothing waits for it, and the runs
   * it stops resolve with no failures.
   */
  stop(): void {
    this.stops++;
    this.last = Promise.resolve();
  }

  private async runAll(steps: Step[], stopped: () => boolean): Promise<AssistantActionFailure[]> {
    if (stopped()) return [];
    const failures: AssistantActionFailure[] = [];
    if (steps.some((step) => step.run)) this.dock.stepAside();
    let pageIsOpen = true;
    for (const step of steps) {
      let reason = NOT_HERE;
      if (step.onThePage && !pageIsOpen) {
        reason = "The page it's on didn't open.";
      } else if (step.run) {
        reason = await outcomeOf(step.run);
        if (stopped()) return [];
      }
      if (step.opensAPage) pageIsOpen = reason === '';
      if (reason) failures.push({ action: step.name, reason });
    }
    return failures;
  }

  private stepFor(action: unknown): Step {
    if (isOpenPageAction(action)) {
      return {
        name: `open_page ${action.route}`,
        opensAPage: true,
        run: () => this.navigation.openPage(action),
      };
    }
    if (isAddToCartAction(action)) {
      const cart = this.cart;
      // The cart opens too, so what comes next is on its page.
      return { name: 'add_to_cart', opensAPage: true, run: cart ? () => cart.addToCart(action) : undefined };
    }
    if (isFillFormAction(action)) {
      const forms = this.forms;
      return {
        name: `fill_form ${action.form}`,
        onThePage: true,
        run: forms ? () => forms.fillForm(action) : undefined,
      };
    }
    if (isPointToAction(action)) {
      const anchors = this.anchors;
      return {
        name: `point_to ${action.anchor}`,
        onThePage: true,
        run: anchors ? () => anchors.pointTo(action) : undefined,
      };
    }
    const type = (action as { type?: unknown } | null)?.type;
    return {
      name: typeof type === 'string' && type ? type.slice(0, 40) : 'an action',
      opensAPage: type === 'open_page',
    };
  }
}

/** Empty when it worked, and otherwise why it didn't. */
async function outcomeOf(run: () => Promise<void>): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new AssistantActionError('It took too long.')), ASSISTANT_ACTION_TIMEOUT_MS);
  });
  try {
    await Promise.race([run(), tooLong]);
    return '';
  } catch (error) {
    return error instanceof AssistantActionError && error.reason ? error.reason : "It didn't work.";
  } finally {
    clearTimeout(timer);
  }
}
