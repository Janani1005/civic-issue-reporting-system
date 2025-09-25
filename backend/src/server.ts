import express from 'express';
import http from 'http';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import path from 'path';
import { Server as SocketIOServer } from 'socket.io';
import swaggerUi from 'swagger-ui-express';
import swaggerJSDoc from 'swagger-jsdoc';

import { config } from '@/config';
import routes from '@/routes';
import { generalRateLimit, speedLimiter } from '@/middleware/rate-limit.middleware';
import { SLAService } from '@/services/sla.service';

const app = express();

// Trust proxy if behind load balancer
app.set('trust proxy', 1);

// Security headers
app.use(helmet());

// Basic CORS
app.use(cors({
  origin: true,
  credentials: true,
}));

// Compression
app.use(compression());

// Request logging
app.use(morgan(config.server.env === 'production' ? 'combined' : 'dev'));

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Rate limiting & slowdown
app.use(generalRateLimit);
app.use(speedLimiter);

// Static files for uploads (only redacted and thumbnails directories are public)
app.use('/uploads/redacted', express.static(path.resolve(config.upload.uploadPath, 'redacted')));
app.use('/uploads/thumbnails', express.static(path.resolve(config.upload.uploadPath, 'thumbnails')));

// Lightweight caching for GET endpoints
app.use((req, res, next) => {
  if (req.method === 'GET') {
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  }
  next();
});

// API docs (Swagger)
const swaggerSpec = swaggerJSDoc({
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'CivicReport API',
      version: '1.0.0',
    },
  },
  apis: [],
});
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// Health endpoint
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Mount API routes
app.use('/api', routes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ success: false, error: 'Not Found' });
});

// Error handler
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error(err);
  res.status(err.status || 500).json({ success: false, error: err.message || 'Internal Server Error' });
});

// HTTP server + Socket.io
const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: { origin: true, credentials: true },
});

io.on('connection', (socket) => {
  socket.on('join-issue-room', (issueId: string) => {
    socket.join(`issue:${issueId}`);
  });
});

// Initialize background services
SLAService.initialize();

// Start server
const port = config.server.port;
const host = config.server.host;
server.listen(port, () => {
  console.log(`CivicReport API listening at http://${host}:${port}`);
});

export default server;


