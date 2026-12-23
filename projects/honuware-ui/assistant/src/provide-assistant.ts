import { Provider, Type } from '@angular/core';

import { AssistantActionRunner } from './assistant-action-runner';
import {
  ASSISTANT_ANCHORS,
  ASSISTANT_API,
  ASSISTANT_CART,
  ASSISTANT_FORMS,
  ASSISTANT_NAVIGATION,
  ASSISTANT_PAGE_CONTEXT,
  AssistantAnchorsAdapter,
  AssistantApi,
  AssistantCartAdapter,
  AssistantFormsAdapter,
  AssistantNavigationAdapter,
  AssistantPageContextCollector,
} from './assistant-tokens';
import { AssistantService } from './assistant.service';
import { AssistantDockService } from './dock/assistant-dock.service';

export interface AssistantConfig {
  api: Type<AssistantApi>;
  navigation: Type<AssistantNavigationAdapter>;
  cart?: Type<AssistantCartAdapter>;
  forms?: Type<AssistantFormsAdapter>;
  anchors?: Type<AssistantAnchorsAdapter>;
  pageContext?: Type<AssistantPageContextCollector>;
}

/**
 * Everything the panel needs, from classes the app can inject.
 *
 * It works in the app's own providers. Put it instead in the `providers` of a
 * component that holds `hw-assistant-dock` and is itself loaded on first open,
 * and none of this entry point is in the app's first download. The
 * conversation then lives as long as that component, so keep it in the shell,
 * outside the router's outlet.
 */
export function provideAssistant(config: AssistantConfig): Provider[] {
  const optional: Provider[] = [];
  if (config.cart) optional.push({ provide: ASSISTANT_CART, useExisting: config.cart });
  if (config.forms) optional.push({ provide: ASSISTANT_FORMS, useExisting: config.forms });
  if (config.anchors) optional.push({ provide: ASSISTANT_ANCHORS, useExisting: config.anchors });
  if (config.pageContext) {
    optional.push({ provide: ASSISTANT_PAGE_CONTEXT, useExisting: config.pageContext });
  }
  return [
    { provide: ASSISTANT_API, useExisting: config.api },
    { provide: ASSISTANT_NAVIGATION, useExisting: config.navigation },
    ...optional,
    AssistantDockService,
    AssistantActionRunner,
    AssistantService,
  ];
}
