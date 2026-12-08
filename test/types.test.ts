/**
 * wonderful-gtm · type level tests for the typed event map (checked by `npm run typecheck`)
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
import { describe, expectTypeOf, it } from 'vitest';
import { pushEvent, useGtm, type GtmApi, type GtmParams, type PushEvent } from '../src';

interface ShopEvents {
  sign_up: { method: 'email' | 'google' };
  add_to_cart: { item_id: string; value: number };
  logout: undefined;
  search: { term?: string };
}

describe('typed events', () => {
  it('with no event map any name and params are accepted', () => {
    expectTypeOf(pushEvent).toEqualTypeOf<(name: string, params?: GtmParams) => void>();
    expectTypeOf(pushEvent).toBeCallableWith('anything', { a: 1 });
    expectTypeOf(pushEvent).toBeCallableWith('anything');
  });

  it('with an event map names and params are checked', () => {
    const typed = (() => {}) as PushEvent<ShopEvents>;
    typed('sign_up', { method: 'email' });
    typed('add_to_cart', { item_id: 'sku-1', value: 9.5 });
    typed('logout');
    typed('search');
    typed('search', { term: 'shoes' });

    // @ts-expect-error unknown event name
    typed('sign_out');
    // @ts-expect-error wrong param value
    typed('sign_up', { method: 'fax' });
    // @ts-expect-error params are required for this event
    typed('add_to_cart');
    // @ts-expect-error missing key
    typed('add_to_cart', { item_id: 'sku-1' });
  });

  it('useGtm<Map>() returns the typed pushEvent', () => {
    expectTypeOf<GtmApi<ShopEvents>['pushEvent']>().toEqualTypeOf<PushEvent<ShopEvents>>();
    expectTypeOf(useGtm<ShopEvents>).returns.toHaveProperty('trackFormSubmit');
  });
});
