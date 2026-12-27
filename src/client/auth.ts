export type PortalRole = 'mestre' | 'player';

export interface AuthUser {
  id: number;
  uid: string;
  username: string;
  email: string;
  displayName: string;
  role: PortalRole;
  diceColor?: string;
}

type AuthListener = (user: AuthUser | null, token: string) => void;

let cachedToken = '';
let currentUser: AuthUser | null = null;
const listeners = new Set<AuthListener>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener(currentUser, cachedToken);
  }
}

function setMemorySession(user: AuthUser | null, token: string): void {
  currentUser = user;
  cachedToken = token;
}

const AUTH_CSRF_HEADER = 'EscudoDoMestre';

async function postAuthJson(
  url: string,
  payload: Record<string, unknown>,
  bearerToken?: string,
): Promise<{ user: AuthUser; token: string }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': AUTH_CSRF_HEADER,
  };
  if (bearerToken) {
    headers.Authorization = `Bearer ${bearerToken}`;
  }
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers,
    body: JSON.stringify(payload),
  });
  const contentType = (res.headers.get('Content-Type') || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (contentType !== 'application/json') {
    throw new Error(`Não foi possível conectar (${res.status}). Tente novamente.`);
  }
  const data = (await res.json()) as {
    user?: AuthUser;
    token?: string;
    error?: string;
  };
  if (!res.ok || !data.user || !data.token) {
    throw new Error(data.error || `Falha na autenticação (${res.status}).`);
  }
  return { user: data.user, token: data.token };
}

export async function getToken(): Promise<string> {
  return cachedToken;
}

export function getCachedToken(): string {
  return cachedToken;
}

export function getCurrentUser(): AuthUser | null {
  return currentUser;
}

let inFlightRestore: Promise<{ user: AuthUser; token: string } | null> | null = null;
let initialRestoreSettled = false;

export async function restoreSession(options?: {
  force?: boolean;
}): Promise<{ user: AuthUser; token: string } | null> {
  if (!options?.force) {
    if (inFlightRestore) {
      return inFlightRestore;
    }
    if (initialRestoreSettled && currentUser && cachedToken) {
      return { user: currentUser, token: cachedToken };
    }
  }

  let run: Promise<{ user: AuthUser; token: string } | null> | null = null;
  run = (async () => {
    try {
      const res = await fetch('/api/auth/me', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { 'X-Requested-With': AUTH_CSRF_HEADER },
      });
      const contentType = (res.headers.get('Content-Type') || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      if (!res.ok || contentType !== 'application/json') {
        setMemorySession(null, '');
        notifyListeners();
        return null;
      }
      const data = (await res.json()) as {
        user?: AuthUser;
        token?: string;
      };
      if (!data.user || !data.token) {
        setMemorySession(null, '');
        notifyListeners();
        return null;
      }
      setMemorySession(data.user, data.token);
      notifyListeners();
      return { user: data.user, token: data.token };
    } catch {
      setMemorySession(null, '');
      notifyListeners();
      return null;
    } finally {
      initialRestoreSettled = true;
      if (inFlightRestore === run) {
        inFlightRestore = null;
      }
    }
  })();

  inFlightRestore = run;
  return run;
}

if (typeof window !== 'undefined' && typeof fetch === 'function') {
  void restoreSession();
}

export async function registerWithPassword(input: {
  username: string;
  password: string;
  displayName?: string;
  role?: PortalRole;
  remember?: boolean;
}): Promise<{ user: AuthUser; token: string }> {
  const normalizedRole: PortalRole = input.role === 'player' ? 'player' : 'mestre';
  const session = await postAuthJson('/api/auth/register', {
    username: input.username,
    password: input.password,
    display_name: input.displayName || '',
    role: normalizedRole,
    remember: input.remember !== false,
  });
  setMemorySession(session.user, session.token);
  notifyListeners();
  return session;
}

export async function loginWithPassword(input: {
  username: string;
  password: string;
  role?: PortalRole;
  remember?: boolean;
}): Promise<{ user: AuthUser; token: string }> {
  const normalizedRole: PortalRole =
    input.role === 'player' ? 'player' : 'mestre';
  const session = await postAuthJson('/api/auth/login', {
    username: input.username,
    password: input.password,
    role: normalizedRole,
    remember: input.remember !== false,
  });
  setMemorySession(session.user, session.token);
  notifyListeners();
  return session;
}

export async function switchRole(role: PortalRole): Promise<{ user: AuthUser; token: string }> {
  if (!cachedToken) {
    throw new Error('Sessão expirada. Entre novamente para continuar.');
  }
  const normalizedRole: PortalRole = role === 'player' ? 'player' : 'mestre';
  const session = await postAuthJson(
    '/api/auth/session',
    { role: normalizedRole },
    cachedToken,
  );
  setMemorySession(session.user, session.token);
  return session;
}

export async function signOutUser(): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-Requested-With': AUTH_CSRF_HEADER },
    });
  } catch {
    // Clearing in-memory credentials is authoritative even if network logout fails.
  }
  setMemorySession(null, '');
  notifyListeners();
}

export function onAuthChange(callback: AuthListener, emitInitial = true): () => void {
  listeners.add(callback);
  if (emitInitial) {
    callback(currentUser, cachedToken);
  }
  return () => {
    listeners.delete(callback);
  };
}
