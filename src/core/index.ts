/**
 * wonderful-gtm · plain JavaScript entry (`wonderful-gtm/core`), no React import
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
export { initGtm, configureGtm, resetGtm } from './init';
export { pushEvent, pushData, setConsent } from './datalayer';
export { trackFormSubmit, setFormConfig, buildFormPayload, isSensitiveField, looksLikeCardNumber } from './forms';
export { trackPageView } from './pageview';
export { isValidGtmId, gtmScriptUrl, gtmNoScriptUrl, sanitizeUrl } from './url';
export type { GtmUrlOptions } from './url';
export type {
  ConsentDefault,
  ConsentState,
  ConsentValue,
  EventArgs,
  FieldValue,
  FormParams,
  FormSubmitPayload,
  GtmEventMap,
  GtmFormOptions,
  GtmOptions,
  GtmParams,
  PageViewPayload,
  PushEvent,
  TrackOn,
} from './types';
