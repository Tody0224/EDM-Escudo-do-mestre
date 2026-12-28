import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { NextFunction, Response } from 'express';
import { createApp } from '../server.ts';
import {
  hashPassword,
  normalizeUsername,
  signSessionToken,
  validatePassword,
  verifyPassword,
  verifySessionToken,
} from '../src/lib/password-auth.ts';
import { createRequireAuth, type AuthRequest } from '../src/middleware/auth.ts';
import type { ApiDependencies } from '../src/routes.ts';
import type { DbUser, PortalRole, UserWithPassword } from '../src/db/users.ts';
import {
  extractInviteCode,
  getAgentDataSystem,
  HttpError,
  MAX_IMAGE_BYTES,
  normalizeBoardDrawingsJson,
  normalizeBoardFogJson,
  normalizeBoardLayer,
  normalizeBoardOffset,
  normalizeBoardPingPayload,
  normalizeBoardRollPayload,
  normalizeTokenLightJson,
  normalizeBoolean,
  normalizeCombatParticipantsJson,
  normalizeCombatStatus,
  normalizeCoordinate,
  normalizeDiceColor,
  normalizeGridSize,
  normalizeId,
  normalizeImageData,
  normalizeImagePosition,
  normalizeLibraryEntryInput,
  normalizeLibraryMetaJson,
  normalizeNpcSheetJson,
  normalizeOptionalId,
  normalizeSceneBranchTargets,
  validSoundSignature,
  validVideoSignature,
} from '../src/validation.ts';

const PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j/9sAAAAASUVORK5CYII=';

function request(
  server: http.Server,
  method: string,
  routePath: string,
  body: string | Buffer | null = null,
  headers: Record<string, string> = {},
): Promise<{
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
  json: Record<string, unknown> | null;
}> {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      reject(new Error('Server address unavailable'));
      return;
    }
    const opts: http.RequestOptions = {
      hostname: '127.0.0.1',
      port: addr.port,
      path: routePath,
      method,
      headers: { ...headers },
    };
    const req = http.request(opts, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        const raw = Buffer.concat(chunks);
        const ct = String(res.headers['content-type'] || '');
        let parsed: Record<string, unknown> | null = null;
        if (ct.includes('application/json')) {
          try {
            parsed = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
          } catch {
            parsed = null;
          }
        }
        resolve({
          status: res.statusCode || 0,
          headers: res.headers,
          body: raw,
          json: parsed,
        });
      });
    });
    req.on('error', reject);
    if (body !== null && body !== undefined) {
      req.write(body);
    }
    req.end();
  });
}

function makeFakeDeps(
  usersByToken: Record<string, DbUser>,
  overrides: Partial<ApiDependencies> = {},
): Partial<ApiDependencies> {
  const storedUsers = new Map<string, UserWithPassword>();
  let nextUserId = 100;

  const requireAuth = createRequireAuth(
    async (token) => {
      const u = usersByToken[token];
      if (u) {
        return {
          sub: String(u.id),
          userId: u.id,
          username: u.username,
          role: u.role,
          iat: 0,
          exp: Math.floor(Date.now() / 1000) + 3600,
        };
      }
      return verifySessionToken(token);
    },
    async (userId) => {
      const tokenUser = Object.values(usersByToken).find((u) => u.id === userId);
      if (tokenUser) return { ...tokenUser };
      for (const entry of storedUsers.values()) {
        if (entry.user.id === userId) return { ...entry.user };
      }
      return null;
    },
  );

  return {
    requireAuth,
    findUserAuthByUsername: async (username) => {
      return storedUsers.get(username.trim().toLowerCase()) || null;
    },
    createUserWithPassword: async (input) => {
      const clean = input.username.trim().toLowerCase();
      if (storedUsers.has(clean)) {
        throw new HttpError(409, 'Este nome de usuário já está em uso.');
      }
      const user: DbUser = {
        id: nextUserId++,
        uid: `local:${clean}`,
        username: clean,
        email: clean,
        displayName: input.displayName || clean,
        role: input.role,
        diceColor: '#38bdf8',
      };
      storedUsers.set(clean, { user, passwordHash: input.passwordHash });
      return { ...user };
    },
    updateUserRole: async (userId, role) => {
      const found = Object.values(usersByToken).find((u) => u.id === userId);
      if (found) {
        found.role = role;
        return { ...found };
      }
      for (const entry of storedUsers.values()) {
        if (entry.user.id === userId) {
          entry.user.role = role;
          return { ...entry.user };
        }
      }
      throw new HttpError(404, 'Usuário não encontrado.');
    },
    updateUserDiceColor: async (userId, diceColor) => {
      const found = Object.values(usersByToken).find((u) => u.id === userId);
      if (found) {
        found.diceColor = diceColor;
        return { ...found };
      }
      for (const entry of storedUsers.values()) {
        if (entry.user.id === userId) {
          entry.user.diceColor = diceColor;
          return { ...entry.user };
        }
      }
      throw new HttpError(404, 'Usuário não encontrado.');
    },
    fetchAllDataForUser: async (user, viewAs) => ({
      user,
      effectiveView: viewAs || user.role,
      campaigns: [],
    }),
    previewCampaignByInviteCode: async (rawCode) => ({
      status: 200,
      data: {
        campaign_id: 1,
        campaign_name: 'Mesa Teste',
        system: 'ordem_v2',
        invite_code: extractInviteCode(rawCode),
        is_owner: false,
        already_member: false,
      },
    }),
    joinCampaignByInviteCode: async (_rawCode, _user, rawAgentId) => ({
      status: 200,
      data: { joined: true, linked_agent_id: rawAgentId ? Number(rawAgentId) : null },
    }),
    rotateCampaignInviteCode: async (campaignId) => ({
      status: 200,
      data: { id: Number(campaignId), invite_code: 'NEW999' },
    }),
    linkAgentToCampaign: async (agentId, campaignId) => ({
      status: 200,
      data: { ok: true, agent_id: Number(agentId), campaign_id: Number(campaignId) },
    }),
    unlinkAgentFromCampaign: async (agentId) => ({
      status: 200,
      data: { ok: true, agent_id: Number(agentId), campaign_id: null },
    }),
    createCampaignBoardRoll: async (campaignId, body, user) => {
      const parsed = normalizeBoardRollPayload(body, user.diceColor);
      return {
        status: 201,
        data: {
          id: 1,
          campaign_id: Number(campaignId),
          ...parsed,
          rollerName: user.displayName,
          rollerRole: user.role,
          userId: user.id,
        },
      };
    },
    fetchCampaignBoardRolls: async (_campaignId, rawSince) => ({
      status: 200,
      data: {
        latestId: 1,
        rolls: rawSince ? [] : [],
      },
    }),
    createCampaignBoardPing: async (campaignId, payload, user) => {
      const parsed = normalizeBoardPingPayload(payload, user.diceColor);
      return {
        status: 201,
        data: { id: 1, campaign_id: Number(campaignId), ...parsed, userId: user.id, senderName: user.displayName, createdAt: Date.now() },
      };
    },
    fetchCampaignBoardPings: async () => ({
      status: 200,
      data: { latestId: 0, pings: [] },
    }),
    fetchCampaignLiveState: async (campaignId) => ({
      status: 200,
      data: { campaignId: Number(campaignId), sceneId: 1, dioramaMode: false, dioramaYaw: 0, dioramaTilt: 54, presentation: null, ruler: null, sounds: [], updatedAt: Date.now() },
    }),
    updateCampaignLiveState: async (campaignId, body, user) => {
      if (user.role === 'player') throw new HttpError(403, 'Apenas o Mestre proprietário da campanha pode realizar esta ação.');
      const payload = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
      return {
        status: 200,
        data: {
          campaignId: Number(campaignId),
          sceneId: payload.sceneId ?? 1,
          dioramaMode: Boolean(payload.dioramaMode),
          dioramaYaw: Number(payload.dioramaYaw) || 0,
          dioramaTilt: Number(payload.dioramaTilt) || 54,
          presentation: payload.presentation ?? null,
          ruler: payload.ruler ?? null,
          sounds: Array.isArray(payload.sounds) ? payload.sounds : [],
          updatedAt: Date.now(),
        },
      };
    },
    fetchGameScenePayload: async (sceneId, user) => ({
      status: 200,
      data: {
        user,
        isOwner: true,
        campaign: { id: 1, name: 'Campanha Teste', system: 'ordem_v2' },
        scene: { id: Number(sceneId), campaign_id: 1, title: 'Cena Isolada', grid_enabled: 1, grid_size: 48, grid_meters: 1, snap_to_grid: 0, drawings_json: '[]', fog_json: '{"enabled":false,"baseMode":"clear","ops":[]}', has_map: 0, map_image_url: '' },
        scenes: [], board_tokens: [], board_props: [], board_markers: [], agents: [], npcs: [], pois: [], items: [], scene_media: [], campaign_sounds: [],
        live_state: { campaignId: 1, sceneId: Number(sceneId), dioramaMode: false, dioramaYaw: 0, dioramaTilt: 54, presentation: null, ruler: null, sounds: [], updatedAt: Date.now() },
      },
    }),
    fetchSceneMedia: async (id) => ({
      status: 200,
      data: { id: Number(id), scene_id: 1, kind: 'video', video_url: `/api/scene_media/${id}/video` },
    }),
    fetchBoardSceneAssets: async () => ({
      status: 200,
      data: { map_image_data: '', token_images: {} },
    }),
    fetchCampaignBoardAssets: async () => ({
      status: 200,
      data: { scenes: {} },
    }),
    getStreamMedia: async (kind) => ({
      mime: kind === 'video' ? 'video/mp4' : 'audio/mpeg',
      size: 10,
      buffer: Buffer.from('0123456789'),
    }),
    storeSceneVideo: async () => ({ status: 201, data: { id: 1 } }),
    storeCampaignSound: async () => ({ status: 201, data: { id: 1 } }),
    handlePost: async (_path, _body, user) => {
      if (user.role === 'player') {
        throw new HttpError(403, 'Apenas o Mestre pode realizar esta ação.');
      }
      return { status: 201, data: { id: 1 } };
    },
    handlePut: async () => ({ status: 200, data: { ok: true } }),
    handleDelete: async (_path, user) => {
      if (user.role === 'player') {
        throw new HttpError(403, 'Apenas o Mestre pode excluir registros.');
      }
      return { status: 200, data: { ok: true } };
    },
    ...overrides,
  };
}

test('password hashing, username normalization, and HMAC session tokens validate strictly', async () => {
  assert.equal(normalizeUsername('  Mestre.Ordem_1 '), 'mestre.ordem_1');
  assert.throws(() => normalizeUsername('ab'), HttpError);
  assert.throws(() => normalizeUsername('user com espaco'), HttpError);

  assert.equal(validatePassword('segredo123'), 'segredo123');
  assert.throws(() => validatePassword('12345'), HttpError);
  assert.throws(() => validatePassword('   '), HttpError);

  const hash = await hashPassword('SenhaForte99!');
  assert.ok(hash.includes(':'));
  assert.equal(await verifyPassword('SenhaForte99!', hash), true);
  assert.equal(await verifyPassword('OutraSenha', hash), false);
  assert.equal(await verifyPassword('SenhaForte99!', 'malformed'), false);

  const token = signSessionToken({ userId: 42, username: 'verissimo', role: 'mestre' });
  const payload = verifySessionToken(token);
  assert.equal(payload.userId, 42);
  assert.equal(payload.username, 'verissimo');
  assert.equal(payload.role, 'mestre');

  const tampered = `${token.slice(0, -2)}aa`;
  assert.throws(() => verifySessionToken(tampered));

  const expired = signSessionToken({ userId: 42, username: 'verissimo', role: 'mestre' }, -10);
  assert.throws(() => verifySessionToken(expired));
});

test('register and login routes issue signed Bearer tokens without leaking password hashes', async () => {
  const app = createApp(makeFakeDeps({}));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));

  try {
    // 1. Validation rejects short passwords and invalid usernames
    const badUser = await request(
      server,
      'POST',
      '/api/auth/register',
      JSON.stringify({ username: 'a', password: 'password123', role: 'mestre' }),
      { 'Content-Type': 'application/json' },
    );
    assert.equal(badUser.status, 400);

    const badPass = await request(
      server,
      'POST',
      '/api/auth/register',
      JSON.stringify({ username: 'verissimo', password: '123', role: 'mestre' }),
      { 'Content-Type': 'application/json' },
    );
    assert.equal(badPass.status, 400);

    // 2. Register new player account
    const regRes = await request(
      server,
      'POST',
      '/api/auth/register',
      JSON.stringify({
        username: 'Arthur.Cervero',
        password: 'senhasegura',
        display_name: 'Arthur',
        role: 'player',
      }),
      { 'Content-Type': 'application/json' },
    );
    assert.equal(regRes.status, 201);
    const regUser = regRes.json?.user as Record<string, unknown>;
    const regToken = String(regRes.json?.token || '');
    assert.equal(regUser.username, 'arthur.cervero');
    assert.equal(regUser.displayName, 'Arthur');
    assert.equal(regUser.role, 'player');
    assert.equal('passwordHash' in regUser, false);
    assert.equal('password_hash' in regUser, false);
    assert.ok(regToken.length > 20);

    // 3. Duplicate username rejected with 409
    const dupRes = await request(
      server,
      'POST',
      '/api/auth/register',
      JSON.stringify({ username: 'arthur.cervero', password: 'senhasegura', role: 'mestre' }),
      { 'Content-Type': 'application/json' },
    );
    assert.equal(dupRes.status, 409);

    // 4. Wrong password and unknown user both return 401
    const wrongPass = await request(
      server,
      'POST',
      '/api/auth/login',
      JSON.stringify({ username: 'arthur.cervero', password: 'errada' }),
      { 'Content-Type': 'application/json' },
    );
    assert.equal(wrongPass.status, 401);

    const unknownUser = await request(
      server,
      'POST',
      '/api/auth/login',
      JSON.stringify({ username: 'desconhecido', password: 'senhasegura' }),
      { 'Content-Type': 'application/json' },
    );
    assert.equal(unknownUser.status, 401);

    // 5. Valid login works and returns a token usable against /api/auth/me
    const loginRes = await request(
      server,
      'POST',
      '/api/auth/login',
      JSON.stringify({ username: 'arthur.cervero', password: 'senhasegura', role: 'mestre' }),
      { 'Content-Type': 'application/json' },
    );
    assert.equal(loginRes.status, 200);
    const loginToken = String(loginRes.json?.token || '');
    assert.equal((loginRes.json?.user as DbUser).role, 'mestre');

    const meRes = await request(server, 'GET', '/api/auth/me', null, {
      Authorization: `Bearer ${loginToken}`,
    });
    assert.equal(meRes.status, 200);
    assert.equal((meRes.json?.user as DbUser).username, 'arthur.cervero');
  } finally {
    server.close();
  }
});

test('requireAuth rejects missing tokens, enforces allowQueryToken strictly, and verifies Bearer tokens', async () => {
  const mestre: DbUser = {
    id: 1,
    uid: 'local:mestre',
    username: 'mestre',
    email: 'mestre',
    displayName: 'Mestre',
    role: 'mestre',
    diceColor: '#38bdf8',
  };
  const customAuth = createRequireAuth(
    async (token) => {
      if (token === 'valid') {
        return {
          sub: '1',
          userId: 1,
          username: 'mestre',
          role: 'mestre',
          iat: 0,
          exp: Math.floor(Date.now() / 1000) + 3600,
        };
      }
      if (token === 'deleted-user') {
        return {
          sub: '999',
          userId: 999,
          username: 'fantasma',
          role: 'mestre',
          iat: 0,
          exp: Math.floor(Date.now() / 1000) + 3600,
        };
      }
      throw new Error('Bad token');
    },
    async (userId) => (userId === 1 ? mestre : null),
  );

  const runMiddleware = (
    mw: (req: AuthRequest, res: Response, next: NextFunction) => Promise<void>,
    req: Partial<AuthRequest>,
  ) =>
    new Promise<{ status: number; json: unknown; nextCalled: boolean; dbUser?: DbUser }>((resolve) => {
      let statusCode = 200;
      let payload: unknown = null;
      let nextCalled = false;
      const res = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(data: unknown) {
          payload = data;
          resolve({ status: statusCode, json: payload, nextCalled });
          return this;
        },
      } as unknown as Response;

      void mw(req as AuthRequest, res, () => {
        nextCalled = true;
        resolve({ status: statusCode, json: payload, nextCalled, dbUser: req.dbUser });
      });
    });

  // 1. Missing token
  const missingRes = await runMiddleware(customAuth({ allowQueryToken: false }), {
    method: 'GET',
    headers: {},
    query: {},
  });
  assert.equal(missingRes.status, 401);
  assert.equal(missingRes.nextCalled, false);

  // 2. Query token rejected when allowQueryToken=false
  const queryBlocked = await runMiddleware(customAuth({ allowQueryToken: false }), {
    method: 'GET',
    headers: {},
    query: { token: 'valid' },
  });
  assert.equal(queryBlocked.status, 401);

  // 3. Query token rejected on POST even when allowQueryToken=true
  const queryPostBlocked = await runMiddleware(customAuth({ allowQueryToken: true }), {
    method: 'POST',
    headers: {},
    query: { token: 'valid' },
  });
  assert.equal(queryPostBlocked.status, 401);

  // 4. Query token accepted on GET when allowQueryToken=true
  const queryAllowed = await runMiddleware(customAuth({ allowQueryToken: true }), {
    method: 'GET',
    headers: {},
    query: { token: 'valid' },
  });
  assert.equal(queryAllowed.nextCalled, true);
  assert.equal(queryAllowed.dbUser?.username, 'mestre');

  // 5. Token for nonexistent user rejected
  const deletedUserRes = await runMiddleware(customAuth({ allowQueryToken: false }), {
    method: 'GET',
    headers: { authorization: 'Bearer deleted-user' },
    query: {},
  });
  assert.equal(deletedUserRes.status, 401);

  // 6. Invalid Bearer rejected
  const badBearer = await runMiddleware(customAuth({ allowQueryToken: false }), {
    method: 'GET',
    headers: { authorization: 'Bearer bad' },
    query: {},
  });
  assert.equal(badBearer.status, 401);
});

test('API enforces auth, session roles, viewAs isolation, and HTTP error mapping', async () => {
  const mestre: DbUser = {
    id: 1,
    uid: 'local:mestre',
    username: 'mestre',
    email: 'mestre',
    displayName: 'Mestre',
    role: 'mestre',
    diceColor: '#38bdf8',
  };
  const player: DbUser = {
    id: 2,
    uid: 'local:jogador',
    username: 'jogador',
    email: 'jogador',
    displayName: 'Jogador',
    role: 'player',
    diceColor: '#ec4899',
  };

  let lastViewAs: PortalRole | undefined;
  const app = createApp(
    makeFakeDeps(
      { 'tok-m': mestre, 'tok-p': player },
      {
        fetchAllDataForUser: async (user, viewAs) => {
          lastViewAs = viewAs;
          return { user, effectiveView: viewAs || user.role };
        },
      },
    ),
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));

  try {
    // Unauthenticated API calls must return 401
    assert.equal((await request(server, 'GET', '/api/data')).status, 401);
    assert.equal(
      (
        await request(server, 'POST', '/api/campaigns', JSON.stringify({ name: 'X' }), {
          'Content-Type': 'application/json',
        })
      ).status,
      401,
    );
    assert.equal((await request(server, 'GET', '/api/scene_media/1/video')).status, 401);

    // /api/auth/me returns the authenticated user
    const meRes = await request(server, 'GET', '/api/auth/me', null, {
      Authorization: 'Bearer tok-m',
    });
    assert.equal(meRes.status, 200);
    assert.equal((meRes.json?.user as DbUser)?.role, 'mestre');

    // /api/data respects viewAs=player for Mestre and forces player view for Player
    await request(server, 'GET', '/api/data', null, { Authorization: 'Bearer tok-m' });
    assert.equal(lastViewAs, undefined);

    await request(server, 'GET', '/api/data?viewAs=player', null, { Authorization: 'Bearer tok-m' });
    assert.equal(lastViewAs, 'player');

    await request(server, 'GET', '/api/data?viewAs=mestre', null, { Authorization: 'Bearer tok-p' });
    assert.equal(lastViewAs, 'player');

    // /api/auth/session validation and role switching
    const plainRes = await request(server, 'POST', '/api/auth/session', '{"role":"player"}', {
      Authorization: 'Bearer tok-m',
      'Content-Type': 'text/plain',
    });
    assert.equal(plainRes.status, 415);

    const invalidRoleRes = await request(
      server,
      'POST',
      '/api/auth/session',
      JSON.stringify({ role: 'admin' }),
      { Authorization: 'Bearer tok-m', 'Content-Type': 'application/json' },
    );
    assert.equal(invalidRoleRes.status, 400);

    const switchRes = await request(
      server,
      'POST',
      '/api/auth/session',
      JSON.stringify({ role: 'player' }),
      { Authorization: 'Bearer tok-m', 'Content-Type': 'application/json' },
    );
    assert.equal(switchRes.status, 200);
    assert.equal((switchRes.json?.user as DbUser)?.role, 'player');
    assert.ok(typeof switchRes.json?.token === 'string' && switchRes.json.token.length > 10);

    // Player gets 403 on GM-only CRUD actions
    const forbiddenPost = await request(
      server,
      'POST',
      '/api/campaigns',
      JSON.stringify({ name: 'Invasão' }),
      { Authorization: 'Bearer tok-p', 'Content-Type': 'application/json' },
    );
    assert.equal(forbiddenPost.status, 403);

    const forbiddenDel = await request(server, 'DELETE', '/api/campaigns/1', null, {
      Authorization: 'Bearer tok-p',
    });
    assert.equal(forbiddenDel.status, 403);

    // Invite code rotation endpoint
    const rotateRes = await request(server, 'POST', '/api/campaigns/7/rotate_invite', null, {
      Authorization: 'Bearer tok-m',
    });
    assert.equal(rotateRes.status, 200);
    assert.equal(rotateRes.json?.invite_code, 'NEW999');

    // Media streaming accepts ?token= and supports Range requests (200, 206, 416)
    const fullStream = await request(server, 'GET', '/api/scene_media/1/video?token=tok-p');
    assert.equal(fullStream.status, 200);
    assert.equal(fullStream.body.toString('utf8'), '0123456789');

    const partialStream = await request(server, 'GET', '/api/campaign_sounds/1/audio?token=tok-p', null, {
      Range: 'bytes=2-5',
    });
    assert.equal(partialStream.status, 206);
    assert.equal(partialStream.headers['content-range'], 'bytes 2-5/10');
    assert.equal(partialStream.body.toString('utf8'), '2345');

    const badRange = await request(server, 'GET', '/api/scene_media/1/video?token=tok-p', null, {
      Range: 'bytes=50-90',
    });
    assert.equal(badRange.status, 416);
  } finally {
    server.close();
  }
});

test('static handler serves only web/ assets and hides server source, config, and secrets', async () => {
  const app = createApp(makeFakeDeps({}));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));

  try {
    assert.equal((await request(server, 'GET', '/')).status, 200);
    assert.equal((await request(server, 'GET', '/index.html')).status, 200);
    assert.equal((await request(server, 'GET', '/css/layout.css')).status, 200);
    assert.equal((await request(server, 'GET', '/js/state.js')).status, 200);

    for (const sensitive of [
      '/server.ts',
      '/package.json',
      '/.env.example',
      '/src/routes.ts',
      '/src/db/schema.ts',
      '/../package.json',
    ]) {
      assert.equal((await request(server, 'GET', sensitive)).status, 404, `${sensitive} should be 404`);
    }
  } finally {
    server.close();
  }
});

test('validation helpers verify media magic bytes and numeric bounds', () => {
  assert.equal(normalizeImageData(''), '');
  assert.equal(normalizeImageData(PNG_DATA_URL), PNG_DATA_URL);
  assert.equal(MAX_IMAGE_BYTES, 32 * 1024 * 1024);
  const largeValidPng = Buffer.alloc(5 * 1024 * 1024);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(largeValidPng, 0);
  const largePngDataUrl = `data:image/png;base64,${largeValidPng.toString('base64')}`;
  assert.equal(normalizeImageData(largePngDataUrl), largePngDataUrl);
  const oversizedPng = Buffer.alloc(MAX_IMAGE_BYTES + 32);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(oversizedPng, 0);
  assert.throws(
    () => normalizeImageData(`data:image/png;base64,${oversizedPng.toString('base64')}`),
    /32 MB/,
  );
  assert.throws(() => normalizeImageData('data:image/png;base64,ZmFrZQ=='), HttpError);
  assert.throws(() => normalizeImageData('data:image/gif;base64,R0lGODlh'), HttpError);

  assert.equal(
    validVideoSignature('video/mp4', Buffer.from([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0, 0, 0, 0])),
    true,
  );
  assert.equal(validVideoSignature('video/webm', Buffer.from([0x1a, 0x45, 0xdf, 0xa3])), true);
  assert.equal(validVideoSignature('video/mp4', Buffer.from('not-mp4')), false);

  assert.equal(validSoundSignature('audio/ogg', Buffer.from('OggS\x00')), true);
  assert.equal(validSoundSignature('audio/wav', Buffer.from('RIFF\x00\x00\x00\x00WAVE')), true);
  assert.equal(validSoundSignature('audio/mpeg', Buffer.from('ID3\x04')), true);
  assert.equal(validSoundSignature('audio/mpeg', Buffer.from('bad')), false);

  assert.equal(normalizeCoordinate('42.5', 'Posição'), 42.5);
  assert.throws(() => normalizeCoordinate(-1, 'Posição'), HttpError);
  assert.throws(() => normalizeCoordinate(101, 'Posição'), HttpError);

  assert.equal(normalizeGridSize(64), 64);
  assert.throws(() => normalizeGridSize(4), HttpError);
  assert.throws(() => normalizeGridSize(300), HttpError);

  assert.equal(normalizeBoardOffset(250, 'Offset'), 250);
  assert.throws(() => normalizeBoardOffset(-5, 'Offset'), HttpError);

  assert.equal(normalizeId('12', 'Cena'), 12);
  assert.throws(() => normalizeId('0', 'Cena'), HttpError);
  assert.equal(normalizeOptionalId('', 'Etapa'), null);
  assert.equal(normalizeBoolean(true, 'Grade'), 1);
  assert.equal(normalizeBoolean('0', 'Grade'), 0);
  assert.throws(() => normalizeBoolean('yes', 'Grade'), HttpError);
});

test('HttpOnly session cookies support auto-login restore, remember=false, logout clearing, and CSRF checks', async () => {
  const app = createApp(makeFakeDeps({}));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));

  try {
    // 1. Register with default remember=true sets HttpOnly; Secure; SameSite=None; Partitioned cookie
    const regRes = await request(
      server,
      'POST',
      '/api/auth/register',
      JSON.stringify({
        username: 'dante.cruz',
        password: 'senhasegura',
        display_name: 'Dante',
        role: 'mestre',
      }),
      { 'Content-Type': 'application/json' },
    );
    assert.equal(regRes.status, 201);
    const setCookies = regRes.headers['set-cookie'] || [];
    assert.equal(setCookies.length, 1);
    const cookieHeader = setCookies[0];
    assert.match(cookieHeader, /^escudo_session=/);
    assert.match(cookieHeader, /HttpOnly/i);
    assert.match(cookieHeader, /Secure/i);
    assert.match(cookieHeader, /SameSite=None/i);
    assert.match(cookieHeader, /Partitioned/i);
    assert.match(cookieHeader, /Max-Age=604800/i);
    const cookiePair = cookieHeader.split(';')[0];

    // 2. GET /api/auth/me with cookie restores session and returns refreshed token
    const meCookieRes = await request(server, 'GET', '/api/auth/me', null, {
      Cookie: cookiePair,
    });
    assert.equal(meCookieRes.status, 200);
    assert.equal((meCookieRes.json?.user as DbUser).username, 'dante.cruz');
    assert.ok(typeof meCookieRes.json?.token === 'string' && meCookieRes.json.token.length > 20);
    assert.ok((meCookieRes.headers['set-cookie'] || [])[0]?.includes('escudo_session='));

    // 3. Invalid cookie returns 401 and clears the stale cookie
    const badCookieRes = await request(server, 'GET', '/api/auth/me', null, {
      Cookie: 'escudo_session=invalid.token.value',
    });
    assert.equal(badCookieRes.status, 401);
    assert.match((badCookieRes.headers['set-cookie'] || [])[0] || '', /Max-Age=0/i);

    // 4. Cookie-authenticated mutation without X-Requested-With or matching Origin is blocked (403)
    const csrfBlocked = await request(
      server,
      'POST',
      '/api/auth/session',
      JSON.stringify({ role: 'player' }),
      {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        Origin: 'https://evil.example',
      },
    );
    assert.equal(csrfBlocked.status, 403);

    // 5. Cookie-authenticated mutation with X-Requested-With succeeds and refreshes cookie
    const csrfAllowed = await request(
      server,
      'POST',
      '/api/auth/session',
      JSON.stringify({ role: 'player' }),
      {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        'X-Requested-With': 'EscudoDoMestre',
      },
    );
    assert.equal(csrfAllowed.status, 200);
    assert.equal((csrfAllowed.json?.user as DbUser).role, 'player');
    assert.match((csrfAllowed.headers['set-cookie'] || [])[0] || '', /Max-Age=604800/i);

    // 6. Logout blocks blind cross-site cookie logout (403) and clears cookie when trusted (200)
    const logoutBlocked = await request(server, 'POST', '/api/auth/logout', null, {
      Cookie: cookiePair,
      Origin: 'https://evil.example',
    });
    assert.equal(logoutBlocked.status, 403);

    const logoutRes = await request(server, 'POST', '/api/auth/logout', null, {
      Cookie: cookiePair,
      'X-Requested-With': 'EscudoDoMestre',
    });
    assert.equal(logoutRes.status, 200);
    assert.match((logoutRes.headers['set-cookie'] || [])[0] || '', /Max-Age=0/i);

    // 7. Login with remember=false clears cookie (no persistent auto-login)
    const noRememberRes = await request(
      server,
      'POST',
      '/api/auth/login',
      JSON.stringify({
        username: 'dante.cruz',
        password: 'senhasegura',
        remember: false,
      }),
      { 'Content-Type': 'application/json' },
    );
    assert.equal(noRememberRes.status, 200);
    assert.match((noRememberRes.headers['set-cookie'] || [])[0] || '', /Max-Age=0/i);
  } finally {
    server.close();
  }
});

test('Binary board image route streams cached bytes with ETag 304 and safe attachment download', async () => {
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const mestre: DbUser = {
    id: 1,
    uid: 'local:mestre',
    username: 'mestre',
    email: 'mestre',
    displayName: 'Mestre',
    role: 'mestre',
    diceColor: '#38bdf8',
  };
  let receivedKind = '';
  let receivedId = '';
  const app = createApp(
    makeFakeDeps(
      { 'master-tok': mestre },
      {
        getBoardBinaryImage: async (kind, id) => {
          receivedKind = kind;
          receivedId = id;
          return {
            buffer: pngBytes,
            mime: 'image/png',
            etag: '"test-etag-123"',
          };
        },
      },
    ),
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  try {
    const first = await request(server, 'GET', '/api/scene_media/42/file', null, {
      Authorization: 'Bearer master-tok',
    });
    assert.equal(first.status, 200);
    assert.equal(receivedKind, 'scene_media');
    assert.equal(receivedId, '42');
    assert.equal(first.headers['content-type'], 'image/png');
    assert.match(String(first.headers['cache-control'] || ''), /max-age=86400/);
    assert.equal(first.headers['etag'], '"test-etag-123"');
    assert.equal(first.headers['x-content-type-options'], 'nosniff');
    assert.deepEqual(first.body, pngBytes);

    const notModified = await request(server, 'GET', '/api/scene_media/42/file', null, {
      Authorization: 'Bearer master-tok',
      'If-None-Match': '"test-etag-123"',
    });
    assert.equal(notModified.status, 304);
    assert.equal(notModified.body.length, 0);

    const downloaded = await request(
      server,
      'GET',
      '/api/scene_media/42/file?download=1&filename=Cerca%20Teste.png',
      null,
      { Authorization: 'Bearer master-tok' },
    );
    assert.equal(downloaded.status, 200);
    assert.match(String(downloaded.headers['content-disposition'] || ''), /attachment; filename="Cerca Teste\.png"/);

    const npcPortrait = await request(server, 'GET', '/api/npcs/99/image', null, {
      Authorization: 'Bearer master-tok',
    });
    assert.equal(npcPortrait.status, 200);
    assert.equal(receivedKind, 'npc_image');
    assert.equal(receivedId, '99');
    assert.deepEqual(npcPortrait.body, pngBytes);
  } finally {
    server.close();
  }
});

test('combat and NPC sheet validation helpers normalize and reject invalid payloads', () => {
  assert.equal(normalizeCombatStatus('active'), 'active');
  assert.equal(normalizeCombatStatus('finished'), 'finished');
  assert.equal(normalizeCombatStatus('ativo'), 'active');
  assert.throws(() => normalizeCombatStatus('invalid'), HttpError);

  assert.equal(normalizeImagePosition('top'), 'top');
  assert.equal(normalizeImagePosition('unknown'), 'center');

  const sheetJson = normalizeNpcSheetJson({ vd: 'VD 40', defesa: '18', ataques: 'Garras 2d8' });
  const parsedSheet = JSON.parse(sheetJson);
  assert.equal(parsedSheet.vd, 'VD 40');
  assert.equal(parsedSheet.defesa, '18');
  assert.equal(parsedSheet.ataques, 'Garras 2d8');
  assert.equal(normalizeNpcSheetJson('{broken'), '{}');
  assert.equal(normalizeNpcSheetJson(['not-an-object']), '{}');

  const participantsJson = normalizeCombatParticipantsJson([
    { uid: 'npc_1', name: 'Bestial', initiative: 15, hpCurrent: 35, hpMax: 40, side: 'enemy' },
  ]);
  const parsedParts = JSON.parse(participantsJson);
  assert.equal(parsedParts[0].name, 'Bestial');
  assert.equal(parsedParts[0].hp_current, 35);
  assert.equal(parsedParts[0].hp_max, 40);
  assert.throws(() => normalizeCombatParticipantsJson('{broken'), HttpError);
  assert.throws(() => normalizeCombatParticipantsJson({ not: 'array' }), HttpError);

  const dndSheetJson = normalizeNpcSheetJson({
    system: 'dnd_2024',
    creature_type: 'Dragão',
    alignment: 'Caótico e Mau',
    xp: '5900',
    prof_bonus: '+4',
    init_bonus: '+2',
    passive_perception: '18',
    languages: 'Comum, Dracônico',
    saves: 'DES +6, CON +8',
    skills_dnd: 'Percepção +8',
    bonus_actions: 'Rugido',
    reactions: 'Cauda',
    legendary_actions: 'Ataque de Asa',
    dnd_stats: { str: 23, dex: 10, con: 0, int: 14, wis: 13, cha: 99 },
  });
  const parsedDndSheet = JSON.parse(dndSheetJson);
  assert.equal(parsedDndSheet.system, 'dnd_2024');
  assert.equal(parsedDndSheet.creature_type, 'Dragão');
  assert.equal(parsedDndSheet.xp, '5900');
  assert.equal(parsedDndSheet.legendary_actions, 'Ataque de Asa');
  assert.deepEqual(parsedDndSheet.dnd_stats, {
    str: 23,
    dex: 10,
    con: 1,
    int: 14,
    wis: 13,
    cha: 30,
  });
});

test('normalizeSceneBranchTargets enforces at least two distinct valid destination scenes', () => {
  const validScenes = new Set([1, 2, 3, 4]);
  const parsed = normalizeSceneBranchTargets(
    [
      { scene_id: 2, label: 'Pela estrada' },
      { scene_id: '3', label: 'Pelo porão' },
      { scene_id: 2, label: 'Duplicado' },
    ],
    1,
    validScenes,
  );
  assert.deepEqual(parsed, [
    { scene_id: 2, label: 'Pela estrada' },
    { scene_id: 3, label: 'Pelo porão' },
  ]);

  const fromString = normalizeSceneBranchTargets(
    JSON.stringify([{ scene_id: 2 }, { scene_id: 4, label: 'Alternativa' }]),
    1,
    validScenes,
  );
  assert.equal(fromString.length, 2);
  assert.equal(fromString[0].label, '');
  assert.equal(fromString[1].scene_id, 4);

  // Reject fewer than 2 distinct targets
  assert.throws(() => normalizeSceneBranchTargets([{ scene_id: 2 }], 1, validScenes), HttpError);
  // Reject target equal to origin scene
  assert.throws(
    () => normalizeSceneBranchTargets([{ scene_id: 1 }, { scene_id: 2 }], 1, validScenes),
    HttpError,
  );
  // Reject target outside campaign
  assert.throws(
    () => normalizeSceneBranchTargets([{ scene_id: 2 }, { scene_id: 99 }], 1, validScenes),
    HttpError,
  );
  // Reject malformed JSON
  assert.throws(() => normalizeSceneBranchTargets('{bad', 1, validScenes), HttpError);
});

test('normalizeBoardLayer validates overlay layers and preserves default prop fallback', () => {
  assert.equal(normalizeBoardLayer(undefined), 'prop');
  assert.equal(normalizeBoardLayer(''), 'prop');
  assert.equal(normalizeBoardLayer('map'), 'map');
  assert.equal(normalizeBoardLayer('TERRAIN'), 'terrain');
  assert.equal(normalizeBoardLayer('prop'), 'prop');
  assert.equal(normalizeBoardLayer('character'), 'character');
  assert.equal(normalizeBoardLayer('overlay'), 'overlay');
  assert.equal(normalizeBoardLayer('invalid_layer'), 'prop');
  assert.equal(normalizeBoardLayer('invalid_layer', 'overlay'), 'overlay');
});

test('invite URL extraction, agent system detection, and invite/link routes work properly', async () => {
  assert.equal(extractInviteCode(' ab12cd34 '), 'AB12CD34');
  assert.equal(extractInviteCode('https://escudo.app/?convite=zx98yw76'), 'ZX98YW76');
  assert.equal(extractInviteCode('?convite=mn12pq34&foo=bar'), 'MN12PQ34');
  assert.equal(extractInviteCode('   '), '');

  assert.equal(getAgentDataSystem(JSON.stringify({ system: 'dnd_2024' }), 'ordem_v2'), 'dnd_2024');
  assert.equal(getAgentDataSystem(JSON.stringify({ system: 'ordem_v2' }), 'dnd_2024'), 'ordem_v2');
  assert.equal(getAgentDataSystem('{}', 'dnd_2024'), 'dnd_2024');
  assert.equal(getAgentDataSystem('{bad', 'ordem_v2'), 'ordem_v2');

  const playerUser: DbUser = {
    id: 7,
    uid: 'local:jog',
    username: 'jog',
    email: 'jog',
    displayName: 'Jogador',
    role: 'player',
    diceColor: '#ec4899',
  };
  const app = createApp(makeFakeDeps({ 'player-tok': playerUser }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  try {
    const preview = await request(
      server,
      'POST',
      '/api/campaigns/preview_invite',
      JSON.stringify({ invite_code: 'https://escudo.app/?convite=ab12cd34' }),
      { 'Content-Type': 'application/json', Authorization: 'Bearer player-tok' },
    );
    assert.equal(preview.status, 200);
    assert.equal(preview.json?.invite_code, 'AB12CD34');
    assert.equal(preview.json?.system, 'ordem_v2');

    const linked = await request(
      server,
      'POST',
      '/api/agents/15/link_campaign',
      JSON.stringify({ campaign_id: 2 }),
      { 'Content-Type': 'application/json', Authorization: 'Bearer player-tok' },
    );
    assert.equal(linked.status, 200);
    assert.equal(linked.json?.campaign_id, 2);

    const unlinked = await request(
      server,
      'POST',
      '/api/agents/15/unlink_campaign',
      JSON.stringify({}),
      { 'Content-Type': 'application/json', Authorization: 'Bearer player-tok' },
    );
    assert.equal(unlinked.status, 200);
    assert.equal(unlinked.json?.campaign_id, null);
  } finally {
    server.close();
  }
});

test('dice color persistence and campaign board rolls validate and round-trip cleanly', async () => {
  assert.equal(normalizeDiceColor('#EC4899'), '#ec4899');
  assert.equal(normalizeDiceColor(''), '#38bdf8');
  assert.throws(() => normalizeDiceColor('rosa'), HttpError);
  assert.throws(() => normalizeDiceColor('#12345'), HttpError);

  const normalizedRoll = normalizeBoardRollPayload(
    {
      rollId: 'roll_abc-123',
      title: 'Teste de Percepção',
      total: 18,
      color: '#10B981',
      seed: 4242,
      dice: [{ sides: 20, value: 18, role: 'skill', cancelled: false }],
    },
    '#38bdf8',
  );
  assert.equal(normalizedRoll.color, '#10b981');
  assert.equal(normalizedRoll.seed, 4242);
  assert.throws(() => normalizeBoardRollPayload({ total: 5, dice: [] }), HttpError);
  assert.throws(
    () => normalizeBoardRollPayload({ total: 25, dice: [{ sides: 20, value: 25, role: 'single' }] }),
    HttpError,
  );

  const playerUser: DbUser = {
    id: 12,
    uid: 'local:pcolor',
    username: 'pcolor',
    email: 'pcolor',
    displayName: 'Beatriz',
    role: 'player',
    diceColor: '#38bdf8',
  };
  const savedRolls: Array<Record<string, unknown>> = [];
  const app = createApp(
    makeFakeDeps(
      { 'pcolor-tok': playerUser },
      {
        createCampaignBoardRoll: async (campaignId, body, user) => {
          const parsed = normalizeBoardRollPayload(body, user.diceColor);
          const item = {
            id: savedRolls.length + 1,
            campaign_id: Number(campaignId),
            ...parsed,
            rollerName: user.displayName,
            rollerRole: user.role,
            userId: user.id,
          };
          savedRolls.push(item);
          return { status: 201, data: item };
        },
        fetchCampaignBoardRolls: async (_campaignId, rawSince) => {
          const since = Number(rawSince || 0);
          const rolls = rawSince === undefined ? [] : savedRolls.filter((r) => Number(r.id) > since);
          return { status: 200, data: { latestId: savedRolls.length, rolls } };
        },
      },
    ),
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  try {
    const badColor = await request(
      server,
      'POST',
      '/api/auth/dice_color',
      JSON.stringify({ dice_color: 'invalid' }),
      { 'Content-Type': 'application/json', Authorization: 'Bearer pcolor-tok' },
    );
    assert.equal(badColor.status, 400);

    const goodColor = await request(
      server,
      'POST',
      '/api/auth/dice_color',
      JSON.stringify({ dice_color: '#ec4899' }),
      { 'Content-Type': 'application/json', Authorization: 'Bearer pcolor-tok' },
    );
    assert.equal(goodColor.status, 200);
    assert.equal((goodColor.json?.user as DbUser).diceColor, '#ec4899');

    const postRoll = await request(
      server,
      'POST',
      '/api/campaigns/5/rolls',
      JSON.stringify({
        rollId: 'roll_player_1',
        title: 'Dado d20',
        total: 19,
        dice: [{ sides: 20, value: 19, role: 'single', cancelled: false }],
      }),
      { 'Content-Type': 'application/json', Authorization: 'Bearer pcolor-tok' },
    );
    assert.equal(postRoll.status, 201);
    assert.equal(postRoll.json?.color, '#ec4899');
    assert.equal(postRoll.json?.rollerName, 'Beatriz');

    const getRolls = await request(server, 'GET', '/api/campaigns/5/rolls?since=0', null, {
      Authorization: 'Bearer pcolor-tok',
    });
    assert.equal(getRolls.status, 200);
    assert.equal(getRolls.json?.latestId, 1);
    assert.equal((getRolls.json?.rolls as unknown[]).length, 1);
  } finally {
    server.close();
  }
});

test('validators for drawings, fog, lantern light, and pings sanitize safely', () => {
  const drawings = JSON.parse(normalizeBoardDrawingsJson(JSON.stringify([
    { id: 'd1', kind: 'arrow', color: '#ef4444', width: 5, opacity: 0.8, points: [[10, 20], [50, 60]] },
    { id: 'bad', kind: 'freehand', points: [[150, -20]] },
  ])));
  assert.equal(drawings.length, 2);
  assert.equal(drawings[0].kind, 'arrow');
  assert.equal(drawings[0].color, '#ef4444');
  assert.deepEqual(drawings[1].points[0], [105, -5]);

  const fog = JSON.parse(normalizeBoardFogJson(JSON.stringify({
    enabled: true,
    baseMode: 'covered',
    ops: [{ id: 'f1', action: 'reveal', shape: 'circle', size: 12, points: [[25, 25], [45, 45]] }],
  })));
  assert.equal(fog.enabled, true);
  assert.equal(fog.baseMode, 'covered');
  assert.equal(fog.ops.length, 1);
  assert.equal(fog.ops[0].action, 'reveal');

  const light = JSON.parse(normalizeTokenLightJson(JSON.stringify({
    enabled: true,
    mode: 'cone',
    rangeMeters: 12,
    angleDeg: 70,
    directionDeg: 180,
    softness: 0.65,
    color: '#fef08a',
  })));
  assert.equal(light.enabled, true);
  assert.equal(light.mode, 'cone');
  assert.equal(light.rangeMeters, 12);
  assert.equal(light.angleDeg, 70);
  assert.equal(light.directionDeg, 180);

  const ping = normalizeBoardPingPayload({ scene_id: 3, x: 42.5, y: 61.2, color: '#10b981' });
  assert.equal(ping.sceneId, 3);
  assert.equal(ping.x, 42.5);
  assert.equal(ping.y, 61.2);
  assert.equal(ping.color, '#10b981');
});

test('isolated /jogo routes, /api/game/scene/:id, and /api/campaigns/:id/pings work end-to-end', async () => {
  const playerUser: DbUser = { id: 12, uid: 'uid-lucas', email: 'lucas@example.com', username: 'lucas', displayName: 'Lucas', role: 'player', diceColor: '#22c55e' };
  const pings: Array<Record<string, unknown>> = [];
  const app = createApp(makeFakeDeps({
    'jogo-tok': playerUser,
  }, {
    createCampaignBoardPing: async (campaignId, payload, user) => {
      const parsed = normalizeBoardPingPayload(payload, user.diceColor);
      const item = { id: pings.length + 1, campaignId: Number(campaignId), ...parsed, userId: user.id, senderName: user.displayName, createdAt: Date.now() };
      pings.push(item);
      return { status: 201, data: item };
    },
    fetchCampaignBoardPings: async (_campaignId, rawSince) => {
      const since = Number(rawSince || 0);
      return { status: 200, data: { latestId: pings.length, pings: pings.filter((p) => Number(p.id) > since) } };
    },
  }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  try {
    const htmlRes = await request(server, 'GET', '/jogo/7', null, {});
    const htmlText = htmlRes.body.toString('utf8');
    assert.equal(htmlRes.status, 200);
    assert.match(htmlText, /Transmissão · Escudo do Mestre/);
    assert.doesNotMatch(htmlText, /js\/scene\.js/);

    const sceneRes = await request(server, 'GET', '/api/game/scene/7', null, { Authorization: 'Bearer jogo-tok' });
    assert.equal(sceneRes.status, 200);
    assert.equal((sceneRes.json?.scene as { id: number }).id, 7);

    const postPing = await request(server, 'POST', '/api/campaigns/5/pings', JSON.stringify({ scene_id: 7, x: 30, y: 40 }), {
      'Content-Type': 'application/json',
      Authorization: 'Bearer jogo-tok',
    });
    assert.equal(postPing.status, 201);
    assert.equal(postPing.json?.color, '#22c55e');

    const getPings = await request(server, 'GET', '/api/campaigns/5/pings?since=0', null, {
      Authorization: 'Bearer jogo-tok',
    });
    assert.equal(getPings.status, 200);
    assert.equal((getPings.json?.pings as unknown[]).length, 1);

    const fogLine = JSON.parse(normalizeBoardFogJson({
      enabled: true,
      baseMode: 'clear',
      ops: [{ id: 'fl1', action: 'cover', shape: 'line', size: 10, points: [[10, 20], [80, 20]] }],
    }));
    assert.equal(fogLine.ops[0].shape, 'line');

    const deniedLive = await request(
      server,
      'POST',
      '/api/campaigns/5/live_state',
      JSON.stringify({ dioramaMode: true }),
      { 'Content-Type': 'application/json', Authorization: 'Bearer jogo-tok' },
    );
    assert.equal(deniedLive.status, 403);

    const getLive = await request(server, 'GET', '/api/campaigns/5/live_state', null, {
      Authorization: 'Bearer jogo-tok',
    });
    assert.equal(getLive.status, 200);
    assert.equal(getLive.json?.campaignId, 5);
  } finally {
    server.close();
  }
});

test('normalizeLibraryEntryInput validates system, kind, metadata and rejects missing name', () => {
  assert.throws(
    () => normalizeLibraryEntryInput({ system: 'dnd_2024', kind: 'spell', name: '   ' }),
    (err: unknown) => err instanceof HttpError && err.status === 400,
  );

  const normalized = normalizeLibraryEntryInput({
    system: 'dnd_2024',
    kind: 'spell',
    name: 'Raio Solar',
    category: 'Evocação',
    meta_json: JSON.stringify({ level: 6, school: 'Evocação', time: '1 ação', range: '18 m', duration: '1 min', conc: true }),
    summary: 'Um feixe de luz radiante que causa dano e cegueira.',
  });

  assert.equal(normalized.system, 'dnd_2024');
  assert.equal(normalized.kind, 'spell');
  assert.equal(normalized.name, 'Raio Solar');
  assert.equal(normalized.category, 'Evocação');
  const parsedMeta = JSON.parse(normalized.metaJson);
  assert.equal(parsedMeta.level, 6);
  assert.equal(parsedMeta.conc, true);

  const clampedCircle = JSON.parse(normalizeLibraryMetaJson({ circle: 9, element: 'Sangue' }));
  assert.equal(clampedCircle.circle, 4);
  assert.equal(clampedCircle.element, 'Sangue');
});



