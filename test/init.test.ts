/**
 * wonderful-gtm · tests for start up: data layer, gtm.start, script tag, queue, consent
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initGtm, pushData, pushEvent, resetGtm, setConsent, trackFormSubmit } from '../src/core';
import { ID, cleanPage, commands, events, gtmScripts, layer } from './helpers';

beforeEach(cleanPage);
afterEach(cleanPage);

describe('initGtm: loading', () => {
  it('creates the data layer, pushes gtm.start and injects one async script', () => {
    const before = Date.now();
    initGtm({ gtmId: ID });

    expect(Array.isArray(window.dataLayer)).toBe(true);
    const start = layer()[0]!;
    expect(start.event).toBe('gtm.js');
    expect(start['gtm.start']).toBeGreaterThanOrEqual(before);

    const scripts = gtmScripts();
    expect(scripts).toHaveLength(1);
    expect(scripts[0]!.async).toBe(true);
    expect(scripts[0]!.getAttribute('src')).toBe(`https://www.googletagmanager.com/gtm.js?id=${ID}`);
    expect(scripts[0]!.parentNode).toBe(document.head);
  });

  it('does not inject twice when called again', () => {
    initGtm({ gtmId: ID });
    initGtm({ gtmId: ID });
    initGtm({ gtmId: ID, debug: false });
    expect(gtmScripts()).toHaveLength(1);
    expect(events('gtm.js')).toHaveLength(1);
  });

  it('loads two different containers once each', () => {
    initGtm({ gtmId: ID });
    initGtm({ gtmId: 'GTM-OTHER99' });
    initGtm({ gtmId: 'GTM-OTHER99' });
    expect(gtmScripts().map((s) => s.getAttribute('data-wonderful-gtm'))).toEqual([ID, 'GTM-OTHER99']);
  });

  it('keeps an existing data layer and its content', () => {
    window.dataLayer = [{ early: true }];
    const same = window.dataLayer;
    initGtm({ gtmId: ID });
    expect(window.dataLayer).toBe(same);
    expect(layer()[0]).toEqual({ early: true });
    expect(layer()[1]!.event).toBe('gtm.js');
  });

  it('does not add a second script when the page already has the GTM snippet', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const own = document.createElement('script');
    own.src = `https://www.googletagmanager.com/gtm.js?id=${ID}`;
    document.head.appendChild(own);

    initGtm({ gtmId: ID });
    expect(gtmScripts()).toHaveLength(1);
    expect(events('gtm.js')).toHaveLength(0);
    expect(warn.mock.calls[0]![0]).toMatch(/already on the page/);
  });

  it('supports a custom data layer name', () => {
    initGtm({ gtmId: ID, dataLayerName: 'myLayer' });
    pushEvent('hello');
    expect(window.dataLayer).toBeUndefined();
    expect(events('hello', 'myLayer')).toHaveLength(1);
    expect(gtmScripts()[0]!.src).toContain('&l=myLayer');
  });

  it('adds environment params, nonce and a custom host to the script', () => {
    initGtm({ gtmId: ID, auth: 'AUTH', preview: 'env-7', nonce: 'n0nce', scriptUrl: 'https://sgtm.example.com' });
    const script = gtmScripts()[0]!;
    expect(script.src).toBe(`https://sgtm.example.com/gtm.js?id=${ID}&gtm_auth=AUTH&gtm_preview=env-7&gtm_cookies_win=x`);
    expect(script.nonce).toBe('n0nce');
    expect(script.getAttribute('nonce')).toBe('n0nce');
  });

  it('with injectScript false it adds no script and no gtm.start but still pushes', () => {
    initGtm({ gtmId: ID, injectScript: false });
    pushEvent('hello');
    expect(gtmScripts()).toHaveLength(0);
    expect(events('gtm.js')).toHaveLength(0);
    expect(events('hello')).toHaveLength(1);
  });
});

describe('initGtm: id validation', () => {
  it.each(['', 'G-ABC1234', 'gtm-abc1234', 'nope'])('warns and loads nothing for %j', (bad) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    initGtm({ gtmId: bad });
    expect(gtmScripts()).toHaveLength(0);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toMatch(/^\[wonderful-gtm\] gtmId/);
    expect(warn.mock.calls[0]![0]).toMatch(/GTM was not loaded/);
  });

  it('still records events in the data layer when the id is wrong', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    initGtm({ gtmId: 'wrong' });
    pushEvent('hello');
    expect(events('hello')).toHaveLength(1);
  });

  it('is silent in production builds', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubEnv('NODE_ENV', 'production');
    initGtm({ gtmId: 'wrong' });
    vi.unstubAllEnvs();
    expect(warn).not.toHaveBeenCalled();
    expect(gtmScripts()).toHaveLength(0);
  });
});

describe('order of the data layer', () => {
  it('keeps events sent before init and flushes them after gtm.start, in call order', () => {
    pushEvent('first', { n: 1 });
    pushData({ user_id: 'u1' });
    trackFormSubmit('early-form');
    expect(window.dataLayer).toBeUndefined();

    initGtm({ gtmId: ID, defaultConsent: { analytics_storage: 'denied' } });
    pushEvent('after');

    const list = layer();
    expect(Array.from(list[0] as unknown as ArrayLike<unknown>).slice(0, 2)).toEqual(['consent', 'default']);
    expect(list[1]!.event).toBe('gtm.js');
    expect(list[2]).toEqual({ event: 'first', n: 1 });
    expect(list[3]).toEqual({ user_id: 'u1' });
    expect(list[4]!.event).toBe('form_submit');
    expect(list[4]!.form_name).toBe('early-form');
    expect(list[5]).toEqual({ event: 'after' });
    expect(list).toHaveLength(6);
  });

  it('pushes land in order while gtm.js has not loaded yet', () => {
    initGtm({ gtmId: ID });
    pushEvent('a');
    pushEvent('b');
    pushEvent('c');
    expect(layer().map((item) => item.event)).toEqual(['gtm.js', 'a', 'b', 'c']);
  });

  it('pushEvent puts the event name in and ignores a stray event param', () => {
    initGtm({ gtmId: ID });
    pushEvent('sign_up', { method: 'email', event: 'other' });
    expect(layer()[1]).toEqual({ method: 'email', event: 'sign_up' });
  });

  it('ignores an empty event name', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    initGtm({ gtmId: ID });
    pushEvent('');
    expect(layer()).toHaveLength(1);
  });
});

describe('disabled mode', () => {
  it('loads nothing, pushes nothing and attaches no listener', () => {
    const add = vi.spyOn(document, 'addEventListener');
    initGtm({ gtmId: ID, enabled: false });
    pushEvent('hello');
    trackFormSubmit('contact');
    setConsent({ ad_storage: 'granted' });

    expect(gtmScripts()).toHaveLength(0);
    expect(window.dataLayer).toBeUndefined();
    expect(add.mock.calls.filter(([type]) => type === 'submit')).toHaveLength(0);
  });

  it('drops events that were waiting, and does not replay them when enabled later', () => {
    pushEvent('before-consent');
    initGtm({ gtmId: ID, enabled: false });
    pushEvent('while-off');
    initGtm({ gtmId: ID, enabled: true });
    pushEvent('after');
    expect(layer().map((item) => item.event)).toEqual(['gtm.js', 'after']);
    expect(gtmScripts()).toHaveLength(1);
  });
});

describe('consent mode', () => {
  it('pushes defaults as a real arguments object before gtm.start', () => {
    initGtm({
      gtmId: ID,
      defaultConsent: { ad_storage: 'denied', analytics_storage: 'denied', wait_for_update: 500, region: ['ES'] },
    });
    const first = layer()[0];
    expect(Object.prototype.toString.call(first)).toBe('[object Arguments]');
    expect(commands()[0]).toEqual([
      'consent',
      'default',
      { ad_storage: 'denied', analytics_storage: 'denied', wait_for_update: 500, region: ['ES'] },
    ]);
    expect(layer()[1]!.event).toBe('gtm.js');
  });

  it('pushes defaults once even when init runs again', () => {
    initGtm({ gtmId: ID, defaultConsent: { ad_storage: 'denied' } });
    initGtm({ gtmId: ID, defaultConsent: { ad_storage: 'denied' } });
    expect(commands()).toHaveLength(1);
  });

  it('setConsent pushes an update command', () => {
    initGtm({ gtmId: ID });
    setConsent({ analytics_storage: 'granted', ad_user_data: 'denied' });
    expect(commands()).toEqual([['consent', 'update', { analytics_storage: 'granted', ad_user_data: 'denied' }]]);
  });
});

describe('debug and reset', () => {
  it('logs every push when debug is on, and nothing when it is off', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    initGtm({ gtmId: ID });
    pushEvent('quiet');
    expect(log).not.toHaveBeenCalled();

    initGtm({ gtmId: ID, debug: true });
    pushEvent('loud', { a: 1 });
    setConsent({ ad_storage: 'granted' });
    expect(log).toHaveBeenCalledWith('[wonderful-gtm] push', { a: 1, event: 'loud' });
    expect(log).toHaveBeenCalledWith('[wonderful-gtm] push', ['consent', 'update', { ad_storage: 'granted' }]);
  });

  it('logs skipped pushes while disabled', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    initGtm({ gtmId: ID, enabled: false, debug: true });
    pushEvent('nope');
    expect(log).toHaveBeenCalledWith('[wonderful-gtm] skipped (disabled)', { event: 'nope' });
  });

  it('resetGtm removes the script, the listeners and the state', () => {
    initGtm({ gtmId: ID });
    pushEvent('x');
    resetGtm();
    expect(gtmScripts()).toHaveLength(0);
    expect(layer()).toHaveLength(0);
    initGtm({ gtmId: ID });
    expect(gtmScripts()).toHaveLength(1);
  });

  it('the stop function can be called twice without breaking a second init', () => {
    const stopA = initGtm({ gtmId: ID });
    const stopB = initGtm({ gtmId: ID });
    stopA();
    stopA();
    const form = document.createElement('form');
    document.body.appendChild(form);
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(events('form_submit')).toHaveLength(1);
    stopB();
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(events('form_submit')).toHaveLength(1);
  });
});

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}
