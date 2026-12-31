import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import {
  handleAdminSend,
  handleNotifyAccepted,
  handleNotifyApplication,
  handleSendOtp,
  handleSmsStatus,
  handleVerifyOtp,
  isSmsConfigured,
} from './api/_lib/smsCore.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));

app.get('/api/sms/status', (req: Request, res: Response) => void handleSmsStatus(req, res));
app.post('/api/sms/send-otp', (req: Request, res: Response) => void handleSendOtp(req, res));
app.post('/api/sms/verify-otp', (req: Request, res: Response) => handleVerifyOtp(req, res));
app.post('/api/sms/notify-application', (req: Request, res: Response) => void handleNotifyApplication(req, res));
app.post('/api/sms/notify-accepted', (req: Request, res: Response) => void handleNotifyAccepted(req, res));
app.post('/api/sms/admin-send', (req: Request, res: Response) => void handleAdminSend(req, res));

// Unknown /api/* routes return JSON 404 instead of index.html
app.all('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ ok: false, error: 'API route not found.' });
});

async function startServer() {
  if (!isProduction) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CMC Tutors server listening on http://localhost:${PORT} (SMS configured: ${isSmsConfigured()})`);
  });
}

void startServer();
