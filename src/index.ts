/**
 * wonderful-gtm · main entry: React components and hooks plus the core functions
 * Written by Roman Baranov · https://github.com/wonderful-guy/wonderful-gtm · MIT
 *
 * This is a client module. In React Server Components import from `wonderful-gtm/server`.
 * Without React import from `wonderful-gtm/core`.
 */
'use client';

export { GtmProvider } from './react/GtmProvider';
export type { GtmProviderProps } from './react/GtmProvider';
export { GtmNoScript } from './react/GtmNoScript';
export type { GtmNoScriptProps } from './react/GtmNoScript';
export { TrackedForm } from './react/TrackedForm';
export type { TrackedFormProps } from './react/TrackedForm';
export { useGtm } from './react/useGtm';
export type { GtmApi } from './react/useGtm';
export { useTrackedForm } from './react/useTrackedForm';
export type { TrackedFormHandle, UseTrackedFormOptions } from './react/useTrackedForm';
export { useGtmPageView } from './react/useGtmPageView';
export type { UseGtmPageViewOptions } from './react/useGtmPageView';

export * from './core/index';
