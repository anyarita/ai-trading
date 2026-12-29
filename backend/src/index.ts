import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { WebSocketServer, WebSocket } from 'ws';
import { initDatabase, logExecution } from './db/database.js';
import { apiRouter } from './routes/api.js';
import { registerBotBroadcaster, startBotEngineLoop } from './engine/botEngine.js';

dotenv.config();
initDatabase();

const app = express();
const PORT = Number(process.env.PORT || 4000);

app.use(
  helmet({
    contentSecurityPolicy: false,
  })
);
app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'AI TRADING Backend', timestamp: new Date().toISOString() });
});

app.use('/api', apiRouter);

// Serve built frontend in production when present
const frontendDist = path.resolve(process.cwd(), '../frontend/dist');
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function broadcast(event: string, payload: unknown): void {
  const msg = JSON.stringify({ event, payload });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  }
}

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ event: 'connected', payload: { timestamp: new Date().toISOString() } }));
});

registerBotBroadcaster(broadcast);
startBotEngineLoop();

server.listen(PORT, '0.0.0.0', () => {
  logExecution('INFO', 'SERVER', `AI TRADING backend listening on port ${PORT}`);
  console.log(`AI TRADING backend listening on http://0.0.0.0:${PORT}`);
});
