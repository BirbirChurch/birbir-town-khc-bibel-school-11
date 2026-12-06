import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
  app,
  getEmailProviderConfig,
  getStudentBotToken,
  sendServerEmail
} from './server/app.ts';
import {
  ensureTelegramStudentBotRunning,
  isServerlessRuntime,
  startTelegramStudentBot
} from './server/telegramStudentBot.ts';
import { startTeacherReminderScheduler } from './server/teacherReminderScheduler.ts';

dotenv.config();

// Keep the 24/7 server & Telegram bot alive through transient network/socket errors
process.on('unhandledRejection', (reason) => {
  console.warn('[Server 24/7 Guard] Unhandled promise rejection (process kept alive):', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[Server 24/7 Guard] Uncaught exception (process kept alive):', err);
});

const PORT = Number(process.env.PORT || 3000);
const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(CURRENT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
    if (isServerlessRuntime()) {
      return;
    }

    void startTelegramStudentBot(getStudentBotToken);
    startTeacherReminderScheduler({ sendServerEmail, getEmailProviderConfig });

    // 24/7 supervisor interval: ensure bot remains active & keep HTTP listener warm
    setInterval(() => {
      if (getStudentBotToken()) {
        void ensureTelegramStudentBotRunning(getStudentBotToken).catch(() => null);
      }
      const explicitKeepAlive = (process.env.TELEGRAM_KEEPALIVE_URL || '').trim();
      const appUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
      const publicAppKeepAlive =
        process.env.NODE_ENV === 'production' &&
        /^https:\/\/[a-z0-9.-]+/i.test(appUrl) &&
        !appUrl.includes('MY_APP_URL') &&
        !/^https:\/\/ais-(dev|pre)-/i.test(appUrl)
          ? `${appUrl}/api/health`
          : '';
      const keepAliveTarget = explicitKeepAlive || publicAppKeepAlive || `http://127.0.0.1:${PORT}/api/health`;
      void fetch(keepAliveTarget, { redirect: 'manual', signal: AbortSignal.timeout(5000) }).catch(() => null);
    }, 4 * 60 * 1000);
  });
}

if (!isServerlessRuntime()) {
  void startServer();
}

export default app;
