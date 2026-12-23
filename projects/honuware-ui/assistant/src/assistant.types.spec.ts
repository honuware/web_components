import {
  isAddToCartAction, isAssistantPageAction, isFillFormAction, isOpenPageAction, isPointToAction,
  isShowChoicesAction, isSitePath, readCard,
} from './assistant.types';

const OPEN = { type: 'open_page', route: 'calendar', path: '/calendar?date=2026-12-29', state: {} };
const FILL = { type: 'fill_form', form: 'booking', route: 'calendar', values: { length: '60' } };
const POINT = { type: 'point_to', anchor: 'subscribe' };
const CART = { type: 'add_to_cart', lines: [{ key: 'a' }] };
const CHOICES = { type: 'show_choices', choices: ['2 PM', '3 PM'] };

describe('the page action guards', () => {
  const guards: [string, (action: unknown) => boolean, object][] = [
    ['isOpenPageAction', isOpenPageAction, OPEN],
    ['isFillFormAction', isFillFormAction, FILL],
    ['isPointToAction', isPointToAction, POINT],
    ['isAddToCartAction', isAddToCartAction, CART],
    ['isShowChoicesAction', isShowChoicesAction, CHOICES],
  ];

  for (const [name, guard, own] of guards) {
    it(`${name} takes its own action and no other`, () => {
      for (const [, , action] of guards) expect(guard(action)).toBe(action === own);
      for (const nothing of [null, undefined, 'open_page', 3, [], {}]) {
        expect(guard(nothing)).toBeFalse();
      }
    });

    it(`${name} wants every field`, () => {
      for (const field of Object.keys(own)) {
        expect(guard({ ...own, [field]: undefined })).withContext(field).toBeFalse();
        expect(guard({ ...own, [field]: 5 })).withContext(field).toBeFalse();
      }
    });
  }

  it('isAssistantPageAction takes each of them, and nothing newer', () => {
    for (const [, , action] of guards) expect(isAssistantPageAction(action)).toBeTrue();
    expect(isAssistantPageAction({ type: 'play_music' })).toBeFalse();
  });

  it('opens only addresses on this site', () => {
    for (const path of ['//evil.example', 'https://evil.example', 'javascript:alert(1)', '/\\evil.example', '']) {
      expect(isSitePath(path)).withContext(path).toBeFalse();
      expect(isOpenPageAction({ ...OPEN, path })).withContext(path).toBeFalse();
    }
    expect(isSitePath('/')).toBeTrue();
  });

  it('takes only text as a form\'s values and the router\'s state', () => {
    expect(isFillFormAction({ ...FILL, values: { length: 60 } })).toBeFalse();
    expect(isOpenPageAction({ ...OPEN, state: { id: 5 } })).toBeFalse();
  });

  it('takes no empty cart or choices', () => {
    expect(isAddToCartAction({ ...CART, lines: [] })).toBeFalse();
    expect(isShowChoicesAction({ ...CHOICES, choices: [] })).toBeFalse();
    expect(isShowChoicesAction({ ...CHOICES, choices: ['a', ' '] })).toBeFalse();
  });
});

describe('readCard', () => {
  it('reads every part', () => {
    const card = {
      title: 'Close 3 classes', lines: ['They close.'], notifies: ['Ana'], message: 'Hi',
      affected: ['Mon'], unaffected: ['Tue'],
    };
    expect(readCard(card)).toEqual(card);
  });

  it('leaves out what is missing or of the wrong type', () => {
    const empty = {
      title: 'Confirm this change', lines: [], notifies: [], message: '', affected: [], unaffected: [],
    };
    expect(readCard({ title: 4, lines: 'no', notifies: [1, 'Ana'], message: null }))
      .toEqual({ ...empty, notifies: ['Ana'] });
    expect(readCard(null)).toEqual(empty);
  });
});
