/**
 * wonderful-gtm · form tracking (delegated submit listener, payload, privacy, manual calls)
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
import { push } from './datalayer';
import { defined, effective, getState, warnOnce, type GtmState, type ResolvedOptions } from './state';
import type { FieldValue, FormSubmitPayload, GtmFormOptions, GtmParams } from './types';
import { sanitizeUrl, stripQuery } from './url';

/* -------------------------------------------------------------------------- */
/* Privacy rules                                                              */
/* -------------------------------------------------------------------------- */

/** Field names (or autocomplete tokens) that are never sent, even when allow listed. */
const SENSITIVE_FIELD =
  /passw|pwd|secret|token|csrf|xsrf|nonce|otp|one.?time|ssn|social.?sec|api.?key|auth|session|card|cc.?(num|exp|cvc|csc|name)|cvv|cvc|csc|iban|routing|account.?(num|no)|(^|[-_.])pin$/i;

/** Longest field value we send. Longer text is cut. */
const MAX_VALUE_LENGTH = 200;
/** Most field names listed in `form_fields`. */
const MAX_FIELDS = 100;

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** True for 13 to 19 digits that pass the Luhn check, which is what card numbers look like. */
export function looksLikeCardNumber(value: string): boolean {
  const digits = value.replace(/[\s-]/g, '');
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = digits.charCodeAt(i) - 48;
    if (double) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    double = !double;
  }
  return sum % 10 === 0;
}

/**
 * Decides if a field value must stay on the page no matter what the allow list says.
 *
 * ```
 * ┌──────────────────────────────────────────────┬─────────┐
 * │ field                                        │ value   │
 * ├──────────────────────────────────────────────┼─────────┤
 * │ type="password" or type="file"               │ blocked │
 * │ name or autocomplete looks sensitive         │ blocked │
 * │   (password, token, csrf, card, cvv, ssn...) │         │
 * │ autocomplete starts with "cc-"               │ blocked │
 * │ type="hidden" with name starting "_"         │ blocked │
 * │ type="hidden" with a long opaque value       │ blocked │
 * │ value looks like a card number (Luhn)        │ blocked │
 * │ anything else, when its name is allow listed │ sent    │
 * └──────────────────────────────────────────────┴─────────┘
 * ```
 */
export function isSensitiveField(control: Control): boolean {
  const type = (control.getAttribute('type') || '').toLowerCase();
  const name = control.getAttribute('name') || '';
  const autocomplete = (control.getAttribute('autocomplete') || '').toLowerCase();
  if (type === 'password' || type === 'file') return true;
  if (SENSITIVE_FIELD.test(name) || SENSITIVE_FIELD.test(autocomplete)) return true;
  if (/(^|\s)cc-/.test(autocomplete)) return true;
  const value = typeof control.value === 'string' ? control.value : '';
  if (type === 'hidden') {
    // Framework internals (_csrf, __VIEWSTATE) and opaque blobs are tokens in practice.
    if (name.startsWith('_')) return true;
    if (value.length >= 32 && !/\s/.test(value)) return true;
  }
  return looksLikeCardNumber(value);
}

/* -------------------------------------------------------------------------- */
/* Reading a form                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Lists the controls of a form.
 * `form.elements` can be shadowed by an input named "elements", so the getter is taken
 * from the prototype. That also keeps fields linked from outside with the `form` attribute.
 */
function controlsOf(form: HTMLFormElement): Control[] {
  let list: ArrayLike<Element> | undefined;
  try {
    const proto = form.ownerDocument.defaultView?.HTMLFormElement?.prototype;
    const getter = proto && Object.getOwnPropertyDescriptor(proto, 'elements')?.get;
    list = getter ? (getter.call(form) as ArrayLike<Element>) : undefined;
  } catch {
    list = undefined;
  }
  list ??= form.querySelectorAll('input, select, textarea');
  return Array.from(list).filter((el): el is Control => /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName));
}

const BUTTON_TYPES = new Set(['submit', 'button', 'reset', 'image']);

function isButton(control: Control): boolean {
  return control.tagName === 'INPUT' && BUTTON_TYPES.has((control.getAttribute('type') || '').toLowerCase());
}

/** Names of the form's fields, in DOM order, without duplicates and without buttons. */
function fieldNames(controls: Control[]): string[] {
  const names: string[] = [];
  for (const control of controls) {
    const name = control.getAttribute('name');
    if (!name || isButton(control) || names.includes(name)) continue;
    names.push(name);
    if (names.length >= MAX_FIELDS) break;
  }
  return names;
}

function clip(value: string): string {
  return value.length > MAX_VALUE_LENGTH ? value.slice(0, MAX_VALUE_LENGTH) : value;
}

/** Reads the value of all controls that share one field name. */
function readValue(group: Control[]): FieldValue | undefined {
  const first = group[0];
  if (!first) return undefined;
  const type = (first.getAttribute('type') || '').toLowerCase();
  if (first.tagName === 'INPUT' && type === 'checkbox') {
    const boxes = group as HTMLInputElement[];
    // One checkbox is a yes/no answer. Several with one name are a multi choice.
    if (boxes.length === 1) return boxes[0]?.checked ?? false;
    return boxes.filter((box) => box.checked).map((box) => clip(box.value));
  }
  if (first.tagName === 'INPUT' && type === 'radio') {
    const checked = (group as HTMLInputElement[]).find((radio) => radio.checked);
    return checked ? clip(checked.value) : undefined;
  }
  if (first.tagName === 'SELECT' && (first as HTMLSelectElement).multiple) {
    return Array.from((first as HTMLSelectElement).selectedOptions).map((option) => clip(option.value));
  }
  return clip(String(first.value ?? ''));
}

/**
 * Builds `form_values` for the allow listed names.
 * Every allow listed name is always present, as `undefined` when the form has no such
 * field or the field is blocked. GTM keeps old keys between events, so an explicit
 * `undefined` is what stops a value from one form showing up on the next form's event.
 */
function fieldValues(controls: Control[], allow: readonly string[]): Record<string, FieldValue | undefined> | undefined {
  if (allow.length === 0) return undefined;
  const values: Record<string, FieldValue | undefined> = {};
  for (const name of allow) {
    const group = controls.filter((control) => control.getAttribute('name') === name && !isButton(control));
    values[name] = group.length > 0 && !group.some(isSensitiveField) ? readValue(group) : undefined;
  }
  return values;
}

/** Picks the name used for `form_name`: data-gtm-name, then name, aria-label, id. */
export function formNameOf(form: HTMLFormElement): string {
  return (
    form.getAttribute('data-gtm-name') ||
    form.getAttribute('name') ||
    form.getAttribute('aria-label') ||
    form.getAttribute('id') ||
    ''
  );
}

const PARAM_PREFIX = 'data-gtm-param-';

/** Turns `data-gtm-param-plan-tier="pro"` into `{ plan_tier: 'pro' }`. */
function attributeParams(form: HTMLFormElement): GtmParams {
  const params: GtmParams = {};
  for (const attr of Array.from(form.attributes)) {
    if (!attr.name.startsWith(PARAM_PREFIX)) continue;
    const key = attr.name.slice(PARAM_PREFIX.length).replace(/-/g, '_');
    if (key) params[key] = attr.value;
  }
  return params;
}

function globalParams(options: ResolvedOptions, form: HTMLFormElement | null): GtmParams {
  const source = options.formParams;
  if (!source) return {};
  if (typeof source !== 'function') return source;
  try {
    return source(form) ?? {};
  } catch (error) {
    // A broken callback must never break the site's form.
    warnOnce(`formParams threw an error and was ignored: ${String(error)}`);
    return {};
  }
}

/**
 * Builds the data layer object for one form submission.
 *
 * Later sources win:
 *
 * ```
 *   standard keys  <  formParams  <  data-gtm-param-*  <  params of trackFormSubmit()
 * ```
 *
 * @param form The form element, or `null` when only a name is known.
 * @param options The options in force.
 * @param trigger `'auto'` from the listener, `'manual'` from `trackFormSubmit`.
 * @param name Form name to use when there is no element.
 * @param params Params of the manual call.
 */
export function buildFormPayload(
  form: HTMLFormElement | null,
  options: ResolvedOptions,
  trigger: 'auto' | 'manual',
  name = '',
  params: GtmParams = {},
): FormSubmitPayload {
  const here = window.location.href;
  const controls = form ? controlsOf(form) : [];
  const { event: manualEvent, ...manualParams } = params;
  const event =
    (typeof manualEvent === 'string' && manualEvent) ||
    form?.getAttribute('data-gtm-event') ||
    options.formEvent ||
    'form_submit';

  const payload: FormSubmitPayload = {
    event,
    form_id: form?.getAttribute('id') || '',
    form_name: form ? formNameOf(form) || name : name,
    // Read attributes, not properties: an input named "action" would shadow form.action.
    form_action: form ? stripQuery(form.getAttribute('action') || here, here) : '',
    form_method: form ? (form.getAttribute('method') || 'get').toLowerCase() : '',
    form_fields: fieldNames(controls),
    form_trigger: trigger,
    page_path: window.location.pathname,
    page_location: sanitizeUrl(here, options.sensitiveQueryParams),
    timestamp: new Date().toISOString(),
  };
  const values = fieldValues(controls, options.includeFieldValues);
  if (values) payload.form_values = values;

  return {
    ...payload,
    ...globalParams(options, form),
    ...(form ? attributeParams(form) : {}),
    ...manualParams,
    // The event name is decided above and must not be overwritten by a stray param.
    event,
  };
}

/* -------------------------------------------------------------------------- */
/* Automatic tracking                                                         */
/* -------------------------------------------------------------------------- */

function flagOn(el: Element, attribute: string): boolean {
  return el.hasAttribute(attribute) && el.getAttribute(attribute) !== 'false';
}

function matchesIgnore(form: HTMLFormElement, selector: string | undefined): boolean {
  if (!selector) return false;
  try {
    return form.closest(selector) !== null;
  } catch {
    warnOnce(`ignoreSelector "${selector}" is not a valid CSS selector and was ignored.`);
    return false;
  }
}

/** True when every field passes HTML constraint validation. Fires no `invalid` events. */
function constraintsPass(form: HTMLFormElement): boolean {
  return controlsOf(form).every((control) => !control.willValidate || control.validity.valid);
}

/** Should the automatic listener leave this form alone? */
function shouldSkip(state: GtmState, options: ResolvedOptions, form: HTMLFormElement): boolean {
  const ignored = form.closest('[data-gtm-ignore]');
  if (ignored && flagOn(ignored, 'data-gtm-ignore')) return true;
  if (flagOn(form, 'data-gtm-manual')) return true;
  if (matchesIgnore(form, options.ignoreSelector)) return true;
  // method="dialog" only closes a <dialog>. Nothing is submitted.
  if ((form.getAttribute('method') || '').toLowerCase() === 'dialog') return true;
  if (state.manualForms.has(form)) return true;
  const name = formNameOf(form);
  if (name && state.manualNames.has(name)) return true;
  if (options.trackOn === 'valid' && !constraintsPass(form)) return true;
  return false;
}

/**
 * Capture phase: runs before any handler of the page.
 * It takes a snapshot of the form now, because a handler may reset or remove the form.
 */
function onCapture(event: Event): void {
  const state = getState();
  if (!state || state.status !== 'on') return;
  const options = effective(state);
  if (!options.trackForms) return;
  const form = event.target as HTMLFormElement | null;
  if (!form || form.tagName !== 'FORM' || state.pending.has(event)) return;
  try {
    if (shouldSkip(state, options, form)) return;
    state.pending.set(event, {
      form,
      name: formNameOf(form),
      payload: buildFormPayload(form, options, 'auto'),
      claimed: false,
    });
  } catch (error) {
    warnOnce(`Could not read a submitted form: ${String(error)}`);
    return;
  }
  // Safety net for handlers that call stopPropagation(): the bubble listener below
  // never sees those events, so settle them on the next tick instead.
  setTimeout(() => settle(event), 0);
}

/** Bubble phase on `window`: the last stop of the event, after every handler ran. */
function onBubble(event: Event): void {
  settle(event);
}

/** Sends or drops a pending submission. Runs once per event. */
function settle(event: Event): void {
  const state = getState();
  const record = state?.pending.get(event);
  if (!state || !record) return;
  state.pending.delete(event);
  if (record.claimed) return; // trackFormSubmit already sent this one
  if (state.status !== 'on') return;
  const options = effective(state);
  if (!options.trackPrevented && event.defaultPrevented) return;
  state.lastAuto.set(record.form, Date.now());
  push(record.payload);
}

/**
 * Attaches the two delegated listeners. Returns a function that removes them.
 *
 * One submission, step by step:
 *
 * ```
 *  user submits <form>
 *        │
 *        ▼
 *  document, capture   onCapture: skip rules, build payload, keep it as "pending"
 *        │
 *        ▼
 *  form handlers       your onSubmit runs. If it calls trackFormSubmit(form),
 *        │             the pending entry is marked "claimed" and the manual
 *        │             event is the one that is sent.
 *        ▼
 *  window, bubble      settle: claimed? drop. Otherwise push to the data layer.
 *        │
 *        ▼
 *  setTimeout(0)       settle again, only matters when a handler stopped
 *                      propagation and the bubble step never ran.
 * ```
 *
 * The listeners sit on `document` and `window`, so forms added later (route changes,
 * modals) are covered without any extra work.
 */
export function attachFormListeners(): () => void {
  document.addEventListener('submit', onCapture, true);
  window.addEventListener('submit', onBubble, false);
  return () => {
    document.removeEventListener('submit', onCapture, true);
    window.removeEventListener('submit', onBubble, false);
  };
}

/* -------------------------------------------------------------------------- */
/* Manual tracking                                                            */
/* -------------------------------------------------------------------------- */

/** How long after an automatic event a manual one for the same form counts as a duplicate. */
const DOUBLE_WINDOW_MS = 30_000;

/**
 * Sends the form event by hand. Use it for forms you handle in JavaScript
 * (react-hook-form, fetch) and when you want the event on success, not on submit.
 *
 * It never double counts with the automatic listener when you call it inside the submit
 * handler: the automatic event for that submission is dropped. When you call it later
 * (after an `await`), mark the form with `data-gtm-manual` or use `useTrackedForm()`,
 * because by then the automatic event has already been sent.
 *
 * @param formOrName The form element, or a name when there is no element at hand.
 * @param params Extra params. A string `event` key overrides the event name.
 * @example
 * function onSubmit(e: React.FormEvent<HTMLFormElement>) {
 *   e.preventDefault();
 *   trackFormSubmit(e.currentTarget, { plan: 'pro' });
 * }
 */
export function trackFormSubmit(formOrName: HTMLFormElement | string | null | undefined, params?: GtmParams): void {
  const state = getState();
  if (!state || state.status === 'off') return;
  const form = formOrName && typeof formOrName === 'object' && formOrName.tagName === 'FORM' ? formOrName : null;
  const name = typeof formOrName === 'string' ? formOrName : form ? formNameOf(form) : '';
  if (!form && !name) {
    warnOnce('trackFormSubmit needs a form element or a form name.');
    return;
  }

  // 1. Take over any submission of this form that the listener is still holding.
  for (const record of state.pending.values()) {
    if ((form && record.form === form) || (name !== '' && record.name === name)) record.claimed = true;
  }

  // 2. The automatic event already went out (manual call came after an await).
  //    Nothing can take it back, so tell the developer how to avoid it.
  if (form) {
    const last = state.lastAuto.get(form);
    if (last !== undefined && Date.now() - last < DOUBLE_WINDOW_MS) {
      warnOnce(
        `Form "${name || form.getAttribute('id') || '(no name)'}" was counted twice: once by the automatic listener and once by trackFormSubmit(). ` +
          'Add data-gtm-manual to the form or use useTrackedForm(), so only your manual call counts.',
      );
    }
  }

  // 3. From now on this form is the developer's. The listener skips it.
  if (form) state.manualForms.add(form);
  if (name) state.manualNames.add(name);

  push(buildFormPayload(form, effective(state), 'manual', name, params));
}

/**
 * Changes form tracking options at runtime, for every later submission.
 * Pass `undefined` for a key to go back to the value from `<GtmProvider>` / `initGtm`.
 *
 * @param options The options to change.
 * @example
 * setFormConfig({ formEvent: 'lead_form', formParams: { experiment: 'B' } });
 */
export function setFormConfig(options: Partial<GtmFormOptions>): void {
  const state = getState();
  if (!state) return;
  const next = { ...state.overrides, ...options };
  state.overrides = defined(next);
}
