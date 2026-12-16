import crypto from 'node:crypto';
import { Platform } from '@prisma/client';
import { prisma } from '../utils/prisma.js';

const STATE_TTL_MS = 10 * 60 * 1000;

function hashState(state: string): string {
  return crypto.createHash('sha256').update(state).digest('hex');
}

export async function createOAuthTransaction(input: {
  provider: Platform;
  userId: string;
  workspaceId: string;
  redirectPath?: string;
  codeVerifier?: string;
}): Promise<string> {
  const state = crypto.randomBytes(32).toString('base64url');
  await prisma.oAuthTransaction.create({
    data: {
      stateHash: hashState(state),
      provider: input.provider,
      userId: input.userId,
      workspaceId: input.workspaceId,
      redirectPath: input.redirectPath,
      codeVerifier: input.codeVerifier,
      expiresAt: new Date(Date.now() + STATE_TTL_MS),
    },
  });
  return state;
}

export async function consumeOAuthTransaction(state: string, provider: Platform) {
  if (!state || state.length < 20) throw new Error('Invalid OAuth state');

  const transaction = await prisma.oAuthTransaction.findUnique({
    where: { stateHash: hashState(state) },
  });
  if (!transaction || transaction.provider !== provider || transaction.consumedAt || transaction.expiresAt <= new Date()) {
    throw new Error('OAuth state is invalid, expired, or already used');
  }

  const consumed = await prisma.oAuthTransaction.updateMany({
    where: { id: transaction.id, consumedAt: null, expiresAt: { gt: new Date() } },
    data: { consumedAt: new Date() },
  });
  if (consumed.count !== 1) throw new Error('OAuth state is invalid, expired, or already used');
  return transaction;
}

export function redactOAuthError(error: unknown): string {
  const message = error instanceof Error ? error.message : 'OAuth request failed';
  return message.replace(/(access_token|refresh_token|client_secret|code_verifier)=?[^\s&]*/gi, '$1=[redacted]');
}
