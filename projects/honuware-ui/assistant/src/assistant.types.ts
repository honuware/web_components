/**
 * What the honuware server's `/api/assistant/*` routes send and take, as their
 * JSON has it. An {@link AssistantApi} passes these through unchanged.
 */

/** A limit that stops the person's next message, in the server's words. */
export interface AssistantLimit {
  /** `person_day`, `person_month`, `group_month`, `budget` or `still_answering`. */
  limit: string;
  resets_us?: number;
  message?: string;
}

/** The notice everyone reads, and presses Got it on, before their first message. */
export interface AssistantNotice {
  needed: boolean;
  version: number;
  /** Plain text, with a blank line between paragraphs. */
  text: string;
}

/** `GET status`. Only `available` is there when it's false. */
export interface AssistantStatus {
  available: boolean;
  display_name?: string;
  retention_days?: number;
  share_flagged?: boolean;
  notice?: AssistantNotice;
  limit?: AssistantLimit | null;
  /** The next message included. */
  messages_left?: number;
}

export type AssistantFeedback = 'up' | 'down';

export interface AssistantStoredMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  created_us: number;
  feedback: AssistantFeedback | null;
}

/** A confirm card waiting for an answer. `card` is read with {@link readCard}. */
export interface AssistantPendingCard {
  action_id: number;
  card: unknown;
  expires_us: number;
}

/** `GET conversations/:id`. */
export interface AssistantConversation {
  conversation_id: number;
  /** False when the next message would start a new conversation. */
  open: boolean;
  messages: AssistantStoredMessage[];
  card: AssistantPendingCard | null;
}

/** What became of the card a turn answered. */
export interface AssistantAnsweredCard {
  status: 'done' | 'failed' | 'cancelled';
  /** What the site said when it failed. */
  message: string;
}

/** The answer to a message, or to a card's Confirm or Cancel. */
export interface AssistantReply {
  conversation_id: number;
  /** The message went into a new conversation, not the one it was sent to. */
  new_conversation: boolean;
  /** The next message starts a new conversation. */
  conversation_over: boolean;
  message_id: number;
  text: string;
  steps: string[];
  /** For the browser, in order: see {@link isAssistantPageAction}. */
  actions: unknown[];
  card: AssistantPendingCard | null;
  answered_card?: AssistantAnsweredCard;
  messages_left?: number;
}

// ---- Cards ----

/** What a card says. All of it is shown as plain text. */
export interface AssistantCard {
  /** "Close 3 classes, Dec 24 to Dec 26" */
  title: string;
  /** What will happen, a sentence each. */
  lines: string[];
  /** Who gets an email or a calendar update because of it. */
  notifies: string[];
  /** The words they get. */
  message: string;
  /** What it changes, and what it leaves alone, for a change to many things. */
  affected: string[];
  unaffected: string[];
}

/**
 * A card from the server's JSON. Anything missing or of the wrong type is left
 * out, so an older panel still shows what it knows of a newer card.
 */
export function readCard(json: unknown): AssistantCard {
  const card = isObject(json) ? json : {};
  return {
    title: text(card['title']) || 'Confirm this change',
    lines: texts(card['lines']),
    notifies: texts(card['notifies']),
    message: text(card['message']),
    affected: texts(card['affected']),
    unaffected: texts(card['unaffected']),
  };
}

// ---- Page actions ----

export interface AssistantOpenPageAction {
  type: 'open_page';
  /** The route's name in the catalog. */
  route: string;
  /** The address the server built, from the site's root. */
  path: string;
  /** Values for the router's state, on routes that take some. */
  state: Record<string, string>;
}

export interface AssistantFillFormAction {
  type: 'fill_form';
  form: string;
  /** The route the form is on. */
  route: string;
  values: Record<string, string>;
}

export interface AssistantPointToAction {
  type: 'point_to';
  anchor: string;
}

export interface AssistantAddToCartAction {
  type: 'add_to_cart';
  /** The cart's lines, as the app's server and cart know them. */
  lines: unknown[];
}

export interface AssistantShowChoicesAction {
  type: 'show_choices';
  choices: string[];
}

export type AssistantPageAction =
  | AssistantOpenPageAction
  | AssistantFillFormAction
  | AssistantPointToAction
  | AssistantAddToCartAction
  | AssistantShowChoicesAction;

export function isOpenPageAction(action: unknown): action is AssistantOpenPageAction {
  return isObject(action) && action['type'] === 'open_page'
    && isName(action['route'])
    && typeof action['path'] === 'string' && isSitePath(action['path'])
    && isTextRecord(action['state']);
}

export function isFillFormAction(action: unknown): action is AssistantFillFormAction {
  return isObject(action) && action['type'] === 'fill_form'
    && isName(action['form']) && isName(action['route']) && isTextRecord(action['values']);
}

export function isPointToAction(action: unknown): action is AssistantPointToAction {
  return isObject(action) && action['type'] === 'point_to' && isName(action['anchor']);
}

export function isAddToCartAction(action: unknown): action is AssistantAddToCartAction {
  return isObject(action) && action['type'] === 'add_to_cart'
    && Array.isArray(action['lines']) && action['lines'].length > 0;
}

export function isShowChoicesAction(action: unknown): action is AssistantShowChoicesAction {
  return isObject(action) && action['type'] === 'show_choices'
    && Array.isArray(action['choices']) && action['choices'].length > 0
    && action['choices'].every(isName);
}

export function isAssistantPageAction(action: unknown): action is AssistantPageAction {
  return isOpenPageAction(action) || isFillFormAction(action) || isPointToAction(action)
    || isAddToCartAction(action) || isShowChoicesAction(action);
}

/** An address on this site: from its root, and not one a browser reads as another host's. */
export function isSitePath(path: string): boolean {
  return /^\/(?!\/)[^\s\\]*$/.test(path);
}

// ---- The page the person is on ----

export interface AssistantCartSummaryLine {
  what: string;
  when: string;
  price: string;
}

/** A page action the browser couldn't do, for the assistant to hear about. */
export interface AssistantActionFailure {
  action: string;
  reason: string;
}

/** What goes with each message, so the assistant knows what the person sees. */
export interface AssistantPageContext {
  /** The route's name in the catalog. */
  route?: string;
  title?: string;
  path?: string;
  /** The fillable form on the page, and what is in it: never a card or password field. */
  form?: string;
  fields?: Record<string, string>;
  cart?: AssistantCartSummaryLine[];
  failures?: AssistantActionFailure[];
}

// ---- The catalog ----

export type AssistantValueType = 'id' | 'number' | 'text' | 'date' | 'time' | 'flag' | 'choice';

export interface AssistantCatalogValue {
  name: string;
  type: AssistantValueType;
  /** For `choice`. */
  choices?: string[];
}

export interface AssistantCatalogParameter extends AssistantCatalogValue {
  /** `state` is the router's, and not in the address. */
  in: 'path' | 'query' | 'state';
  required: boolean;
}

export interface AssistantCatalogRoute {
  name: string;
  title: string;
  /** "/services/:id" */
  path: string;
  parameters: AssistantCatalogParameter[];
  anchors: { name: string; label: string }[];
}

export interface AssistantCatalogForm {
  name: string;
  route: string;
  fields: AssistantCatalogValue[];
}

/** `GET routes`: the pages, forms and anchors this person may use. */
export interface AssistantCatalog {
  routes: AssistantCatalogRoute[];
  forms: AssistantCatalogForm[];
}

// ---- Reading JSON ----

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isName(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isTextRecord(value: unknown): value is Record<string, string> {
  return isObject(value) && Object.values(value).every((one) => typeof one === 'string');
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function texts(value: unknown): string[] {
  return Array.isArray(value) ? value.filter(isName) : [];
}
