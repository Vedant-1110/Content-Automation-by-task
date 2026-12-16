import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { google } from 'googleapis';
import { prisma } from '../utils/prisma.js';

const STATE_TTL_MS = 10 * 60 * 1000;

function config() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  // Reuse the Google OAuth callback already registered for YouTube unless an
  // explicit app-login callback is configured separately.
  const redirectUri = process.env.GOOGLE_AUTH_REDIRECT_URI?.trim() || process.env.GOOGLE_REDIRECT_URI?.trim() || 'http://localhost:4000/api/auth/google/callback';
  if (!clientId || !clientSecret) throw new Error('Google Sign-In is not configured.');
  return { clientId, clientSecret, redirectUri };
}

function hash(value: string) { return crypto.createHash('sha256').update(value).digest('hex'); }

export async function getGoogleSignInUrl() {
  const { clientId, clientSecret, redirectUri } = config();
  const state = crypto.randomBytes(32).toString('base64url');
  await prisma.oAuthLoginTransaction.create({ data: { stateHash: hash(state), expiresAt: new Date(Date.now() + STATE_TTL_MS) } });
  const client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  return client.generateAuthUrl({ access_type: 'online', prompt: 'select_account', scope: ['openid', 'email', 'profile'], state });
}

export async function signInWithGoogle(code: string, state: string) {
  const transaction = await prisma.oAuthLoginTransaction.findUnique({ where: { stateHash: hash(state) } });
  if (!transaction || transaction.consumedAt || transaction.expiresAt <= new Date()) throw new Error('Google login state is invalid or expired.');
  const consumed = await prisma.oAuthLoginTransaction.updateMany({ where: { id: transaction.id, consumedAt: null, expiresAt: { gt: new Date() } }, data: { consumedAt: new Date() } });
  if (consumed.count !== 1) throw new Error('Google login state has already been used.');

  const { clientId, clientSecret, redirectUri } = config();
  const client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  const { tokens } = await client.getToken(code);
  if (!tokens.id_token) throw new Error('Google did not return an identity token.');
  const verified = await client.verifyIdToken({ idToken: tokens.id_token, audience: clientId });
  const payload = verified.getPayload();
  if (!payload?.sub || !payload.email || payload.email_verified === false) throw new Error('Google account email is not verified.');

  let isNewUser = false;
  let user = await prisma.user.findFirst({ where: { OR: [{ googleSubject: payload.sub }, { email: payload.email.toLowerCase() }] }, include: { workspaces: { take: 1, orderBy: { createdAt: 'asc' } } } });
  if (user?.googleSubject && user.googleSubject !== payload.sub) throw new Error('This email is linked to another Google account.');
  if (!user) {
    isNewUser = true;
    const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
    user = await prisma.user.create({ data: { email: payload.email.toLowerCase(), name: payload.name || payload.email.split('@')[0], googleSubject: payload.sub, passwordHash, workspaces: { create: { name: `${payload.name || 'Creator'}'s Workspace` } } }, include: { workspaces: { take: 1 } } });
  } else if (!user.googleSubject) {
    user = await prisma.user.update({ where: { id: user.id }, data: { googleSubject: payload.sub, name: payload.name || user.name }, include: { workspaces: { take: 1 } } });
  }
  if (!user.isActive) throw new Error('Account is deactivated. Contact an administrator.');
  let workspace = user.workspaces[0];
  if (!workspace) workspace = await prisma.workspace.create({ data: { name: `${user.name}'s Workspace`, ownerId: user.id } });
  const [preferences, topics] = await prisma.$transaction([
    prisma.onboardingPreference.count({ where: { userId: user.id, workspaceId: workspace.id } }),
    prisma.onboardingTopic.count({ where: { userId: user.id, workspaceId: workspace.id } }),
  ]);
  return { user, workspace, needsOnboarding: isNewUser || preferences === 0 || topics === 0 };
}
