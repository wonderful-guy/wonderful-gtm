/**
 * wonderful-gtm · tests for SPA page views: History API listener and router hook
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
import { cleanup, render } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GtmProvider, initGtm, trackPageView, useGtmPageView } from '../src';
import { ID, cleanPage, events } from './helpers';

beforeEach(cleanPage);
afterEach(() => {
  cleanup();
  cleanPage();
});

describe('trackPageViews (History API)', () => {
  it('is off by default', () => {
    initGtm({ gtmId: ID });
    window.history.pushState(null, '', '/a');
    expect(events('page_view')).toHaveLength(0);
  });

  it('sends page_view on pushState and replaceState, not for the first page', () => {
    initGtm({ gtmId: ID, trackPageViews: true });
    expect(events('page_view')).toHaveLength(0);

    window.history.pushState(null, '', '/pricing?plan=pro&token=abc');
    window.history.replaceState(null, '', '/pricing/annual');
    expect(events('page_view')).toEqual([
      { event: 'page_view', page_path: '/pricing', page_location: 'http://localhost:3000/pricing?plan=pro' },
      { event: 'page_view', page_path: '/pricing/annual', page_location: 'http://localhost:3000/pricing/annual' },
    ]);
  });

  it('does not repeat the same URL', () => {
    initGtm({ gtmId: ID, trackPageViews: true });
    window.history.pushState(null, '', '/a');
    window.history.replaceState({ scroll: 10 }, '', '/a');
    window.history.pushState(null, '', '/a');
    expect(events('page_view')).toHaveLength(1);
  });

  it('sends on popstate (back and forward)', () => {
    initGtm({ gtmId: ID, trackPageViews: true });
    window.history.pushState(null, '', '/a');
    // jsdom does not move the URL on back() synchronously, so move it and fire the event.
    Object.getPrototypeOf(window.history).replaceState.call(window.history, null, '', '/b');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(events('page_view').map((e) => e.page_path)).toEqual(['/a', '/b']);
  });

  it('can send the first page and use a custom event name', () => {
    window.history.replaceState(null, '', '/landing');
    initGtm({ gtmId: ID, trackPageViews: true, trackInitialPageView: true, pageViewEvent: 'virtual_page_view' });
    window.history.pushState(null, '', '/next');
    expect(events('virtual_page_view').map((e) => e.page_path)).toEqual(['/landing', '/next']);
  });

  it('restores the History API and stops sending after the stop function', () => {
    const original = window.history.pushState;
    const stop = initGtm({ gtmId: ID, trackPageViews: true });
    expect(window.history.pushState).not.toBe(original);
    stop();
    expect(window.history.pushState).toBe(original);
    window.history.pushState(null, '', '/after');
    expect(events('page_view')).toHaveLength(0);
  });

  it('goes quiet but keeps the chain intact when another script wrapped history after us', () => {
    const stop = initGtm({ gtmId: ID, trackPageViews: true });
    const ours = window.history.pushState;
    let outerCalls = 0;
    window.history.pushState = function (this: History, ...args: Parameters<History['pushState']>) {
      outerCalls += 1;
      return ours.apply(this, args);
    };
    stop();
    window.history.pushState(null, '', '/still-works');
    expect(outerCalls).toBe(1);
    expect(window.location.pathname).toBe('/still-works');
    expect(events('page_view')).toHaveLength(0);
    delete (window.history as unknown as Record<string, unknown>).pushState;
  });

  it('under StrictMode the provider patches once and sends one event per navigation', () => {
    const view = render(
      <StrictMode>
        <GtmProvider gtmId={ID} trackPageViews />
      </StrictMode>,
    );
    window.history.pushState(null, '', '/one');
    window.history.pushState(null, '', '/two');
    expect(events('page_view').map((e) => e.page_path)).toEqual(['/one', '/two']);
    view.unmount();
    window.history.pushState(null, '', '/three');
    expect(events('page_view')).toHaveLength(2);
  });
});

describe('trackPageView (manual)', () => {
  it('sends the given path with params and skips repeats', () => {
    initGtm({ gtmId: ID });
    expect(trackPageView('/docs?page=2', { page_type: 'docs' })).toBe(true);
    expect(trackPageView('/docs?page=2')).toBe(false);
    expect(events('page_view')).toEqual([
      { page_type: 'docs', event: 'page_view', page_path: '/docs', page_location: 'http://localhost:3000/docs?page=2' },
    ]);
  });

  it('does nothing while disabled', () => {
    initGtm({ gtmId: ID, enabled: false });
    expect(trackPageView('/x')).toBe(false);
  });
});

describe('useGtmPageView', () => {
  function Route({ path, initial }: { path: string; initial?: boolean }) {
    useGtmPageView(path, { initial, params: { via: 'router' } });
    return null;
  }

  it('sends when the path changes, not on first mount', () => {
    const tree = (path: string) => (
      <StrictMode>
        <GtmProvider gtmId={ID}>
          <Route path={path} />
        </GtmProvider>
      </StrictMode>
    );
    const view = render(tree('/'));
    expect(events('page_view')).toHaveLength(0);
    view.rerender(tree('/about'));
    view.rerender(tree('/about'));
    view.rerender(tree('/contact?ref=nav'));
    expect(events('page_view').map((e) => [e.page_path, e.via])).toEqual([
      ['/about', 'router'],
      ['/contact', 'router'],
    ]);
  });

  it('sends the landing page once with initial true, also under StrictMode', () => {
    render(
      <StrictMode>
        <GtmProvider gtmId={ID}>
          <Route path="/landing" initial />
        </GtmProvider>
      </StrictMode>,
    );
    expect(events('page_view').map((e) => e.page_path)).toEqual(['/landing']);
  });

  it('does not double count together with trackPageViews', () => {
    const tree = (path: string) => (
      <GtmProvider gtmId={ID} trackPageViews>
        <Route path={path} />
      </GtmProvider>
    );
    const view = render(tree('/'));
    window.history.pushState(null, '', '/shop'); // the router changes the URL...
    view.rerender(tree('/shop')); // ...and then React renders the new route
    expect(events('page_view')).toHaveLength(1);
  });
});
