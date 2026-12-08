/**
 * wonderful-gtm · tests for form tracking: listener, attributes, privacy, manual calls
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initGtm, isSensitiveField, looksLikeCardNumber, setFormConfig, trackFormSubmit } from '../src/core';
import { ID, addForm, cleanPage, events, layer, submit } from './helpers';

beforeEach(cleanPage);
afterEach(cleanPage);

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('automatic tracking', () => {
  it('sends one form_submit with the standard payload', () => {
    window.history.replaceState(null, '', '/pricing?utm_source=ad&token=abc');
    initGtm({ gtmId: ID });
    const form = addForm(`
      <form id="contact" name="contact-form" action="/api/lead?src=1#x" method="POST">
        <input name="email" type="email" value="jane@example.com" />
        <input name="email" type="email" value="again@example.com" />
        <textarea name="message">hi</textarea>
        <select name="plan"><option value="pro" selected>Pro</option></select>
        <input type="text" value="no name, not listed" />
        <input type="submit" name="go" value="Send" />
        <button name="btn">Send</button>
      </form>`);
    submit(form);

    const sent = events('form_submit');
    expect(sent).toHaveLength(1);
    const { timestamp, ...rest } = sent[0]!;
    expect(rest).toEqual({
      event: 'form_submit',
      form_id: 'contact',
      form_name: 'contact-form',
      form_action: 'http://localhost:3000/api/lead',
      form_method: 'post',
      form_fields: ['email', 'message', 'plan'],
      form_trigger: 'auto',
      page_path: '/pricing',
      page_location: 'http://localhost:3000/pricing?utm_source=ad',
    });
    expect(new Date(timestamp as string).toISOString()).toBe(timestamp);
  });

  it('never puts a field value in the payload by default', () => {
    initGtm({ gtmId: ID });
    submit(addForm('<form><input name="email" value="jane@example.com" /><input name="plan" value="pro-secret-value" /></form>'));
    const json = JSON.stringify(layer());
    expect(json).not.toContain('jane@example.com');
    expect(json).not.toContain('pro-secret-value');
    expect(events('form_submit')[0]).not.toHaveProperty('form_values');
  });

  it('uses the page URL as action and "get" as method when the form has neither', () => {
    window.history.replaceState(null, '', '/signup?step=2');
    initGtm({ gtmId: ID });
    submit(addForm('<form></form>'));
    expect(events('form_submit')[0]).toMatchObject({
      form_id: '',
      form_name: '',
      form_action: 'http://localhost:3000/signup',
      form_method: 'get',
      form_fields: [],
    });
  });

  it('reads attributes even when inputs shadow form.action, form.id and form.elements', () => {
    initGtm({ gtmId: ID });
    const form = addForm(`
      <form id="real-id" action="/real" method="post">
        <input name="action" value="x" /><input name="id" value="y" />
        <input name="elements" value="z" /><input name="method" value="w" />
      </form>`);
    submit(form);
    expect(events('form_submit')[0]).toMatchObject({
      form_id: 'real-id',
      form_action: 'http://localhost:3000/real',
      form_method: 'post',
      form_fields: ['action', 'id', 'elements', 'method'],
    });
  });

  it('covers forms added after init, with a single delegated listener', () => {
    const add = vi.spyOn(document, 'addEventListener');
    initGtm({ gtmId: ID });
    expect(add.mock.calls.filter(([type]) => type === 'submit')).toHaveLength(1);

    submit(addForm('<form id="late-1"></form>'));
    submit(addForm('<form id="late-2"></form>'));
    const nested = addForm('<div><section><form id="late-3"></form></section></div>');
    submit(nested);
    expect(events('form_submit').map((e) => e.form_id)).toEqual(['late-1', 'late-2', 'late-3']);
  });

  it('counts every submission of the same form', () => {
    initGtm({ gtmId: ID });
    const form = addForm('<form id="again"></form>');
    submit(form);
    submit(form);
    expect(events('form_submit')).toHaveLength(2);
  });

  it('still sends when a handler stops propagation', async () => {
    initGtm({ gtmId: ID });
    const form = addForm('<form id="stopper"></form>');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    submit(form);
    expect(events('form_submit')).toHaveLength(0); // waits for the fallback tick
    await tick();
    expect(events('form_submit')).toHaveLength(1);
  });

  it('sends exactly once when the event bubbles normally and the fallback tick runs', async () => {
    initGtm({ gtmId: ID });
    submit(addForm('<form></form>'));
    await tick();
    await tick();
    expect(events('form_submit')).toHaveLength(1);
  });

  it('works with requestSubmit and a handler that prevents the default', () => {
    initGtm({ gtmId: ID });
    const form = addForm('<form id="rs"><input name="a" /><button>go</button></form>');
    form.addEventListener('submit', (e) => e.preventDefault());
    form.requestSubmit();
    expect(events('form_submit').map((e) => e.form_id)).toEqual(['rs']);
  });

  it('ignores submit events from things that are not forms', () => {
    initGtm({ gtmId: ID });
    const div = document.createElement('div');
    document.body.appendChild(div);
    div.dispatchEvent(new Event('submit', { bubbles: true }));
    expect(events('form_submit')).toHaveLength(0);
  });

  it('skips dialog forms', () => {
    initGtm({ gtmId: ID });
    submit(addForm('<form method="dialog"></form>'));
    expect(events('form_submit')).toHaveLength(0);
  });

  it('does nothing with trackForms false, and manual calls still work', () => {
    initGtm({ gtmId: ID, trackForms: false });
    const form = addForm('<form id="f"></form>');
    submit(form);
    expect(events('form_submit')).toHaveLength(0);
    trackFormSubmit(form);
    expect(events('form_submit')).toHaveLength(1);
  });

  it('stops after the stop function ran', () => {
    const remove = vi.spyOn(document, 'removeEventListener');
    const stop = initGtm({ gtmId: ID });
    const form = addForm('<form></form>');
    stop();
    submit(form);
    expect(events('form_submit')).toHaveLength(0);
    expect(remove.mock.calls.filter(([type]) => type === 'submit')).toHaveLength(1);
  });
});

describe('global options', () => {
  it('uses a custom global event name', () => {
    initGtm({ gtmId: ID, formEvent: 'generate_lead' });
    submit(addForm('<form></form>'));
    expect(events('generate_lead')).toHaveLength(1);
    expect(events('form_submit')).toHaveLength(0);
  });

  it('merges formParams given as an object', () => {
    initGtm({ gtmId: ID, formParams: { site: 'shop', locale: 'en' } });
    submit(addForm('<form></form>'));
    expect(events('form_submit')[0]).toMatchObject({ site: 'shop', locale: 'en' });
  });

  it('calls formParams given as a function with the form', () => {
    const formParams = vi.fn((form: HTMLFormElement | null) => ({ section: form?.closest('section')?.id }));
    initGtm({ gtmId: ID, formParams });
    const form = addForm('<section id="footer"><form></form></section>');
    submit(form);
    expect(formParams).toHaveBeenCalledWith(form);
    expect(events('form_submit')[0]!.section).toBe('footer');
  });

  it('survives a formParams function that throws', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    initGtm({
      gtmId: ID,
      formParams: () => {
        throw new Error('boom');
      },
    });
    submit(addForm('<form id="ok"></form>'));
    expect(events('form_submit')[0]!.form_id).toBe('ok');
  });

  it('changes event name and params at runtime with setFormConfig', () => {
    initGtm({ gtmId: ID, formParams: { v: 1 } });
    const form = addForm('<form></form>');
    submit(form);

    setFormConfig({ formEvent: 'lead_form', formParams: { v: 2, experiment: 'B' } });
    submit(form);

    setFormConfig({ formEvent: undefined, formParams: undefined });
    submit(form);

    setFormConfig({ trackForms: false });
    submit(form);

    const all = layer().filter((item) => 'form_trigger' in item);
    expect(all.map((e) => [e.event, e.v, e.experiment])).toEqual([
      ['form_submit', 1, undefined],
      ['lead_form', 2, 'B'],
      ['form_submit', 1, undefined],
    ]);
  });

  it('runtime config set before init is kept', () => {
    setFormConfig({ formEvent: 'early_name' });
    initGtm({ gtmId: ID });
    submit(addForm('<form></form>'));
    expect(events('early_name')).toHaveLength(1);
  });

  it('skips forms that match ignoreSelector, or sit inside a match', () => {
    initGtm({ gtmId: ID, ignoreSelector: '.search, [role="search"]' });
    submit(addForm('<form class="search"></form>'));
    submit(addForm('<div role="search"><form></form></div>'));
    submit(addForm('<form id="kept"></form>'));
    expect(events('form_submit').map((e) => e.form_id)).toEqual(['kept']);
  });

  it('ignores a broken ignoreSelector instead of throwing', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    initGtm({ gtmId: ID, ignoreSelector: '###' });
    submit(addForm('<form></form>'));
    expect(events('form_submit')).toHaveLength(1);
  });

  it('removes developer listed query params from page_location', () => {
    window.history.replaceState(null, '', '/x?order_ref=77&q=1');
    initGtm({ gtmId: ID, sensitiveQueryParams: ['order_ref'] });
    submit(addForm('<form></form>'));
    expect(events('form_submit')[0]!.page_location).toBe('http://localhost:3000/x?q=1');
  });
});

describe('trackOn and trackPrevented', () => {
  const novalidate = '<form novalidate><input name="email" type="email" required value="" /></form>';

  it('trackOn "submit" (default) sends for a novalidate form with invalid fields', () => {
    initGtm({ gtmId: ID });
    submit(addForm(novalidate));
    expect(events('form_submit')).toHaveLength(1);
  });

  it('trackOn "valid" skips invalid forms and sends valid ones', () => {
    initGtm({ gtmId: ID, trackOn: 'valid' });
    const form = addForm(novalidate);
    const invalid = vi.fn();
    form.addEventListener('invalid', invalid, true);
    submit(form);
    expect(events('form_submit')).toHaveLength(0);
    expect(invalid).not.toHaveBeenCalled(); // the check must not fire invalid events

    form.querySelector('input')!.value = 'jane@example.com';
    submit(form);
    expect(events('form_submit')).toHaveLength(1);
  });

  it('sends prevented submissions by default (single page apps)', () => {
    initGtm({ gtmId: ID });
    const form = addForm('<form></form>');
    form.addEventListener('submit', (e) => e.preventDefault());
    submit(form);
    expect(events('form_submit')).toHaveLength(1);
  });

  it('trackPrevented false skips prevented submissions only', () => {
    initGtm({ gtmId: ID, trackPrevented: false });
    const blocked = addForm('<form id="blocked"></form>');
    blocked.addEventListener('submit', (e) => e.preventDefault());
    submit(blocked);
    submit(addForm('<form id="native"></form>'));
    expect(events('form_submit').map((e) => e.form_id)).toEqual(['native']);
  });
});

describe('data attributes', () => {
  beforeEach(() => {
    initGtm({ gtmId: ID, formParams: { source: 'global', keep: 'yes' } });
  });

  it('data-gtm-ignore skips the form', () => {
    submit(addForm('<form data-gtm-ignore></form>'));
    submit(addForm('<form data-gtm-ignore="true"></form>'));
    expect(events('form_submit')).toHaveLength(0);
  });

  it('data-gtm-ignore on a parent skips every form inside, "false" turns it off', () => {
    submit(addForm('<div data-gtm-ignore><form></form></div>'));
    expect(events('form_submit')).toHaveLength(0);
    submit(addForm('<form data-gtm-ignore="false"></form>'));
    expect(events('form_submit')).toHaveLength(1);
  });

  it('data-gtm-event overrides the event name for that form only', () => {
    submit(addForm('<form data-gtm-event="lead_form"></form>'));
    submit(addForm('<form></form>'));
    expect(events('lead_form')).toHaveLength(1);
    expect(events('form_submit')).toHaveLength(1);
  });

  it('data-gtm-name wins over name, aria-label and id', () => {
    submit(addForm('<form data-gtm-name="Newsletter" name="n" aria-label="a" id="i"></form>'));
    submit(addForm('<form aria-label="Search the site" id="i2"></form>'));
    submit(addForm('<form id="only-id"></form>'));
    expect(events('form_submit').map((e) => e.form_name)).toEqual(['Newsletter', 'Search the site', 'only-id']);
  });

  it('data-gtm-param-* become params and win over global params', () => {
    submit(addForm('<form data-gtm-param-plan="pro" data-gtm-param-plan-tier="annual" data-gtm-param-source="form"></form>'));
    expect(events('form_submit')[0]).toMatchObject({ plan: 'pro', plan_tier: 'annual', source: 'form', keep: 'yes' });
  });

  it('a param attribute cannot rename the event', () => {
    submit(addForm('<form data-gtm-param-event="hacked"></form>'));
    expect(events('form_submit')).toHaveLength(1);
    expect(events('hacked')).toHaveLength(0);
  });
});

describe('privacy', () => {
  const html = `
    <form>
      <input name="plan" value="pro" />
      <select name="country"><option value="ES" selected>Spain</option></select>
      <input name="email" value="jane@example.com" />
      <input name="password" type="password" value="hunter2" />
      <input name="pin_field" type="password" value="1234" />
      <input name="csrf_token" type="hidden" value="abc" />
      <input name="_internal" type="hidden" value="short" />
      <input name="blob" type="hidden" value="0123456789abcdef0123456789abcdef" />
      <input name="utm" type="hidden" value="spring" />
      <input name="card_number" value="1234" />
      <input name="pay" autocomplete="cc-number" value="5" />
      <input name="note" value="4242 4242 4242 4242" />
      <input name="cvv" value="123" />
      <input name="upload" type="file" />
      <input name="news" type="checkbox" checked />
      <input name="topics" type="checkbox" value="a" checked />
      <input name="topics" type="checkbox" value="b" />
      <input name="topics" type="checkbox" value="c" checked />
      <input name="size" type="radio" value="s" />
      <input name="size" type="radio" value="m" checked />
      <select name="tags" multiple><option value="x" selected>x</option><option value="y" selected>y</option><option value="z">z</option></select>
      <textarea name="long"></textarea>
    </form>`;

  it('sends values only for allow listed names', () => {
    initGtm({ gtmId: ID, includeFieldValues: ['plan', 'country'] });
    submit(addForm(html));
    const sent = events('form_submit')[0]!;
    expect(sent.form_values).toEqual({ plan: 'pro', country: 'ES' });
    expect(JSON.stringify(sent)).not.toContain('jane@example.com');
  });

  it('never sends password, token, hidden token, card like or file fields, even when allow listed', () => {
    initGtm({
      gtmId: ID,
      includeFieldValues: ['password', 'pin_field', 'csrf_token', '_internal', 'blob', 'card_number', 'pay', 'note', 'cvv', 'upload', 'utm'],
    });
    submit(addForm(html));
    const sent = events('form_submit')[0]!;
    expect(sent.form_values).toEqual({
      password: undefined,
      pin_field: undefined,
      csrf_token: undefined,
      _internal: undefined,
      blob: undefined,
      card_number: undefined,
      pay: undefined,
      note: undefined,
      cvv: undefined,
      upload: undefined,
      utm: 'spring', // a plain hidden field is fine when the developer asks for it
    });
    const json = JSON.stringify(sent);
    for (const secret of ['hunter2', '4242', '0123456789abcdef']) expect(json).not.toContain(secret);
  });

  it('reads checkboxes, radios and multi selects in a useful shape', () => {
    initGtm({ gtmId: ID, includeFieldValues: ['news', 'topics', 'size', 'tags'] });
    submit(addForm(html));
    expect(events('form_submit')[0]!.form_values).toEqual({ news: true, topics: ['a', 'c'], size: 'm', tags: ['x', 'y'] });
  });

  it('lists every allow listed name, as undefined when the form does not have it', () => {
    initGtm({ gtmId: ID, includeFieldValues: ['plan', 'country'] });
    submit(addForm('<form><input name="plan" value="basic" /></form>'));
    const values = events('form_submit')[0]!.form_values as Record<string, unknown>;
    expect(Object.keys(values)).toEqual(['plan', 'country']);
    expect(values).toEqual({ plan: 'basic', country: undefined });
  });

  it('cuts long values to 200 characters', () => {
    initGtm({ gtmId: ID, includeFieldValues: ['long'] });
    const form = addForm(html);
    form.querySelector('textarea')!.value = 'x '.repeat(300);
    submit(form);
    const values = events('form_submit')[0]!.form_values as Record<string, string>;
    expect(values.long).toHaveLength(200);
  });

  it('takes the value at submit time, before a handler resets the form', () => {
    initGtm({ gtmId: ID, includeFieldValues: ['plan'] });
    const form = addForm('<form><input name="plan" /></form>');
    form.querySelector('input')!.value = 'pro';
    form.addEventListener('submit', () => form.reset());
    submit(form);
    expect(events('form_submit')[0]!.form_values).toEqual({ plan: 'pro' });
  });

  it('the allow list can change at runtime', () => {
    initGtm({ gtmId: ID });
    const form = addForm('<form><input name="plan" value="pro" /></form>');
    setFormConfig({ includeFieldValues: ['plan'] });
    submit(form);
    expect(events('form_submit')[0]!.form_values).toEqual({ plan: 'pro' });
  });

  it('looksLikeCardNumber uses length and the Luhn check', () => {
    expect(looksLikeCardNumber('4242 4242 4242 4242')).toBe(true);
    expect(looksLikeCardNumber('4242-4242-4242-4242')).toBe(true);
    expect(looksLikeCardNumber('4242 4242 4242 4241')).toBe(false);
    expect(looksLikeCardNumber('12345')).toBe(false);
    expect(looksLikeCardNumber('hello')).toBe(false);
  });

  it('isSensitiveField flags by type, name and autocomplete', () => {
    const input = (attrs: string) => addForm(`<form><input ${attrs} /></form>`).querySelector('input')!;
    expect(isSensitiveField(input('type="password" name="x"'))).toBe(true);
    expect(isSensitiveField(input('name="authToken"'))).toBe(true);
    expect(isSensitiveField(input('name="x" autocomplete="cc-exp"'))).toBe(true);
    expect(isSensitiveField(input('name="x" autocomplete="one-time-code"'))).toBe(true);
    expect(isSensitiveField(input('name="otp"'))).toBe(true);
    expect(isSensitiveField(input('name="plan" value="pro"'))).toBe(false);
    expect(isSensitiveField(input('name="shipping" value="fast"'))).toBe(false);
  });
});

describe('manual tracking and double counting', () => {
  it('trackFormSubmit with a form element sends the full payload, marked manual', () => {
    initGtm({ gtmId: ID, trackForms: false });
    const form = addForm('<form id="signup" action="/join" method="post"><input name="email" /></form>');
    trackFormSubmit(form, { plan: 'pro' });
    expect(events('form_submit')[0]).toMatchObject({
      form_id: 'signup',
      form_name: 'signup',
      form_action: 'http://localhost:3000/join',
      form_method: 'post',
      form_fields: ['email'],
      form_trigger: 'manual',
      plan: 'pro',
    });
  });

  it('trackFormSubmit with a name sends every standard key', () => {
    initGtm({ gtmId: ID, formParams: (form) => ({ has_form: form !== null }) });
    trackFormSubmit('newsletter', { placement: 'footer' });
    const { timestamp, ...rest } = events('form_submit')[0]!;
    expect(typeof timestamp).toBe('string');
    expect(rest).toEqual({
      event: 'form_submit',
      form_id: '',
      form_name: 'newsletter',
      form_action: '',
      form_method: '',
      form_fields: [],
      form_trigger: 'manual',
      page_path: '/',
      page_location: 'http://localhost:3000/',
      has_form: false,
      placement: 'footer',
    });
  });

  it('manual params win over data attributes and global params; event param renames', () => {
    initGtm({ gtmId: ID, formParams: { a: 'global', b: 'global', c: 'global' } });
    const form = addForm('<form data-gtm-event="attr_event" data-gtm-param-b="attr" data-gtm-param-c="attr"></form>');
    trackFormSubmit(form, { c: 'manual' });
    trackFormSubmit(form, { event: 'signup_success' });
    expect(events('attr_event')[0]).toMatchObject({ a: 'global', b: 'attr', c: 'manual' });
    expect(events('signup_success')).toHaveLength(1);
  });

  it('applies the same privacy rules to manual calls', () => {
    initGtm({ gtmId: ID, includeFieldValues: ['plan', 'password'] });
    const form = addForm('<form><input name="plan" value="pro" /><input name="password" type="password" value="hunter2" /></form>');
    trackFormSubmit(form);
    expect(events('form_submit')[0]!.form_values).toEqual({ plan: 'pro', password: undefined });
  });

  it('warns and sends nothing without a form or a name', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    initGtm({ gtmId: ID });
    trackFormSubmit(null);
    trackFormSubmit('');
    expect(layer()).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('a manual call inside the submit handler replaces the automatic event', async () => {
    initGtm({ gtmId: ID });
    const form = addForm('<form id="f"></form>');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      trackFormSubmit(form, { plan: 'pro' });
    });
    submit(form);
    await tick();

    const sent = events('form_submit');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ form_trigger: 'manual', plan: 'pro' });
  });

  it('also replaces it when the handler stops propagation', async () => {
    initGtm({ gtmId: ID });
    const form = addForm('<form id="f"></form>');
    form.addEventListener('submit', (e) => {
      e.stopPropagation();
      trackFormSubmit(form);
    });
    submit(form);
    await tick();
    expect(events('form_submit').map((e) => e.form_trigger)).toEqual(['manual']);
  });

  it('a manual call by name inside the handler replaces the automatic event of the form with that name', () => {
    initGtm({ gtmId: ID });
    const form = addForm('<form data-gtm-name="newsletter"></form>');
    const other = addForm('<form id="other"></form>');
    form.addEventListener('submit', () => trackFormSubmit('newsletter'));
    submit(form);
    submit(other);
    expect(layer().filter((e) => 'form_trigger' in e).map((e) => [e.form_name, e.form_trigger])).toEqual([
      ['newsletter', 'manual'],
      ['other', 'auto'],
    ]);
  });

  it('stays at one event per submission over repeated submissions', () => {
    initGtm({ gtmId: ID });
    const form = addForm('<form id="f"></form>');
    form.addEventListener('submit', () => trackFormSubmit(form));
    submit(form);
    submit(form);
    submit(form);
    expect(events('form_submit').map((e) => e.form_trigger)).toEqual(['manual', 'manual', 'manual']);
  });

  it('a manual call for one form does not swallow the automatic event of another', () => {
    initGtm({ gtmId: ID });
    const a = addForm('<form id="a"></form>');
    const b = addForm('<form id="b"></form>');
    a.addEventListener('submit', () => trackFormSubmit(b));
    submit(a);
    expect(events('form_submit').map((e) => [e.form_id, e.form_trigger])).toEqual([
      ['b', 'manual'],
      ['a', 'auto'],
    ]);
  });

  it('data-gtm-manual turns the automatic event off, so a late manual call is the only event', async () => {
    initGtm({ gtmId: ID });
    const form = addForm('<form id="async" data-gtm-manual></form>');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      await tick(); // pretend to wait for the server
      trackFormSubmit(form, { result: 'ok' });
    });
    submit(form);
    expect(events('form_submit')).toHaveLength(0);
    await tick();
    await tick();
    expect(events('form_submit')).toHaveLength(1);
    expect(events('form_submit')[0]).toMatchObject({ form_trigger: 'manual', result: 'ok' });
  });

  it('a late manual call without the attribute double counts once, warns, then heals', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    initGtm({ gtmId: ID });
    const form = addForm('<form id="late"></form>');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      await tick();
      trackFormSubmit(form);
    });

    submit(form);
    await tick();
    await tick();
    expect(events('form_submit').map((e) => e.form_trigger)).toEqual(['auto', 'manual']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toMatch(/counted twice/);
    expect(warn.mock.calls[0]![0]).toMatch(/data-gtm-manual/);

    // The form is now known as manual: later submissions are counted once.
    submit(form);
    await tick();
    await tick();
    expect(events('form_submit').map((e) => e.form_trigger)).toEqual(['auto', 'manual', 'manual']);
  });

  it('once a name is tracked manually, forms with that name are left to the developer', () => {
    initGtm({ gtmId: ID });
    trackFormSubmit('checkout');
    submit(addForm('<form name="checkout"></form>'));
    expect(events('form_submit')).toHaveLength(1);
  });
});
