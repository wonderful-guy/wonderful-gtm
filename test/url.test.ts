/**
 * wonderful-gtm · tests for the pure URL helpers
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 */
import { describe, expect, it } from 'vitest';
import { gtmNoScriptUrl, gtmScriptUrl, isValidGtmId, sanitizeUrl } from '../src/core';
import { describeBadGtmId, stripQuery } from '../src/core/url';

describe('isValidGtmId', () => {
  it('accepts real looking container ids', () => {
    expect(isValidGtmId('GTM-ABC1234')).toBe(true);
    expect(isValidGtmId('GTM-K2X9')).toBe(true);
  });

  it('rejects everything else', () => {
    for (const bad of ['', 'GTM-', 'gtm-abc1234', 'G-ABC1234', 'UA-1234-1', ' GTM-ABC1234', 'GTM-ABC 123', undefined, null, 42]) {
      expect(isValidGtmId(bad)).toBe(false);
    }
  });

  it('explains the usual mistakes', () => {
    expect(describeBadGtmId('GTM-ABC1234')).toBeNull();
    expect(describeBadGtmId('')).toMatch(/missing/);
    expect(describeBadGtmId(' gtm-abc1234 ')).toMatch(/Use "GTM-ABC1234"/);
    expect(describeBadGtmId('G-ABC1234')).toMatch(/not a Tag Manager container id/);
    expect(describeBadGtmId('hello')).toMatch(/must look like/);
  });
});

describe('gtmScriptUrl and gtmNoScriptUrl', () => {
  it('builds the default URLs', () => {
    expect(gtmScriptUrl({ gtmId: 'GTM-ABC1234' })).toBe('https://www.googletagmanager.com/gtm.js?id=GTM-ABC1234');
    expect(gtmNoScriptUrl({ gtmId: 'GTM-ABC1234' })).toBe('https://www.googletagmanager.com/ns.html?id=GTM-ABC1234');
  });

  it('adds the data layer name only when it is not the default', () => {
    expect(gtmScriptUrl({ gtmId: 'GTM-ABC1234', dataLayerName: 'dataLayer' })).not.toContain('&l=');
    expect(gtmScriptUrl({ gtmId: 'GTM-ABC1234', dataLayerName: 'myLayer' })).toContain('&l=myLayer');
  });

  it('adds environment params', () => {
    const url = gtmScriptUrl({ gtmId: 'GTM-ABC1234', auth: 'a b', preview: 'env-3' });
    expect(url).toBe('https://www.googletagmanager.com/gtm.js?id=GTM-ABC1234&gtm_auth=a%20b&gtm_preview=env-3&gtm_cookies_win=x');
    expect(gtmNoScriptUrl({ gtmId: 'GTM-ABC1234', auth: 'x', preview: 'env-3' })).toContain('gtm_auth=x&gtm_preview=env-3');
  });

  it('supports a tagging server host and a full script path', () => {
    expect(gtmScriptUrl({ gtmId: 'GTM-ABC1234', scriptUrl: 'https://sgtm.example.com/' })).toBe(
      'https://sgtm.example.com/gtm.js?id=GTM-ABC1234',
    );
    expect(gtmScriptUrl({ gtmId: 'GTM-ABC1234', scriptUrl: 'https://sgtm.example.com/x/loader.js' })).toBe(
      'https://sgtm.example.com/x/loader.js?id=GTM-ABC1234',
    );
    expect(gtmNoScriptUrl({ gtmId: 'GTM-ABC1234', scriptUrl: 'https://sgtm.example.com/x/loader.js' })).toBe(
      'https://sgtm.example.com/x/ns.html?id=GTM-ABC1234',
    );
  });
});

describe('sanitizeUrl', () => {
  it('removes sensitive query params and keeps the rest', () => {
    expect(sanitizeUrl('https://a.com/x?token=1&utm_source=mail&page=2')).toBe('https://a.com/x?utm_source=mail&page=2');
    expect(sanitizeUrl('https://a.com/x?reset_token=1&API_KEY=2&password=3&session_id=4')).toBe('https://a.com/x');
    expect(sanitizeUrl('https://a.com/cb?code=abc&state=xyz&ok=1')).toBe('https://a.com/cb?ok=1');
  });

  it('keeps harmless params that only contain a short sensitive word', () => {
    expect(sanitizeUrl('https://a.com/x?promo_code=SPRING&keyword=shoes')).toBe('https://a.com/x?promo_code=SPRING&keyword=shoes');
  });

  it('removes params whose value looks like an email address', () => {
    expect(sanitizeUrl('https://a.com/x?u=jane%40example.com&ref=home')).toBe('https://a.com/x?ref=home');
  });

  it('removes credentials and token style hashes, keeps anchors', () => {
    expect(sanitizeUrl('https://user:pw@a.com/x#access_token=abc')).toBe('https://a.com/x');
    expect(sanitizeUrl('https://a.com/x#pricing')).toBe('https://a.com/x#pricing');
  });

  it('removes extra params given by the developer, case insensitive', () => {
    expect(sanitizeUrl('https://a.com/x?OrderRef=9&q=1', ['orderref'])).toBe('https://a.com/x?q=1');
  });

  it('falls back to cutting the query when the URL cannot be parsed', () => {
    expect(sanitizeUrl('not a url?token=1')).toBe('not a url');
  });
});

describe('stripQuery', () => {
  it('drops query, hash and credentials and resolves relative URLs', () => {
    expect(stripQuery('https://u:p@a.com/send?x=1#top')).toBe('https://a.com/send');
    expect(stripQuery('/api/lead?x=1', 'https://a.com/page')).toBe('https://a.com/api/lead');
  });
});
