/**
 * wonderful-gtm · example app: four forms and a live view of the data layer
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
import { useEffect, useState, type FormEvent } from 'react';
import { TrackedForm, useGtm, useTrackedForm } from 'wonderful-gtm';

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

/** Shows window.dataLayer and refreshes twice a second. */
function DataLayerView() {
  const [text, setText] = useState('[]');
  useEffect(() => {
    const read = () =>
      setText(
        JSON.stringify(
          // Consent commands are `arguments` objects. Show them as arrays.
          (window.dataLayer ?? []).map((item) =>
            Object.prototype.toString.call(item) === '[object Arguments]' ? Array.from(item as ArrayLike<unknown>) : item,
          ),
          null,
          2,
        ),
      );
    read();
    const timer = setInterval(read, 500);
    return () => clearInterval(timer);
  }, []);
  return <pre id="datalayer" style={{ background: '#f4f4f4', padding: 12, fontSize: 12, overflow: 'auto' }}>{text}</pre>;
}

/** 1. No tracking code at all. The provider's listener sends form_submit. */
function AutoForm() {
  return (
    <form id="contact" name="contact" action="/api/contact" method="post" onSubmit={(e) => e.preventDefault()}>
      <h3>1. Automatic</h3>
      <input name="email" type="email" placeholder="email" required />
      <select name="plan" defaultValue="pro">
        <option value="free">Free</option>
        <option value="pro">Pro</option>
      </select>
      <input name="password" type="password" placeholder="password (never sent)" />
      <button>Send</button>
    </form>
  );
}

/** 2. Data attributes through <TrackedForm>: own event name and params. */
function AttributeForm() {
  return (
    <TrackedForm id="newsletter" gtmName="newsletter" gtmEvent="lead_form" gtmParams={{ placement: 'footer' }} onSubmit={(e) => e.preventDefault()}>
      <h3>2. Data attributes</h3>
      <input name="email" type="email" placeholder="email" required />
      <button>Subscribe</button>
    </TrackedForm>
  );
}

/** 3. Manual call inside the handler. One event, the automatic one is dropped. */
function ManualForm() {
  const { trackFormSubmit } = useGtm();
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    trackFormSubmit(e.currentTarget, { step: 'handler' });
  }
  return (
    <form id="manual" onSubmit={onSubmit}>
      <h3>3. Manual, in the handler</h3>
      <input name="company" placeholder="company" />
      <button>Send</button>
    </form>
  );
}

/** 4. Event on success, after the (pretend) request finished. */
function SuccessForm() {
  const tracked = useTrackedForm({ name: 'signup', event: 'sign_up_form' });
  const [state, setState] = useState('idle');
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState('saving');
    await new Promise((resolve) => setTimeout(resolve, 600));
    tracked.track({ result: 'ok' });
    setState('saved');
  }
  return (
    <form id="signup" ref={tracked.ref} onSubmit={onSubmit}>
      <h3>4. Manual, on success ({state})</h3>
      <input name="name" placeholder="name" />
      <button>Sign up</button>
    </form>
  );
}

export function App() {
  const { pushEvent, setConsent, setFormConfig } = useGtm();
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 720, margin: '24px auto', display: 'grid', gap: 16 }}>
      <h1>wonderful-gtm example</h1>
      <p>Submit the forms and watch the data layer below. The console shows the same pushes.</p>
      <AutoForm />
      <AttributeForm />
      <ManualForm />
      <SuccessForm />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button id="custom" onClick={() => pushEvent('cta_click', { label: 'hero' })}>pushEvent</button>
        <button id="consent" onClick={() => setConsent({ analytics_storage: 'granted' })}>Grant analytics consent</button>
        <button id="rename" onClick={() => setFormConfig({ formEvent: 'form_sent' })}>Rename form event to form_sent</button>
        <button id="nav" onClick={() => window.history.pushState(null, '', `/page-${Date.now() % 1000}`)}>Fake navigation</button>
      </div>
      <h2>window.dataLayer</h2>
      <DataLayerView />
      <footer style={{ fontSize: 12, color: '#666' }}>
        Written by Roman Baranov · <a href="https://github.com/wonderful-guy/wonderful-gtm">github.com/wonderful-guy/wonderful-gtm</a>
      </footer>
    </main>
  );
}
