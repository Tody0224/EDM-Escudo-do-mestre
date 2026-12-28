import express, { type NextFunction, type Request, type Response } from 'express';
import {
  createCampaignBoardPing,
  createCampaignBoardRoll,
  fetchAllDataForUser,
  fetchBoardSceneAssets,
  fetchCampaignBoardAssets,
  fetchCampaignBoardPings,
  fetchCampaignBoardRolls,
  fetchCampaignLiveState,
  fetchGameScenePayload,
  fetchSceneMedia,
  getBoardBinaryImage,
  getStreamMedia,
  handleDelete,
  handlePost,
  handlePut,
  joinCampaignByInviteCode,
  linkAgentToCampaign,
  previewCampaignByInviteCode,
  rotateCampaignInviteCode,
  storeCampaignSound,
  storeSceneVideo,
  unlinkAgentFromCampaign,
  updateCampaignLiveState,
} from './db/repository.ts';
import {
  createUserWithPassword,
  findUserAuthByUsername,
  updateUserDiceColor,
  updateUserRole,
  type DbUser,
  type PortalRole,
  type UserWithPassword,
} from './db/users.ts';
import {
  hashPassword,
  normalizeDisplayName,
  normalizeUsername,
  signSessionToken,
  validatePassword,
  verifyPassword,
} from './lib/password-auth.ts';
import {
  SESSION_COOKIE_NAME,
  formatClearSessionCookie,
  formatSessionCookie,
  isTrustedCookieCsrfRequest,
  parseCookieHeader,
  requireAuth as defaultRequireAuth,
  type AuthRequest,
} from './middleware/auth.ts';
import { HttpError, MAX_STREAMED_VIDEO_BYTES, normalizeDiceColor } from './validation.ts';

export interface MediaStreamPayload {
  mime: string;
  size: number;
  buffer: Buffer;
}

export interface BinaryImagePayload {
  mime: string;
  buffer: Buffer;
  etag: string;
}

export interface ApiResult {
  status: number;
  data: unknown;
}

export interface ApiDependencies {
  requireAuth: (options?: { allowQueryToken?: boolean }) => (
    req: AuthRequest,
    res: Response,
    next: NextFunction,
  ) => Promise<void> | void;
  findUserAuthByUsername: (username: string) => Promise<UserWithPassword | null>;
  createUserWithPassword: (input: {
    username: string;
    passwordHash: string;
    displayName: string;
    role: PortalRole;
  }) => Promise<DbUser>;
  updateUserRole: (userId: number, role: PortalRole) => Promise<DbUser>;
  updateUserDiceColor: (userId: number, diceColor: string) => Promise<DbUser>;
  fetchAllDataForUser: (user: DbUser, viewAs?: PortalRole) => Promise<unknown>;
  previewCampaignByInviteCode: (rawCode: unknown, user: DbUser) => Promise<ApiResult>;
  joinCampaignByInviteCode: (rawCode: unknown, user: DbUser, rawAgentId?: unknown) => Promise<ApiResult>;
  rotateCampaignInviteCode: (rawCampaignId: string, user: DbUser) => Promise<ApiResult>;
  linkAgentToCampaign: (rawAgentId: string, rawCampaignId: unknown, user: DbUser) => Promise<ApiResult>;
  unlinkAgentFromCampaign: (rawAgentId: string, user: DbUser) => Promise<ApiResult>;
  createCampaignBoardRoll: (rawCampaignId: string, body: unknown, user: DbUser) => Promise<ApiResult>;
  fetchCampaignBoardRolls: (rawCampaignId: string, rawSince: unknown, user: DbUser) => Promise<ApiResult>;
  createCampaignBoardPing: (rawCampaignId: string, body: unknown, user: DbUser) => Promise<ApiResult>;
  fetchCampaignBoardPings: (rawCampaignId: string, rawSince: unknown, user: DbUser) => Promise<ApiResult>;
  fetchCampaignLiveState: (rawCampaignId: string, user: DbUser) => Promise<ApiResult>;
  updateCampaignLiveState: (rawCampaignId: string, body: unknown, user: DbUser) => Promise<ApiResult>;
  fetchGameScenePayload: (rawSceneId: string, user: DbUser) => Promise<ApiResult>;
  fetchSceneMedia: (rawMediaId: string, user: DbUser) => Promise<ApiResult>;
  fetchBoardSceneAssets: (rawSceneId: string, user: DbUser) => Promise<ApiResult>;
  fetchCampaignBoardAssets: (rawCampaignId: string, user: DbUser) => Promise<ApiResult>;
  getStreamMedia: (
    kind: 'video' | 'sound',
    rawMediaId: string,
    user: DbUser,
  ) => Promise<MediaStreamPayload>;
  getBoardBinaryImage: (
    kind: 'scene_map' | 'scene_media' | 'board_prop' | 'board_token' | 'npc_image',
    rawId: string,
    user: DbUser,
  ) => Promise<BinaryImagePayload>;
  storeSceneVideo: (
    sceneIdVal: string,
    title: string,
    mime: string,
    buffer: Buffer,
    user: DbUser,
  ) => Promise<ApiResult>;
  storeCampaignSound: (
    campaignIdVal: string,
    title: string,
    mime: string,
    buffer: Buffer,
    user: DbUser,
  ) => Promise<ApiResult>;
  handlePost: (routePath: string, body: unknown, user: DbUser) => Promise<ApiResult>;
  handlePut: (routePath: string, body: unknown, user: DbUser) => Promise<ApiResult>;
  handleDelete: (routePath: string, user: DbUser) => Promise<ApiResult>;
}

const DEFAULT_DEPS: ApiDependencies = {
  requireAuth: defaultRequireAuth,
  findUserAuthByUsername,
  createUserWithPassword,
  updateUserRole,
  updateUserDiceColor,
  fetchAllDataForUser,
  previewCampaignByInviteCode,
  joinCampaignByInviteCode,
  rotateCampaignInviteCode,
  linkAgentToCampaign,
  unlinkAgentFromCampaign,
  createCampaignBoardRoll,
  fetchCampaignBoardRolls,
  createCampaignBoardPing,
  fetchCampaignBoardPings,
  fetchCampaignLiveState,
  updateCampaignLiveState,
  fetchGameScenePayload,
  fetchSceneMedia,
  fetchBoardSceneAssets,
  fetchCampaignBoardAssets,
  getStreamMedia,
  getBoardBinaryImage,
  storeSceneVideo,
  storeCampaignSound,
  handlePost,
  handlePut,
  handleDelete,
};

function sendMediaStream(req: Request, res: Response, media: MediaStreamPayload): void {
  const { mime, size, buffer } = media;
  const rangeHeader = req.headers.range;

  let start = 0;
  let end = size - 1;

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
    if (!match || (!match[1] && !match[2])) {
      start = size;
    } else if (!match[1]) {
      const suffix = Number(match[2]);
      start = suffix ? Math.max(size - suffix, 0) : size;
    } else {
      start = Number(match[1]);
      if (match[2]) {
        end = Math.min(Number(match[2]), end);
      }
    }

    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= size || start > end) {
      res.status(416);
      res.setHeader('Content-Range', `bytes */${size}`);
      res.setHeader('Content-Length', '0');
      res.end();
      return;
    }

    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
  } else {
    res.status(200);
  }

  res.setHeader('Content-Type', mime);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Length', String(end - start + 1));
  if (req.query.download === '1' || req.query.download === 'true') {
    const rawName = typeof req.query.filename === 'string' ? req.query.filename : 'midia';
    const safeName =
      rawName.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '') || 'midia';
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  }
  res.send(buffer.subarray(start, end + 1));
}

function sendBinaryImage(req: Request, res: Response, image: BinaryImagePayload): void {
  res.setHeader('Content-Type', image.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('ETag', image.etag);
  res.setHeader('Cache-Control', 'private, max-age=86400');
  if (req.query.download === '1' || req.query.download === 'true') {
    const rawName = typeof req.query.filename === 'string' ? req.query.filename : 'imagem';
    const safeName =
      rawName.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '') || 'imagem';
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  } else if (req.headers['if-none-match'] === image.etag) {
    res.status(304).end();
    return;
  }
  res.setHeader('Content-Length', String(image.buffer.length));
  res.status(200).send(image.buffer);
}

function readRawBody(req: Request, maxBytes = MAX_STREAMED_VIDEO_BYTES): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new HttpError(400, 'O arquivo enviado excede o limite suportado em memória.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', (err) => reject(err));
  });
}

function parsePortalRole(rawRole: unknown): PortalRole | null {
  if (rawRole === 'mestre' || rawRole === 'player') {
    return rawRole;
  }
  return null;
}

export function createApiRouter(overrides: Partial<ApiDependencies> = {}) {
  const deps: ApiDependencies = { ...DEFAULT_DEPS, ...overrides };
  const router = express.Router();
  const jsonParser = express.json({ limit: '350mb', strict: false });

  const authStrict = deps.requireAuth({ allowQueryToken: false });
  const authMediaStream = deps.requireAuth({ allowQueryToken: true });

  function requireJsonBody(req: Request, res: Response, next: NextFunction): void {
    const contentType = String(req.headers['content-type'] || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (contentType !== 'application/json') {
      res.status(415).json({ error: 'O corpo da requisição deve ser JSON.' });
      return;
    }
    jsonParser(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: 'JSON inválido no corpo da requisição.' });
        return;
      }
      if (
        req.body === undefined ||
        req.body === null ||
        typeof req.body !== 'object' ||
        Array.isArray(req.body)
      ) {
        res.status(400).json({ error: 'O corpo da requisição deve ser um objeto JSON.' });
        return;
      }
      next();
    });
  }

  function wrap(
    handler: (req: AuthRequest, res: Response) => Promise<ApiResult | void> | ApiResult | void,
  ) {
    return async (req: AuthRequest, res: Response) => {
      try {
        const result = await handler(req, res);
        if (result && !res.headersSent) {
          res.status(result.status).json(result.data);
        }
      } catch (err) {
        if (res.headersSent) return;
        if (err instanceof HttpError) {
          res.status(err.status).json({ error: err.message });
          return;
        }
        console.error('API route error:', err);
        res.status(500).json({ error: 'Falha interna ao acessar os dados.' });
      }
    };
  }

  // Public authentication endpoints (username + password)
  router.post(
    '/auth/register',
    requireJsonBody,
    wrap(async (req, res) => {
      const body = req.body as Record<string, unknown>;
      const username = normalizeUsername(body.username);
      const password = validatePassword(body.password);
      const displayName = normalizeDisplayName(body.display_name ?? body.displayName, username);
      const role: PortalRole = parsePortalRole(body.role) ?? 'mestre';
      const remember = body.remember !== false;

      const existing = await deps.findUserAuthByUsername(username);
      if (existing) {
        throw new HttpError(409, 'Este nome de usuário já está em uso.');
      }

      const passwordHash = await hashPassword(password);
      const user = await deps.createUserWithPassword({
        username,
        passwordHash,
        displayName,
        role,
      });
      const token = signSessionToken({
        userId: user.id,
        username: user.username,
        role: user.role,
      });
      res.append(
        'Set-Cookie',
        remember ? formatSessionCookie(token) : formatClearSessionCookie(),
      );

      return { status: 201, data: { user, token } };
    }),
  );

  router.post(
    '/auth/login',
    requireJsonBody,
    wrap(async (req, res) => {
      const body = req.body as Record<string, unknown>;
      const rawUsername = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
      const rawPassword = typeof body.password === 'string' ? body.password : '';
      const remember = body.remember !== false;
      if (!rawUsername || !rawPassword) {
        throw new HttpError(400, 'Informe usuário e senha.');
      }

      const found = await deps.findUserAuthByUsername(rawUsername);
      if (!found || !(await verifyPassword(rawPassword, found.passwordHash))) {
        throw new HttpError(401, 'Usuário ou senha inválidos.');
      }

      const requestedRole = parsePortalRole(body.role);
      const user =
        requestedRole && requestedRole !== found.user.role
          ? await deps.updateUserRole(found.user.id, requestedRole)
          : found.user;

      const token = signSessionToken({
        userId: user.id,
        username: user.username,
        role: user.role,
      });
      res.append(
        'Set-Cookie',
        remember ? formatSessionCookie(token) : formatClearSessionCookie(),
      );

      return { status: 200, data: { user, token } };
    }),
  );

  router.post(
    '/auth/logout',
    wrap((req, res) => {
      const cookies = parseCookieHeader(req.headers.cookie);
      if (cookies[SESSION_COOKIE_NAME] && !isTrustedCookieCsrfRequest(req)) {
        throw new HttpError(403, 'Origem da requisição não autorizada.');
      }
      res.append('Set-Cookie', formatClearSessionCookie());
      return { status: 200, data: { ok: true } };
    }),
  );

  // Authenticated streaming routes (supports ?token= for <video> and Audio() elements)
  router.get(
    '/scene_media/:id/video',
    authMediaStream,
    wrap(async (req, res) => {
      const media = await deps.getStreamMedia('video', String(req.params.id), req.dbUser!);
      sendMediaStream(req, res, media);
    }),
  );

  router.get(
    '/campaign_sounds/:id/audio',
    authMediaStream,
    wrap(async (req, res) => {
      const media = await deps.getStreamMedia('sound', String(req.params.id), req.dbUser!);
      sendMediaStream(req, res, media);
    }),
  );

  router.get(
    '/scenes/:id/map',
    authMediaStream,
    wrap(async (req, res) => {
      const image = await deps.getBoardBinaryImage('scene_map', String(req.params.id), req.dbUser!);
      sendBinaryImage(req, res, image);
    }),
  );

  router.get(
    '/scene_media/:id/file',
    authMediaStream,
    wrap(async (req, res) => {
      const image = await deps.getBoardBinaryImage('scene_media', String(req.params.id), req.dbUser!);
      sendBinaryImage(req, res, image);
    }),
  );

  router.get(
    '/board_props/:id/image',
    authMediaStream,
    wrap(async (req, res) => {
      const image = await deps.getBoardBinaryImage('board_prop', String(req.params.id), req.dbUser!);
      sendBinaryImage(req, res, image);
    }),
  );

  router.get(
    '/board_tokens/:id/image',
    authMediaStream,
    wrap(async (req, res) => {
      const image = await deps.getBoardBinaryImage('board_token', String(req.params.id), req.dbUser!);
      sendBinaryImage(req, res, image);
    }),
  );

  router.get(
    '/npcs/:id/image',
    authMediaStream,
    wrap(async (req, res) => {
      const image = await deps.getBoardBinaryImage('npc_image', String(req.params.id), req.dbUser!);
      sendBinaryImage(req, res, image);
    }),
  );

  // All remaining API routes require Authorization: Bearer <token>
  router.use(authStrict);

  router.get(
    '/auth/me',
    wrap((req, res) => {
      const user = req.dbUser!;
      if (req.authSource === 'cookie') {
        const refreshedToken = signSessionToken({
          userId: user.id,
          username: user.username,
          role: user.role,
        });
        res.append('Set-Cookie', formatSessionCookie(refreshedToken));
        return {
          status: 200,
          data: { user, token: refreshedToken },
        };
      }
      return {
        status: 200,
        data: { user },
      };
    }),
  );

  router.post(
    '/auth/session',
    requireJsonBody,
    wrap(async (req, res) => {
      const rawRole = (req.body as Record<string, unknown>).role;
      const role = parsePortalRole(rawRole);
      if (!role) {
        throw new HttpError(400, 'Escolha um perfil válido: mestre ou player.');
      }
      const user = await deps.updateUserRole(req.dbUser!.id, role);
      const token = signSessionToken({
        userId: user.id,
        username: user.username,
        role: user.role,
      });
      const cookies = parseCookieHeader(req.headers.cookie);
      if (req.authSource === 'cookie' || cookies[SESSION_COOKIE_NAME]) {
        res.append('Set-Cookie', formatSessionCookie(token));
      }
      return { status: 200, data: { user, token } };
    }),
  );

  router.post(
    '/auth/dice_color',
    requireJsonBody,
    wrap(async (req) => {
      const body = req.body as Record<string, unknown>;
      const diceColor = normalizeDiceColor(body.dice_color ?? body.diceColor);
      const user = await deps.updateUserDiceColor(req.dbUser!.id, diceColor);
      return { status: 200, data: { user } };
    }),
  );

  router.get(
    '/data',
    wrap(async (req) => {
      const user = req.dbUser!;
      const requestedView = req.query.viewAs === 'player' ? 'player' : undefined;
      const viewAs: PortalRole | undefined = user.role === 'player' ? 'player' : requestedView;
      const data = await deps.fetchAllDataForUser(user, viewAs);
      return { data, status: 200 };
    }),
  );

  router.post(
    '/campaigns/preview_invite',
    requireJsonBody,
    wrap((req) => {
      const body = req.body as Record<string, unknown>;
      return deps.previewCampaignByInviteCode(body.invite_code ?? body.inviteCode, req.dbUser!);
    }),
  );

  router.post(
    '/campaigns/:id/rotate_invite',
    wrap((req) => deps.rotateCampaignInviteCode(String(req.params.id), req.dbUser!)),
  );

  router.post(
    '/agents/:id/link_campaign',
    requireJsonBody,
    wrap((req) => {
      const body = req.body as Record<string, unknown>;
      return deps.linkAgentToCampaign(String(req.params.id), body.campaign_id ?? body.campaignId, req.dbUser!);
    }),
  );

  router.post(
    '/agents/:id/unlink_campaign',
    wrap((req) => deps.unlinkAgentFromCampaign(String(req.params.id), req.dbUser!)),
  );

  router.post(
    '/campaigns/:id/rolls',
    requireJsonBody,
    wrap((req) => deps.createCampaignBoardRoll(String(req.params.id), req.body, req.dbUser!)),
  );

  router.get(
    '/campaigns/:id/rolls',
    wrap((req) => deps.fetchCampaignBoardRolls(String(req.params.id), req.query.since, req.dbUser!)),
  );

  router.post(
    '/campaigns/:id/pings',
    requireJsonBody,
    wrap((req) => deps.createCampaignBoardPing(String(req.params.id), req.body, req.dbUser!)),
  );

  router.get(
    '/campaigns/:id/pings',
    wrap((req) => deps.fetchCampaignBoardPings(String(req.params.id), req.query.since, req.dbUser!)),
  );

  router.get(
    '/campaigns/:id/live_state',
    wrap((req) => deps.fetchCampaignLiveState(String(req.params.id), req.dbUser!)),
  );

  router.post(
    '/campaigns/:id/live_state',
    requireJsonBody,
    wrap((req) => deps.updateCampaignLiveState(String(req.params.id), req.body, req.dbUser!)),
  );

  router.get(
    '/game/scene/:id',
    wrap((req) => deps.fetchGameScenePayload(String(req.params.id), req.dbUser!)),
  );

  router.get(
    '/scene_media/:id',
    wrap((req) => deps.fetchSceneMedia(String(req.params.id), req.dbUser!)),
  );

  router.get(
    '/board/scenes/:id/assets',
    wrap((req) => deps.fetchBoardSceneAssets(String(req.params.id), req.dbUser!)),
  );

  router.get(
    '/campaigns/:id/board_assets',
    wrap((req) => deps.fetchCampaignBoardAssets(String(req.params.id), req.dbUser!)),
  );

  router.post(
    '/scene_media/video',
    wrap(async (req) => {
      const sceneId = req.query.scene_id;
      const title = req.query.title;
      if (typeof sceneId !== 'string' || typeof title !== 'string') {
        throw new HttpError(400, 'Informe a associação e o título da mídia.');
      }
      const mime = String(req.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const buffer = await readRawBody(req);
      return deps.storeSceneVideo(sceneId, title, mime, buffer, req.dbUser!);
    }),
  );

  router.post(
    '/campaign_sounds/audio',
    wrap(async (req) => {
      const campaignId = req.query.campaign_id;
      const title = req.query.title;
      if (typeof campaignId !== 'string' || typeof title !== 'string') {
        throw new HttpError(400, 'Informe a associação e o título da mídia.');
      }
      const mime = String(req.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const buffer = await readRawBody(req);
      return deps.storeCampaignSound(campaignId, title, mime, buffer, req.dbUser!);
    }),
  );

  router.use((req: AuthRequest, res: Response, next: NextFunction) => {
    if (req.method === 'POST') {
      requireJsonBody(req, res, () => {
        void wrap((r) => deps.handlePost(`/api${r.path}`, r.body, r.dbUser!))(req, res);
      });
      return;
    }
    if (req.method === 'PUT') {
      requireJsonBody(req, res, () => {
        void wrap((r) => deps.handlePut(`/api${r.path}`, r.body, r.dbUser!))(req, res);
      });
      return;
    }
    if (req.method === 'DELETE') {
      void wrap((r) => deps.handleDelete(`/api${r.path}`, r.dbUser!))(req, res);
      return;
    }
    next();
  });

  return router;
}
