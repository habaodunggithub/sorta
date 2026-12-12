import type { Plugin } from 'vite';

/** Puts Sorta's license and those of the bundled libraries under licenses/ in the build. */
export function licenses(options?: { also?: string[]; notes?: string[] }): Plugin;
