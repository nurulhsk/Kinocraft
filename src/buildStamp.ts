// Baked in by Vite at build time (see vite.config.ts): build date/time
// in IST plus short commit when the host provides one. Shown in the
// TopBar so Alisha can see from outside whether new code is live —
// if the stamp changed after a refresh, the update reached her.
declare const __BUILD_STAMP__: string | undefined;

export const BUILD_STAMP: string =
  typeof __BUILD_STAMP__ === 'string' && __BUILD_STAMP__
    ? __BUILD_STAMP__
    : 'build dev (not a live build)';
