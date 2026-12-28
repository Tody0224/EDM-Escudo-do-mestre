export const MAX_IMAGE_BYTES = 32 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 256 * 1024 * 1024;
export const MAX_STREAMED_VIDEO_BYTES = 256 * 1024 * 1024;
export const VIDEO_CHUNK_BYTES = 1024 * 1024;

const IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]*={0,2})$/;
const VIDEO_DATA_URL_RE = /^data:video\/(mp4|webm);base64,([A-Za-z0-9+/]*={0,2})$/;

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function isPlainObject(val: unknown): val is Record<string, unknown> {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

export function validImageSignature(imageType: string, buf: Buffer): boolean {
  if (imageType === 'png') {
    return (
      buf.length >= 8 &&
      buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    );
  }
  if (imageType === 'jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (imageType === 'webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export function validVideoSignature(mime: string, buf: Buffer): boolean {
  if (mime === 'video/mp4') {
    return buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  if (mime === 'video/webm') {
    return (
      buf.length >= 4 &&
      buf[0] === 0x1a &&
      buf[1] === 0x45 &&
      buf[2] === 0xdf &&
      buf[3] === 0xa3
    );
  }
  return false;
}

export function validSoundSignature(mime: string, buf: Buffer): boolean {
  if (mime === 'audio/mpeg') {
    return (
      (buf.length >= 3 && buf.subarray(0, 3).toString('ascii') === 'ID3') ||
      (buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
    );
  }
  if (mime === 'audio/wav') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WAVE'
    );
  }
  if (mime === 'audio/ogg') {
    return buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === 'OggS';
  }
  if (mime === 'audio/mp4') {
    return buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  return false;
}

export function normalizeOptionalId(value: unknown, label: string): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (typeof value === 'boolean') {
    throw new HttpError(400, `${label} inválido.`);
  }
  const num = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isInteger(num) || num <= 0) {
    throw new HttpError(400, `${label} inválido.`);
  }
  return num;
}

export function normalizeId(value: unknown, label: string): number {
  const id = normalizeOptionalId(value, label);
  if (id === null) {
    throw new HttpError(400, `${label} obrigatório.`);
  }
  return id;
}

export function normalizeInt(value: unknown, fallback = 0): number {
  if (value === undefined || value === null || value === '') return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : fallback;
}

export function normalizeCoordinate(value: unknown, label: string): number {
  if (typeof value === 'boolean' || value === null || value === undefined || value === '') {
    throw new HttpError(400, `${label} inválida.`);
  }
  const coordinate = Number(value);
  if (!Number.isFinite(coordinate) || coordinate < 0 || coordinate > 100) {
    throw new HttpError(400, `${label} deve estar entre 0 e 100.`);
  }
  return coordinate;
}

export function normalizeBoardOffset(value: unknown, label: string): number {
  if (typeof value === 'boolean' || value === null || value === undefined || value === '') {
    throw new HttpError(400, `${label} inválida.`);
  }
  const num = Number(value);
  if (!Number.isInteger(num)) {
    throw new HttpError(400, `${label} inválida.`);
  }
  if (num < 0 || num > 10000) {
    throw new HttpError(400, `${label} deve estar entre 0 e 10000.`);
  }
  return num;
}

function decodeStrictBase64(encoded: string, errorMessage: string): Buffer {
  if (encoded.length % 4 !== 0) {
    throw new HttpError(400, errorMessage);
  }
  const buf = Buffer.from(encoded, 'base64');
  if (buf.toString('base64') !== encoded) {
    throw new HttpError(400, errorMessage);
  }
  return buf;
}

export function normalizeImageData(value: unknown, label = 'Imagem'): string {
  if (value === null || value === undefined || value === '') {
    return '';
  }
  if (typeof value !== 'string') {
    throw new HttpError(400, `${label} inválida.`);
  }
  if (value.length > Math.floor((MAX_IMAGE_BYTES * 4) / 3) + 256) {
    throw new HttpError(400, `${label} excede o limite de 32 MB.`);
  }
  const match = IMAGE_DATA_URL_RE.exec(value);
  if (!match) {
    throw new HttpError(400, `${label} deve ser PNG, JPEG ou WebP em Base64.`);
  }
  const [, imageType, encoded] = match;
  const imageBytes = decodeStrictBase64(encoded, `${label} está codificada incorretamente.`);
  if (!imageBytes.length || imageBytes.length > MAX_IMAGE_BYTES) {
    throw new HttpError(400, `${label} deve ter no máximo 32 MB.`);
  }
  if (!validImageSignature(imageType, imageBytes)) {
    throw new HttpError(400, `O conteúdo não corresponde ao formato de ${label.toLowerCase()}.`);
  }
  return value;
}

export function normalizeSceneMedia(kind: unknown, value: unknown): string {
  if (kind === 'image') {
    const image = normalizeImageData(value, 'Imagem de impacto');
    if (!image) {
      throw new HttpError(400, 'A imagem de impacto é obrigatória.');
    }
    return image;
  }
  if (kind !== 'video' || typeof value !== 'string') {
    throw new HttpError(400, 'O tipo de mídia é inválido.');
  }
  if (value.length > Math.floor((MAX_VIDEO_BYTES * 4) / 3) + 256) {
    throw new HttpError(400, 'O vídeo excede o limite de 256 MB.');
  }
  const match = VIDEO_DATA_URL_RE.exec(value);
  if (!match) {
    throw new HttpError(400, 'O vídeo deve ser MP4 ou WebM em Base64.');
  }
  const [, subtype, encoded] = match;
  const data = decodeStrictBase64(encoded, 'O vídeo está codificado incorretamente.');
  if (data.length > MAX_VIDEO_BYTES) {
    throw new HttpError(400, 'O vídeo excede o limite de 256 MB.');
  }
  if (!validVideoSignature(`video/${subtype}`, data)) {
    throw new HttpError(400, 'O conteúdo do vídeo não corresponde ao formato informado.');
  }
  return value;
}

export function normalizeGridSize(value: unknown): number {
  if (typeof value === 'boolean' || value === null || value === undefined || value === '') {
    throw new HttpError(400, 'O tamanho da grade deve ser um número entre 8 e 256.');
  }
  const gridSize = Number(value);
  if (!Number.isInteger(gridSize) || gridSize < 8 || gridSize > 256) {
    throw new HttpError(400, 'O tamanho da grade deve ser um número entre 8 e 256.');
  }
  return gridSize;
}

export function normalizeGridMeters(value: unknown): number {
  if (typeof value === 'boolean' || value === null || value === undefined || value === '') {
    throw new HttpError(400, 'A metrificação da grade deve ser um número entre 0,25 e 100 metros.');
  }
  const normalized = Number(typeof value === 'string' ? value.replace(',', '.').trim() : value);
  if (!Number.isFinite(normalized) || normalized < 0.25 || normalized > 100) {
    throw new HttpError(400, 'A metrificação da grade deve ser um número entre 0,25 e 100 metros.');
  }
  return Math.round(normalized * 100) / 100;
}

export function normalizeDiceColor(value: unknown, fallback = '#38bdf8'): string {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Cor dos dados inválida.');
  }
  const trimmed = value.trim().toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(trimmed)) {
    throw new HttpError(400, 'Escolha uma cor válida no formato #RRGGBB.');
  }
  return trimmed;
}

export interface NormalizedBoardRollInput {
  rollId: string;
  title: string;
  total: number;
  dtStatus: string;
  isCrit: boolean;
  isFumble: boolean;
  color: string;
  dice: Array<{ sides: number; value: number; role: string; cancelled: boolean }>;
  seed: number;
}

const VALID_DIE_ROLES = new Set(['attr', 'skill', 'bonus', 'pavor', 'single']);

export function normalizeBoardRollPayload(
  raw: unknown,
  fallbackColor = '#38bdf8',
): NormalizedBoardRollInput {
  if (!isPlainObject(raw)) {
    throw new HttpError(400, 'Dados da rolagem inválidos.');
  }
  const rawDice = Array.isArray(raw.dice) ? raw.dice : [];
  if (rawDice.length < 1 || rawDice.length > 8) {
    throw new HttpError(400, 'A rolagem deve ter entre 1 e 8 dados.');
  }
  const dice = rawDice.map((entry) => {
    if (!isPlainObject(entry)) {
      throw new HttpError(400, 'Dado inválido na rolagem.');
    }
    const sides = Number(entry.sides);
    const value = Number(entry.value);
    if (!Number.isInteger(sides) || sides < 2 || sides > 1000) {
      throw new HttpError(400, 'Número de lados do dado inválido.');
    }
    if (!Number.isInteger(value) || value < 1 || value > sides) {
      throw new HttpError(400, 'Resultado do dado inválido.');
    }
    const roleRaw = typeof entry.role === 'string' ? entry.role.trim().toLowerCase() : 'single';
    return {
      sides,
      value,
      role: VALID_DIE_ROLES.has(roleRaw) ? roleRaw : 'single',
      cancelled: Boolean(entry.cancelled),
    };
  });
  const total = Number(raw.total);
  if (!Number.isFinite(total) || Math.abs(total) > 100000) {
    throw new HttpError(400, 'Total da rolagem inválido.');
  }
  const rawRollId = typeof raw.rollId === 'string' ? raw.rollId.trim() : '';
  const rollId = /^[a-zA-Z0-9_-]{3,80}$/.test(rawRollId)
    ? rawRollId
    : `roll-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const title = (typeof raw.title === 'string' ? raw.title.trim() : 'Rolagem').slice(0, 120) || 'Rolagem';
  const dtStatus = (typeof raw.dtStatus === 'string' ? raw.dtStatus.trim() : '').slice(0, 120);
  const seedRaw = Number(raw.seed);
  const seed = Number.isFinite(seedRaw) && seedRaw >= 0 && seedRaw <= 1e9 ? Math.floor(seedRaw) : Math.floor(Math.random() * 999999);
  return {
    rollId,
    title,
    total: Math.round(total * 100) / 100,
    dtStatus,
    isCrit: Boolean(raw.isCrit),
    isFumble: Boolean(raw.isFumble),
    color: normalizeDiceColor(raw.color, fallbackColor),
    dice,
    seed,
  };
}

export function normalizeBoolean(value: unknown, label: string): number {
  if (value === true || value === 1 || value === '1') return 1;
  if (value === false || value === 0 || value === '0') return 0;
  throw new HttpError(400, `${label} inválido.`);
}

export function normalizeFolderName(value: unknown, allowEmpty = true): string {
  if (value === null || value === undefined) {
    if (allowEmpty) return '';
    throw new HttpError(400, 'Informe o nome da pasta.');
  }
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Nome de pasta inválido.');
  }
  const cleaned = value.trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    if (allowEmpty) return '';
    throw new HttpError(400, 'Informe o nome da pasta.');
  }
  if (cleaned.length > 60) {
    throw new HttpError(400, 'O nome da pasta deve ter no máximo 60 caracteres.');
  }
  if (/[<>:"/\\|?*\x00-\x1f]/.test(cleaned)) {
    throw new HttpError(400, 'O nome da pasta contém caracteres inválidos.');
  }
  return cleaned;
}

export function normalizePropScale(value: unknown): number {
  if (value === null || value === undefined || value === '') return 1;
  if (typeof value === 'boolean') {
    throw new HttpError(400, 'Escala do objeto inválida.');
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0.2 || num > 8) {
    throw new HttpError(400, 'A escala do objeto deve estar entre 0,2 e 8.');
  }
  return Math.round(num * 100) / 100;
}

export function normalizeFacingMode(value: unknown): 'auto' | 'left' | 'right' {
  const mode = String(value ?? 'auto').trim().toLowerCase();
  if (mode === 'left' || mode === 'right' || mode === 'auto') return mode;
  throw new HttpError(400, 'Orientação do objeto inválida.');
}

export function normalizeCampaignSystem(value: unknown): 'ordem_v2' | 'dnd_2024' {
  if (value === null || value === undefined || value === '') return 'ordem_v2';
  const raw = String(value).trim().toLowerCase();
  if (raw === 'ordem_v2' || raw === 'ordem' || raw === 'ordem2') return 'ordem_v2';
  if (raw === 'dnd_2024' || raw === 'dnd' || raw === 'dnd2024' || raw === '5e2024') return 'dnd_2024';
  throw new HttpError(400, 'Sistema de campanha inválido. Escolha Ordem Paranormal II ou D&D 2024.');
}

export function normalizeNoteCategory(value: unknown): 'clue' | 'npc' | 'timeline' | 'idea' {
  const raw = String(value ?? 'idea').trim().toLowerCase();
  if (raw === 'clue' || raw === 'npc' || raw === 'timeline' || raw === 'idea') return raw;
  throw new HttpError(400, 'Categoria da nota inválida.');
}

export function normalizeNoteStatus(value: unknown): 'open' | 'done' | 'key' {
  const raw = String(value ?? 'open').trim().toLowerCase();
  if (raw === 'open' || raw === 'done' || raw === 'key') return raw;
  throw new HttpError(400, 'Status da nota inválido.');
}

export function normalizeImagePosition(value: unknown): 'center' | 'top' | 'bottom' | 'left' | 'right' {
  const raw = String(value ?? 'center').trim().toLowerCase();
  if (raw === 'center' || raw === 'top' || raw === 'bottom' || raw === 'left' || raw === 'right') {
    return raw;
  }
  return 'center';
}

export function normalizeCombatStatus(value: unknown): 'prep' | 'active' | 'finished' {
  const raw = String(value ?? 'prep').trim().toLowerCase();
  if (raw === 'prep' || raw === 'preparacao') return 'prep';
  if (raw === 'active' || raw === 'ativo') return 'active';
  if (raw === 'finished' || raw === 'encerrado') return 'finished';
  throw new HttpError(400, 'Status de combate inválido.');
}

export function normalizeCombatParticipantsJson(value: unknown): string {
  let list: unknown;
  if (value === null || value === undefined || value === '') {
    return '[]';
  }
  if (typeof value === 'string') {
    if (value.length > 512 * 1024) {
      throw new HttpError(400, 'Lista de participantes excede o limite permitido.');
    }
    try {
      list = JSON.parse(value);
    } catch {
      throw new HttpError(400, 'Lista de participantes do combate inválida.');
    }
  } else {
    list = value;
  }
  if (!Array.isArray(list)) {
    throw new HttpError(400, 'Os participantes do combate devem ser enviados como lista.');
  }
  if (list.length > 200) {
    throw new HttpError(400, 'O combate suporta no máximo 200 participantes.');
  }
  const sanitized = list
    .filter((entry) => isPlainObject(entry))
    .map((entry, idx) => {
      const uid = typeof entry.uid === 'string' && entry.uid.trim() ? entry.uid.trim().slice(0, 80) : `p_${idx + 1}`;
      const sourceType =
        entry.sourceType === 'agent' || entry.sourceType === 'npc' || entry.sourceType === 'custom'
          ? entry.sourceType
          : 'custom';
      const sourceId =
        sourceType === 'custom' || entry.sourceId === null || entry.sourceId === undefined || entry.sourceId === ''
          ? null
          : normalizeOptionalId(entry.sourceId, 'ID do participante');
      const side =
        entry.side === 'player' || entry.side === 'ally' || entry.side === 'neutral' || entry.side === 'enemy'
          ? entry.side
          : sourceType === 'agent'
            ? 'player'
            : 'enemy';
      const hpMax = Math.max(1, normalizeInt(entry.hp_max ?? entry.hpMax, 10));
      const hpCurrent = Math.max(0, Math.min(hpMax * 4, normalizeInt(entry.hp_current ?? entry.hpCurrent, hpMax)));
      const pdMax = Math.max(0, normalizeInt(entry.pd_max ?? entry.pdMax, 0));
      const pdCurrent = Math.max(
        0,
        Math.min(Math.max(pdMax * 4, 999), normalizeInt(entry.pd_current ?? entry.pdCurrent, pdMax)),
      );
      const conditions = Array.isArray(entry.conditions)
        ? Array.from(
            new Set(
              entry.conditions
                .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
                .map((c) => c.trim().slice(0, 48)),
            ),
          ).slice(0, 24)
        : [];
      const initVal =
        entry.initiative === null || entry.initiative === undefined || entry.initiative === ''
          ? 0
          : Math.max(-99, Math.min(999, normalizeInt(entry.initiative, 0)));
      const attrDie = Math.max(4, Math.min(20, normalizeInt(entry.attrDie ?? entry.attr_fisico, 6)));
      const skillDie = Math.max(4, Math.min(20, normalizeInt(entry.skillDie ?? entry.percepcao, 4)));
      const accentRaw = typeof entry.accent === 'string' ? entry.accent.trim() : '';
      const accent = /^#[0-9a-fA-F]{3,8}$/.test(accentRaw) ? accentRaw : '';
      const defesaRaw = entry.defesa !== undefined && entry.defesa !== null ? String(entry.defesa).trim().slice(0, 32) : '';
      return {
        uid,
        sourceType,
        sourceId,
        isInstanceCopy: Boolean(entry.isInstanceCopy),
        side,
        name: String(entry.name || 'Participante').trim().slice(0, 120) || 'Participante',
        subtitle: String(entry.subtitle || '').trim().slice(0, 120),
        role: String(entry.role || (side === 'player' ? 'Agente' : 'Inimigo')).trim().slice(0, 40),
        element: String(entry.element || 'Nenhum').trim().slice(0, 40),
        ...(accent ? { accent } : {}),
        hp_current: hpCurrent,
        hp_max: hpMax,
        pd_current: pdCurrent,
        pd_max: pdMax,
        rd: Math.max(0, normalizeInt(entry.rd, 0)),
        defesa: defesaRaw,
        attrDie,
        skillDie,
        initiative: initVal,
        initDetail: String(entry.initDetail || entry.lastInitDetail || '').slice(0, 80),
        conditions,
        note: String(entry.note || entry.notes || '').slice(0, 400),
      };
    });
  return JSON.stringify(sanitized);
}

export function normalizeNpcSheetJson(value: unknown): string {
  if (value === null || value === undefined || value === '') return '{}';
  let obj: unknown;
  if (typeof value === 'string') {
    if (value.length > 64 * 1024) {
      throw new HttpError(400, 'Dados da ficha da criatura excedem o limite.');
    }
    try {
      obj = JSON.parse(value);
    } catch {
      return '{}';
    }
  } else {
    obj = value;
  }
  if (!isPlainObject(obj)) return '{}';
  const cleanStr = (v: unknown, max = 600) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const cleanScore = (v: unknown, fallback = 10) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(1, Math.min(30, Math.round(n)));
  };
  const systemRaw = cleanStr(obj.system, 24);
  const system = systemRaw === 'dnd_2024' ? 'dnd_2024' : systemRaw === 'ordem_v2' ? 'ordem_v2' : '';
  const rawDndStats = isPlainObject(obj.dnd_stats) ? obj.dnd_stats : null;
  const cleanObj: Record<string, unknown> = {
    ...(system ? { system } : {}),
    vd: cleanStr(obj.vd, 32),
    defesa: cleanStr(obj.defesa, 32),
    deslocamento: cleanStr(obj.deslocamento, 48),
    tamanho: cleanStr(obj.tamanho, 32),
    sentidos: cleanStr(obj.sentidos, 160),
    imunidades: cleanStr(obj.imunidades, 240),
    resistencias: cleanStr(obj.resistencias, 240),
    vulnerabilidades: cleanStr(obj.vulnerabilidades, 240),
    enigma_medo: cleanStr(obj.enigma_medo, 1200),
    ataques: cleanStr(obj.ataques, 2000),
    habilidades: cleanStr(obj.habilidades, 2000),
    notas: cleanStr(obj.notas, 2000),
    creature_type: cleanStr(obj.creature_type, 64),
    alignment: cleanStr(obj.alignment, 64),
    xp: cleanStr(obj.xp, 32),
    prof_bonus: cleanStr(obj.prof_bonus, 16),
    init_bonus: cleanStr(obj.init_bonus, 16),
    passive_perception: cleanStr(obj.passive_perception, 16),
    languages: cleanStr(obj.languages, 240),
    saves: cleanStr(obj.saves, 240),
    skills_dnd: cleanStr(obj.skills_dnd, 400),
    bonus_actions: cleanStr(obj.bonus_actions, 2000),
    reactions: cleanStr(obj.reactions, 2000),
    legendary_actions: cleanStr(obj.legendary_actions, 2000),
    ...(rawDndStats
      ? {
          dnd_stats: {
            str: cleanScore(rawDndStats.str, 10),
            dex: cleanScore(rawDndStats.dex, 10),
            con: cleanScore(rawDndStats.con, 10),
            int: cleanScore(rawDndStats.int, 10),
            wis: cleanScore(rawDndStats.wis, 10),
            cha: cleanScore(rawDndStats.cha, 10),
          },
        }
      : {}),
  };
  return JSON.stringify(cleanObj);
}

export type BoardLayer = 'map' | 'terrain' | 'prop' | 'character' | 'overlay';

export const BOARD_LAYERS: readonly BoardLayer[] = [
  'map',
  'terrain',
  'prop',
  'character',
  'overlay',
];

const BOARD_LAYER_SET = new Set<string>(BOARD_LAYERS);

export function normalizeBoardLayer(value: unknown, fallback: BoardLayer = 'prop'): BoardLayer {
  if (typeof value === 'string') {
    const clean = value.trim().toLowerCase();
    if (BOARD_LAYER_SET.has(clean)) {
      return clean as BoardLayer;
    }
  }
  return fallback;
}

export interface NormalizedSceneBranchTarget {
  scene_id: number;
  label: string;
}

export function normalizeSceneBranchTargets(
  value: unknown,
  fromSceneId: number,
  validCampaignSceneIds: Set<number>,
): NormalizedSceneBranchTarget[] {
  let rawList: unknown = value;
  if (typeof value === 'string') {
    if (value.length > 32 * 1024) {
      throw new HttpError(400, 'Os destinos da bifurcação excedem o limite permitido.');
    }
    try {
      rawList = JSON.parse(value);
    } catch {
      throw new HttpError(400, 'Lista de destinos da bifurcação inválida.');
    }
  }
  if (!Array.isArray(rawList)) {
    throw new HttpError(400, 'Informe ao menos duas cenas de destino para a bifurcação.');
  }
  const seen = new Set<number>();
  const targets: NormalizedSceneBranchTarget[] = [];
  for (const item of rawList.slice(0, 12)) {
    if (!isPlainObject(item)) continue;
    const sceneId = normalizeId(item.scene_id, 'Cena de destino');
    if (sceneId === fromSceneId) {
      throw new HttpError(400, 'A bifurcação não pode apontar para a própria cena de origem.');
    }
    if (!validCampaignSceneIds.has(sceneId)) {
      throw new HttpError(400, 'Todas as cenas da bifurcação devem pertencer à campanha.');
    }
    if (seen.has(sceneId)) continue;
    seen.add(sceneId);
    targets.push({
      scene_id: sceneId,
      label: String(item.label || '').trim().slice(0, 120),
    });
  }
  if (targets.length < 2) {
    throw new HttpError(400, 'Um ponto de bifurcação precisa levar a pelo menos duas cenas diferentes.');
  }
  return targets;
}

export function extractInviteCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (/^https?:\/\//i.test(trimmed) || trimmed.includes('convite=')) {
      const urlLike = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://local.invalid/${trimmed.startsWith('?') ? trimmed : `?${trimmed}`}`;
      const parsed = new URL(urlLike);
      const fromQuery = parsed.searchParams.get('convite') || parsed.searchParams.get('invite') || parsed.searchParams.get('code');
      if (fromQuery) {
        return fromQuery.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 16);
      }
    }
  } catch {
    // fallback para leitura direta do código
  }
  const match = trimmed.match(/convite=([a-zA-Z0-9_-]+)/i);
  if (match && match[1]) {
    return match[1].replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 16);
  }
  return trimmed.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 16);
}

export function getAgentDataSystem(dataJson: unknown, fallbackCampaignSystem?: string | null): 'ordem_v2' | 'dnd_2024' {
  if (dataJson) {
    try {
      const parsed = typeof dataJson === 'string' ? JSON.parse(dataJson) : dataJson;
      if (isPlainObject(parsed)) {
        if (parsed.system === 'dnd_2024') return 'dnd_2024';
        if (parsed.system === 'ordem_v2') return 'ordem_v2';
      }
    } catch {
      // ignora JSON inválido e cai no fallback
    }
  }
  return fallbackCampaignSystem === 'dnd_2024' ? 'dnd_2024' : 'ordem_v2';
}

const VALID_DRAWING_KINDS = new Set(['freehand', 'line', 'arrow', 'rect', 'circle']);
const VALID_FOG_SHAPES = new Set(['brush', 'line', 'rect', 'circle']);
const VALID_FOG_ACTIONS = new Set(['reveal', 'cover']);

function clampPercentCoord(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round(Math.max(-5, Math.min(105, num)) * 100) / 100;
}

export function normalizeBoardDrawingsJson(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '[]';
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new HttpError(400, 'Os desenhos da cena estão em formato inválido.');
    }
  }
  if (!Array.isArray(parsed)) {
    throw new HttpError(400, 'Os desenhos da cena devem ser uma lista.');
  }
  const clean = parsed.slice(0, 400).map((entry) => {
    if (!isPlainObject(entry)) return null;
    const kind = VALID_DRAWING_KINDS.has(String(entry.kind || '')) ? String(entry.kind) : 'freehand';
    const rawPoints = Array.isArray(entry.points) ? entry.points : [];
    const points = rawPoints
      .slice(0, 500)
      .filter((pt): pt is [unknown, unknown] => Array.isArray(pt) && pt.length >= 2)
      .map((pt) => [clampPercentCoord(pt[0]), clampPercentCoord(pt[1])]);
    if (points.length < 1) return null;
    const widthRaw = Number(entry.width);
    const width = Number.isFinite(widthRaw) ? Math.max(1, Math.min(24, Math.round(widthRaw))) : 4;
    const opacityRaw = Number(entry.opacity);
    const opacity = Number.isFinite(opacityRaw) ? Math.round(Math.max(0.1, Math.min(1, opacityRaw)) * 100) / 100 : 1;
    const idRaw = typeof entry.id === 'string' ? entry.id.trim() : '';
    const id = /^[a-zA-Z0-9_-]{1,64}$/.test(idRaw) ? idRaw : `d_${Date.now()}_${Math.floor(Math.random() * 9999)}`;
    return {
      id,
      kind,
      color: normalizeDiceColor(entry.color, '#f59e0b'),
      width,
      opacity,
      points,
    };
  }).filter((item): item is NonNullable<typeof item> => item !== null);
  return JSON.stringify(clean);
}

export function normalizeBoardFogJson(raw: unknown): string {
  const empty = '{"enabled":false,"baseMode":"clear","baseType":"lighting","ops":[]}';
  if (raw === null || raw === undefined || raw === '') return empty;
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new HttpError(400, 'Os dados da névoa estão em formato inválido.');
    }
  }
  if (!isPlainObject(parsed)) {
    throw new HttpError(400, 'Os dados da névoa devem ser um objeto.');
  }
  const baseMode = parsed.baseMode === 'covered' ? 'covered' : 'clear';
  const baseType = parsed.baseType === 'mist' ? 'mist' : 'lighting';
  const enabled = Boolean(parsed.enabled);
  const rawOps = Array.isArray(parsed.ops) ? parsed.ops : [];
  const ops = rawOps.slice(0, 400).map((entry) => {
    if (!isPlainObject(entry)) return null;
    const action = VALID_FOG_ACTIONS.has(String(entry.action || '')) ? String(entry.action) : 'reveal';
    const shape = VALID_FOG_SHAPES.has(String(entry.shape || '')) ? String(entry.shape) : 'brush';
    const fogType = entry.fogType === 'mist' ? 'mist' : 'lighting';
    const rawPoints = Array.isArray(entry.points) ? entry.points : [];
    const points = rawPoints
      .slice(0, 400)
      .filter((pt): pt is [unknown, unknown] => Array.isArray(pt) && pt.length >= 2)
      .map((pt) => [clampPercentCoord(pt[0]), clampPercentCoord(pt[1])]);
    if (points.length < 1) return null;
    const sizeRaw = Number(entry.size);
    const size = Number.isFinite(sizeRaw) ? Math.max(1, Math.min(40, Math.round(sizeRaw * 10) / 10)) : 8;
    const idRaw = typeof entry.id === 'string' ? entry.id.trim() : '';
    const id = /^[a-zA-Z0-9_-]{1,64}$/.test(idRaw) ? idRaw : `f_${Date.now()}_${Math.floor(Math.random() * 9999)}`;
    return { id, action, shape, fogType, size, points };
  }).filter((item): item is NonNullable<typeof item> => item !== null);
  return JSON.stringify({ enabled, baseMode, baseType, ops });
}

export function normalizeTokenLightJson(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '{}';
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new HttpError(400, 'Configuração de luz inválida.');
    }
  }
  if (!isPlainObject(parsed)) {
    throw new HttpError(400, 'Configuração de luz deve ser um objeto.');
  }
  const mode = parsed.mode === 'cone' ? 'cone' : 'radius';
  const rangeRaw = Number(parsed.rangeMeters);
  const rangeMeters = Number.isFinite(rangeRaw) ? Math.round(Math.max(1, Math.min(60, rangeRaw)) * 10) / 10 : 9;
  const angleRaw = Number(parsed.angleDeg);
  const angleDeg = Number.isFinite(angleRaw) ? Math.round(Math.max(15, Math.min(180, angleRaw))) : 60;
  const dirRaw = Number(parsed.directionDeg);
  const directionDeg = Number.isFinite(dirRaw) ? Math.round(((dirRaw % 360) + 360) % 360) : 0;
  const softRaw = Number(parsed.softness);
  const softness = Number.isFinite(softRaw) ? Math.round(Math.max(0.1, Math.min(1, softRaw)) * 100) / 100 : 0.7;
  return JSON.stringify({
    enabled: Boolean(parsed.enabled),
    mode,
    rangeMeters,
    angleDeg,
    directionDeg,
    color: normalizeDiceColor(parsed.color, '#fef08a'),
    softness,
  });
}

export function normalizeBoardPingPayload(raw: unknown, fallbackColor = '#38bdf8') {
  if (!isPlainObject(raw)) {
    throw new HttpError(400, 'Dados do ping inválidos.');
  }
  const x = normalizeCoordinate(raw.x, 'Posição horizontal do ping');
  const y = normalizeCoordinate(raw.y, 'Posição vertical do ping');
  const sceneId = raw.scene_id !== undefined && raw.scene_id !== null && raw.scene_id !== ''
    ? normalizeId(raw.scene_id, 'Cena do ping')
    : null;
  const color = normalizeDiceColor(raw.color, fallbackColor);
  return { x, y, sceneId, color };
}

export interface CampaignLiveSoundState {
  id: number;
  playing: boolean;
  loop: boolean;
  volume: number;
}

export interface CampaignLivePresentationState {
  mediaId: number;
  fitMode: 'contain' | 'cover';
  updatedAt: number;
}

export interface CampaignLiveRulerState {
  sceneId: number | null;
  active: boolean;
  start: { xPct: number; yPct: number } | null;
  current: { xPct: number; yPct: number } | null;
}

export interface CampaignLiveState {
  campaignId: number;
  sceneId: number | null;
  dioramaMode: boolean;
  dioramaYaw: number;
  dioramaTilt: number;
  presentation: CampaignLivePresentationState | null;
  ruler: CampaignLiveRulerState | null;
  sounds: CampaignLiveSoundState[];
  updatedAt: number;
}

export function createDefaultCampaignLiveState(campaignId: number, sceneId: number | null = null): CampaignLiveState {
  return {
    campaignId,
    sceneId,
    dioramaMode: false,
    dioramaYaw: 0,
    dioramaTilt: 54,
    presentation: null,
    ruler: null,
    sounds: [],
    updatedAt: Date.now(),
  };
}

export function normalizeCampaignLiveStatePatch(
  current: CampaignLiveState,
  raw: unknown,
): CampaignLiveState {
  if (!isPlainObject(raw)) {
    throw new HttpError(400, 'Estado ao vivo da campanha inválido.');
  }
  const next: CampaignLiveState = {
    ...current,
    sounds: current.sounds.map((s) => ({ ...s })),
    presentation: current.presentation ? { ...current.presentation } : null,
    ruler: current.ruler ? { ...current.ruler } : null,
    updatedAt: Date.now(),
  };

  if ('sceneId' in raw) {
    next.sceneId = raw.sceneId === null || raw.sceneId === '' ? null : normalizeId(raw.sceneId, 'Cena');
  }
  if ('dioramaMode' in raw) {
    next.dioramaMode = Boolean(raw.dioramaMode);
  }
  if ('dioramaYaw' in raw || 'yaw' in raw) {
    const yawNum = Number('dioramaYaw' in raw ? raw.dioramaYaw : raw.yaw);
    if (Number.isFinite(yawNum)) {
      next.dioramaYaw = ((Math.round(yawNum) % 360) + 360) % 360;
    }
  }
  if ('dioramaTilt' in raw || 'tilt' in raw) {
    const tiltNum = Number('dioramaTilt' in raw ? raw.dioramaTilt : raw.tilt);
    if (Number.isFinite(tiltNum)) {
      next.dioramaTilt = Math.max(24, Math.min(72, Math.round(tiltNum)));
    }
  }
  if ('presentation' in raw) {
    if (raw.presentation === null) {
      next.presentation = null;
    } else if (isPlainObject(raw.presentation)) {
      const mediaId = normalizeId(raw.presentation.mediaId, 'Mídia');
      const fitMode = raw.presentation.fitMode === 'cover' ? 'cover' : 'contain';
      next.presentation = { mediaId, fitMode, updatedAt: Date.now() };
    } else {
      throw new HttpError(400, 'Apresentação de mídia inválida.');
    }
  }
  if ('ruler' in raw) {
    if (raw.ruler === null) {
      next.ruler = null;
    } else if (isPlainObject(raw.ruler) && raw.ruler.active && isPlainObject(raw.ruler.start) && isPlainObject(raw.ruler.current)) {
      next.ruler = {
        sceneId: raw.ruler.sceneId !== undefined && raw.ruler.sceneId !== null ? normalizeId(raw.ruler.sceneId, 'Cena') : next.sceneId,
        active: true,
        start: { xPct: clampPercentCoord(raw.ruler.start.xPct), yPct: clampPercentCoord(raw.ruler.start.yPct) },
        current: { xPct: clampPercentCoord(raw.ruler.current.xPct), yPct: clampPercentCoord(raw.ruler.current.yPct) },
      };
    } else {
      next.ruler = null;
    }
  }
  if ('sounds' in raw) {
    if (!Array.isArray(raw.sounds)) {
      throw new HttpError(400, 'Lista de sons ao vivo inválida.');
    }
    const cleanSounds: CampaignLiveSoundState[] = [];
    const seen = new Set<number>();
    for (const item of raw.sounds.slice(0, 64)) {
      if (!isPlainObject(item)) continue;
      const id = Number(item.id);
      if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) continue;
      seen.add(id);
      const volNum = Number(item.volume);
      const volume = Number.isFinite(volNum) ? Math.round(Math.max(0, Math.min(1, volNum)) * 100) / 100 : 1;
      cleanSounds.push({
        id,
        playing: Boolean(item.playing),
        loop: Boolean(item.loop),
        volume,
      });
    }
    next.sounds = cleanSounds;
  }
  return next;
}

export function normalizeLibrarySystem(raw: unknown): 'ordem_v2' | 'dnd_2024' {
  return raw === 'dnd_2024' ? 'dnd_2024' : 'ordem_v2';
}

export function normalizeLibraryKind(raw: unknown): 'item' | 'spell' {
  return raw === 'spell' ? 'spell' : 'item';
}

export function normalizeLibraryMetaJson(raw: unknown): string {
  let parsed: Record<string, unknown> = {};
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return '{}';
    try {
      const obj = JSON.parse(trimmed);
      if (isPlainObject(obj)) parsed = obj;
    } catch {
      throw new HttpError(400, 'Metadados da biblioteca inválidos.');
    }
  } else if (isPlainObject(raw)) {
    parsed = raw;
  } else if (raw !== undefined && raw !== null) {
    throw new HttpError(400, 'Metadados da biblioteca inválidos.');
  }

  const strField = (key: string, maxLen = 120) => {
    const v = parsed[key];
    return typeof v === 'string' ? v.trim().slice(0, maxLen) : '';
  };

  const out: Record<string, unknown> = {};
  const meta = strField('meta', 160);
  const cost = strField('cost', 64);
  const weight = strField('weight', 64);
  const element = strField('element', 48);
  const exec = strField('exec', 64);
  const range = strField('range', 64);
  const duration = strField('duration', 64);
  const school = strField('school', 64);
  const time = strField('time', 64);

  if (meta) out.meta = meta;
  if (cost) out.cost = cost;
  if (weight) out.weight = weight;
  if (element) out.element = element;
  if (exec) out.exec = exec;
  if (range) out.range = range;
  if (duration) out.duration = duration;
  if (school) out.school = school;
  if (time) out.time = time;

  if (parsed.circle !== undefined && parsed.circle !== null && parsed.circle !== '') {
    const num = Number(parsed.circle);
    if (Number.isFinite(num)) {
      out.circle = Math.max(1, Math.min(4, Math.trunc(num)));
    }
  }
  if (parsed.level !== undefined && parsed.level !== null && parsed.level !== '') {
    const num = Number(parsed.level);
    if (Number.isFinite(num)) {
      out.level = Math.max(0, Math.min(9, Math.trunc(num)));
    }
  }
  if (typeof parsed.conc === 'boolean') out.conc = parsed.conc;
  if (typeof parsed.ritual === 'boolean') out.ritual = parsed.ritual;
  if (Array.isArray(parsed.classes)) {
    out.classes = parsed.classes
      .map((c) => String(c || '').trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 16);
  }
  return JSON.stringify(out);
}

export function normalizeLibraryEntryInput(raw: unknown) {
  if (!isPlainObject(raw)) {
    throw new HttpError(400, 'Dados inválidos para entrada da biblioteca.');
  }
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 140) : '';
  if (!name) {
    throw new HttpError(400, 'Informe o nome do item ou magia.');
  }
  const system = normalizeLibrarySystem(raw.system);
  const kind = normalizeLibraryKind(raw.kind);
  const category = typeof raw.category === 'string' ? raw.category.trim().slice(0, 80) : '';
  const summary = typeof raw.summary === 'string' ? raw.summary.trim().slice(0, 4000) : '';
  const metaJson = normalizeLibraryMetaJson(raw.meta_json ?? raw.metaJson ?? {});
  return { system, kind, name, category, metaJson, summary };
}

