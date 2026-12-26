import { getHardwareCapabilities } from './hardwareCapabilities.mjs';
import {registerProductionTools} from './productionToolRoutes';
import { registerOfflineExport } from './offlineExportRoutes';
import { registerLocalTranscription } from './localTranscription';
import {registerPythonMotion} from './pythonMotionRoute';
import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production' || process.argv.includes('--production');

import { isLocalRequest } from './localRequestPolicy.mjs';
import { localAiGuard } from './localAiGuard';

async function startServer() {
  const distDir = path.resolve(process.cwd(), 'dist');
  if (isProduction && !fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error('Production build is missing. Run npm run build before npm run start:production.');
  }
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    if (!isLocalRequest({host: req.get('host'), origin: req.get('origin'), fetchSite: req.get('sec-fetch-site'), peer: req.socket.remoteAddress})) {
      res.status(403).json({error: 'Kinocraft is restricted to local same-origin requests.'});
      return;
    }
    next();
  });
  registerProductionTools(app);
  registerLocalTranscription(app);
  registerPythonMotion(app);
  registerOfflineExport(app);
  app.use(['/api/pulsecut/transcribe-chunk'], localAiGuard());
  app.use(express.json({ limit: '30mb' }));

  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (
      err &&
      typeof err === 'object' &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large'
    ) {
      res.status(413).json({
        error: 'Request payload was too large. Try re-running Smart Auto-Director so audio chunks automatically.',
      });
      return;
    }
    next(err);
  });

  app.get('/api/hardware', async (req, res) => {
    if (req.headers['sec-fetch-site'] === 'cross-site' || (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)) { res.sendStatus(403); return; }
    try { res.set('Cache-Control', 'no-store').json(await getHardwareCapabilities()); } catch { res.status(503).json({error: 'Hardware probe unavailable'}); }
  });
  app.get('/api/health', (_req, res) => res.json({ok: true}));
  app.post('/api/pulsecut/transcribe-chunk', (_req, res) => {
    res.status(400).json({error: 'Use local transcription or import SRT/paste a script.'});
  });

  // Unknown API paths must not return the SPA HTML as a successful response.
  app.use('/api', (_req, res) => { res.status(404).json({error: 'Unknown Kinocraft API endpoint.'}); });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const listener = app.listen(PORT, '127.0.0.1', () => {
    console.log(`KinoCraft ${isProduction ? 'production' : 'development'} server running at http://localhost:${PORT}`);
  });
  listener.once('error', (error: NodeJS.ErrnoException) => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Stop the other Kinocraft instance or set PORT to another port.` : error.message);
    process.exit(1);
  });
}

void startServer().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
