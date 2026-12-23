import { TestBed } from '@angular/core/testing';
import { Injectable } from '@angular/core';

import { FakeAdapters, FakeAssistantApi } from './assistant-fakes';
import { AssistantActionRunner } from './assistant-action-runner';
import { ASSISTANT_CART, ASSISTANT_FORMS } from './assistant-tokens';
import { AssistantService } from './assistant.service';
import { provideAssistant } from './provide-assistant';

@Injectable()
class Api extends FakeAssistantApi {}

@Injectable()
class Adapters extends FakeAdapters {}

describe('provideAssistant', () => {
  it('wires the panel to the app\'s classes, and leaves out what it has none for', async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [Api, Adapters, provideAssistant({
        api: Api, navigation: Adapters, cart: Adapters, pageContext: Adapters,
      })],
    });
    const assistant = TestBed.inject(AssistantService);
    assistant.start();
    assistant.draft.set('Hi');
    assistant.sendDraft();
    expect(TestBed.inject(Api).named('sendMessage')[0][3]).toEqual(TestBed.inject(Adapters).page);
    expect(TestBed.inject(ASSISTANT_CART)).toBe(TestBed.inject(Adapters));
    expect(TestBed.inject(ASSISTANT_FORMS, null, { optional: true })).toBeNull();
    const failures = await TestBed.inject(AssistantActionRunner).run([{ type: 'add_to_cart', lines: [1] }]);
    expect(failures).toEqual([]);
  });
});
