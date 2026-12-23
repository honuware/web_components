import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';

import {
  AssistantAddToCartAction,
  AssistantCatalog,
  AssistantConversation,
  AssistantFeedback,
  AssistantFillFormAction,
  AssistantOpenPageAction,
  AssistantPageContext,
  AssistantPointToAction,
  AssistantReply,
  AssistantStatus,
} from './assistant.types';

/**
 * The server's `/api/assistant/*` routes. Each call sends once when it's
 * subscribed to, and fails with the HttpErrorResponse: the panel reads its
 * `status` and the problem details in its `error`.
 *
 * A message or a card's answer can take 25 seconds, so an app whose client
 * sends requests one after another should let those past the queue.
 */
export interface AssistantApi {
  getStatus(): Observable<AssistantStatus>;
  /** The person pressed Got it on this version of the notice. */
  acknowledgeNotice(version: number): Observable<unknown>;
  startConversation(): Observable<{ conversation_id: number }>;
  getConversation(conversationId: number): Observable<AssistantConversation>;
  sendMessage(
    conversationId: number, text: string, page: AssistantPageContext,
  ): Observable<AssistantReply>;
  confirmAction(actionId: number, page: AssistantPageContext): Observable<AssistantReply>;
  cancelAction(actionId: number, page: AssistantPageContext): Observable<AssistantReply>;
  sendFeedback(
    messageId: number, feedback: AssistantFeedback | null, note: string,
  ): Observable<unknown>;
  getRoutes(): Observable<AssistantCatalog>;
}

/**
 * Thrown (or rejected with) by an adapter that couldn't do what it was asked.
 * The assistant is told `reason` with the person's next message, so it says what
 * happened in plain words. Any other error is reported only as not having worked.
 */
export class AssistantActionError extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = 'AssistantActionError';
  }
}

/** Opens a page of the app. Resolves once it's showing. */
export interface AssistantNavigationAdapter {
  openPage(action: AssistantOpenPageAction): Promise<void>;
}

/** Puts lines in the person's cart and opens it. Never checks out. */
export interface AssistantCartAdapter {
  addToCart(action: AssistantAddToCartAction): Promise<void>;
}

/** Fills in the form on the page that is open. Never saves or submits it. */
export interface AssistantFormsAdapter {
  fillForm(action: AssistantFillFormAction): Promise<void>;
}

/** Scrolls to a button or section and outlines it. Never presses it. */
export interface AssistantAnchorsAdapter {
  pointTo(action: AssistantPointToAction): Promise<void>;
}

/** Says which page the person is on, and what is on it. */
export interface AssistantPageContextCollector {
  collect(): AssistantPageContext;
}

export const ASSISTANT_API = new InjectionToken<AssistantApi>('ASSISTANT_API');

export const ASSISTANT_NAVIGATION =
  new InjectionToken<AssistantNavigationAdapter>('ASSISTANT_NAVIGATION');

/** Optional: without one, the assistant hears that this site can't do it. */
export const ASSISTANT_CART = new InjectionToken<AssistantCartAdapter>('ASSISTANT_CART');

/** Optional: without one, the assistant hears that this site can't do it. */
export const ASSISTANT_FORMS = new InjectionToken<AssistantFormsAdapter>('ASSISTANT_FORMS');

/** Optional: without one, the assistant hears that this site can't do it. */
export const ASSISTANT_ANCHORS = new InjectionToken<AssistantAnchorsAdapter>('ASSISTANT_ANCHORS');

/** Optional: without one, messages go without saying where the person is. */
export const ASSISTANT_PAGE_CONTEXT =
  new InjectionToken<AssistantPageContextCollector>('ASSISTANT_PAGE_CONTEXT');
