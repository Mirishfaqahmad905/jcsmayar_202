import express from 'express';
import cors from 'cors';
import { ensureDataLoaded, flushDataWrites, initializeSeedData, storageMode } from './dataStore.js';
import authRoutes from './routes/auth.routes.js';
import publicRoutes from './routes/public.routes.js';
import adminRoutes from './routes/admin.routes.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

// Serverless instances must load persistent data and seed the admin
// account before any route reads it, and must flush Blob writes before
// the response ends (the instance may freeze right after responding).
app.use(async (_req, res, next) => {
  try {
    await ensureDataLoaded();
    await initializeSeedData();
    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      void flushDataWrites().finally(() => originalJson(body as any));
      return res;
    }) as typeof res.json;
    next();
  } catch (err) { next(err); }
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', college: 'Jamal College of Sciences, Mayar', backend: 'connected', storage: storageMode(), timestamp: new Date().toISOString() });
});
app.use('/api/auth', authRoutes);
app.use('/api', publicRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', (_req, res) => res.status(404).json({ success: false, message: 'API route not found.' }));
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[API Error]', err);
  if (!res.headersSent) res.status(err?.status || 500).json({ success: false, message: 'Server error. Please try again.' });
});
export default app;
