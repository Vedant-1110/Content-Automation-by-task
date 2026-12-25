import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { prisma } from '../utils/prisma.js';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  workspaceId: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

const JWT_SECRET = process.env.JWT_SECRET || 'dev-jwt-secret-change-in-prod';
const AUTH_CACHE_TTL_MS = 60_000;
const authCache = new Map<string, { user: AuthUser; expiresAt: number }>();

export function invalidateAuthCache(userId?: string): void {
  if (userId) {
    authCache.delete(userId);
  } else {
    authCache.clear();
  }
}

export function signToken(payload: { userId: string; role: Role }): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const token =
      req.cookies?.auth_token ||
      (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);

    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const decoded = jwt.verify(token, JWT_SECRET) as { userId: string; role: Role };
    const cached = authCache.get(decoded.userId);
    if (cached && cached.expiresAt > Date.now()) {
      req.user = cached.user;
      next();
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      include: { workspaces: { take: 1, orderBy: { createdAt: 'asc' } } },
    });

    if (!user || !user.isActive) {
      authCache.delete(decoded.userId);
      res.status(401).json({ error: 'Account is inactive or not found' });
      return;
    }

    let workspace = user.workspaces[0];
    if (!workspace) {
      workspace = await prisma.workspace.create({
        data: { name: `${user.name}'s Workspace`, ownerId: user.id },
      });
    }

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      workspaceId: workspace.id,
    };
    authCache.set(decoded.userId, { user: authUser, expiresAt: Date.now() + AUTH_CACHE_TTL_MS });
    req.user = authUser;

    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session' });
  }
}

export function requireRole(...roles: Role[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Forbidden: insufficient permissions' });
      return;
    }
    next();
  };
}
