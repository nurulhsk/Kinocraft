import type { Request, Response, NextFunction } from 'express';
export function localAiGuard() {
  let active = 0;
  let recent: number[] = [];
  return (req: Request, res: Response, next: NextFunction) => {
    const host = req.get('host') ?? '';
    const origin = req.get('origin');
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) || !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') || (origin && origin !== `http://${host}` && origin !== `https://${host}`) || req.get('sec-fetch-site') === 'cross-site' || req.get('x-kinocraft-local') !== '1') {
      res.status(403).json({error:'AI requests are restricted to the local Kinocraft application.'}); return;
    }
    const now = Date.now(); recent = recent.filter(t => now-t < 60000);
    if (active >= 2 || recent.length >= 60) { res.status(429).json({error:'Too many AI requests. Please retry shortly.'}); return; }
    recent.push(now); active++;
    let released = false; const release = () => { if (!released) { released = true; active--; } };
    res.once('finish', release); res.once('close', release); next();
  };
}
