import { appVersionText } from '@app/domain';

/** The root `package.json` version, put in the bundle by `define` (`vite.config.ts`). */
declare const __RELEASE_VERSION__: string;

/**
 * Story 33.1: the line of Conta and Login. Both values are fixed in the bundle when it is built, so a
 * device that keeps an old build names that build, never the one on the server; nothing is read from
 * the network.
 */
export const APP_VERSION_TEXT = appVersionText(__RELEASE_VERSION__, import.meta.env.VITE_APP_VERSION);
