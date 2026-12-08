/**
 * wonderful-gtm · test helpers
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
import { resetGtm } from '../src/core';

export const ID = 'GTM-TEST123';

type Layer = Record<string, unknown>[];

/** The data layer array (created empty when missing). */
export function layer(name = 'dataLayer'): Layer {
  const holder = window as unknown as Record<string, Layer>;
  return (holder[name] ??= []);
}

/** Only the plain object entries that carry the given event name. */
export function events(name: string, layerName = 'dataLayer'): Record<string, unknown>[] {
  return layer(layerName).filter((item) => item && (item as Record<string, unknown>).event === name);
}

/** Consent commands are `arguments` objects. Returns them as arrays. */
export function commands(layerName = 'dataLayer'): unknown[][] {
  return layer(layerName)
    .filter((item) => Object.prototype.toString.call(item) === '[object Arguments]')
    .map((item) => Array.from(item as unknown as ArrayLike<unknown>));
}

export function gtmScripts(): HTMLScriptElement[] {
  return Array.from(document.querySelectorAll<HTMLScriptElement>('script[src*="gtm.js"]'));
}

/** Adds a form to the page from an HTML string and returns it. */
export function addForm(html: string): HTMLFormElement {
  const box = document.createElement('div');
  box.innerHTML = html;
  const form = box.querySelector('form');
  if (!form) throw new Error('no <form> in html');
  document.body.appendChild(box);
  return form;
}

/**
 * Fires a submit event the way the browser does (bubbling, cancelable).
 * A synthetic event keeps jsdom from trying to navigate.
 */
export function submit(form: HTMLFormElement): Event {
  const event = new Event('submit', { bubbles: true, cancelable: true });
  form.dispatchEvent(event);
  return event;
}

/** Full clean up between tests. */
export function cleanPage(): void {
  resetGtm();
  for (const name of ['dataLayer', 'myLayer']) delete (window as unknown as Record<string, unknown>)[name];
  document.head.querySelectorAll('script').forEach((script) => script.remove());
  document.body.innerHTML = '';
  window.history.replaceState(null, '', '/');
}
