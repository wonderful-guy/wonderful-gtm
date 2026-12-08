/**
 * wonderful-gtm · example app entry: the provider goes around the whole app
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GtmProvider } from 'wonderful-gtm';
import { App } from './App';

// GTM-EXAMPLE1 is a placeholder, put your own container id here. The point of the
// example is to watch what lands in window.dataLayer.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GtmProvider
      gtmId="GTM-EXAMPLE1"
      debug
      trackPageViews
      includeFieldValues={['plan']}
      formParams={{ site: 'example' }}
      defaultConsent={{ ad_storage: 'denied', analytics_storage: 'denied' }}
    >
      <App />
    </GtmProvider>
  </StrictMode>,
);
