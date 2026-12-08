// @vitest-environment node
/**
 * wonderful-gtm · tests for server rendering: imports and renders without a DOM
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

describe('server side', () => {
  it('has no window or document in this test', () => {
    expect(typeof window).toBe('undefined');
    expect(typeof document).toBe('undefined');
  });

  it('imports every entry without touching the DOM', async () => {
    const main = await import('../src');
    const core = await import('../src/core');
    const server = await import('../src/server');
    expect(typeof main.GtmProvider).toBe('function');
    expect(typeof core.initGtm).toBe('function');
    expect(typeof server.GtmNoScript).toBe('function');
  });

  it('every function is a safe no-op', async () => {
    const core = await import('../src/core');
    expect(() => {
      const stop = core.initGtm({ gtmId: 'GTM-TEST123', trackPageViews: true, defaultConsent: { ad_storage: 'denied' } });
      core.pushEvent('x', { a: 1 });
      core.pushData({ a: 1 });
      core.trackFormSubmit('contact');
      core.setConsent({ ad_storage: 'granted' });
      core.setFormConfig({ formEvent: 'y' });
      core.configureGtm({ gtmId: 'GTM-TEST123' });
      core.resetGtm();
      stop();
    }).not.toThrow();
    expect(core.trackPageView('/x')).toBe(false);
  });

  it('renders the provider, hooks and components to a string without warnings', async () => {
    const { GtmProvider, GtmNoScript, TrackedForm, useGtm, useGtmPageView, useTrackedForm } = await import('../src');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    function Page() {
      const { pushEvent } = useGtm();
      const tracked = useTrackedForm({ name: 'signup' });
      useGtmPageView('/home');
      return (
        <main>
          <button onClick={() => pushEvent('x')}>x</button>
          <form ref={tracked.ref} />
          <TrackedForm gtmName="newsletter" gtmParams={{ placement: 'footer' }} />
        </main>
      );
    }

    const html = renderToString(
      <GtmProvider gtmId="GTM-TEST123" trackPageViews defaultConsent={{ ad_storage: 'denied' }}>
        <GtmNoScript gtmId="GTM-TEST123" />
        <Page />
      </GtmProvider>,
    );
    expect(html).toContain('<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-TEST123"');
    expect(html).toContain('data-gtm-name="newsletter"');
    expect(html).toContain('data-gtm-param-placement="footer"');
    expect(html).not.toContain('<script');
    expect(error).not.toHaveBeenCalled();
  });

  it('the server entry gives URL helpers that work without a DOM', async () => {
    const { gtmScriptUrl, isValidGtmId, sanitizeUrl } = await import('../src/server');
    expect(isValidGtmId('GTM-TEST123')).toBe(true);
    expect(gtmScriptUrl({ gtmId: 'GTM-TEST123' })).toContain('gtm.js?id=GTM-TEST123');
    expect(sanitizeUrl('https://a.com/?token=1')).toBe('https://a.com/');
  });
});
