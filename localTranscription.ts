import express from 'express';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let busy = false;
export function registerLocalTranscription(app: express.Express) {
  app.post(['/api/pulsecut/transcribe-local', '/api/lyrics/transcribe-local'], (req, res, next) => {
    const host = req.get('host') ?? '';
    const peer = req.socket.remoteAddress ?? '';
    const origin = req.get('origin');
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(peer) || (origin && origin !== `http://${host}` && origin !== `https://${host}`) || req.get('sec-fetch-site') === 'cross-site' || req.get('x-pulsecut-local') !== '1') {
      res.status(403).json({error: 'Local transcription is restricted to this computer.'}); return;
    }
    if (busy) { res.status(429).json({error: 'A local transcription is already running.'}); return; }
    next();
  }, express.raw({type: 'application/octet-stream', limit: '200mb'}), async (req, res) => {
    if (busy) { res.status(429).json({error: 'A local transcription is already running.'}); return; }
    if (!Buffer.isBuffer(req.body) || !req.body.length) { res.status(400).json({error: 'Audio file required.'}); return; }
    const language = String(req.query.language ?? 'auto');
    if (!/^(auto|[a-z]{2,3})$/.test(language)) { res.status(400).json({error: 'Invalid language.'}); return; }
    busy = true;
    let dir: string | undefined;
    try {
      dir = await mkdtemp(path.join(tmpdir(), 'kinocraft-caption-'));
      const audio = path.join(dir, 'voiceover.audio');
      await writeFile(audio, req.body);
      if (res.destroyed) return;
      const python = process.env.PULSECUT_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
      const song = req.path === '/api/lyrics/transcribe-local';
      const separate = song && req.query.separate === '1';
      const script = fileURLToPath(new URL(song ? './scripts/song_transcribe.py' : './scripts/local_transcribe.py', import.meta.url));
      const requestedModel = String(req.query.model ?? '');
      const model = song && ['base','small','medium'].includes(requestedModel) ? requestedModel : process.env.PULSECUT_MODEL || 'base';
      const result = await new Promise<string>((resolve, reject) => {
        const child = spawn(separate ? (process.env.LYRIC_PYTHON || python) : python, [script, audio, '--model', model, '--language', language, ...(separate ? ['--separate'] : [])], {windowsHide: true, shell: false, env: {...process.env, HF_HUB_OFFLINE: '1', PYTHONIOENCODING: 'utf-8'}});
        let output = '', errors = '', settled = false;
        const close = () => { if (!res.writableEnded) child.kill(); };
        res.once('close', close);
        const finish = (err?: Error) => { if (settled) return; settled = true; clearTimeout(timer); res.removeListener('close', close); err ? reject(err) : resolve(output); };
        const timer = setTimeout(() => { child.kill(); }, 60 * 60 * 1000);
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        child.stdout.on('data', b => { output += b; if (output.length > 16_000_000) child.kill(); });
        child.stderr.on('data', b => { errors = (errors + b).slice(-4000); });
        child.once('error', err => finish(new Error(`Cannot start local Python: ${err.message}. See PULSECUT-SUBTITLES.md.`)));
        child.once('close', code => finish(code === 0 ? undefined : new Error(`Local transcription failed. Check Python and the downloaded model. ${errors}`)));
      });
      if (!res.destroyed) res.json(JSON.parse(result));
    } catch (error) {
      if (!res.destroyed) res.status(500).json({error: error instanceof Error ? error.message : 'Local transcription failed.'});
    } finally {
      if (dir) await rm(dir, {recursive: true, force: true}).catch(() => {});
      busy = false;
    }
  });
}
