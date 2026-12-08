# wonderful-gtm

Google Tag Manager for React: one provider in the app root, and every form submission on the site is sent to the data layer.

[![npm](https://img.shields.io/npm/v/wonderful-gtm.svg)](https://www.npmjs.com/package/wonderful-gtm)
[![CI](https://github.com/wonderful-guy/wonderful-gtm/actions/workflows/ci.yml/badge.svg)](https://github.com/wonderful-guy/wonderful-gtm/actions/workflows/ci.yml)

Written by Roman Baranov · [GitHub](https://github.com/wonderful-guy) · [LinkedIn](https://www.linkedin.com/in/deserwantus) · [Portfolio](https://wonderful-guy.github.io)

## Why it exists

- Loading GTM in React by hand is easy to get wrong: double scripts under StrictMode, wrong order of `gtm.start`, no CSP nonce, no consent defaults.
- Form tracking is usually copy pasted into every form, and new forms are forgotten.
- This library does both from one component, and it does not send field values unless you ask for them by name.

<sub>Written by Roman Baranov</sub>

## Install

```bash
npm install wonderful-gtm
```

React 18 or newer is the only peer dependency. There are no runtime dependencies.

<sub>Written by Roman Baranov</sub>

## Quick start

**1. Root setup.** Put the provider around your app, once.

```tsx
// main.tsx
import { createRoot } from 'react-dom/client';
import { GtmProvider } from 'wonderful-gtm';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <GtmProvider gtmId="GTM-XXXXXXX">
    <App />
  </GtmProvider>,
);
```

That is all for automatic tracking. Every `<form>` on the page now sends this when it is submitted:

```js
{
  event: 'form_submit',
  form_id: 'contact',
  form_name: 'contact',
  form_action: 'https://example.com/api/contact',
  form_method: 'post',
  form_fields: ['email', 'message'],   // names only, never values
  form_trigger: 'auto',
  page_path: '/contact',
  page_location: 'https://example.com/contact?utm_source=mail',
  timestamp: '2026-12-07T10:15:00.000Z'
}
```

**2. One page.** No tracking code is needed. Data attributes are optional.

```tsx
// ContactPage.tsx
import { useGtm } from 'wonderful-gtm';

export function ContactPage() {
  const { trackFormSubmit, pushEvent } = useGtm();

  return (
    <>
      {/* Tracked automatically as form_submit */}
      <form id="contact" action="/api/contact" method="post">
        <input name="email" type="email" required />
        <button>Send</button>
      </form>

      {/* Own event name and extra params, still automatic */}
      <form data-gtm-event="lead_form" data-gtm-name="newsletter" data-gtm-param-placement="footer">
        <input name="email" type="email" required />
        <button>Subscribe</button>
      </form>

      {/* Tracked by hand inside the handler. Sends one event, not two. */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          trackFormSubmit(e.currentTarget, { plan: 'pro' });
        }}
      >
        <button>Buy</button>
      </form>

      <button onClick={() => pushEvent('cta_click', { label: 'hero' })}>Try it</button>
    </>
  );
}
```

Then create the trigger in GTM: see [Set up the trigger in GTM](#set-up-the-trigger-in-gtm).

<sub>Written by Roman Baranov</sub>

## How it works

```
 <GtmProvider gtmId="GTM-XXXXXXX">            your components
          │                                         │
          │ on mount, once                          │ useGtm()
          ▼                                         ▼
 ┌──────────────────────────────┐        ┌───────────────────────┐
 │ 1. window.dataLayer = []     │        │ pushEvent()           │
 │ 2. consent defaults (opt.)   │        │ trackFormSubmit()     │
 │ 3. push gtm.start            │        │ setConsent()          │
 │ 4. <script src="gtm.js"> x1  │        └──────────┬────────────┘
 │ 5. submit listener x1        │                   │
 └──────────────┬───────────────┘                   │
                │                                   │
   any <form> is submitted                          │
                │                                   │
                ▼                                   │
 ┌──────────────────────────────┐                   │
 │ delegated listener           │                   │
 │  skip? (ignore, manual, ...) │                   │
 │  build payload, names only   │                   │
 │  already tracked by hand?    │                   │
 └──────────────┬───────────────┘                   │
                │                                   │
                ▼                                   ▼
         ┌────────────────────────────────────────────────┐
         │                window.dataLayer                │
         └───────────────────────┬────────────────────────┘
                                 ▼
                 GTM: Custom Event trigger ──▶ your tags
```

Things worth knowing:

- **One listener for all forms.** It sits on `document`, so forms that appear later (route changes, modals, forms outside React) are covered.
- **Nothing is added twice.** The script is added once per container, also under React StrictMode and with several providers. The listener is counted, not stacked.
- **Order is kept.** Events sent before GTM started wait in a small queue and are pushed right after `gtm.start`, in the order they were sent. Events sent before gtm.js finished loading sit in `dataLayer`, which GTM reads from the start.
- **State lives on `window`.** The package ships ESM and CJS and three entry points. If two copies end up on a page they still share one state, so nothing is doubled.

### How manual and automatic tracking avoid a double count

```
 user submits <form>
       │
       ▼
 document, capture    listener builds the payload and keeps it as "pending"
       │
       ▼
 your onSubmit        calls trackFormSubmit(form)?  ──▶ pending is marked "claimed",
       │                                               the manual event is pushed
       ▼
 window, bubble       claimed?  yes ──▶ dropped       no ──▶ automatic event is pushed
```

| When you call `trackFormSubmit` | What to do | Result |
| --- | --- | --- |
| Inside the submit handler, before any `await` | Nothing | One event (the manual one) |
| Later: after `await`, in a fetch callback, in a react-hook-form `handleSubmit` callback | Use `useTrackedForm()`, or put `data-gtm-manual` on the form | One event (the manual one) |
| Later, without `data-gtm-manual` | Fix it: see the row above | Two events for the first submission. A console warning in development tells you. After that the form is remembered as manual and counted once. |

Why the third row cannot be fully automatic: when your code calls `trackFormSubmit` after an `await`, the submit event is long over and the automatic event has been sent. The library cannot know in advance that a manual call will come.

<sub>Written by Roman Baranov</sub>

## Set up the trigger in GTM

The library only puts events into the data layer. GTM decides what happens with them. Do this once in [tagmanager.google.com](https://tagmanager.google.com).

**Step 1. Create the trigger.**

1. Open your container, go to **Triggers**, click **New**.
2. Click **Trigger Configuration** and choose **Custom Event**.
3. **Event name**: `form_submit` (exactly, it is case sensitive). If you changed `formEvent` or use `data-gtm-event`, type that name instead.
4. **This trigger fires on**: All Custom Events.
5. Name it `CE - form_submit` and save.

**Step 2. Create Data Layer Variables for the params you need.**

1. Go to **Variables**, in **User-Defined Variables** click **New**.
2. Click **Variable Configuration** and choose **Data Layer Variable**.
3. **Data Layer Variable Name**: the key from the table below, for example `form_name`.
4. **Data Layer Version**: Version 2.
5. Name it `DLV - form_name` and save. Repeat for each param you want.

Every param the library sends with a form event:

```
┌───────────────┬──────────┬────────────────────────────────────────────────┬──────────────────────────────────┐
│ DLV name      │ type     │ value                                          │ example                          │
├───────────────┼──────────┼────────────────────────────────────────────────┼──────────────────────────────────┤
│ event         │ string   │ formEvent, or data-gtm-event of the form       │ form_submit                      │
│ form_id       │ string   │ id attribute, '' when missing                  │ contact                          │
│ form_name     │ string   │ data-gtm-name, else name, aria-label, id       │ newsletter                       │
│ form_action   │ string   │ action URL, no query string, no hash           │ https://example.com/api/contact  │
│ form_method   │ string   │ get or post ('' for a name only manual call)   │ post                             │
│ form_fields   │ array    │ field NAMES, in DOM order, no buttons          │ ['email', 'message']             │
│ form_trigger  │ string   │ auto (listener) or manual (trackFormSubmit)    │ auto                             │
│ page_path     │ string   │ location.pathname                              │ /contact                         │
│ page_location │ string   │ full URL, sensitive query params removed       │ https://example.com/contact      │
│ timestamp     │ string   │ ISO 8601 time of the submission                │ 2026-12-07T10:15:00.000Z         │
├───────────────┼──────────┼────────────────────────────────────────────────┼──────────────────────────────────┤
│ form_values.X │ varies   │ only for names in includeFieldValues           │ form_values.plan = pro           │
│ <your key>    │ any      │ formParams, data-gtm-param-*, manual params    │ placement = footer               │
└───────────────┴──────────┴────────────────────────────────────────────────┴──────────────────────────────────┘
```

To read one allow listed field value, use the dotted name, for example `form_values.plan`.

**Step 3. Create the tag.** Example for Google Analytics 4:

1. Go to **Tags**, click **New**, choose **Google Analytics: GA4 Event**.
2. Enter your Measurement ID (or pick your Google tag), **Event Name**: `form_submit` or `{{Event}}`.
3. Under **Event Parameters** add rows: `form_name` → `{{DLV - form_name}}`, `form_id` → `{{DLV - form_id}}`, and so on.
4. **Triggering**: choose `CE - form_submit`. Save.

**Step 4. Test, then publish.**

1. Click **Preview**, enter your site URL. Tag Assistant opens your site in a new tab.
2. Submit a form. In the left column of Tag Assistant a `form_submit` entry appears.
3. Click it. The **Data Layer** tab shows the payload, the **Variables** tab shows your DLVs, the **Tags** tab shows that the tag fired.
4. When it looks right, click **Submit** in GTM to publish.

Page views work the same way: Custom Event trigger with the name `page_view`, variables `page_path` and `page_location`.

One thing to check in GA4: Enhanced measurement has its own "Form interactions" setting that also sends `form_submit`. Turn it off in GA4 (Admin, Data streams, your stream, Enhanced measurement) or pick another `formEvent`, otherwise GA4 counts twice.

<sub>Written by Roman Baranov</sub>

## API reference

### Entry points

| Import from | Use it for | Needs React |
| --- | --- | --- |
| `wonderful-gtm` | Components, hooks and all functions. Client module (`'use client'`). | Yes |
| `wonderful-gtm/server` | `GtmNoScript`, `gtmScriptUrl`, `gtmNoScriptUrl`, `isValidGtmId`, `sanitizeUrl`. No hooks, no DOM. Safe in React Server Components. | Only for `GtmNoScript` |
| `wonderful-gtm/core` | Plain JavaScript: `initGtm`, `pushEvent`, `trackFormSubmit` and the rest. | No |

### `<GtmProvider>` props and `initGtm(options)` options

Both take the same options.

```
┌──────────────────────┬───────────────────────┬────────────────────────────────────┬──────────────────────────────────────────────┐
│ option               │ type                  │ default                            │ what it does                                 │
├──────────────────────┼───────────────────────┼────────────────────────────────────┼──────────────────────────────────────────────┤
│ gtmId                │ string                │ required                           │ container id, GTM-XXXXXXX                    │
│ dataLayerName        │ string                │ 'dataLayer'                        │ name of the global data layer array          │
│ auth                 │ string                │ none                               │ gtm_auth of a GTM environment                │
│ preview              │ string                │ none                               │ gtm_preview of a GTM environment (env-3)     │
│ nonce                │ string                │ none                               │ CSP nonce for the script tag                 │
│ scriptUrl            │ string                │ https://www.googletagmanager.com   │ host for gtm.js (server side tagging)        │
│ enabled              │ boolean               │ true                               │ false: load nothing, send nothing            │
│ debug                │ boolean               │ false                              │ console.log every push                       │
│ injectScript         │ boolean               │ true                               │ false: the page already loads GTM            │
│ defaultConsent       │ ConsentDefault        │ none                               │ Consent Mode v2 defaults, before gtm.start   │
├──────────────────────┼───────────────────────┼────────────────────────────────────┼──────────────────────────────────────────────┤
│ trackForms           │ boolean               │ true                               │ automatic form tracking on or off            │
│ formEvent            │ string                │ 'form_submit'                      │ event name for all forms                     │
│ formParams           │ object or (form) => {}│ none                               │ extra params on every form event             │
│ trackOn              │ 'submit' or 'valid'   │ 'submit'                           │ see "trackOn" below                          │
│ trackPrevented       │ boolean               │ true                               │ false: skip events with preventDefault()     │
│ ignoreSelector       │ string (CSS)          │ none                               │ skip matching forms and forms inside a match │
│ includeFieldValues   │ string[]              │ []                                 │ field names whose VALUES may be sent         │
│ sensitiveQueryParams │ string[]              │ []                                 │ more query params to cut from page_location  │
├──────────────────────┼───────────────────────┼────────────────────────────────────┼──────────────────────────────────────────────┤
│ trackPageViews       │ boolean               │ false                              │ send page_view on History API changes        │
│ pageViewEvent        │ string                │ 'page_view'                        │ event name for page views                    │
│ trackInitialPageView │ boolean               │ false                              │ also send one for the first page load        │
└──────────────────────┴───────────────────────┴────────────────────────────────────┴──────────────────────────────────────────────┘
```

Notes:

- **`gtmId` is checked.** A wrong id (for example a GA4 id like `G-XXXX`, or lower case) prints a clear console warning in development and no script is loaded. Events still go to the data layer.
- **`enabled={false}`** means off. Events sent while off are dropped, not saved for later. This is on purpose: nothing a visitor did before consent is sent afterwards. If you want Google's own consent handling instead, keep `enabled` on and use `defaultConsent` with `setConsent`.
- **`debug`** logs whenever it is `true`. For development only, pass `debug={process.env.NODE_ENV !== 'production'}` or `debug={import.meta.env.DEV}`.
- **`scriptUrl`** takes a host (`https://sgtm.example.com`) or a full path that ends in `.js`.
- **`initGtm` returns a stop function** that removes the listeners. The script tag and the data layer stay, because GTM cannot be unloaded from a page.
- Changing `formEvent`, `formParams`, `debug` and the other form options on the provider applies to the next event. GTM is not reloaded.

### `trackOn` and `trackPrevented`: which submissions count

```
┌──────────────────────────────────────────────┬──────────────────┬─────────────────┐
│ situation                                    │ trackOn 'submit' │ trackOn 'valid' │
├──────────────────────────────────────────────┼──────────────────┼─────────────────┤
│ normal form, browser validation fails        │ no event *       │ no event *      │
│ normal form, browser validation passes       │ event            │ event           │
│ novalidate form, fields invalid              │ event            │ no event        │
│ novalidate form, fields valid                │ event            │ event           │
│ your own JS validation fails in the handler  │ event            │ event           │
└──────────────────────────────────────────────┴──────────────────┴─────────────────┘
 * the browser does not fire "submit" at all in this case
```

The trade-off: the browser fires `submit` only after its own validation passed, so `'submit'` is already correct for plain HTML forms. That is why it is the default. `'valid'` adds a check of the HTML constraints (`required`, `type="email"`, `pattern`) for forms with `novalidate`, which most React form libraries set. Neither mode can see validation written in JavaScript (zod, yup, server errors). If the event must mean "really succeeded", track by hand with `useTrackedForm()` and call `track()` on success.

`trackPrevented` is a separate switch. In a single page app every JS handled form calls `preventDefault()`, so the default `true` counts them. On a classic server rendered site `preventDefault()` usually means "a script blocked this submission", and `trackPrevented: false` skips those.

### Data attributes on a form

| Attribute | Effect |
| --- | --- |
| `data-gtm-ignore` | Skip this form. On any parent element it skips every form inside. `data-gtm-ignore="false"` turns it back on. |
| `data-gtm-event="lead_form"` | Event name for this form only. |
| `data-gtm-name="newsletter"` | Value of `form_name`. |
| `data-gtm-param-foo="bar"` | Adds param `foo: 'bar'`. Dashes become underscores: `data-gtm-param-plan-tier` gives `plan_tier`. Values are strings. |
| `data-gtm-manual` | No automatic event for this form. You call `trackFormSubmit` yourself. |

Who wins when the same key comes from several places:

```
standard keys  <  formParams  <  data-gtm-param-*  <  params of trackFormSubmit()
```

### Privacy rules

By default **no field value ever leaves the page**. Only field names are sent.

To send some values, allow list their field names:

```tsx
<GtmProvider gtmId="GTM-XXXXXXX" includeFieldValues={['plan', 'country']}>
```

They arrive as `form_values: { plan: 'pro', country: 'ES' }`.

These fields are **never** sent, even when you allow list them:

```
┌──────────────────────────────────────────────────────────────────┬─────────┐
│ field                                                            │ value   │
├──────────────────────────────────────────────────────────────────┼─────────┤
│ type="password", type="file"                                     │ blocked │
│ name or autocomplete contains: password, pwd, secret, token,     │ blocked │
│   csrf, xsrf, nonce, otp, one-time, ssn, api key, auth, session, │         │
│   card, cvv, cvc, csc, iban, routing, account number, pin        │         │
│ autocomplete starts with cc- (cc-number, cc-exp, ...)            │ blocked │
│ type="hidden" with a name that starts with _ (_csrf, __VIEWSTATE)│ blocked │
│ type="hidden" with a value of 32+ characters and no spaces       │ blocked │
│ any field whose value looks like a card number (Luhn check)      │ blocked │
└──────────────────────────────────────────────────────────────────┴─────────┘
```

Also:

- Text values are cut to 200 characters.
- A single checkbox is sent as `true` or `false`. Several checkboxes with one name, and multi selects, are sent as arrays.
- `form_action` never has a query string. `page_location` loses query params such as `token`, `email`, `password`, `code`, `key`, `session`, anything whose value contains `@`, and the names you add with `sensitiveQueryParams`. A hash with `key=value` pairs is removed too.
- The name based rules are pattern matches. They are a safety net, not a guarantee. You are still responsible for what you allow list and for what you put in `formParams`.

### Functions and hooks

```
┌────────────────────────────────────┬──────────────────────────────────────────────────────────────────┐
│ function                           │ what it does                                                     │
├────────────────────────────────────┼──────────────────────────────────────────────────────────────────┤
│ useGtm()                           │ returns all functions below except initGtm and resetGtm          │
│ pushEvent(name, params?)           │ push { event: name, ...params }                                  │
│ pushData(object)                   │ push a raw object, no event name                                 │
│ trackFormSubmit(form, params?)     │ send the form event by hand (form element or name)               │
│ setFormConfig(options)             │ change form options at runtime                                   │
│ trackPageView(url?, params?)       │ send a page view, repeats of the same URL are skipped            │
│ setConsent(consent)                │ Consent Mode v2 update                                           │
│ useTrackedForm(options?)           │ { ref, track } for a form you track on success                   │
│ useGtmPageView(path, options?)     │ page view each time path changes                                 │
│ initGtm(options)                   │ start GTM without React, returns a stop function                 │
│ resetGtm()                         │ remove listeners, script and state (for tests)                   │
│ isValidGtmId(id)                   │ true for GTM-XXXXXXX shaped ids                                  │
│ gtmScriptUrl(options)              │ URL of gtm.js                                                    │
│ gtmNoScriptUrl(options)            │ URL of ns.html                                                   │
│ sanitizeUrl(url, extraParams?)     │ the URL clean up used for page_location                          │
└────────────────────────────────────┴──────────────────────────────────────────────────────────────────┘
```

**`useGtm()`** does not need to be under the provider in the React tree. The functions are stable, so they are safe in dependency arrays. They are no-ops on the server.

**`trackFormSubmit(formOrName, params?)`**

- `formOrName`: the form element (best, gives the full payload) or a name string.
- `params`: extra params. A string `event` key changes the event name for this call.
- The same privacy rules apply as for automatic events.

**`setFormConfig(options)`** changes any form option (`formEvent`, `formParams`, `trackForms`, `trackOn`, `trackPrevented`, `ignoreSelector`, `includeFieldValues`, `sensitiveQueryParams`) for all later submissions. Runtime values win over provider props. Pass `undefined` for a key to go back to the provider value.

```tsx
const { setFormConfig } = useGtm();
setFormConfig({ formEvent: 'lead_form', formParams: { experiment: 'B' } });
```

**`useTrackedForm({ name?, event?, params? })`** returns `{ ref, track }`. The ref marks the form with `data-gtm-manual`. `track(params?)` sends the event.

```tsx
const signup = useTrackedForm({ name: 'signup' });

<form
  ref={signup.ref}
  onSubmit={async (e) => {
    e.preventDefault();
    const ok = await save(new FormData(e.currentTarget));
    if (ok) signup.track({ plan: 'pro' });
  }}
>
```

**`<TrackedForm>`** is a plain `<form>` with typed props that render the data attributes. It adds no listener.

| Prop | Renders |
| --- | --- |
| `gtmName="newsletter"` | `data-gtm-name="newsletter"` |
| `gtmEvent="lead_form"` | `data-gtm-event="lead_form"` |
| `gtmParams={{ planTier: 'annual' }}` | `data-gtm-param-plan-tier="annual"` (param `plan_tier`) |
| `gtmIgnore` | `data-gtm-ignore` |
| `gtmManual` | `data-gtm-manual` |

**`<GtmNoScript gtmId auth? preview? scriptUrl? />`** renders the `<noscript><iframe>` fallback. Put it first inside `<body>`. It only produces output when rendered on the server, which is how `<noscript>` works in React.

### Page views

```tsx
<GtmProvider gtmId="GTM-XXXXXXX" trackPageViews>
```

sends `{ event: 'page_view', page_path, page_location }` on `history.pushState`, `history.replaceState` and back or forward. The first page load is not sent unless `trackInitialPageView` is set, because the Google tag in GTM normally counts it.

If you prefer your router to be the source of truth, use the hook instead:

```tsx
useGtmPageView(pathname);                       // sends when pathname changes
useGtmPageView(pathname, { initial: true });    // also for the landing page
```

The same URL is never sent twice in a row, whichever way it was reported.

### Consent Mode v2

```tsx
<GtmProvider
  gtmId="GTM-XXXXXXX"
  defaultConsent={{
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
    wait_for_update: 500,
  }}
>
```

The defaults are pushed before `gtm.start`. When the visitor answers your banner:

```tsx
const { setConsent } = useGtm();
setConsent({ analytics_storage: 'granted', ad_storage: 'granted' });
```

Both are pushed as real `gtag('consent', ...)` commands. The library does not store the answer and has no banner. Read the saved answer in your own code and call `setConsent` on each page load.

<sub>Written by Roman Baranov</sub>

## Recipes

### Next.js App Router

The main entry is a client module, so `GtmProvider` can be used directly in the root layout. Import `GtmNoScript` from `wonderful-gtm/server`.

```tsx
// app/layout.tsx  (a Server Component)
import { GtmProvider } from 'wonderful-gtm';
import { GtmNoScript } from 'wonderful-gtm/server';

const GTM_ID = process.env.NEXT_PUBLIC_GTM_ID!;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <GtmNoScript gtmId={GTM_ID} />
        <GtmProvider gtmId={GTM_ID} trackPageViews enabled={process.env.NODE_ENV === 'production'}>
          {children}
        </GtmProvider>
      </body>
    </html>
  );
}
```

Props that cross from a Server Component to the provider must be serialisable. A `formParams` **function** is not. If you need one, wrap the provider in your own client component:

```tsx
// app/gtm.tsx
'use client';
import { GtmProvider } from 'wonderful-gtm';

export function Gtm({ children }: { children: React.ReactNode }) {
  return (
    <GtmProvider
      gtmId={process.env.NEXT_PUBLIC_GTM_ID!}
      formParams={(form) => ({ section: form?.closest('section')?.id ?? 'page' })}
    >
      {children}
    </GtmProvider>
  );
}
```

Page views from the Next router, instead of `trackPageViews`:

```tsx
'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import { useGtmPageView } from 'wonderful-gtm';

export function PageViews() {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  useGtmPageView(query ? `${pathname}?${query}` : pathname);
  return null;
}
```

Render `<PageViews />` inside a `<Suspense>` boundary, which Next asks for with `useSearchParams`.

With a CSP nonce, read it in the layout and pass it on: `<GtmProvider nonce={nonce} ...>`.

### Next.js Pages Router

```tsx
// pages/_app.tsx
import type { AppProps } from 'next/app';
import { GtmProvider } from 'wonderful-gtm';

export default function MyApp({ Component, pageProps }: AppProps) {
  return (
    <GtmProvider gtmId={process.env.NEXT_PUBLIC_GTM_ID!} trackPageViews>
      <Component {...pageProps} />
    </GtmProvider>
  );
}
```

```tsx
// pages/_document.tsx
import { Html, Head, Main, NextScript } from 'next/document';
import { GtmNoScript } from 'wonderful-gtm/server';

export default function Document() {
  return (
    <Html lang="en">
      <Head />
      <body>
        <GtmNoScript gtmId={process.env.NEXT_PUBLIC_GTM_ID!} />
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
```

### Vite or CRA

```tsx
// src/main.tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GtmProvider } from 'wonderful-gtm';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GtmProvider gtmId={import.meta.env.VITE_GTM_ID} debug={import.meta.env.DEV}>
      <App />
    </GtmProvider>
  </StrictMode>,
);
```

In CRA use `process.env.REACT_APP_GTM_ID` and `process.env.NODE_ENV !== 'production'`. For the noscript fallback in a client only app, paste the iframe into `index.html` by hand, since React does not fill `<noscript>` on the client.

### React Router

```tsx
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { GtmProvider, useGtmPageView } from 'wonderful-gtm';

function PageViews() {
  const location = useLocation();
  useGtmPageView(location.pathname + location.search);
  return null;
}

export function Root() {
  return (
    <GtmProvider gtmId="GTM-XXXXXXX">
      <BrowserRouter>
        <PageViews />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/contact" element={<Contact />} />
        </Routes>
      </BrowserRouter>
    </GtmProvider>
  );
}
```

Or skip the component and pass `trackPageViews` to the provider. Do not use hash routing with `trackPageViews`: the hash is not part of the page key.

### react-hook-form, event on success

```tsx
import { useForm } from 'react-hook-form';
import { useTrackedForm } from 'wonderful-gtm';

export function SignupForm() {
  const { register, handleSubmit } = useForm<{ email: string; plan: string }>();
  const tracked = useTrackedForm({ name: 'signup', event: 'sign_up_form' });

  const onValid = async (values: { email: string; plan: string }) => {
    const res = await fetch('/api/signup', { method: 'POST', body: JSON.stringify(values) });
    if (res.ok) tracked.track({ plan: values.plan });   // one event, only on success
  };

  return (
    <form ref={tracked.ref} onSubmit={handleSubmit(onValid)}>
      <input {...register('email', { required: true })} />
      <select {...register('plan')}>
        <option value="free">Free</option>
        <option value="pro">Pro</option>
      </select>
      <button>Sign up</button>
    </form>
  );
}
```

### Plain JavaScript, no React

```js
import { initGtm, pushEvent, setFormConfig } from 'wonderful-gtm/core';

initGtm({ gtmId: 'GTM-XXXXXXX', ignoreSelector: '[role="search"]' });
pushEvent('app_ready');
setFormConfig({ formParams: { locale: document.documentElement.lang } });
```

### The site already has the GTM snippet in its HTML

```tsx
<GtmProvider gtmId="GTM-XXXXXXX" injectScript={false}>
```

No script and no `gtm.start` are added. Form tracking and all functions use the existing data layer. Put consent defaults into the HTML snippet in this case, because they must come before GTM starts.

### Skip the search box and the login form

```tsx
<GtmProvider gtmId="GTM-XXXXXXX" ignoreSelector='[role="search"], form.login'>
```

or put `data-gtm-ignore` on the form or on any wrapper around it.

<sub>Written by Roman Baranov</sub>

## TypeScript notes

The package ships its own types for ESM and CJS.

Declare your events once to get autocomplete and checks on `pushEvent`:

```ts
// gtm.d.ts
import 'wonderful-gtm';

declare module 'wonderful-gtm' {
  interface GtmEventMap {
    sign_up: { method: 'email' | 'google' };
    add_to_cart: { item_id: string; value: number };
    logout: undefined;
  }
}
```

```ts
const { pushEvent } = useGtm();

pushEvent('sign_up', { method: 'email' });   // ok
pushEvent('logout');                         // ok, no params needed
pushEvent('sign_up', { method: 'fax' });     // type error
pushEvent('sign_out');                       // type error, unknown event
```

With an empty map (the default) any name and any params are accepted.

If you do not want a global declaration, pass the map to the hook: `useGtm<MyEvents>()`.

Notes:

- If you import `pushEvent` from `wonderful-gtm/core`, declare the map for `'wonderful-gtm/core'` as well. The two entries have separate type bundles.
- `pushData(object)` is the untyped way out for one off pushes.
- `window.dataLayer` is not declared by this package, to avoid clashing with other libraries. Add `declare global { interface Window { dataLayer?: unknown[] } }` if you read it yourself.
- Exported types: `GtmOptions`, `GtmFormOptions`, `GtmProviderProps`, `FormSubmitPayload`, `PageViewPayload`, `ConsentState`, `ConsentDefault`, `GtmParams`, `FormParams`, `TrackOn`, `GtmApi`, `PushEvent`, `GtmEventMap`, `TrackedFormProps`, `TrackedFormHandle`.

<sub>Written by Roman Baranov</sub>

## Troubleshooting

**See what is sent.** Set `debug` on the provider: every push is logged to the console. Or type `dataLayer` in the browser console and read the array.

**Tag Assistant preview shows nothing.**

- In GTM click **Preview** and connect to your site from there. Opening the site in a normal tab does not connect it.
- Check the container id. In development the library warns in the console when the id has the wrong shape.
- Check that the trigger's event name matches exactly: `form_submit` is not `Form_Submit`.
- The event is in the data layer but the tag did not fire: the trigger or a consent setting on the tag is blocking it. Click the event in Tag Assistant and open the **Tags** tab.
- If you use GTM environments, `auth` and `preview` must both be set and belong to the same environment.

**Ad blockers.** Many blockers and some browsers block `googletagmanager.com`. Then gtm.js never loads and no tag fires. The site keeps working: events are still put into `window.dataLayer`, nothing throws. To check, look for a blocked `gtm.js` request in the Network tab, and test in a clean browser profile. A server side tagging host on your own domain (`scriptUrl`) is the usual way to reduce this.

**CSP nonce.** If your Content Security Policy uses nonces, pass the same nonce: `<GtmProvider nonce={nonce}>`. The policy also has to allow GTM itself, at least `script-src https://www.googletagmanager.com` and `img-src https://www.googletagmanager.com`, plus the hosts of the tags you run (for example `connect-src https://*.google-analytics.com`). Custom HTML tags inside GTM need a nonce aware setup in GTM as well. A CSP violation shows up in the console as "Refused to load the script".

**Consent.** With `defaultConsent` set to `denied`, Google tags wait or send cookieless pings until `setConsent` grants the signal. In Tag Assistant the **Consent** tab of an event shows the state at that moment. If tags never fire, check that `setConsent` is really called after the visitor accepts, and on later page loads too: the library does not remember the answer. If you used `enabled={false}` for visitors without consent, remember that events from that time are dropped by design.

**A form is counted twice.**

- GA4 Enhanced measurement "Form interactions" is on and sends its own `form_submit`. Turn it off or rename `formEvent`.
- You call `trackFormSubmit` after an `await` without `data-gtm-manual`. Use `useTrackedForm()`. The console warns about this in development.
- GTM also has its built in "Form Submission" trigger on the same tag. Use one or the other.

**A form is not counted.**

- It has `data-gtm-ignore`, sits inside an element that has it, or matches `ignoreSelector`.
- It was tracked by hand before, or has `data-gtm-manual`.
- It is submitted with `form.submit()`. That method fires no `submit` event in any browser. Use `form.requestSubmit()` or call `trackFormSubmit`.
- It lives in an iframe or in a shadow root. See Limitations.
- It is not a `<form>` at all (a `<div>` with a button and a click handler). Call `trackFormSubmit('name')` or `pushEvent` in the handler.

**Old values show up on a later event.** GTM keeps data layer keys until they are overwritten. The library always sends every standard key, so those are fresh. Your own params (`data-gtm-param-*`, `formParams`) stay in GTM's memory after the event. If only some forms set a param, give the others an empty value or read the param only in tags tied to the right trigger.

<sub>Written by Roman Baranov</sub>

## FAQ

**Does it send what people type into forms?**
No. Field names only. Values are sent only for the field names you list in `includeFieldValues`, and password, token and card like fields are blocked even then.

**Do I need to add code to each form?**
No. The provider tracks all of them. Add data attributes only when a form needs its own event name or params.

**Does it work with forms that are not rendered by React?**
Yes. The listener is on `document`. Any `<form>` in the page counts, including HTML from a CMS.

**What happens under React StrictMode?**
Effects run twice in development. The script is still added once and each submission is counted once. This is covered by tests.

**Can I use two containers?**
Yes, mount two providers or call `initGtm` twice with different ids. Each script is added once. They must share the same `dataLayerName`, and the form options of the provider that rendered last are the ones in force.

**Can I turn GTM off in development?**
`enabled={process.env.NODE_ENV === 'production'}`. With `enabled` false nothing is loaded or sent.

**Is the event sent before the page navigates away on a normal HTML form post?**
The push to the data layer happens during the submit event, before navigation starts. Whether a tag finishes its network request in time is up to GTM and the tag. Google tags use `sendBeacon` for this, which is made for that case.

**Does it set cookies or store anything?**
No. It writes to `window.dataLayer` and keeps its state on one `window` property. The tags you configure in GTM may set cookies.

**Why does `useGtm` work without a provider above it?**
The state is global to the page, like GTM itself. The hook returns the same functions everywhere.

<sub>Written by Roman Baranov</sub>

## Limitations

- **JavaScript validation is invisible to the automatic listener.** It cannot know that your zod schema or your server rejected the form. Use `useTrackedForm()` and track on success when that matters.
- **Late manual calls need a marker.** `trackFormSubmit` after an `await` double counts the first submission unless the form has `data-gtm-manual` (which `useTrackedForm` adds). See the table in "How it works".
- **`form.submit()` is not seen.** Browsers fire no `submit` event for it.
- **Iframes and shadow DOM are not covered.** A `submit` event does not leave an iframe or a shadow root. Track those by hand.
- **A handler that calls `stopPropagation()`** delays the automatic event to the next tick. On a form that then navigates away natively, that late event can be lost.
- **GTM cannot be unloaded.** Unmounting the provider or setting `enabled` to false later removes the listeners and stops new pushes, but the script that already ran stays.
- **One configuration per page.** Options are global. Two providers with different form options do not give two behaviours.
- **The privacy rules are pattern based.** A sensitive field with an unusual name is only protected by the fact that values are off by default. Review your allow list.
- **`page_title` is not sent with page views**, because at the moment the URL changes the new title is usually not set yet. Read `document.title` in GTM with a JavaScript Variable if you need it.
- **Hash routing** is not tracked by `trackPageViews`.
- **`<GtmNoScript>` needs server rendering.** In a client only app, paste the iframe into `index.html`.
- **Tested with** React 18 and 19 in jsdom, and by hand in Chrome. Not tested on React Native (there is no DOM, so it does not apply).

<sub>Written by Roman Baranov</sub>

## Development

```bash
npm install
npm run typecheck
npm test
npm run build
npm run example    # small Vite app that uses ../src, opens on http://localhost:5183
```

The `example/` folder is not published.

<sub>Written by Roman Baranov</sub>

## Releasing

1. Update `version` in `package.json` and commit.
2. Create a GitHub release with a tag like `v1.0.1`.
3. The workflow `.github/workflows/publish.yml` runs typecheck, tests and build, then `npm publish --provenance`.

The workflow needs a repository secret named `NPM_TOKEN` (an npm automation token). It will not publish anything until the owner adds that secret. To publish by hand instead: `npm publish`, which runs typecheck, tests and build first through `prepublishOnly`.

<sub>Written by Roman Baranov</sub>

## Licence

MIT. See [LICENSE](./LICENSE).

---

Written by Roman Baranov · [GitHub](https://github.com/wonderful-guy) · [LinkedIn](https://www.linkedin.com/in/deserwantus) · [Portfolio](https://wonderful-guy.github.io)
