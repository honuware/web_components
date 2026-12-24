/*
 * @honuware/ui/assistant — the AI helpdesk's panel, for a server with
 * honuware's /api/assistant routes: `hw-assistant-dock` (docked beside the
 * page, floating over it, or a sheet on phones), the conversation in it, and
 * what carries out a reply's page actions. The app provides the server access
 * and the adapters to its own pages, cart and forms (provideAssistant). Depends
 * on nothing internal.
 */
export * from './assistant.types';
export * from './assistant-tokens';
export * from './assistant-catalog';
export * from './provide-assistant';

export * from './assistant-action-runner';
export * from './assistant.service';
export { ASSISTANT_CONVERSATION_STORAGE_KEY } from './saved-conversation';

export * from './dock/dock-layout';
export * from './dock/assistant-dock.service';
export * from './dock/assistant-dock.component';

export * from './panel/assistant-panel.component';
