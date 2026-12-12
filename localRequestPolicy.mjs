// Reject DNS rebinding and cross-origin requests before any API or Vite handler.
export function isLocalRequest({host, origin, fetchSite, peer}) {
  if (typeof host !== 'string' || !/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host)) return false;
  if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(peer)) return false;
  if (fetchSite === 'cross-site') return false;
  return origin === undefined || origin === `http://${host}`;
}
