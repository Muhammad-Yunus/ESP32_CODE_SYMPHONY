import 'dotenv/config';
import http from 'http';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { initDatabase } from './server/db/index.ts';
import { createApiRouter } from './server/routes/api.ts';
import { logger } from './server/services/logger.ts';
import type { WsServerMessage } from './shared/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function bootstrap() {
  initDatabase();
  logger.info('server', 'SQLite database initialized');

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const clients = new Set<WebSocket>();
  wss.on('connection', (ws) => {
    clients.add(ws);
    logger.info('ws', 'Client connected', { activeClients: clients.size });
    const welcome: WsServerMessage = {
      type: 'log',
      stream: 'system',
      text: '[WS CONNECTED] Real-time ESP-IDF console stream ready.',
      timestamp: new Date().toISOString(),
    };
    ws.send(JSON.stringify(welcome));

    ws.on('close', (code) => {
      clients.delete(ws);
      logger.info('ws', 'Client disconnected', { code, activeClients: clients.size });
    });
    ws.on('error', (err) => {
      clients.delete(ws);
      logger.warn('ws', 'Client socket error', { error: err.message, activeClients: clients.size });
    });
  });

  const broadcast = (msg: WsServerMessage) => {
    const payload = JSON.stringify(msg);
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  };

  app.use('/api', createApiRouter(broadcast));

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    logger.error('server', 'Unhandled server error', { error: err.message });
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    logger.info('server', `ESP32 Code Symphony listening on http://localhost:${PORT}`, {
      mode: isProd ? 'production' : 'development',
    });
  });
}

bootstrap().catch((err) => {
  logger.error('server', 'Failed to start server', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
