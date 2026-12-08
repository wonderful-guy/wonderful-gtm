/**
 * wonderful-gtm · <GtmNoScript>, the iframe fallback for visitors without JavaScript
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 *
 * No hooks and no DOM access here, so this component also works as a Server Component.
 */
import { gtmNoScriptUrl, isValidGtmId } from '../core/url';

/** Props of `<GtmNoScript>`. */
export interface GtmNoScriptProps {
  /** Your container id, for example `GTM-ABC1234`. */
  gtmId: string;
  /** `gtm_auth` value of a GTM environment. */
  auth?: string;
  /** `gtm_preview` value of a GTM environment. */
  preview?: string;
  /** Host of your tagging server, when you use one. */
  scriptUrl?: string;
}

/**
 * Renders the GTM `<noscript>` iframe. Put it right after the opening `<body>` tag.
 * It renders nothing when the id is not a valid container id.
 *
 * @param props Container id and optional environment settings.
 * @returns The `<noscript>` element, or `null`.
 * @example
 * <body>
 *   <GtmNoScript gtmId="GTM-ABC1234" />
 *   {children}
 * </body>
 */
export function GtmNoScript({ gtmId, auth, preview, scriptUrl }: GtmNoScriptProps) {
  if (!isValidGtmId(gtmId)) return null;
  return (
    <noscript>
      <iframe
        src={gtmNoScriptUrl({ gtmId, auth, preview, scriptUrl })}
        height="0"
        width="0"
        title="Google Tag Manager"
        style={{ display: 'none', visibility: 'hidden' }}
      />
    </noscript>
  );
}
