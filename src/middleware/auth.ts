import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { and, eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { memberships, profiles } from '../db/schema.ts';
import { hasPermission } from '../shared/business-rules.ts';
import type { BusinessRole, Permission } from '../shared/types.ts';

export interface AuthContext {
  organizationId: string;
  branchId: string | null;
  profileId: string;
  role: BusinessRole;
  permissions: string[];
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  authContext?: AuthContext;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing bearer token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty bearer token' });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error('Token verification failed:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session token' });
  }
};

export const requireOrgPermission = (permission?: Permission) => {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const orgId = (req.params['orgId'] || req.headers['x-organization-id']) as string | undefined;
      if (!orgId) {
        res.status(400).json({ error: 'Missing organization identifier' });
        return;
      }

      const [profile] = await db
        .select()
        .from(profiles)
        .where(eq(profiles.uid, req.user.uid))
        .limit(1);

      if (!profile) {
        res.status(403).json({ error: 'Forbidden: User profile not initialized' });
        return;
      }

      const [membership] = await db
        .select()
        .from(memberships)
        .where(
          and(
            eq(memberships.organizationId, orgId),
            eq(memberships.profileId, profile.id),
            eq(memberships.status, 'active'),
          ),
        )
        .limit(1);

      if (!membership) {
        res.status(403).json({ error: 'Forbidden: Account does not belong to this organization' });
        return;
      }

      const role = membership.role as BusinessRole;
      const customPerms = Array.isArray(membership.permissions) ? membership.permissions : [];

      if (permission && !hasPermission(role, permission, customPerms)) {
        res.status(403).json({
          error: `Forbidden: Role "${role}" lacks required permission "${permission}"`,
        });
        return;
      }

      req.authContext = {
        organizationId: orgId,
        branchId: membership.branchId ?? null,
        profileId: profile.id,
        role,
        permissions: customPerms,
      };
      next();
    } catch (error) {
      console.error('Authorization check failed:', error);
      res.status(500).json({ error: 'Authorization verification error' });
    }
  };
};

// Sliding-window rate limiter per IP + route bucket
const rateBuckets = new Map<string, number[]>();

export const rateLimit = (maxRequests: number, windowMs: number) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip ?? 'unknown'}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const history = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
    if (history.length >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please slow down and try again shortly.' });
      return;
    }
    history.push(now);
    rateBuckets.set(key, history);
    next();
  };
};
