/**
 * wonderful-gtm · tests for the React layer: provider, StrictMode, hooks, TrackedForm
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useEffect, useLayoutEffect, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GtmNoScript, GtmProvider, TrackedForm, useGtm, useTrackedForm } from '../src';
import { ID, addForm, cleanPage, commands, events, gtmScripts, layer, submit } from './helpers';

beforeEach(cleanPage);
afterEach(() => {
  cleanup();
  cleanPage();
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const submitListenerCalls = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.filter(([type]) => type === 'submit').length;

describe('<GtmProvider>', () => {
  it('loads GTM once and renders its children without a wrapper element', () => {
    const { container } = render(
      <GtmProvider gtmId={ID}>
        <p>app</p>
      </GtmProvider>,
    );
    expect(container.innerHTML).toBe('<p>app</p>');
    expect(gtmScripts()).toHaveLength(1);
    expect(layer()[0]!.event).toBe('gtm.js');
  });

  it('under StrictMode: one script, one gtm.start, one event per submission', () => {
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    render(
      <StrictMode>
        <GtmProvider gtmId={ID} defaultConsent={{ ad_storage: 'denied' }}>
          <form data-testid="f" onSubmit={(e) => e.preventDefault()} />
        </GtmProvider>
      </StrictMode>,
    );
    expect(gtmScripts()).toHaveLength(1);
    expect(events('gtm.js')).toHaveLength(1);
    expect(commands()).toHaveLength(1);
    // StrictMode mounts, unmounts and mounts again: two adds, one remove, one live listener.
    expect(submitListenerCalls(add) - submitListenerCalls(remove)).toBe(1);

    fireEvent.submit(screen.getByTestId('f'));
    expect(events('form_submit')).toHaveLength(1);
  });

  it('several providers: one script per container, one listener, one event', () => {
    render(
      <GtmProvider gtmId={ID}>
        <GtmProvider gtmId={ID}>
          <form data-testid="f" onSubmit={(e) => e.preventDefault()} />
        </GtmProvider>
        <GtmProvider gtmId={ID} />
      </GtmProvider>,
    );
    expect(gtmScripts()).toHaveLength(1);
    expect(events('gtm.js')).toHaveLength(1);
    fireEvent.submit(screen.getByTestId('f'));
    expect(events('form_submit')).toHaveLength(1);
  });

  it('keeps tracking while one of two providers is still mounted', () => {
    function Two({ both }: { both: boolean }) {
      return (
        <>
          <GtmProvider gtmId={ID} />
          {both && <GtmProvider gtmId={ID} />}
        </>
      );
    }
    const view = render(<Two both />);
    view.rerender(<Two both={false} />);
    submit(addForm('<form></form>'));
    expect(events('form_submit')).toHaveLength(1);
  });

  it('tracks forms rendered after mount (route change, modal)', () => {
    function App() {
      const [open, setOpen] = useState(false);
      return (
        <GtmProvider gtmId={ID}>
          <button onClick={() => setOpen(true)}>open</button>
          {open && <form data-testid="modal-form" id="in-modal" onSubmit={(e) => e.preventDefault()} />}
        </GtmProvider>
      );
    }
    render(<App />);
    fireEvent.click(screen.getByText('open'));
    fireEvent.submit(screen.getByTestId('modal-form'));
    expect(events('form_submit').map((e) => e.form_id)).toEqual(['in-modal']);
  });

  it('tracks forms outside the React tree too', () => {
    render(<GtmProvider gtmId={ID} />);
    submit(addForm('<form id="plain-html"></form>'));
    expect(events('form_submit').map((e) => e.form_id)).toEqual(['plain-html']);
  });

  it('removes the listeners on unmount and leaves the script in place', () => {
    const view = render(<GtmProvider gtmId={ID} />);
    const form = addForm('<form></form>');
    view.unmount();
    submit(form);
    expect(events('form_submit')).toHaveLength(0);
    expect(gtmScripts()).toHaveLength(1);
  });

  it('remounting after unmount does not inject a second script', () => {
    render(<GtmProvider gtmId={ID} />).unmount();
    render(<GtmProvider gtmId={ID} />);
    expect(gtmScripts()).toHaveLength(1);
    expect(events('gtm.js')).toHaveLength(1);
    submit(addForm('<form></form>'));
    expect(events('form_submit')).toHaveLength(1);
  });

  it('enabled false: no script, no data layer, no events. Turning it on starts everything', () => {
    function Child() {
      const { pushEvent } = useGtm();
      return <button onClick={() => pushEvent('click_cta')}>cta</button>;
    }
    const tree = (enabled: boolean) => (
      <GtmProvider gtmId={ID} enabled={enabled}>
        <Child />
        <form data-testid="f" onSubmit={(e) => e.preventDefault()} />
      </GtmProvider>
    );
    const view = render(tree(false));
    fireEvent.click(screen.getByText('cta'));
    fireEvent.submit(screen.getByTestId('f'));
    expect(gtmScripts()).toHaveLength(0);
    expect(window.dataLayer).toBeUndefined();

    view.rerender(tree(true));
    fireEvent.click(screen.getByText('cta'));
    fireEvent.submit(screen.getByTestId('f'));
    expect(gtmScripts()).toHaveLength(1);
    expect(layer().map((e) => e.event)).toEqual(['gtm.js', 'click_cta', 'form_submit']);

    view.rerender(tree(false));
    fireEvent.submit(screen.getByTestId('f'));
    expect(events('form_submit')).toHaveLength(1);
  });

  it('applies changed props to the next event without reloading GTM', () => {
    const tree = (formEvent: string, variant: string) => (
      <GtmProvider gtmId={ID} formEvent={formEvent} formParams={() => ({ variant })}>
        <form data-testid="f" onSubmit={(e) => e.preventDefault()} />
      </GtmProvider>
    );
    const view = render(tree('form_submit', 'A'));
    fireEvent.submit(screen.getByTestId('f'));
    view.rerender(tree('lead_form', 'B'));
    fireEvent.submit(screen.getByTestId('f'));

    expect(events('form_submit')[0]!.variant).toBe('A');
    expect(events('lead_form')[0]!.variant).toBe('B');
    expect(gtmScripts()).toHaveLength(1);
    expect(events('gtm.js')).toHaveLength(1);
  });

  it('events sent from child effects on first mount land after gtm.start, in order', () => {
    function Child() {
      const { pushEvent } = useGtm();
      useLayoutEffect(() => pushEvent('child_layout_effect'), [pushEvent]);
      useEffect(() => pushEvent('child_effect'), [pushEvent]);
      return null;
    }
    render(
      <GtmProvider gtmId={ID} defaultConsent={{ analytics_storage: 'denied' }}>
        <Child />
      </GtmProvider>,
    );
    expect(commands()[0]!.slice(0, 2)).toEqual(['consent', 'default']);
    expect(layer().slice(1).map((e) => e.event)).toEqual(['gtm.js', 'child_layout_effect', 'child_effect']);
  });

  it('warns about a bad id in development', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(<GtmProvider gtmId="G-12345678" />);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toMatch(/not a Tag Manager container id/);
    expect(gtmScripts()).toHaveLength(0);
  });
});

describe('useGtm', () => {
  it('returns the same stable functions on every render', () => {
    const seen: unknown[] = [];
    function Probe() {
      seen.push(useGtm());
      const [, setN] = useState(0);
      return <button onClick={() => setN((n) => n + 1)}>again</button>;
    }
    render(
      <GtmProvider gtmId={ID}>
        <Probe />
      </GtmProvider>,
    );
    fireEvent.click(screen.getByText('again'));
    expect(seen.length).toBeGreaterThan(1);
    expect(new Set(seen).size).toBe(1);
  });

  it('pushEvent, setConsent and setFormConfig work from a component', () => {
    function Panel() {
      const { pushEvent, setConsent, setFormConfig } = useGtm();
      return (
        <>
          <button onClick={() => pushEvent('sign_up', { method: 'email' })}>sign</button>
          <button onClick={() => setConsent({ analytics_storage: 'granted' })}>consent</button>
          <button onClick={() => setFormConfig({ formEvent: 'lead_form', formParams: { step: 2 } })}>config</button>
          <form data-testid="f" onSubmit={(e) => e.preventDefault()} />
        </>
      );
    }
    render(
      <GtmProvider gtmId={ID}>
        <Panel />
      </GtmProvider>,
    );
    fireEvent.click(screen.getByText('sign'));
    fireEvent.click(screen.getByText('consent'));
    fireEvent.click(screen.getByText('config'));
    fireEvent.submit(screen.getByTestId('f'));

    expect(events('sign_up')[0]).toEqual({ method: 'email', event: 'sign_up' });
    expect(commands()).toEqual([['consent', 'update', { analytics_storage: 'granted' }]]);
    expect(events('lead_form')[0]!.step).toBe(2);
  });

  it('runtime config survives a provider re-render', () => {
    function App({ n }: { n: number }) {
      const { setFormConfig } = useGtm();
      return (
        <GtmProvider gtmId={ID} formEvent="from_props">
          <button onClick={() => setFormConfig({ formEvent: 'from_runtime' })}>set {n}</button>
          <form data-testid="f" onSubmit={(e) => e.preventDefault()} />
        </GtmProvider>
      );
    }
    const view = render(<App n={1} />);
    fireEvent.click(screen.getByText('set 1'));
    view.rerender(<App n={2} />);
    fireEvent.submit(screen.getByTestId('f'));
    expect(events('from_runtime')).toHaveLength(1);
    expect(events('from_props')).toHaveLength(0);
  });

  it('trackFormSubmit in a React onSubmit handler gives one event, not two', async () => {
    function Signup() {
      const { trackFormSubmit } = useGtm();
      return (
        <form
          data-testid="f"
          id="signup"
          onSubmit={(e) => {
            e.preventDefault();
            trackFormSubmit(e.currentTarget, { plan: 'pro' });
          }}
        />
      );
    }
    render(
      <StrictMode>
        <GtmProvider gtmId={ID}>
          <Signup />
        </GtmProvider>
      </StrictMode>,
    );
    fireEvent.submit(screen.getByTestId('f'));
    fireEvent.submit(screen.getByTestId('f'));
    await act(tick);
    expect(events('form_submit').map((e) => [e.form_trigger, e.plan])).toEqual([
      ['manual', 'pro'],
      ['manual', 'pro'],
    ]);
  });
});

describe('useTrackedForm', () => {
  function AsyncForm({ onDone }: { onDone?: () => void }) {
    const tracked = useTrackedForm({ name: 'signup', event: 'sign_up_form', params: { flow: 'onboarding' } });
    return (
      <form
        ref={tracked.ref}
        data-testid="f"
        onSubmit={async (e) => {
          e.preventDefault();
          await tick(); // the request
          tracked.track({ plan: 'pro' });
          onDone?.();
        }}
      >
        <input name="email" defaultValue="jane@example.com" />
      </form>
    );
  }

  it('marks the form as manual and sends one event when track() is called', async () => {
    const done = vi.fn();
    render(
      <StrictMode>
        <GtmProvider gtmId={ID}>
          <AsyncForm onDone={done} />
        </GtmProvider>
      </StrictMode>,
    );
    const form = screen.getByTestId('f');
    expect(form.hasAttribute('data-gtm-manual')).toBe(true);
    expect(form.getAttribute('data-gtm-name')).toBe('signup');

    fireEvent.submit(form);
    expect(layer().filter((e) => 'form_trigger' in e)).toHaveLength(0); // nothing on submit
    await act(async () => {
      await tick();
      await tick();
    });
    expect(done).toHaveBeenCalledTimes(1);

    const sent = layer().filter((e) => 'form_trigger' in e);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      event: 'sign_up_form',
      form_name: 'signup',
      form_fields: ['email'],
      form_trigger: 'manual',
      flow: 'onboarding',
      plan: 'pro',
    });
  });

  it('keeps ref and track stable between renders', () => {
    const seen: ReturnType<typeof useTrackedForm>[] = [];
    function Probe({ n }: { n: number }) {
      seen.push(useTrackedForm({ name: `form-${n}` }));
      return null;
    }
    const view = render(<Probe n={1} />);
    view.rerender(<Probe n={2} />);
    expect(seen[0]!.ref).toBe(seen[1]!.ref);
    expect(seen[0]!.track).toBe(seen[1]!.track);
  });

  it('track() falls back to the name when the form is not mounted', () => {
    function NoForm() {
      const tracked = useTrackedForm({ name: 'ghost' });
      return <button onClick={() => tracked.track()}>send</button>;
    }
    render(
      <GtmProvider gtmId={ID}>
        <NoForm />
      </GtmProvider>,
    );
    fireEvent.click(screen.getByText('send'));
    expect(events('form_submit')[0]).toMatchObject({ form_name: 'ghost', form_trigger: 'manual' });
  });
});

describe('<TrackedForm>', () => {
  it('renders the data attributes and passes form props and ref through', () => {
    let node: HTMLFormElement | null = null;
    render(
      <TrackedForm
        ref={(el) => {
          node = el;
        }}
        gtmName="newsletter"
        gtmEvent="lead_form"
        gtmParams={{ placement: 'footer', planTier: 'annual', count: 3, skip: undefined }}
        className="box"
        action="/subscribe"
      >
        <input name="email" />
      </TrackedForm>,
    );
    const form = node as unknown as HTMLFormElement;
    expect(form.tagName).toBe('FORM');
    expect(form.className).toBe('box');
    expect(form.getAttribute('action')).toBe('/subscribe');
    expect(form.getAttribute('data-gtm-name')).toBe('newsletter');
    expect(form.getAttribute('data-gtm-event')).toBe('lead_form');
    expect(form.getAttribute('data-gtm-param-placement')).toBe('footer');
    expect(form.getAttribute('data-gtm-param-plan-tier')).toBe('annual');
    expect(form.getAttribute('data-gtm-param-count')).toBe('3');
    expect(form.hasAttribute('data-gtm-param-skip')).toBe(false);
    expect(form.hasAttribute('data-gtm-ignore')).toBe(false);
  });

  it('is picked up by the automatic listener with its name, event and params', () => {
    render(
      <GtmProvider gtmId={ID}>
        <TrackedForm data-testid="f" gtmName="newsletter" gtmEvent="lead_form" gtmParams={{ planTier: 'annual' }} onSubmit={(e) => e.preventDefault()} />
      </GtmProvider>,
    );
    fireEvent.submit(screen.getByTestId('f'));
    expect(events('lead_form')[0]).toMatchObject({ form_name: 'newsletter', plan_tier: 'annual', form_trigger: 'auto' });
  });

  it('gtmIgnore and gtmManual switch the automatic event off', () => {
    render(
      <GtmProvider gtmId={ID}>
        <TrackedForm data-testid="a" gtmIgnore onSubmit={(e) => e.preventDefault()} />
        <TrackedForm data-testid="b" gtmManual onSubmit={(e) => e.preventDefault()} />
      </GtmProvider>,
    );
    fireEvent.submit(screen.getByTestId('a'));
    fireEvent.submit(screen.getByTestId('b'));
    expect(events('form_submit')).toHaveLength(0);
  });
});

describe('<GtmNoScript>', () => {
  it('renders the noscript iframe for a valid id', () => {
    // React only fills <noscript> when rendering on the server, so check the HTML string.
    const html = renderToStaticMarkup(<GtmNoScript gtmId={ID} auth="A" preview="env-2" />);
    expect(html).toBe(
      `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${ID}&amp;gtm_auth=A&amp;gtm_preview=env-2&amp;gtm_cookies_win=x" ` +
        'height="0" width="0" title="Google Tag Manager" style="display:none;visibility:hidden"></iframe></noscript>',
    );
  });

  it('renders nothing for an invalid id', () => {
    const { container } = render(<GtmNoScript gtmId="<script>" />);
    expect(container.innerHTML).toBe('');
  });
});
