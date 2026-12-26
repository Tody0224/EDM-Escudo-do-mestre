import type { Request, Response, NextFunction } from 'express';
import { findUserById, type DbUser } from '../db/users.ts';
import { verifySessionToken, type SessionPayload } from '../lib/password-auth.ts';

export const SESSION_COOKIE_NAME = 'escudo_session';
export const SESSION_COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export type AuthSource = 'bearer' | 'cookie' | 'query';

export interface AuthRequest extends Request {
  sessionPayload?: SessionPayload;
  dbUser?: DbUser;
  authSource?: AuthSource;
}

export type VerifyTokenFn = (token: string) => Promise<SessionPayload> | SessionPayload;
export type LoadUserFn = (userId: number) => Promise<DbUser | null>;

export function parseCookieHeader(rawHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!rawHeader || typeof rawHeader !== 'string') return cookies;
  for (const part of rawHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }
  return cookies;
}

export function formatSessionCookie(
  token: string,
  maxAgeSeconds = SESSION_COOKIE_MAX_AGE_SECONDS,
): string {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSeconds}`;
}

export function formatClearSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`;
}

export function isTrustedCookieCsrfRequest(req: Request): boolean {
  const method = String(req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  const requestedWith = String(req.headers['x-requested-with'] || '').trim();
  if (requestedWith.length > 0) {
    return true;
  }
  const origin = String(req.headers.origin || '').trim();
  if (!origin) {
    return false;
  }
  let originHost = '';
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  const forwardedHost = String(req.headers['x-forwarded-host'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const host = forwardedHost || String(req.headers.host || '').trim().toLowerCase();
  return Boolean(host && originHost === host);
}

export function createRequireAuth(
  verifyToken: VerifyTokenFn = (token) => verifySessionToken(token),
  loadUser: LoadUserFn = (userId) => findUserById(userId),
) {
  return function requireAuth(options: { allowQueryToken?: boolean } = {}) {
    return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
      let token = '';
      let authSource: AuthSource | null = null;
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        token = authHeader.slice('Bearer '.length).trim();
        authSource = token ? 'bearer' : null;
      } else {
        const cookies = parseCookieHeader(req.headers.cookie);
        const cookieToken = cookies[SESSION_COOKIE_NAME];
        if (cookieToken) {
          token = cookieToken;
          authSource = 'cookie';
        } else if (
          options.allowQueryToken &&
          req.method === 'GET' &&
          typeof req.query.token === 'string'
        ) {
          token = req.query.token.trim();
          authSource = token ? 'query' : null;
        }
      }

      if (!token || !authSource) {
        res.status(401).json({ error: 'Autenticação obrigatória. Faça login para continuar.' });
        return;
      }

      if (authSource === 'cookie' && !isTrustedCookieCsrfRequest(req)) {
        res.status(403).json({ error: 'Origem da requisição não autorizada.' });
        return;
      }

      try {
        const decoded = await verifyToken(token);
        const dbUser = await loadUser(decoded.userId);
        if (!dbUser) {
          if (authSource === 'cookie') {
            res.append('Set-Cookie', formatClearSessionCookie());
          }
          res.status(401).json({ error: 'Conta não encontrada. Faça login novamente.' });
          return;
        }
        req.sessionPayload = decoded;
        req.dbUser = dbUser;
        req.authSource = authSource;
        next();
      } catch (error) {
        console.error('Error verifying session token:', error);
        if (authSource === 'cookie') {
          res.append('Set-Cookie', formatClearSessionCookie());
        }
        res.status(401).json({ error: 'Sessão inválida ou expirada. Faça login novamente.' });
      }
    };
  };
}

export const requireAuth = createRequireAuth();
