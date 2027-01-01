import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import { prisma } from './utils/prisma.js';
import authRoutes from './routes/auth.routes.js';
import adminRoutes from './routes/admin.routes.js';
import accountsRoutes from './routes/accounts.routes.js';
import inboxRoutes from './routes/inbox.routes.js';
import metaWebhookRoutes from './routes/meta-webhook.routes.js';
import workspaceRoutes from './routes/workspace.routes.js';
import onboardingRoutes from './routes/onboarding.routes.js';
import nicheBriefRoutes from './routes/nicheBrief.routes.js';
import analyticsRoutes from './routes/analytics.routes.js';
import studioRoutes from './routes/studio.routes.js';
import thumbnailRoutes from './routes/thumbnail.routes.js';
import { startWeeklyTrendingScheduler } from './trending/weeklyMaintenance.js';
import { startTrendingAutoRefreshScheduler } from './trending/autoRefresh.js';
import trendsRoutes from './routes/trends.routes.js';
import instagramRoutes from './routes/instagram.routes.js';
import youtubeRoutes from './routes/youtube.routes.js';
import facebookRoutes from './routes/facebook.routes.js';
import strategyRoutes from './routes/strategy.routes.js';
import calendarRoutes from './routes/calendar.routes.js';
import automationRoutes from './routes/automation-workspace.js';
import notificationsRoutes from './routes/notifications.routes.js';
import mediaRoutes from './routes/media.routes.js';
import skillsRoutes from './routes/skills.routes.js';
import {
  startInstagramCommentPollingScheduler,
  startInstagramReelScheduler,
} from './services/instagram.service.js';
import { startAccountSyncScheduler } from './services/account-sync.service.js';
import { startProductionReminderScheduler } from './services/production-planner.service.js';
import { startScheduledDraftReconciler } from './services/scheduled-reconciler.service.js';
import { startAnalyticsSnapshotScheduler } from './services/analytics-snapshots.service.js';
import { startComplianceRetentionScheduler } from './services/compliance-cleanup.service.js';
import { getMediaRootDir } from './services/ffmpeg-media.service.js';

const app = express();
const PORT = Number(process.env.PORT) || 4000;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

app.use(
  cors({
    origin: [FRONTEND_URL, 'http://localhost:3000', 'http://127.0.0.1:3000'],
    credentials: true,
  })
);
app.use(
  express.json({
    limit: '100mb',
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
    },
  })
);
app.use(cookieParser());

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'rewamp-dashboard-backend',
    youtubeApiConfigured: Boolean(process.env.YOUTUBE_API_KEY),
    bufferApiConfigured: Boolean(process.env.BUFFER_API_KEY),
    linkedinApiConfigured: Boolean(
      process.env.BUFFER_API_KEY ||
      (process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET) ||
      process.env.LINKEDIN_ACCESS_TOKEN
    ),
    facebookApiConfigured: Boolean(
      (process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET) ||
      process.env.FACEBOOK_ACCESS_TOKEN
    ),
    instagramApiConfigured: Boolean(
      (process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET) ||
      process.env.INSTAGRAM_ACCESS_TOKEN
    ),
  });
});

app.use('/api/auth', authRoutes);
// Meta callback URLs may be configured without the /api prefix (for example
// https://<ngrok-host>/auth/facebook/callback).
app.use('/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/accounts', accountsRoutes);
app.use('/api/inbox', inboxRoutes);
app.use('/api/webhooks/meta', metaWebhookRoutes);
app.use('/api/workspace', workspaceRoutes);
app.use('/api/onboarding', onboardingRoutes);
app.use('/api/niche-brief', nicheBriefRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/studio', studioRoutes);
app.use('/api/thumbnails', thumbnailRoutes);
app.use('/api/trends', trendsRoutes);
app.use('/api/instagram', instagramRoutes);
app.use('/api/youtube', youtubeRoutes);
app.use('/api/facebook', facebookRoutes);
app.use('/api/strategy', strategyRoutes);
app.use('/api/calendar', calendarRoutes);
app.use('/api/automation', automationRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/media', mediaRoutes);
app.use('/api/skills', skillsRoutes);
app.use('/api/media', express.static(getMediaRootDir()));

async function seedDefaults() {
  try {
    const adminEmail = 'admin@rewamp.io';
    const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
    if (!existingAdmin) {
      const passwordHash = await bcrypt.hash('Admin@123', 10);
      await prisma.user.create({
        data: {
          email: adminEmail,
          name: 'Platform Admin',
          passwordHash,
          role: 'ADMIN',
          workspaces: { create: { name: 'Admin Workspace' } },
        },
      });
      console.log('Seeded default ADMIN: admin@rewamp.io / Admin@123');
    }

    const userEmail = 'creator@rewamp.io';
    const existingUser = await prisma.user.findUnique({ where: { email: userEmail } });
    if (!existingUser) {
      const passwordHash = await bcrypt.hash('Creator@123', 10);
      await prisma.user.create({
        data: {
          email: userEmail,
          name: 'Alex Creator',
          passwordHash,
          role: 'USER',
          workspaces: { create: { name: 'Alex Creator Workspace' } },
        },
      });
      console.log('Seeded default USER: creator@rewamp.io / Creator@123');
    }
  } catch (err) {
    console.warn('Seed skipped (database may not be migrated yet):', (err as Error).message);
  }
}

app.listen(PORT, () => {
  console.log(`Backend server listening on http://localhost:${PORT}`);
  void seedDefaults();
  startWeeklyTrendingScheduler();
  startTrendingAutoRefreshScheduler();
  startInstagramReelScheduler();
  startScheduledDraftReconciler();
  startInstagramCommentPollingScheduler();
  startAccountSyncScheduler();
  startProductionReminderScheduler();
  startAnalyticsSnapshotScheduler();
  startComplianceRetentionScheduler();
});
