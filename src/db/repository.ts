import crypto from 'node:crypto';
import { and, asc, desc, eq, gt, inArray, lt, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  agents,
  boardMarkers,
  boardProps,
  boardRolls,
  boardTokens,
  campaignCombats,
  campaignMembers,
  campaignNoteItems,
  campaignSoundChunks,
  campaignSounds,
  campaigns,
  items,
  itemTests,
  libraryEntries,
  mediaFolders,
  npcs,
  npcStepAppearances,
  pois,
  sceneBranches,
  sceneLinks,
  sceneMedia,
  sceneMediaChunks,
  scenes,
  sceneSteps,
  tests,
} from './schema.ts';
import type { DbUser, PortalRole } from './users.ts';
import {
  createDefaultCampaignLiveState,
  extractInviteCode,
  getAgentDataSystem,
  HttpError,
  isPlainObject,
  MAX_STREAMED_VIDEO_BYTES,
  normalizeBoardDrawingsJson,
  normalizeBoardFogJson,
  normalizeBoardLayer,
  normalizeBoardOffset,
  normalizeBoardPingPayload,
  normalizeBoardRollPayload,
  normalizeBoolean,
  normalizeCampaignLiveStatePatch,
  normalizeCampaignSystem,
  normalizeCombatParticipantsJson,
  normalizeCombatStatus,
  normalizeCoordinate,
  normalizeDiceColor,
  normalizeFacingMode,
  normalizeFolderName,
  normalizeGridMeters,
  normalizeGridSize,
  normalizeId,
  normalizeImageData,
  normalizeImagePosition,
  normalizeInt,
  normalizeLibraryEntryInput,
  normalizeLibraryKind,
  normalizeLibraryMetaJson,
  normalizeLibrarySystem,
  normalizeNoteCategory,
  normalizeNoteStatus,
  normalizeNpcSheetJson,
  normalizeOptionalId,
  normalizePropScale,
  normalizeSceneBranchTargets,
  normalizeSceneMedia,
  normalizeTokenLightJson,
  validSoundSignature,
  type CampaignLiveState,
  validVideoSignature,
  VIDEO_CHUNK_BYTES,
} from '../validation.ts';

export const ALLOWED_TABLES = new Set([
  'campaigns',
  'scenes',
  'scene_links',
  'scene_branches',
  'scene_steps',
  'pois',
  'tests',
  'npcs',
  'items',
  'agents',
  'board_tokens',
  'board_markers',
  'board_props',
  'media_folders',
  'scene_media',
  'campaign_note_items',
  'campaign_combats',
  'library_entries',
]);

const TABLE_COLUMNS: Record<string, Set<string>> = {
  campaigns: new Set(['name', 'system', 'season_mechanics', 'general_notes']),
  campaign_note_items: new Set(['category', 'title', 'body', 'status', 'meta_label', 'sort_order']),
  campaign_combats: new Set(['name', 'status', 'round', 'active_uid', 'started', 'participants_json', 'notes']),
  scenes: new Set([
    'position',
    'title',
    'narration',
    'gm_notes',
    'flow_x',
    'flow_y',
    'map_image_data',
    'map_media_id',
    'grid_enabled',
    'grid_size',
    'grid_meters',
    'snap_to_grid',
    'drawings_json',
    'fog_json',
  ]),
  scene_links: new Set(['campaign_id', 'from_scene_id', 'to_scene_id', 'label']),
  scene_branches: new Set(['campaign_id', 'from_scene_id', 'title', 'flow_x', 'flow_y', 'targets_json']),
  scene_steps: new Set(['scene_id', 'position', 'title', 'narration', 'gm_notes', 'completed']),
  pois: new Set(['scene_id', 'step_id', 'poi_type', 'title', 'skill', 'dt', 'info', 'discovered', 'is_hidden']),
  tests: new Set([
    'scene_id',
    'step_id',
    'poi_id',
    'situation',
    'action_description',
    'mechanic_key',
    'mechanic_name',
    'attribute',
    'skill',
    'dt',
    'mechanic_rules',
    'success_outcome',
    'failure_outcome',
  ]),
  npcs: new Set([
    'campaign_id',
    'scene_id',
    'name',
    'role',
    'element',
    'location',
    'description',
    'hp_current',
    'hp_max',
    'pd_current',
    'pd_max',
    'rd',
    'attr_fisico',
    'attr_mente',
    'attr_emocao',
    'skills_json',
    'stats',
    'actions',
    'image_data',
    'image_position',
    'sheet_json',
  ]),
  items: new Set(['scene_id', 'poi_id', 'name', 'category', 'description', 'collected']),
  agents: new Set([
    'campaign_id',
    'player_email',
    'name',
    'accent_color',
    'soft_color',
    'portrait_data',
    'data_json',
  ]),
  board_tokens: new Set(['scene_id', 'entity_type', 'entity_id', 'x', 'y', 'image_data', 'locked', 'is_hidden', 'image_position', 'light_json']),
  board_markers: new Set(['scene_id', 'target_type', 'target_id', 'x', 'y', 'label', 'locked', 'is_hidden']),
  board_props: new Set(['scene_id', 'media_id', 'label', 'layer', 'x', 'y', 'image_data', 'scale', 'facing_mode', 'locked', 'is_hidden', 'light_json']),
  media_folders: new Set(['scene_id', 'layer', 'name']),
  scene_media: new Set(['title', 'layer', 'folder', 'data_url']),
  library_entries: new Set(['system', 'kind', 'name', 'category', 'meta_json', 'summary']),
};

function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

function wrapDbError(context: string, err: unknown): never {
  if (err instanceof HttpError) {
    throw err;
  }
  console.error(`Database error (${context}):`, err);
  throw new Error('Falha interna ao acessar os dados no servidor.', { cause: err });
}

type DbExecutor = Pick<typeof db, 'select' | 'insert' | 'update' | 'delete'>;

async function getCampaignAccess(
  campaignId: number,
  user: DbUser,
  exec: DbExecutor = db,
): Promise<{ campaign: typeof campaigns.$inferSelect; isOwner: boolean; isMember: boolean }> {
  const [campaign] = await exec.select().from(campaigns).where(eq(campaigns.id, campaignId)).limit(1);
  if (!campaign) {
    throw new HttpError(404, 'Campanha não encontrada.');
  }
  const isOwner = campaign.ownerUserId === user.id;
  if (isOwner) {
    return { campaign, isOwner: true, isMember: true };
  }
  const [membership] = await exec
    .select()
    .from(campaignMembers)
    .where(and(eq(campaignMembers.campaignId, campaignId), eq(campaignMembers.userId, user.id)))
    .limit(1);
  if (!membership) {
    throw new HttpError(403, 'Você não tem permissão para acessar esta campanha.');
  }
  return { campaign, isOwner: false, isMember: true };
}

async function requireCampaignOwner(
  campaignId: number,
  user: DbUser,
  exec: DbExecutor = db,
): Promise<typeof campaigns.$inferSelect> {
  const access = await getCampaignAccess(campaignId, user, exec);
  if (!access.isOwner) {
    throw new HttpError(403, 'Apenas o Mestre proprietário da campanha pode realizar esta ação.');
  }
  return access.campaign;
}

async function assertSceneAccess(
  sceneId: number,
  user: DbUser,
  requireOwner = false,
  exec: DbExecutor = db,
): Promise<{ id: number; campaignId: number; isOwner: boolean }> {
  const [scene] = await exec
    .select({ id: scenes.id, campaignId: scenes.campaignId })
    .from(scenes)
    .where(eq(scenes.id, sceneId))
    .limit(1);
  if (!scene) {
    throw new HttpError(404, 'Cena não encontrada.');
  }
  const access = await getCampaignAccess(scene.campaignId, user, exec);
  if (requireOwner && !access.isOwner) {
    throw new HttpError(403, 'Apenas o Mestre proprietário da campanha pode realizar esta ação.');
  }
  return { id: scene.id, campaignId: scene.campaignId, isOwner: access.isOwner };
}

async function getSceneWithAccess(
  sceneId: number,
  user: DbUser,
  requireOwner = false,
  exec: DbExecutor = db,
) {
  const [scene] = await exec.select().from(scenes).where(eq(scenes.id, sceneId)).limit(1);
  if (!scene) {
    throw new HttpError(404, 'Cena não encontrada.');
  }
  if (requireOwner) {
    await requireCampaignOwner(scene.campaignId, user, exec);
  } else {
    await getCampaignAccess(scene.campaignId, user, exec);
  }
  return scene;
}

async function validateStepScene(
  sceneId: number,
  stepId: unknown,
  required = false,
  exec: DbExecutor = db,
): Promise<number | null> {
  const normalized = normalizeOptionalId(stepId, 'Etapa');
  if (normalized === null) {
    if (required) {
      throw new HttpError(400, 'Selecione uma etapa para este registro.');
    }
    return null;
  }
  const [step] = await exec.select().from(sceneSteps).where(eq(sceneSteps.id, normalized)).limit(1);
  if (!step || step.sceneId !== sceneId) {
    throw new HttpError(400, 'A etapa selecionada não pertence a esta cena.');
  }
  return normalized;
}

async function validatePoiScene(
  sceneId: number,
  poiId: unknown,
  required = false,
  exec: DbExecutor = db,
): Promise<typeof pois.$inferSelect | null> {
  const normalized = normalizeOptionalId(poiId, 'Ponto de interesse');
  if (normalized === null) {
    if (required) {
      throw new HttpError(400, 'Vincule este registro a um ponto de interesse.');
    }
    return null;
  }
  const [poi] = await exec.select().from(pois).where(eq(pois.id, normalized)).limit(1);
  if (!poi || poi.sceneId !== sceneId) {
    throw new HttpError(400, 'O ponto de interesse selecionado não pertence a esta cena.');
  }
  if (poi.stepId !== null && poi.stepId !== undefined) {
    await validateStepScene(sceneId, poi.stepId, false, exec);
  }
  return poi;
}

async function validateTestRelations(
  sceneId: number,
  stepId: unknown,
  poiId: unknown,
  required = false,
  exec: DbExecutor = db,
) {
  const validStepId = await validateStepScene(sceneId, stepId, required, exec);
  const poi = await validatePoiScene(sceneId, poiId, required, exec);
  if (poi !== null && validStepId !== null && poi.stepId !== validStepId) {
    throw new HttpError(400, 'A etapa do teste deve ser a mesma do ponto de interesse.');
  }
  if (required && poi !== null && poi.stepId !== validStepId) {
    throw new HttpError(400, 'Vincule o teste à etapa do ponto de interesse.');
  }
  return { stepId: validStepId, poi };
}

async function validateItemTestIds(
  sceneId: number,
  poiId: number | null,
  testIds: unknown,
  exec: DbExecutor = db,
): Promise<number[]> {
  if (!Array.isArray(testIds)) {
    throw new HttpError(400, 'Os testes do item devem ser enviados como uma lista.');
  }
  if (testIds.length === 0) return [];
  const poi = await validatePoiScene(sceneId, poiId, true, exec);
  const validated: number[] = [];
  for (const val of testIds) {
    const testId = normalizeId(val, 'Teste');
    if (validated.includes(testId)) continue;
    const [testRow] = await exec.select().from(tests).where(eq(tests.id, testId)).limit(1);
    if (!testRow || testRow.sceneId !== sceneId || testRow.poiId !== poi!.id) {
      throw new HttpError(400, 'Cada teste vinculado ao item deve pertencer ao mesmo ponto de interesse.');
    }
    validated.push(testId);
  }
  return validated;
}

async function replaceItemTests(itemId: number, testIds: number[], exec: DbExecutor = db) {
  await exec.delete(itemTests).where(eq(itemTests.itemId, itemId));
  if (testIds.length > 0) {
    await exec.insert(itemTests).values(testIds.map((testId) => ({ itemId, testId })));
  }
}

async function validateNpcStepIds(
  sceneId: number,
  stepIds: unknown,
  exec: DbExecutor = db,
): Promise<number[]> {
  if (stepIds === null || stepIds === undefined) return [];
  if (!Array.isArray(stepIds)) {
    throw new HttpError(400, 'As etapas do NPC devem ser enviadas como uma lista.');
  }
  const validated: number[] = [];
  for (const val of stepIds) {
    const stepId = await validateStepScene(sceneId, val, true, exec);
    if (stepId !== null && !validated.includes(stepId)) {
      validated.push(stepId);
    }
  }
  return validated;
}

async function replaceNpcStepAppearances(
  npcId: number,
  sceneId: number,
  stepIds: number[],
  mode: string | null = null,
  exec: DbExecutor = db,
) {
  const resolvedMode = mode || (stepIds.length > 0 ? 'steps' : 'scene');
  if (!['scene', 'steps'].includes(resolvedMode) || (resolvedMode === 'scene' && stepIds.length > 0)) {
    throw new HttpError(400, 'O modo de presença do NPC é inválido.');
  }
  await exec.delete(npcStepAppearances).where(eq(npcStepAppearances.npcId, npcId));
  if (stepIds.length > 0) {
    await exec.insert(npcStepAppearances).values(stepIds.map((stepId) => ({ npcId, stepId })));
  }
  await exec
    .update(npcs)
    .set({ appearanceMode: resolvedMode })
    .where(and(eq(npcs.id, npcId), eq(npcs.sceneId, sceneId)));
}

async function validateBoardToken(
  sceneIdVal: unknown,
  entityType: unknown,
  entityIdVal: unknown,
  exec: DbExecutor = db,
) {
  const sceneId = normalizeId(sceneIdVal, 'Cena');
  const entityId = normalizeId(entityIdVal, 'Ficha');
  if (entityType !== 'agent' && entityType !== 'npc') {
    throw new HttpError(400, 'O tipo de ficha do token é inválido.');
  }
  const [scene] = await exec.select().from(scenes).where(eq(scenes.id, sceneId)).limit(1);
  if (!scene) {
    throw new HttpError(400, 'A ficha selecionada não pertence à cena ou campanha.');
  }
  if (entityType === 'agent') {
    const [agent] = await exec.select().from(agents).where(eq(agents.id, entityId)).limit(1);
    if (!agent || agent.campaignId !== scene.campaignId) {
      throw new HttpError(400, 'A ficha selecionada não pertence à cena ou campanha.');
    }
  } else {
    const [npc] = await exec.select().from(npcs).where(eq(npcs.id, entityId)).limit(1);
    const matchesScene = npc && npc.sceneId === sceneId;
    const matchesCampaignWide = npc && npc.sceneId === null && npc.campaignId === scene.campaignId;
    if (!npc || (!matchesScene && !matchesCampaignWide)) {
      throw new HttpError(400, 'A ficha selecionada não pertence à cena ou campanha.');
    }
  }
  return { sceneId, entityId, scene };
}

async function validateBoardMarker(
  sceneIdVal: unknown,
  targetType: unknown,
  targetIdVal: unknown,
  exec: DbExecutor = db,
) {
  const sceneId = normalizeId(sceneIdVal, 'Cena');
  const targetId = normalizeId(targetIdVal, 'Conteúdo');
  const [scene] = await exec.select().from(scenes).where(eq(scenes.id, sceneId)).limit(1);
  if (!scene) {
    throw new HttpError(400, 'O conteúdo selecionado não pertence à mesma cena ou campanha.');
  }
  if (targetType === 'scene') {
    const [targetScene] = await exec.select().from(scenes).where(eq(scenes.id, targetId)).limit(1);
    if (!targetScene || targetScene.id === scene.id || targetScene.campaignId !== scene.campaignId) {
      throw new HttpError(400, 'O conteúdo selecionado não pertence à mesma cena ou campanha.');
    }
  } else if (targetType === 'poi') {
    const [poi] = await exec.select().from(pois).where(eq(pois.id, targetId)).limit(1);
    if (!poi || poi.sceneId !== sceneId) {
      throw new HttpError(400, 'O conteúdo selecionado não pertence à mesma cena ou campanha.');
    }
  } else if (targetType === 'item') {
    const [item] = await exec.select().from(items).where(eq(items.id, targetId)).limit(1);
    if (!item || item.sceneId !== sceneId) {
      throw new HttpError(400, 'O conteúdo selecionado não pertence à mesma cena ou campanha.');
    }
  } else {
    throw new HttpError(400, 'O tipo de conteúdo do marcador é inválido.');
  }
  return { sceneId, targetId, scene };
}

function isUserAssignedToAgent(agent: typeof agents.$inferSelect, user: DbUser): boolean {
  if (agent.playerUserId !== null && agent.playerUserId === user.id) {
    return true;
  }
  const assigned = agent.playerEmail?.trim().toLowerCase() || '';
  if (!assigned) return false;
  const identifiers = [user.username, user.email]
    .map((v) => String(v || '').trim().toLowerCase())
    .filter(Boolean);
  return identifiers.includes(assigned);
}

export async function fetchAllDataForUser(user: DbUser, viewAs?: PortalRole) {
  try {
    const ownedCampaigns = await db
      .select()
      .from(campaigns)
      .where(eq(campaigns.ownerUserId, user.id))
      .orderBy(asc(campaigns.id));

    const memberLinks = await db
      .select()
      .from(campaignMembers)
      .where(eq(campaignMembers.userId, user.id));

    const ownedIds = new Set(ownedCampaigns.map((c) => c.id));
    const joinedIds = memberLinks
      .map((m) => m.campaignId)
      .filter((id) => !ownedIds.has(id));

    const joinedCampaigns =
      joinedIds.length > 0
        ? await db.select().from(campaigns).where(inArray(campaigns.id, joinedIds)).orderBy(asc(campaigns.id))
        : [];

    const allAccessibleCampaigns = [...ownedCampaigns, ...joinedCampaigns];
    const [personalAgentRows, libraryRows] = await Promise.all([
      db
        .select()
        .from(agents)
        .where(eq(agents.playerUserId, user.id))
        .orderBy(asc(agents.id)),
      db
        .select()
        .from(libraryEntries)
        .where(eq(libraryEntries.userId, user.id))
        .orderBy(asc(libraryEntries.id)),
    ]);

    const serializedLibraryEntries = libraryRows.map((entry) => ({
      id: entry.id,
      system: normalizeLibrarySystem(entry.system),
      kind: normalizeLibraryKind(entry.kind),
      name: entry.name,
      category: entry.category,
      meta_json: entry.metaJson || '{}',
      summary: entry.summary,
      is_custom: true,
    }));

    if (allAccessibleCampaigns.length === 0) {
      return {
        campaigns: [],
        scenes: [],
        scene_links: [],
        scene_branches: [],
        scene_media: [],
        media_folders: [],
        campaign_sounds: [],
        scene_steps: [],
        pois: [],
        tests: [],
        npcs: [],
        npc_step_appearances: [],
        items: [],
        item_tests: [],
        agents: personalAgentRows.map((a) => ({
          id: a.id,
          campaign_id: a.campaignId,
          player_user_id: a.playerUserId,
          player_email: a.playerEmail,
          is_mine: true,
          name: a.name,
          accent_color: a.accentColor,
          soft_color: a.softColor,
          portrait_data: a.portraitData,
          data_json: a.dataJson,
        })),
        board_tokens: [],
        board_markers: [],
        board_props: [],
        campaign_note_items: [],
        campaign_combats: [],
        library_entries: serializedLibraryEntries,
      };
    }

    const campaignIds = allAccessibleCampaigns.map((c) => c.id);
    const forcePlayerMask = viewAs === 'player';

    // Determine effective GM vs Player visibility per campaign
    const ownerCampaignIdSet = new Set(
      forcePlayerMask ? [] : ownedCampaigns.map((c) => c.id),
    );

    const [
      sceneRows,
      linkRows,
      branchRows,
      soundRows,
      agentRows,
      noteItemRows,
      combatRows,
    ] = await Promise.all([
      db.select().from(scenes).where(inArray(scenes.campaignId, campaignIds)).orderBy(asc(scenes.position), asc(scenes.id)),
      db.select().from(sceneLinks).where(inArray(sceneLinks.campaignId, campaignIds)).orderBy(asc(sceneLinks.id)),
      db.select().from(sceneBranches).where(inArray(sceneBranches.campaignId, campaignIds)).orderBy(asc(sceneBranches.id)),
      db.select({ id: campaignSounds.id, campaignId: campaignSounds.campaignId, title: campaignSounds.title }).from(campaignSounds).where(inArray(campaignSounds.campaignId, campaignIds)).orderBy(asc(campaignSounds.id)),
      db.select().from(agents).where(inArray(agents.campaignId, campaignIds)).orderBy(asc(agents.id)),
      db.select().from(campaignNoteItems).where(inArray(campaignNoteItems.campaignId, campaignIds)).orderBy(asc(campaignNoteItems.sortOrder), asc(campaignNoteItems.id)),
      db.select().from(campaignCombats).where(inArray(campaignCombats.campaignId, campaignIds)).orderBy(asc(campaignCombats.id)),
    ]);

    const sceneIds = sceneRows.map((s) => s.id);
    const sceneToCampaign = new Map(sceneRows.map((s) => [s.id, s.campaignId]));

    let mediaRows: Array<{ id: number; sceneId: number; title: string; kind: string; layer: string; folder: string }> = [];
    let folderRows: Array<typeof mediaFolders.$inferSelect> = [];
    let stepRows: Array<typeof sceneSteps.$inferSelect> = [];
    let poiRows: Array<typeof pois.$inferSelect> = [];
    let testRows: Array<typeof tests.$inferSelect> = [];
    let npcRows: Array<{
      id: number;
      campaignId: number | null;
      sceneId: number | null;
      appearanceMode: string;
      name: string;
      role: string;
      element: string;
      location: string;
      description: string;
      hpCurrent: number;
      hpMax: number;
      pdCurrent: number;
      pdMax: number;
      rd: number;
      attrFisico: number;
      attrMente: number;
      attrEmocao: number;
      skillsJson: string;
      stats: string;
      actions: string;
      imagePosition: string;
      sheetJson: string;
      imgLen: number;
    }> = [];
    let itemRows: Array<typeof items.$inferSelect> = [];
    let tokenRows: Array<{
      id: number;
      sceneId: number;
      entityType: string;
      entityId: number;
      x: number;
      y: number;
      hasCustomImage: number;
      locked: number;
      isHidden: number;
      imagePosition: string;
      lightJson: string;
    }> = [];
    let markerRows: Array<typeof boardMarkers.$inferSelect> = [];
    let propRows: Array<{
      id: number;
      sceneId: number;
      mediaId: number | null;
      label: string;
      layer: string;
      x: number;
      y: number;
      hasImage: number;
      scale: number;
      facingMode: string;
      locked: number;
      isHidden: number;
      lightJson: string;
    }> = [];

    const npcSelectShape = {
      id: npcs.id,
      campaignId: npcs.campaignId,
      sceneId: npcs.sceneId,
      appearanceMode: npcs.appearanceMode,
      name: npcs.name,
      role: npcs.role,
      element: npcs.element,
      location: npcs.location,
      description: npcs.description,
      hpCurrent: npcs.hpCurrent,
      hpMax: npcs.hpMax,
      pdCurrent: npcs.pdCurrent,
      pdMax: npcs.pdMax,
      rd: npcs.rd,
      attrFisico: npcs.attrFisico,
      attrMente: npcs.attrMente,
      attrEmocao: npcs.attrEmocao,
      skillsJson: npcs.skillsJson,
      stats: npcs.stats,
      actions: npcs.actions,
      imagePosition: npcs.imagePosition,
      sheetJson: npcs.sheetJson,
      imgLen: sql<number>`COALESCE(octet_length(${npcs.imageData}), 0)`,
    };

    const npcCondition =
      sceneIds.length > 0
        ? or(inArray(npcs.campaignId, campaignIds), inArray(npcs.sceneId, sceneIds))
        : inArray(npcs.campaignId, campaignIds);

    if (sceneIds.length > 0) {
      [mediaRows, folderRows, stepRows, poiRows, testRows, npcRows, itemRows, tokenRows, markerRows, propRows] =
        await Promise.all([
          db
            .select({
              id: sceneMedia.id,
              sceneId: sceneMedia.sceneId,
              title: sceneMedia.title,
              kind: sceneMedia.kind,
              layer: sceneMedia.layer,
              folder: sceneMedia.folder,
            })
            .from(sceneMedia)
            .where(inArray(sceneMedia.sceneId, sceneIds))
            .orderBy(asc(sceneMedia.id)),
          db.select().from(mediaFolders).where(inArray(mediaFolders.sceneId, sceneIds)).orderBy(asc(mediaFolders.name), asc(mediaFolders.id)),
          db.select().from(sceneSteps).where(inArray(sceneSteps.sceneId, sceneIds)).orderBy(asc(sceneSteps.position), asc(sceneSteps.id)),
          db.select().from(pois).where(inArray(pois.sceneId, sceneIds)).orderBy(asc(pois.id)),
          db.select().from(tests).where(inArray(tests.sceneId, sceneIds)).orderBy(asc(tests.id)),
          db.select(npcSelectShape).from(npcs).where(npcCondition).orderBy(asc(npcs.id)),
          db.select().from(items).where(inArray(items.sceneId, sceneIds)).orderBy(asc(items.id)),
          db
            .select({
              id: boardTokens.id,
              sceneId: boardTokens.sceneId,
              entityType: boardTokens.entityType,
              entityId: boardTokens.entityId,
              x: boardTokens.x,
              y: boardTokens.y,
              hasCustomImage: sql<number>`CASE WHEN ${boardTokens.imageData} <> '' THEN 1 ELSE 0 END`,
              locked: boardTokens.locked,
              isHidden: boardTokens.isHidden,
              imagePosition: boardTokens.imagePosition,
              lightJson: boardTokens.lightJson,
            })
            .from(boardTokens)
            .where(inArray(boardTokens.sceneId, sceneIds))
            .orderBy(asc(boardTokens.id)),
          db.select().from(boardMarkers).where(inArray(boardMarkers.sceneId, sceneIds)).orderBy(asc(boardMarkers.id)),
          db
            .select({
              id: boardProps.id,
              sceneId: boardProps.sceneId,
              mediaId: boardProps.mediaId,
              label: boardProps.label,
              layer: boardProps.layer,
              x: boardProps.x,
              y: boardProps.y,
              hasImage: sql<number>`CASE WHEN ${boardProps.imageData} <> '' OR ${boardProps.mediaId} IS NOT NULL THEN 1 ELSE 0 END`,
              scale: boardProps.scale,
              facingMode: boardProps.facingMode,
              locked: boardProps.locked,
              isHidden: boardProps.isHidden,
              lightJson: boardProps.lightJson,
            })
            .from(boardProps)
            .where(inArray(boardProps.sceneId, sceneIds))
            .orderBy(asc(boardProps.id)),
        ]);
    } else {
      npcRows = await db.select(npcSelectShape).from(npcs).where(npcCondition).orderBy(asc(npcs.id));
    }

    const npcIds = npcRows.map((n) => n.id);
    const itemIds = itemRows.map((i) => i.id);

    const [npcAppRows, itemTestRows] = await Promise.all([
      npcIds.length > 0
        ? db.select().from(npcStepAppearances).where(inArray(npcStepAppearances.npcId, npcIds)).orderBy(asc(npcStepAppearances.npcId), asc(npcStepAppearances.stepId))
        : Promise.resolve([]),
      itemIds.length > 0
        ? db.select().from(itemTests).where(inArray(itemTests.itemId, itemIds)).orderBy(asc(itemTests.itemId), asc(itemTests.testId))
        : Promise.resolve([]),
    ]);

    const visiblePois = poiRows.filter((p) => {
      const campId = sceneToCampaign.get(p.sceneId)!;
      const isGm = ownerCampaignIdSet.has(campId);
      if (!isGm && p.isHidden === 1) return false;
      return isGm || p.discovered === 1;
    });
    const visiblePoiIdSet = new Set(visiblePois.map((p) => p.id));

    const visibleTests = testRows.filter((t) => {
      const campId = sceneToCampaign.get(t.sceneId)!;
      if (ownerCampaignIdSet.has(campId)) return true;
      return t.poiId !== null && visiblePoiIdSet.has(t.poiId);
    });
    const visibleTestIdSet = new Set(visibleTests.map((t) => t.id));

    const visibleItems = itemRows.filter((i) => {
      const campId = sceneToCampaign.get(i.sceneId)!;
      return ownerCampaignIdSet.has(campId) || i.collected === 1;
    });
    const visibleItemIdSet = new Set(visibleItems.map((i) => i.id));

    const visibleMarkers = markerRows.filter((m) => {
      const campId = sceneToCampaign.get(m.sceneId)!;
      const isGm = ownerCampaignIdSet.has(campId);
      if (!isGm && m.isHidden === 1) return false;
      if (isGm) return true;
      if (m.targetType === 'poi') return false;
      if (m.targetType === 'item') return visibleItemIdSet.has(m.targetId);
      return true;
    });

    const visibleTokens = tokenRows.filter((t) => {
      const campId = sceneToCampaign.get(t.sceneId)!;
      const isGm = ownerCampaignIdSet.has(campId);
      if (!isGm && t.isHidden === 1) return false;
      return true;
    });

    const visibleProps = propRows.filter((p) => {
      const campId = sceneToCampaign.get(p.sceneId)!;
      const isGm = ownerCampaignIdSet.has(campId);
      if (!isGm && p.isHidden === 1) return false;
      return true;
    });

    return {
      campaigns: allAccessibleCampaigns.map((c) => {
        const isGm = ownerCampaignIdSet.has(c.id);
        return {
          id: c.id,
          name: c.name,
          invite_code: isGm ? c.inviteCode : '',
          owner_user_id: c.ownerUserId,
          is_owner: ownedIds.has(c.id),
          member_role: isGm ? 'mestre' : 'player',
          system: c.system === 'dnd_2024' ? 'dnd_2024' : 'ordem_v2',
          season_mechanics: c.seasonMechanics,
          general_notes: isGm ? c.generalNotes : '',
          created_at: c.createdAt.toISOString(),
        };
      }),
      scenes: sceneRows.map((s) => {
        const isGm = ownerCampaignIdSet.has(s.campaignId);
        return {
          id: s.id,
          campaign_id: s.campaignId,
          position: s.position,
          title: s.title,
          narration: s.narration,
          gm_notes: isGm ? s.gmNotes : '',
          flow_x: s.flowX,
          flow_y: s.flowY,
          grid_enabled: s.gridEnabled,
          grid_size: s.gridSize,
          grid_meters: Number.isFinite(Number(s.gridMeters)) && Number(s.gridMeters) > 0 ? Number(s.gridMeters) : 1,
          snap_to_grid: s.snapToGrid,
          drawings_json: s.drawingsJson || '[]',
          fog_json: s.fogJson || '{"enabled":false,"baseMode":"clear","ops":[]}',
          has_map: s.mapImageData ? 1 : 0,
        };
      }),
      scene_links: linkRows.map((l) => ({
        id: l.id,
        campaign_id: l.campaignId,
        from_scene_id: l.fromSceneId,
        to_scene_id: l.toSceneId,
        label: l.label,
      })),
      scene_branches: branchRows.map((b) => ({
        id: b.id,
        campaign_id: b.campaignId,
        from_scene_id: b.fromSceneId,
        title: b.title || 'Bifurcação',
        flow_x: b.flowX,
        flow_y: b.flowY,
        targets_json: b.targetsJson || '[]',
      })),
      scene_media: mediaRows.map((m) => ({
        id: m.id,
        scene_id: m.sceneId,
        title: m.title,
        kind: m.kind,
        layer: normalizeBoardLayer(m.layer, 'prop'),
        folder: m.folder || '',
      })),
      media_folders: folderRows.map((f) => ({
        id: f.id,
        scene_id: f.sceneId,
        layer: normalizeBoardLayer(f.layer, 'prop'),
        name: f.name,
      })),
      campaign_sounds: soundRows.map((s) => ({
        id: s.id,
        campaign_id: s.campaignId,
        title: s.title,
      })),
      scene_steps: stepRows.map((st) => {
        const campId = sceneToCampaign.get(st.sceneId)!;
        const isGm = ownerCampaignIdSet.has(campId);
        return {
          id: st.id,
          scene_id: st.sceneId,
          position: st.position,
          title: st.title,
          narration: st.narration,
          gm_notes: isGm ? st.gmNotes : '',
          completed: st.completed,
        };
      }),
      pois: visiblePois.map((p) => {
        const campId = sceneToCampaign.get(p.sceneId)!;
        const isGm = ownerCampaignIdSet.has(campId);
        return {
          id: p.id,
          scene_id: p.sceneId,
          step_id: p.stepId,
          poi_type: p.poiType,
          title: p.title,
          skill: p.skill,
          dt: p.dt,
          info: p.info,
          discovered: p.discovered,
          is_hidden: isGm ? p.isHidden : 0,
        };
      }),
      tests: visibleTests.map((t) => {
        const campId = sceneToCampaign.get(t.sceneId)!;
        const isGm = ownerCampaignIdSet.has(campId);
        return {
          id: t.id,
          scene_id: t.sceneId,
          step_id: t.stepId,
          poi_id: t.poiId,
          situation: t.situation,
          action_description: t.actionDescription,
          mechanic_key: t.mechanicKey,
          mechanic_name: t.mechanicName,
          attribute: t.attribute,
          skill: t.skill,
          dt: isGm ? t.dt : 0,
          mechanic_rules: isGm ? t.mechanicRules : '',
          success_outcome: isGm ? t.successOutcome : '',
          failure_outcome: isGm ? t.failureOutcome : '',
        };
      }),
      npcs: npcRows.map((n) => {
        const campId = n.campaignId ?? (n.sceneId !== null ? sceneToCampaign.get(n.sceneId)! : 0);
        const isGm = ownerCampaignIdSet.has(campId);
        const imgLen = Number(n.imgLen || 0);
        return {
          id: n.id,
          campaign_id: campId || null,
          scene_id: n.sceneId,
          appearance_mode: n.appearanceMode,
          name: n.name,
          role: n.role,
          element: n.element,
          location: n.location,
          description: n.description,
          hp_current: isGm ? n.hpCurrent : 0,
          hp_max: isGm ? n.hpMax : 0,
          pd_current: isGm ? n.pdCurrent : 0,
          pd_max: isGm ? n.pdMax : 0,
          rd: isGm ? n.rd : 0,
          attr_fisico: isGm ? n.attrFisico : 4,
          attr_mente: isGm ? n.attrMente : 4,
          attr_emocao: isGm ? n.attrEmocao : 4,
          skills_json: isGm ? n.skillsJson : '{}',
          stats: isGm ? n.stats : '',
          actions: isGm ? n.actions : '',
          has_image: imgLen > 0 ? 1 : 0,
          image_url: imgLen > 0 ? `/api/npcs/${n.id}/image?v=${imgLen}` : '',
          image_position: n.imagePosition || 'center',
          sheet_json: isGm ? n.sheetJson : '{}',
        };
      }),
      npc_step_appearances: npcAppRows.map((a) => ({
        npc_id: a.npcId,
        step_id: a.stepId,
      })),
      items: visibleItems.map((i) => ({
        id: i.id,
        scene_id: i.sceneId,
        poi_id: i.poiId,
        name: i.name,
        category: i.category,
        description: i.description,
        collected: i.collected,
      })),
      item_tests: itemTestRows
        .filter((l) => visibleItemIdSet.has(l.itemId) && visibleTestIdSet.has(l.testId))
        .map((l) => ({
          item_id: l.itemId,
          test_id: l.testId,
        })),
      agents: Array.from(
        new Map(
          [...agentRows, ...personalAgentRows].map((a) => [a.id, a]),
        ).values(),
      ).map((a) => ({
        id: a.id,
        campaign_id: a.campaignId,
        player_user_id: a.playerUserId,
        player_email:
          (a.campaignId !== null && ownerCampaignIdSet.has(a.campaignId)) || isUserAssignedToAgent(a, user)
            ? a.playerEmail
            : '',
        is_mine: isUserAssignedToAgent(a, user),
        name: a.name,
        accent_color: a.accentColor,
        soft_color: a.softColor,
        portrait_data: a.portraitData,
        data_json: a.dataJson,
      })),
      board_tokens: visibleTokens.map((t) => {
        const campId = sceneToCampaign.get(t.sceneId)!;
        const isGm = ownerCampaignIdSet.has(campId);
        return {
          id: t.id,
          scene_id: t.sceneId,
          entity_type: t.entityType,
          entity_id: t.entityId,
          x: t.x,
          y: t.y,
          has_custom_image: Number(t.hasCustomImage) || 0,
          locked: t.locked,
          is_hidden: isGm ? t.isHidden : 0,
          image_position: t.imagePosition || 'center',
          light_json: t.lightJson || '{}',
        };
      }),
      board_markers: visibleMarkers.map((m) => {
        const campId = sceneToCampaign.get(m.sceneId)!;
        const isGm = ownerCampaignIdSet.has(campId);
        return {
          id: m.id,
          scene_id: m.sceneId,
          target_type: m.targetType,
          target_id: m.targetId,
          x: m.x,
          y: m.y,
          label: m.label,
          locked: m.locked,
          is_hidden: isGm ? m.isHidden : 0,
        };
      }),
      board_props: visibleProps.map((p) => {
        const campId = sceneToCampaign.get(p.sceneId)!;
        const isGm = ownerCampaignIdSet.has(campId);
        return {
          id: p.id,
          scene_id: p.sceneId,
          media_id: p.mediaId,
          label: isGm ? p.label : '',
          layer: normalizeBoardLayer(p.layer, 'prop'),
          x: p.x,
          y: p.y,
          has_image: Number(p.hasImage) || 0,
          scale: Number(p.scale) || 1,
          facing_mode: p.facingMode || 'auto',
          locked: p.locked,
          is_hidden: isGm ? p.isHidden : 0,
          light_json: p.lightJson || '{}',
        };
      }),
      campaign_note_items: noteItemRows
        .filter((n) => ownerCampaignIdSet.has(n.campaignId))
        .map((n) => ({
          id: n.id,
          campaign_id: n.campaignId,
          category: n.category,
          title: n.title,
          body: n.body,
          status: n.status,
          meta_label: n.metaLabel,
          sort_order: n.sortOrder,
          created_at: n.createdAt.toISOString(),
          updated_at: n.updatedAt.toISOString(),
        })),
      campaign_combats: combatRows
        .filter((c) => ownerCampaignIdSet.has(c.campaignId))
        .map((c) => ({
          id: c.id,
          campaign_id: c.campaignId,
          name: c.name,
          status: c.status,
          round: c.round,
          active_uid: c.activeUid,
          started: c.started,
          participants_json: c.participantsJson,
          notes: c.notes,
          created_at: c.createdAt.toISOString(),
          updated_at: c.updatedAt.toISOString(),
        })),
      library_entries: serializedLibraryEntries,
    };
  } catch (error) {
    wrapDbError('fetchAllDataForUser', error);
  }
}

export async function previewCampaignByInviteCode(rawCode: unknown, user: DbUser) {
  try {
    const normalizedCode = extractInviteCode(rawCode);
    if (!normalizedCode) {
      throw new HttpError(400, 'Informe o código ou link de convite da campanha.');
    }
    const [campaign] = await db
      .select({
        id: campaigns.id,
        name: campaigns.name,
        system: campaigns.system,
        ownerUserId: campaigns.ownerUserId,
      })
      .from(campaigns)
      .where(eq(campaigns.inviteCode, normalizedCode))
      .limit(1);

    if (!campaign) {
      throw new HttpError(404, 'Código de convite inválido ou campanha não encontrada.');
    }

    const isOwner = campaign.ownerUserId === user.id;
    let alreadyMember = isOwner;
    if (!isOwner) {
      const [member] = await db
        .select({ id: campaignMembers.id })
        .from(campaignMembers)
        .where(and(eq(campaignMembers.campaignId, campaign.id), eq(campaignMembers.userId, user.id)))
        .limit(1);
      alreadyMember = Boolean(member);
    }

    return {
      status: 200,
      data: {
        campaign_id: campaign.id,
        campaign_name: campaign.name,
        system: normalizeCampaignSystem(campaign.system),
        is_owner: isOwner,
        already_member: alreadyMember,
        invite_code: normalizedCode,
      },
    };
  } catch (error) {
    wrapDbError('previewCampaignByInviteCode', error);
  }
}

export async function linkAgentToCampaign(rawAgentId: string, rawCampaignId: unknown, user: DbUser) {
  try {
    const agentId = normalizeId(rawAgentId, 'Personagem');
    const campaignId = normalizeId(rawCampaignId, 'Campanha');
    const [agent] = await db.select().from(agents).where(eq(agents.id, agentId)).limit(1);
    if (!agent) {
      throw new HttpError(404, 'Personagem não encontrado.');
    }
    if (!isUserAssignedToAgent(agent, user)) {
      throw new HttpError(403, 'Você só pode vincular os seus próprios personagens.');
    }
    if (agent.campaignId !== null && agent.campaignId !== campaignId) {
      throw new HttpError(400, 'Este personagem já está vinculado a outra campanha. Desvincule-o primeiro.');
    }
    const [campaign] = await db
      .select({ id: campaigns.id, system: campaigns.system })
      .from(campaigns)
      .where(eq(campaigns.id, campaignId))
      .limit(1);
    if (!campaign) {
      throw new HttpError(404, 'Campanha não encontrada.');
    }
    await getCampaignAccess(campaignId, user);
    const campSys = normalizeCampaignSystem(campaign.system);
    const agentSys = getAgentDataSystem(agent.dataJson, campSys);
    if (agentSys !== campSys) {
      const label = campSys === 'dnd_2024' ? 'D&D 2024' : 'Ordem Paranormal II';
      throw new HttpError(400, `Este personagem é de outro sistema. A campanha exige ficha de ${label}.`);
    }

    await db
      .update(agents)
      .set({
        campaignId,
        playerUserId: user.id,
        playerEmail: agent.playerEmail || String(user.username || user.email || '').trim().toLowerCase(),
      })
      .where(eq(agents.id, agentId));

    return {
      status: 200,
      data: { ok: true, agent_id: agentId, campaign_id: campaignId },
    };
  } catch (error) {
    wrapDbError('linkAgentToCampaign', error);
  }
}

export async function unlinkAgentFromCampaign(rawAgentId: string, user: DbUser) {
  try {
    const agentId = normalizeId(rawAgentId, 'Personagem');
    const [agent] = await db.select().from(agents).where(eq(agents.id, agentId)).limit(1);
    if (!agent) {
      throw new HttpError(404, 'Personagem não encontrado.');
    }
    if (agent.campaignId === null) {
      if (!isUserAssignedToAgent(agent, user)) {
        throw new HttpError(403, 'Você não tem permissão para alterar este personagem.');
      }
      return { status: 200, data: { ok: true, agent_id: agentId, campaign_id: null } };
    }
    const { isOwner } = await getCampaignAccess(agent.campaignId, user);
    const isMine = isUserAssignedToAgent(agent, user);
    if (!isOwner && !isMine) {
      throw new HttpError(403, 'Você só pode desvincular o seu próprio personagem.');
    }
    const oldCampaignId = agent.campaignId;
    await db.transaction(async (tx) => {
      const campScenes = await tx
        .select({ id: scenes.id })
        .from(scenes)
        .where(eq(scenes.campaignId, oldCampaignId));
      const sceneIds = campScenes.map((s) => s.id);
      if (sceneIds.length > 0) {
        await tx
          .delete(boardTokens)
          .where(
            and(
              inArray(boardTokens.sceneId, sceneIds),
              eq(boardTokens.entityType, 'agent'),
              eq(boardTokens.entityId, agentId),
            ),
          );
      }
      await tx
        .update(agents)
        .set({ campaignId: null })
        .where(eq(agents.id, agentId));
    });

    return {
      status: 200,
      data: { ok: true, agent_id: agentId, campaign_id: null },
    };
  } catch (error) {
    wrapDbError('unlinkAgentFromCampaign', error);
  }
}

export async function createCampaignBoardRoll(
  rawCampaignId: string,
  body: unknown,
  user: DbUser,
) {
  try {
    const campaignId = normalizeId(rawCampaignId, 'Campanha');
    const access = await getCampaignAccess(campaignId, user);
    const inputObj = isPlainObject(body) ? body : {};
    const sceneId = inputObj.scene_id !== undefined && inputObj.scene_id !== null && inputObj.scene_id !== ''
      ? normalizeOptionalId(inputObj.scene_id, 'Cena')
      : null;
    if (sceneId !== null) {
      const [scene] = await db
        .select({ id: scenes.id })
        .from(scenes)
        .where(and(eq(scenes.id, sceneId), eq(scenes.campaignId, campaignId)))
        .limit(1);
      if (!scene) {
        throw new HttpError(400, 'A cena informada não pertence a esta campanha.');
      }
    }
    const normalized = normalizeBoardRollPayload(inputObj, normalizeDiceColor(user.diceColor));
    const rollerRole: PortalRole = access.isOwner ? 'mestre' : 'player';
    const rollerName = (user.displayName || user.username || 'Jogador').slice(0, 60);
    const payload = {
      ...normalized,
      sceneId,
      userId: user.id,
      rollerName,
      rollerRole,
    };

    const [created] = await db
      .insert(boardRolls)
      .values({
        campaignId,
        sceneId,
        userId: user.id,
        rollerName,
        rollerRole,
        diceColor: normalized.color,
        payloadJson: JSON.stringify(payload),
      })
      .returning({ id: boardRolls.id });

    // Mantém apenas as últimas 30 rolagens por campanha
    const older = await db
      .select({ id: boardRolls.id })
      .from(boardRolls)
      .where(eq(boardRolls.campaignId, campaignId))
      .orderBy(desc(boardRolls.id))
      .offset(30)
      .limit(1);
    if (older[0]) {
      await db
        .delete(boardRolls)
        .where(and(eq(boardRolls.campaignId, campaignId), lt(boardRolls.id, older[0].id + 1)));
    }

    return {
      status: 201,
      data: { id: created.id, roll: { ...payload, dbId: created.id } },
    };
  } catch (error) {
    wrapDbError('createCampaignBoardRoll', error);
  }
}

export async function fetchCampaignBoardRolls(
  rawCampaignId: string,
  rawSince: unknown,
  user: DbUser,
) {
  try {
    const campaignId = normalizeId(rawCampaignId, 'Campanha');
    await getCampaignAccess(campaignId, user);
    const hasSince = rawSince !== undefined && rawSince !== null && rawSince !== '';
    if (!hasSince) {
      const [latest] = await db
        .select({ id: boardRolls.id })
        .from(boardRolls)
        .where(eq(boardRolls.campaignId, campaignId))
        .orderBy(desc(boardRolls.id))
        .limit(1);
      return { status: 200, data: { latestId: latest?.id ?? 0, rolls: [] } };
    }
    const sinceId = Math.max(0, normalizeInt(rawSince, 0));
    const rows = await db
      .select()
      .from(boardRolls)
      .where(and(eq(boardRolls.campaignId, campaignId), gt(boardRolls.id, sinceId)))
      .orderBy(asc(boardRolls.id))
      .limit(5);
    const rolls = rows.map((row) => {
      try {
        const parsed = JSON.parse(row.payloadJson) as Record<string, unknown>;
        return {
          ...parsed,
          dbId: row.id,
          color: row.diceColor,
          rollerName: row.rollerName,
          rollerRole: row.rollerRole,
          userId: row.userId,
          sceneId: row.sceneId,
        };
      } catch {
        return null;
      }
    }).filter((entry): entry is NonNullable<typeof entry> => entry !== null);
    const latestId = rows.length ? rows[rows.length - 1].id : sinceId;
    return { status: 200, data: { latestId, rolls } };
  } catch (error) {
    wrapDbError('fetchCampaignBoardRolls', error);
  }
}

interface EphemeralBoardPing {
  id: number;
  campaignId: number;
  sceneId: number | null;
  x: number;
  y: number;
  color: string;
  senderName: string;
  userId: number;
  createdAt: number;
}

const EPHEMERAL_PING_TTL_MS = 8000;
const EPHEMERAL_PING_LIMIT = 20;
let nextEphemeralPingId = 1;
const ephemeralPingsByCampaign = new Map<number, EphemeralBoardPing[]>();

function pruneCampaignPings(campaignId: number): EphemeralBoardPing[] {
  const cutoff = Date.now() - EPHEMERAL_PING_TTL_MS;
  const active = (ephemeralPingsByCampaign.get(campaignId) || []).filter((p) => p.createdAt >= cutoff);
  if (active.length) {
    ephemeralPingsByCampaign.set(campaignId, active.slice(-EPHEMERAL_PING_LIMIT));
  } else {
    ephemeralPingsByCampaign.delete(campaignId);
  }
  return active;
}

export async function createCampaignBoardPing(
  rawCampaignId: string,
  body: unknown,
  user: DbUser,
) {
  try {
    const campaignId = normalizeId(rawCampaignId, 'Campanha');
    await getCampaignAccess(campaignId, user);
    const parsed = normalizeBoardPingPayload(body, user.diceColor || '#38bdf8');
    if (parsed.sceneId !== null) {
      const [sc] = await db.select().from(scenes).where(eq(scenes.id, parsed.sceneId)).limit(1);
      if (!sc || sc.campaignId !== campaignId) {
        throw new HttpError(400, 'A cena selecionada não pertence a esta campanha.');
      }
    }
    const ping: EphemeralBoardPing = {
      id: nextEphemeralPingId++,
      campaignId,
      sceneId: parsed.sceneId,
      x: parsed.x,
      y: parsed.y,
      color: parsed.color,
      senderName: (user.displayName || user.username || 'Jogador').slice(0, 60),
      userId: user.id,
      createdAt: Date.now(),
    };
    const list = pruneCampaignPings(campaignId);
    list.push(ping);
    ephemeralPingsByCampaign.set(campaignId, list.slice(-EPHEMERAL_PING_LIMIT));
    return { status: 201, data: ping };
  } catch (error) {
    wrapDbError('createCampaignBoardPing', error);
  }
}

export async function fetchCampaignBoardPings(
  rawCampaignId: string,
  rawSince: unknown,
  user: DbUser,
) {
  try {
    const campaignId = normalizeId(rawCampaignId, 'Campanha');
    await getCampaignAccess(campaignId, user);
    const active = pruneCampaignPings(campaignId);
    const hasSince = rawSince !== undefined && rawSince !== null && rawSince !== '';
    const latestId = active.length ? active[active.length - 1].id : (hasSince ? Math.max(0, normalizeInt(rawSince, 0)) : 0);
    if (!hasSince) {
      return { status: 200, data: { latestId, pings: [] } };
    }
    const sinceId = Math.max(0, normalizeInt(rawSince, 0));
    const pings = active.filter((p) => p.id > sinceId);
    return { status: 200, data: { latestId, pings } };
  } catch (error) {
    wrapDbError('fetchCampaignBoardPings', error);
  }
}

const ephemeralLiveStateByCampaign = new Map<number, CampaignLiveState>();

function getOrCreateCampaignLiveState(campaignId: number, fallbackSceneId: number | null = null): CampaignLiveState {
  const existing = ephemeralLiveStateByCampaign.get(campaignId);
  if (existing) return existing;
  const fresh = createDefaultCampaignLiveState(campaignId, fallbackSceneId);
  ephemeralLiveStateByCampaign.set(campaignId, fresh);
  return fresh;
}

export async function fetchCampaignLiveState(
  rawCampaignId: string,
  user: DbUser,
) {
  try {
    const campaignId = normalizeId(rawCampaignId, 'Campanha');
    await getCampaignAccess(campaignId, user);
    return { status: 200, data: getOrCreateCampaignLiveState(campaignId) };
  } catch (error) {
    wrapDbError('fetchCampaignLiveState', error);
  }
}

export async function updateCampaignLiveState(
  rawCampaignId: string,
  body: unknown,
  user: DbUser,
) {
  try {
    const campaignId = normalizeId(rawCampaignId, 'Campanha');
    await requireCampaignOwner(campaignId, user);
    const current = getOrCreateCampaignLiveState(campaignId);
    const next = normalizeCampaignLiveStatePatch(current, body);
    if (next.sceneId !== null) {
      const [sc] = await db.select({ id: scenes.id, campaignId: scenes.campaignId }).from(scenes).where(eq(scenes.id, next.sceneId)).limit(1);
      if (!sc || sc.campaignId !== campaignId) {
        throw new HttpError(400, 'A cena selecionada não pertence a esta campanha.');
      }
    }
    if (next.presentation !== null) {
      const [media] = await db
        .select({ id: sceneMedia.id, sceneId: sceneMedia.sceneId })
        .from(sceneMedia)
        .where(eq(sceneMedia.id, next.presentation.mediaId))
        .limit(1);
      if (!media) {
        throw new HttpError(404, 'Mídia não encontrada.');
      }
      const [sc] = await db
        .select({ campaignId: scenes.campaignId })
        .from(scenes)
        .where(eq(scenes.id, media.sceneId))
        .limit(1);
      if (!sc || sc.campaignId !== campaignId) {
        throw new HttpError(400, 'A mídia não pertence a esta campanha.');
      }
    }
    ephemeralLiveStateByCampaign.set(campaignId, next);
    return { status: 200, data: next };
  } catch (error) {
    wrapDbError('updateCampaignLiveState', error);
  }
}

export async function fetchGameScenePayload(rawSceneId: string, user: DbUser) {
  try {
    const sceneId = normalizeId(rawSceneId, 'Cena');
    const scene = await getSceneWithAccess(sceneId, user, false);
    const { isOwner, campaign } = await getCampaignAccess(scene.campaignId, user);
    const [tokenRows, propRows, markerRows, agentRows, npcRows, poiRows, itemRows, mediaRows, soundRows, campScenes] = await Promise.all([
      db
        .select({
          id: boardTokens.id,
          sceneId: boardTokens.sceneId,
          entityType: boardTokens.entityType,
          entityId: boardTokens.entityId,
          x: boardTokens.x,
          y: boardTokens.y,
          hasCustomImage: sql<number>`CASE WHEN ${boardTokens.imageData} <> '' THEN 1 ELSE 0 END`,
          locked: boardTokens.locked,
          isHidden: boardTokens.isHidden,
          imagePosition: boardTokens.imagePosition,
          lightJson: boardTokens.lightJson,
        })
        .from(boardTokens)
        .where(eq(boardTokens.sceneId, sceneId))
        .orderBy(asc(boardTokens.id)),
      db
        .select({
          id: boardProps.id,
          sceneId: boardProps.sceneId,
          mediaId: boardProps.mediaId,
          label: boardProps.label,
          layer: boardProps.layer,
          x: boardProps.x,
          y: boardProps.y,
          hasImage: sql<number>`CASE WHEN ${boardProps.imageData} <> '' THEN 1 ELSE 0 END`,
          scale: boardProps.scale,
          facingMode: boardProps.facingMode,
          locked: boardProps.locked,
          isHidden: boardProps.isHidden,
          lightJson: boardProps.lightJson,
        })
        .from(boardProps)
        .where(eq(boardProps.sceneId, sceneId))
        .orderBy(asc(boardProps.id)),
      db.select().from(boardMarkers).where(eq(boardMarkers.sceneId, sceneId)).orderBy(asc(boardMarkers.id)),
      db.select().from(agents).where(eq(agents.campaignId, campaign.id)).orderBy(asc(agents.id)),
      db.select({
        id: npcs.id,
        name: npcs.name,
        role: npcs.role,
        imagePosition: npcs.imagePosition,
        hasImage: sql<number>`CASE WHEN ${npcs.imageData} <> '' THEN 1 ELSE 0 END`,
      }).from(npcs).where(eq(npcs.campaignId, campaign.id)),
      db.select({
        id: pois.id,
        sceneId: pois.sceneId,
        title: pois.title,
        info: pois.info,
        discovered: pois.discovered,
        isHidden: pois.isHidden,
      }).from(pois).where(eq(pois.sceneId, sceneId)),
      db.select({
        id: items.id,
        sceneId: items.sceneId,
        name: items.name,
        category: items.category,
        description: items.description,
        collected: items.collected,
      }).from(items).where(eq(items.sceneId, sceneId)),
      db.select({
        id: sceneMedia.id,
        sceneId: sceneMedia.sceneId,
        title: sceneMedia.title,
        kind: sceneMedia.kind,
        layer: sceneMedia.layer,
        videoMime: sceneMedia.videoMime,
        videoSize: sceneMedia.videoSize,
      }).from(sceneMedia).where(eq(sceneMedia.sceneId, sceneId)),
      db.select({
        id: campaignSounds.id,
        title: campaignSounds.title,
        mime: campaignSounds.mime,
        size: campaignSounds.size,
      }).from(campaignSounds).where(eq(campaignSounds.campaignId, campaign.id)),
      db.select({ id: scenes.id, title: scenes.title }).from(scenes).where(eq(scenes.campaignId, campaign.id)),
    ]);

    const visibleTokens = tokenRows.filter((t) => isOwner || t.isHidden !== 1);
    const visibleProps = propRows.filter((p) => isOwner || p.isHidden !== 1);
    const visibleMarkers = markerRows.filter((m) => (isOwner || m.isHidden !== 1) && (isOwner || m.targetType !== 'poi'));

    return {
      status: 200,
      data: {
        user,
        isOwner,
        campaign: { id: campaign.id, name: campaign.name, system: campaign.system },
        scene: {
          id: scene.id,
          campaign_id: scene.campaignId,
          title: scene.title,
          grid_enabled: scene.gridEnabled,
          grid_size: scene.gridSize,
          grid_meters: Number.isFinite(Number(scene.gridMeters)) && Number(scene.gridMeters) > 0 ? Number(scene.gridMeters) : 1,
          snap_to_grid: scene.snapToGrid,
          drawings_json: scene.drawingsJson || '[]',
          fog_json: scene.fogJson || '{"enabled":false,"baseMode":"clear","ops":[]}',
          has_map: scene.mapImageData ? 1 : 0,
          map_image_url: scene.mapImageData ? `/api/scenes/${scene.id}/map?v=${Buffer.byteLength(scene.mapImageData, 'utf8')}` : '',
        },
        scenes: campScenes.map((sc) => ({ id: sc.id, title: sc.title })),
        board_tokens: visibleTokens.map((t) => ({
          id: t.id,
          scene_id: t.sceneId,
          entity_type: t.entityType,
          entity_id: t.entityId,
          x: t.x,
          y: t.y,
          has_custom_image: Number(t.hasCustomImage) || 0,
          locked: t.locked,
          is_hidden: isOwner ? t.isHidden : 0,
          image_position: t.imagePosition || 'center',
          light_json: t.lightJson || '{}',
        })),
        board_props: visibleProps.map((p) => ({
          id: p.id,
          scene_id: p.sceneId,
          media_id: p.mediaId,
          label: isOwner ? p.label : '',
          layer: normalizeBoardLayer(p.layer, 'prop'),
          x: p.x,
          y: p.y,
          has_image: Number(p.hasImage) || 0,
          scale: Number(p.scale) || 1,
          facing_mode: p.facingMode || 'auto',
          locked: p.locked,
          is_hidden: isOwner ? p.isHidden : 0,
          light_json: p.lightJson || '{}',
        })),
        board_markers: visibleMarkers.map((m) => ({
          id: m.id,
          scene_id: m.sceneId,
          target_type: m.targetType,
          target_id: m.targetId,
          x: m.x,
          y: m.y,
          label: m.label,
          locked: m.locked,
          is_hidden: isOwner ? m.isHidden : 0,
        })),
        agents: agentRows.map((a) => ({
          id: a.id,
          name: a.name,
          accent_color: a.accentColor,
          soft_color: a.softColor,
          portrait_data: a.portraitData,
          is_mine: isUserAssignedToAgent(a, user),
          data_json: (isOwner || isUserAssignedToAgent(a, user)) ? a.dataJson : '{}',
        })),
        npcs: npcRows.map((n) => ({
          id: n.id,
          name: n.name,
          role: n.role,
          image_position: n.imagePosition || 'center',
          has_image: Number(n.hasImage) || 0,
        })),
        pois: poiRows.filter((p) => isOwner || p.isHidden !== 1).map((p) => ({
          id: p.id,
          title: p.title,
          info: isOwner || p.discovered === 1 ? p.info : '',
          discovered: p.discovered,
        })),
        items: itemRows.filter((i) => isOwner || i.collected === 1).map((i) => ({
          id: i.id,
          name: i.name,
          category: i.category,
          description: i.description,
          collected: i.collected,
        })),
        scene_media: mediaRows.map((m) => ({
          id: m.id,
          title: m.title,
          kind: m.kind,
          layer: m.layer,
          video_mime: m.videoMime,
          video_size: m.videoSize,
        })),
        campaign_sounds: soundRows,
        live_state: getOrCreateCampaignLiveState(campaign.id, sceneId),
      },
    };
  } catch (error) {
    wrapDbError('fetchGameScenePayload', error);
  }
}

export async function joinCampaignByInviteCode(
  rawCode: unknown,
  user: DbUser,
  rawAgentId?: unknown,
) {
  try {
    const normalizedCode = extractInviteCode(rawCode);
    if (!normalizedCode) {
      throw new HttpError(400, 'Informe o código ou link de convite da campanha.');
    }
    const [campaign] = await db
      .select()
      .from(campaigns)
      .where(eq(campaigns.inviteCode, normalizedCode))
      .limit(1);

    if (!campaign) {
      throw new HttpError(404, 'Código de convite inválido ou campanha não encontrada.');
    }

    const selectedAgentId =
      rawAgentId !== undefined && rawAgentId !== null && rawAgentId !== ''
        ? normalizeId(rawAgentId, 'Personagem')
        : null;

    let linkedAgentId: number | null = null;
    if (selectedAgentId !== null) {
      const [agent] = await db.select().from(agents).where(eq(agents.id, selectedAgentId)).limit(1);
      if (!agent) {
        throw new HttpError(404, 'O personagem selecionado não foi encontrado.');
      }
      if (!isUserAssignedToAgent(agent, user)) {
        throw new HttpError(403, 'Você só pode vincular um personagem seu.');
      }
      if (agent.campaignId !== null && agent.campaignId !== campaign.id) {
        throw new HttpError(400, 'Este personagem já está vinculado a outra campanha. Desvincule-o primeiro.');
      }
      const campSys = normalizeCampaignSystem(campaign.system);
      const agentSys = getAgentDataSystem(agent.dataJson, campSys);
      if (agentSys !== campSys) {
        const label = campSys === 'dnd_2024' ? 'D&D 2024' : 'Ordem Paranormal II';
        throw new HttpError(400, `O personagem escolhido não é de ${label}.`);
      }
      linkedAgentId = agent.id;
    }

    if (campaign.ownerUserId !== user.id) {
      await db
        .insert(campaignMembers)
        .values({
          campaignId: campaign.id,
          userId: user.id,
          role: 'player',
        })
        .onConflictDoNothing({
          target: [campaignMembers.campaignId, campaignMembers.userId],
        });
    }

    if (linkedAgentId !== null) {
      await db
        .update(agents)
        .set({
          campaignId: campaign.id,
          playerUserId: user.id,
          playerEmail: String(user.username || user.email || '').trim().toLowerCase(),
        })
        .where(eq(agents.id, linkedAgentId));
    }

    // Link any pre-assigned agent sheets matching the user's username or email
    const identifiers = Array.from(
      new Set([user.username, user.email].map((v) => String(v || '').trim().toLowerCase()).filter(Boolean)),
    );
    if (identifiers.length > 0) {
      await db
        .update(agents)
        .set({ playerUserId: user.id })
        .where(
          and(
            eq(agents.campaignId, campaign.id),
            inArray(sql`lower(${agents.playerEmail})`, identifiers),
          ),
        );
    }

    return {
      status: 200,
      data: {
        ok: true,
        campaign_id: campaign.id,
        campaign_name: campaign.name,
        linked_agent_id: linkedAgentId,
      },
    };
  } catch (error) {
    wrapDbError('joinCampaignByInviteCode', error);
  }
}

export async function rotateCampaignInviteCode(rawCampaignId: string, user: DbUser) {
  try {
    const campaignId = normalizeId(rawCampaignId, 'Campanha');
    await requireCampaignOwner(campaignId, user);
    const nextCode = generateInviteCode();
    await db.update(campaigns).set({ inviteCode: nextCode }).where(eq(campaigns.id, campaignId));
    return { status: 200, data: { invite_code: nextCode } };
  } catch (error) {
    wrapDbError('rotateCampaignInviteCode', error);
  }
}

const BINARY_IMAGE_DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/;
const BINARY_IMAGE_CACHE = new Map<string, { mime: string; buffer: Buffer; etag: string }>();
const BINARY_IMAGE_CACHE_MAX = 48;

function decodeBinaryImage(
  cacheKey: string,
  dataUrl: string,
): { mime: string; buffer: Buffer; etag: string } {
  const cached = BINARY_IMAGE_CACHE.get(cacheKey);
  if (cached) {
    BINARY_IMAGE_CACHE.delete(cacheKey);
    BINARY_IMAGE_CACHE.set(cacheKey, cached);
    return cached;
  }
  const match = BINARY_IMAGE_DATA_URL_RE.exec(String(dataUrl || ''));
  if (!match) {
    throw new HttpError(404, 'Imagem não encontrada.');
  }
  const mime = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  const hash = crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 16);
  const entry = { mime, buffer, etag: `"${hash}"` };
  if (BINARY_IMAGE_CACHE.size >= BINARY_IMAGE_CACHE_MAX) {
    const firstKey = BINARY_IMAGE_CACHE.keys().next().value;
    if (firstKey) BINARY_IMAGE_CACHE.delete(firstKey);
  }
  BINARY_IMAGE_CACHE.set(cacheKey, entry);
  return entry;
}

export async function getBoardBinaryImage(
  kind: 'scene_map' | 'scene_media' | 'board_prop' | 'board_token' | 'npc_image',
  rawId: string,
  user: DbUser,
) {
  try {
    const id = normalizeOptionalId(rawId, 'ID de imagem');
    if (id === null) {
      throw new HttpError(400, 'ID de imagem inválido.');
    }

    if (kind === 'npc_image') {
      const [npc] = await db
        .select({
          id: npcs.id,
          campaignId: npcs.campaignId,
          sceneId: npcs.sceneId,
          imageData: npcs.imageData,
        })
        .from(npcs)
        .where(eq(npcs.id, id))
        .limit(1);
      if (!npc || !npc.imageData) {
        throw new HttpError(404, 'Imagem do NPC não encontrada.');
      }
      if (npc.campaignId !== null) {
        await getCampaignAccess(npc.campaignId, user);
      } else if (npc.sceneId !== null) {
        await assertSceneAccess(npc.sceneId, user, false);
      } else {
        throw new HttpError(404, 'Imagem do NPC não encontrada.');
      }
      return decodeBinaryImage(`npc_image:${id}:${npc.imageData.length}`, npc.imageData);
    }

    if (kind === 'scene_map') {
      await assertSceneAccess(id, user, false);
      const [row] = await db
        .select({ mapImageData: scenes.mapImageData })
        .from(scenes)
        .where(eq(scenes.id, id))
        .limit(1);
      if (!row || !row.mapImageData) {
        throw new HttpError(404, 'Mapa não encontrado.');
      }
      return decodeBinaryImage(`scene_map:${id}:${row.mapImageData.length}`, row.mapImageData);
    }

    if (kind === 'scene_media') {
      const [row] = await db
        .select({
          id: sceneMedia.id,
          sceneId: sceneMedia.sceneId,
          kind: sceneMedia.kind,
          dataUrl: sceneMedia.dataUrl,
        })
        .from(sceneMedia)
        .where(eq(sceneMedia.id, id))
        .limit(1);
      if (!row || row.kind !== 'image' || !row.dataUrl) {
        throw new HttpError(404, 'Imagem não encontrada.');
      }
      await assertSceneAccess(row.sceneId, user, false);
      return decodeBinaryImage(`scene_media:${id}:${row.dataUrl.length}`, row.dataUrl);
    }

    if (kind === 'board_prop') {
      const [prop] = await db
        .select({
          id: boardProps.id,
          sceneId: boardProps.sceneId,
          mediaId: boardProps.mediaId,
          imageData: boardProps.imageData,
          isHidden: boardProps.isHidden,
        })
        .from(boardProps)
        .where(eq(boardProps.id, id))
        .limit(1);
      if (!prop) {
        throw new HttpError(404, 'Objeto não encontrado.');
      }
      const access = await assertSceneAccess(prop.sceneId, user, false);
      if (prop.isHidden === 1 && !access.isOwner) {
        throw new HttpError(404, 'Objeto não encontrado.');
      }
      if (prop.imageData) {
        return decodeBinaryImage(`board_prop:${id}:${prop.imageData.length}`, prop.imageData);
      }
      if (prop.mediaId !== null) {
        const [media] = await db
          .select({ dataUrl: sceneMedia.dataUrl })
          .from(sceneMedia)
          .where(eq(sceneMedia.id, prop.mediaId))
          .limit(1);
        if (media && media.dataUrl) {
          return decodeBinaryImage(`scene_media:${prop.mediaId}:${media.dataUrl.length}`, media.dataUrl);
        }
      }
      throw new HttpError(404, 'Imagem do objeto não encontrada.');
    }

    const [token] = await db
      .select({
        id: boardTokens.id,
        sceneId: boardTokens.sceneId,
        imageData: boardTokens.imageData,
        isHidden: boardTokens.isHidden,
      })
      .from(boardTokens)
      .where(eq(boardTokens.id, id))
      .limit(1);
    if (!token || !token.imageData) {
      throw new HttpError(404, 'Imagem do token não encontrada.');
    }
    const access = await assertSceneAccess(token.sceneId, user, false);
    if (token.isHidden === 1 && !access.isOwner) {
      throw new HttpError(404, 'Imagem do token não encontrada.');
    }
    return decodeBinaryImage(`board_token:${id}:${token.imageData.length}`, token.imageData);
  } catch (error) {
    wrapDbError('getBoardBinaryImage', error);
  }
}

export async function fetchSceneMedia(rawMediaId: string, user: DbUser) {
  try {
    const mediaId = normalizeOptionalId(rawMediaId, 'ID de mídia');
    if (mediaId === null) {
      return { data: { error: 'ID de mídia inválido.' }, status: 400 };
    }
    const [media] = await db.select().from(sceneMedia).where(eq(sceneMedia.id, mediaId)).limit(1);
    if (!media) {
      return { data: { error: 'Mídia não encontrada.' }, status: 404 };
    }
    await assertSceneAccess(media.sceneId, user, false);
    const result: Record<string, unknown> = {
      id: media.id,
      scene_id: media.sceneId,
      title: media.title,
      kind: media.kind,
      folder: media.folder || '',
      data_url: media.dataUrl,
      video_mime: media.videoMime || '',
    };
    if (media.kind === 'image' && media.dataUrl) {
      result.file_url = `/api/scene_media/${mediaId}/file?v=${media.dataUrl.length}`;
    }
    if (media.videoMime) {
      result.video_url = `/api/scene_media/${mediaId}/video`;
    }
    return { data: result, status: 200 };
  } catch (error) {
    wrapDbError('fetchSceneMedia', error);
  }
}

export async function fetchBoardSceneAssets(rawSceneId: string, user: DbUser) {
  try {
    const sceneId = normalizeOptionalId(rawSceneId, 'ID de cena');
    if (sceneId === null) {
      return { data: { error: 'ID de cena inválido.' }, status: 400 };
    }
    const access = await assertSceneAccess(sceneId, user, false);
    const [[sceneMeta], tokens, props, images] = await Promise.all([
      db
        .select({
          mapLen: sql<number>`COALESCE(octet_length(${scenes.mapImageData}), 0)`,
        })
        .from(scenes)
        .where(eq(scenes.id, sceneId))
        .limit(1),
      db
        .select({
          id: boardTokens.id,
          isHidden: boardTokens.isHidden,
          imgLen: sql<number>`COALESCE(octet_length(${boardTokens.imageData}), 0)`,
        })
        .from(boardTokens)
        .where(eq(boardTokens.sceneId, sceneId)),
      db
        .select({
          id: boardProps.id,
          mediaId: boardProps.mediaId,
          isHidden: boardProps.isHidden,
          imgLen: sql<number>`COALESCE(octet_length(${boardProps.imageData}), 0)`,
        })
        .from(boardProps)
        .where(eq(boardProps.sceneId, sceneId)),
      db
        .select({
          id: sceneMedia.id,
          imgLen: sql<number>`COALESCE(octet_length(${sceneMedia.dataUrl}), 0)`,
        })
        .from(sceneMedia)
        .where(and(eq(sceneMedia.sceneId, sceneId), eq(sceneMedia.kind, 'image'))),
    ]);

    const mapLen = Number(sceneMeta?.mapLen || 0);
    const tokenImages: Record<string, string> = {};
    for (const token of tokens) {
      if (!access.isOwner && token.isHidden === 1) continue;
      const len = Number(token.imgLen || 0);
      if (len > 0) {
        tokenImages[String(token.id)] = `/api/board_tokens/${token.id}/image?v=${len}`;
      }
    }
    const mediaLenById = new Map<number, number>();
    const mediaImages: Record<string, string> = {};
    for (const img of images) {
      const len = Number(img.imgLen || 0);
      if (len > 0) {
        mediaLenById.set(img.id, len);
        mediaImages[String(img.id)] = `/api/scene_media/${img.id}/file?v=${len}`;
      }
    }
    const propImages: Record<string, string> = {};
    for (const prop of props) {
      if (!access.isOwner && prop.isHidden === 1) continue;
      const len = Number(prop.imgLen || 0);
      if (len > 0) {
        propImages[String(prop.id)] = `/api/board_props/${prop.id}/image?v=${len}`;
      } else if (prop.mediaId !== null) {
        const mediaLen = mediaLenById.get(prop.mediaId);
        if (mediaLen) {
          propImages[String(prop.id)] = `/api/scene_media/${prop.mediaId}/file?v=${mediaLen}`;
        }
      }
    }
    return {
      data: {
        map_image_data: mapLen > 0 ? `/api/scenes/${sceneId}/map?v=${mapLen}` : '',
        token_images: tokenImages,
        prop_images: propImages,
        media_images: mediaImages,
      },
      status: 200,
    };
  } catch (error) {
    wrapDbError('fetchBoardSceneAssets', error);
  }
}

export async function fetchCampaignBoardAssets(rawCampaignId: string, user: DbUser) {
  try {
    const campaignId = normalizeOptionalId(rawCampaignId, 'ID de campanha');
    if (campaignId === null) {
      return { data: { error: 'ID de campanha inválido.' }, status: 400 };
    }
    await requireCampaignOwner(campaignId, user);
    const campScenes = await db.select().from(scenes).where(eq(scenes.campaignId, campaignId));
    const sceneIds: number[] = [];
    const sceneMaps: Record<string, string> = {};
    for (const sc of campScenes) {
      sceneIds.push(sc.id);
      if (sc.mapImageData) {
        sceneMaps[String(sc.id)] = sc.mapImageData;
      }
    }
    const tokenImages: Record<string, string> = {};
    const propImages: Record<string, string> = {};
    let mediaRows: Array<{
      id: number;
      scene_id: number;
      title: string;
      kind: string;
      folder: string;
      data_url: string;
    }> = [];
    if (sceneIds.length > 0) {
      const [tokens, props, images] = await Promise.all([
        db
          .select({ id: boardTokens.id, imageData: boardTokens.imageData })
          .from(boardTokens)
          .where(inArray(boardTokens.sceneId, sceneIds)),
        db
          .select({ id: boardProps.id, mediaId: boardProps.mediaId, imageData: boardProps.imageData })
          .from(boardProps)
          .where(inArray(boardProps.sceneId, sceneIds)),
        db
          .select()
          .from(sceneMedia)
          .where(and(inArray(sceneMedia.sceneId, sceneIds), eq(sceneMedia.kind, 'image')))
          .orderBy(asc(sceneMedia.id)),
      ]);
      const mediaDataById = new Map<number, string>();
      for (const m of images) {
        if (m.dataUrl) mediaDataById.set(m.id, m.dataUrl);
      }
      for (const token of tokens) {
        if (token.imageData) {
          tokenImages[String(token.id)] = token.imageData;
        }
      }
      for (const prop of props) {
        const resolved = prop.imageData || (prop.mediaId !== null ? mediaDataById.get(prop.mediaId) || '' : '');
        if (resolved) {
          propImages[String(prop.id)] = resolved;
        }
      }
      mediaRows = images.map((m) => ({
        id: m.id,
        scene_id: m.sceneId,
        title: m.title,
        kind: m.kind,
        folder: m.folder || '',
        data_url: m.dataUrl,
      }));
    }
    const npcImages: Record<string, string> = {};
    const npcCondition =
      sceneIds.length > 0
        ? or(eq(npcs.campaignId, campaignId), inArray(npcs.sceneId, sceneIds))
        : eq(npcs.campaignId, campaignId);
    const campNpcImgs = await db
      .select({ id: npcs.id, imageData: npcs.imageData })
      .from(npcs)
      .where(npcCondition);
    for (const npc of campNpcImgs) {
      if (npc.imageData) {
        npcImages[String(npc.id)] = npc.imageData;
      }
    }
    return {
      data: {
        scene_maps: sceneMaps,
        token_images: tokenImages,
        prop_images: propImages,
        npc_images: npcImages,
        scene_media: mediaRows,
      },
      status: 200,
    };
  } catch (error) {
    wrapDbError('fetchCampaignBoardAssets', error);
  }
}

export async function getStreamMedia(kind: 'video' | 'sound', rawMediaId: string, user: DbUser) {
  try {
    const mediaId = normalizeOptionalId(rawMediaId, 'ID de mídia');
    if (mediaId === null) {
      throw new HttpError(400, 'ID de mídia inválido.');
    }
    if (kind === 'video') {
      const [media] = await db.select().from(sceneMedia).where(eq(sceneMedia.id, mediaId)).limit(1);
      if (!media || !media.videoMime || media.videoSize <= 0) {
        throw new HttpError(404, 'Vídeo não encontrado.');
      }
      await getSceneWithAccess(media.sceneId, user, false);
      const chunks = await db
        .select()
        .from(sceneMediaChunks)
        .where(eq(sceneMediaChunks.mediaId, mediaId))
        .orderBy(asc(sceneMediaChunks.position));
      if (!chunks.length) {
        throw new HttpError(404, 'Vídeo não encontrado.');
      }
      const buffer = Buffer.concat(chunks.map((c) => Buffer.from(c.content)));
      return { mime: media.videoMime, size: media.videoSize, buffer };
    }
    const [sound] = await db
      .select()
      .from(campaignSounds)
      .where(eq(campaignSounds.id, mediaId))
      .limit(1);
    if (!sound || !sound.mime || sound.size <= 0) {
      throw new HttpError(404, 'Áudio não encontrado.');
    }
    await getCampaignAccess(sound.campaignId, user);
    const chunks = await db
      .select()
      .from(campaignSoundChunks)
      .where(eq(campaignSoundChunks.soundId, mediaId))
      .orderBy(asc(campaignSoundChunks.position));
    if (!chunks.length) {
      throw new HttpError(404, 'Áudio não encontrado.');
    }
    const buffer = Buffer.concat(chunks.map((c) => Buffer.from(c.content)));
    return { mime: sound.mime, size: sound.size, buffer };
  } catch (error) {
    wrapDbError('getStreamMedia', error);
  }
}

export async function storeSceneVideo(
  sceneIdVal: string,
  title: string,
  mime: string,
  buffer: Buffer,
  user: DbUser,
) {
  try {
    const sceneId = normalizeId(sceneIdVal, 'Cena');
    await getSceneWithAccess(sceneId, user, true);

    if (typeof title !== 'string' || !title.trim() || title.length > 200) {
      throw new HttpError(400, 'O título da mídia deve ter de 1 a 200 caracteres.');
    }
    if (mime !== 'video/mp4' && mime !== 'video/webm') {
      throw new HttpError(400, 'O vídeo deve ser MP4 ou WebM.');
    }
    if (!Buffer.isBuffer(buffer) || buffer.length <= 0 || buffer.length > MAX_STREAMED_VIDEO_BYTES) {
      throw new HttpError(400, 'O vídeo excede o limite suportado e não pode estar vazio.');
    }
    if (!validVideoSignature(mime, buffer)) {
      throw new HttpError(400, 'O conteúdo do vídeo não corresponde ao formato informado.');
    }

    const mediaId = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(sceneMedia)
        .values({
          sceneId,
          title: title.trim(),
          kind: 'video',
          dataUrl: '',
          videoMime: mime,
          videoSize: buffer.length,
        })
        .returning({ id: sceneMedia.id });

      const chunksToInsert: Array<{ mediaId: number; position: number; content: Buffer }> = [];
      for (let offset = 0, pos = 0; offset < buffer.length; offset += VIDEO_CHUNK_BYTES, pos++) {
        chunksToInsert.push({
          mediaId: inserted.id,
          position: pos,
          content: buffer.subarray(offset, offset + VIDEO_CHUNK_BYTES),
        });
      }
      if (chunksToInsert.length > 0) {
        await tx.insert(sceneMediaChunks).values(chunksToInsert);
      }
      return inserted.id;
    });

    return { data: { id: mediaId }, status: 201 };
  } catch (error) {
    wrapDbError('storeSceneVideo', error);
  }
}

export async function storeCampaignSound(
  campaignIdVal: string,
  title: string,
  mime: string,
  buffer: Buffer,
  user: DbUser,
) {
  try {
    const campaignId = normalizeId(campaignIdVal, 'Campanha');
    await requireCampaignOwner(campaignId, user);

    if (typeof title !== 'string' || !title.trim() || title.length > 200) {
      throw new HttpError(400, 'O título do áudio deve ter de 1 a 200 caracteres.');
    }
    if (!['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp4'].includes(mime)) {
      throw new HttpError(400, 'O áudio deve ser MP3, WAV, OGG ou M4A.');
    }
    if (!Buffer.isBuffer(buffer) || buffer.length <= 0 || buffer.length > MAX_STREAMED_VIDEO_BYTES) {
      throw new HttpError(400, 'O áudio excede o limite suportado e não pode estar vazio.');
    }
    if (!validSoundSignature(mime, buffer)) {
      throw new HttpError(400, 'O conteúdo do áudio não corresponde ao formato informado.');
    }

    const soundId = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(campaignSounds)
        .values({
          campaignId,
          title: title.trim(),
          mime,
          size: buffer.length,
        })
        .returning({ id: campaignSounds.id });

      const chunksToInsert: Array<{ soundId: number; position: number; content: Buffer }> = [];
      for (let offset = 0, pos = 0; offset < buffer.length; offset += VIDEO_CHUNK_BYTES, pos++) {
        chunksToInsert.push({
          soundId: inserted.id,
          position: pos,
          content: buffer.subarray(offset, offset + VIDEO_CHUNK_BYTES),
        });
      }
      if (chunksToInsert.length > 0) {
        await tx.insert(campaignSoundChunks).values(chunksToInsert);
      }
      return inserted.id;
    });

    return { data: { id: soundId }, status: 201 };
  } catch (error) {
    wrapDbError('storeCampaignSound', error);
  }
}

export async function handlePost(routePath: string, body: unknown, user: DbUser) {
  try {
    if (!isPlainObject(body)) {
      throw new HttpError(400, 'O corpo da requisição deve ser um objeto JSON.');
    }

    if (routePath === '/api/campaigns') {
      if (typeof body.name !== 'string' || !body.name.trim()) {
        throw new HttpError(400, 'Informe o nome da campanha.');
      }
      const inviteCode = generateInviteCode();
      const system = normalizeCampaignSystem(body.system);
      const [created] = await db
        .insert(campaigns)
        .values({
          ownerUserId: user.id,
          name: body.name.trim(),
          inviteCode,
          system,
          seasonMechanics: '',
          generalNotes: '',
        })
        .returning({ id: campaigns.id, inviteCode: campaigns.inviteCode, system: campaigns.system });

      return { data: { id: created.id, invite_code: created.inviteCode, system: created.system }, status: 201 };
    }

    if (routePath === '/api/campaigns/join') {
      return await joinCampaignByInviteCode(
        body.invite_code ?? body.inviteCode,
        user,
        body.agent_id ?? body.agentId,
      );
    }

    if (routePath === '/api/campaigns/import') {
      return await importCampaign(body, user);
    }

    if (routePath === '/api/scenes') {
      const campaignId = normalizeId(body.campaign_id, 'Campanha');
      await requireCampaignOwner(campaignId, user);
      if (typeof body.title !== 'string' || !body.title.trim()) {
        throw new HttpError(400, 'Informe o título da cena.');
      }
      const existingScenes = await db
        .select({ position: scenes.position })
        .from(scenes)
        .where(eq(scenes.campaignId, campaignId));
      const maxPos = existingScenes.reduce((acc, row) => Math.max(acc, row.position), -1);
      const idx = maxPos + 1;
      const defaultX = 60 + (idx % 3) * 320;
      const defaultY = 60 + Math.floor(idx / 3) * 210;

      const [created] = await db
        .insert(scenes)
        .values({
          campaignId,
          position: idx,
          title: body.title.trim(),
          narration: '',
          gmNotes: '',
          flowX: normalizeInt(body.flow_x, defaultX),
          flowY: normalizeInt(body.flow_y, defaultY),
          mapImageData: '',
          gridEnabled: 0,
          gridSize: 48,
          gridMeters: 1,
          snapToGrid: 0,
        })
        .returning({ id: scenes.id });

      return { data: { id: created.id }, status: 201 };
    }

    if (routePath === '/api/scenes/reorder') {
      const ids = Array.isArray(body.scene_ids) ? body.scene_ids.map((id) => normalizeId(id, 'Cena')) : [];
      if (ids.length > 0) {
        const rows = await db.select().from(scenes).where(inArray(scenes.id, ids));
        const campaignIds = Array.from(new Set(rows.map((r) => r.campaignId)));
        for (const cId of campaignIds) {
          await requireCampaignOwner(cId, user);
        }
        await db.transaction(async (tx) => {
          for (let idx = 0; idx < ids.length; idx++) {
            await tx.update(scenes).set({ position: idx }).where(eq(scenes.id, ids[idx]));
          }
        });
      }
      return { data: { ok: true }, status: 200 };
    }

    if (routePath === '/api/scene_media') {
      const sceneId = normalizeId(body.scene_id, 'Cena');
      await getSceneWithAccess(sceneId, user, true);
      const title = body.title;
      if (typeof title !== 'string' || !title.trim() || title.length > 200) {
        throw new HttpError(400, 'O título da mídia deve ter de 1 a 200 caracteres.');
      }
      const kind = String(body.kind || '');
      const layer = normalizeBoardLayer(body.layer, 'prop');
      const folder = normalizeFolderName(body.folder, true);
      const dataUrl = normalizeSceneMedia(kind, body.data_url);
      const [created] = await db.transaction(async (tx) => {
        if (folder) {
          await tx
            .insert(mediaFolders)
            .values({ sceneId, layer, name: folder })
            .onConflictDoNothing({ target: [mediaFolders.sceneId, mediaFolders.layer, mediaFolders.name] });
        }
        return tx
          .insert(sceneMedia)
          .values({
            sceneId,
            title: title.trim(),
            kind,
            layer,
            folder,
            dataUrl,
            videoMime: '',
            videoSize: 0,
          })
          .returning({ id: sceneMedia.id });
      });

      return { data: { id: created.id, layer, folder }, status: 201 };
    }

    if (routePath === '/api/media_folders') {
      const sceneId = normalizeId(body.scene_id, 'Cena');
      await getSceneWithAccess(sceneId, user, true);
      const layer = normalizeBoardLayer(body.layer, 'prop');
      const name = normalizeFolderName(body.name, false);
      const existing = await db
        .select({ id: mediaFolders.id })
        .from(mediaFolders)
        .where(
          and(
            eq(mediaFolders.sceneId, sceneId),
            eq(mediaFolders.layer, layer),
            eq(mediaFolders.name, name),
          ),
        )
        .limit(1);
      if (existing.length > 0) {
        throw new HttpError(409, 'Já existe uma pasta com este nome nesta camada.');
      }
      const [created] = await db
        .insert(mediaFolders)
        .values({ sceneId, layer, name })
        .returning({ id: mediaFolders.id });
      return { data: { id: created.id, scene_id: sceneId, layer, name }, status: 201 };
    }

    if (routePath === '/api/board_props') {
      const sceneId = normalizeId(body.scene_id, 'Cena');
      await assertSceneAccess(sceneId, user, true);
      const rawMediaId = normalizeOptionalId(body.media_id, 'Imagem');
      const customImageData = normalizeImageData(body.image_data || '', 'Imagem do objeto');
      let fallbackTitle = '';
      let linkedMediaLen = 0;
      let linkedMediaLayer: 'map' | 'terrain' | 'prop' | 'character' | 'overlay' = 'prop';
      if (rawMediaId !== null) {
        const [media] = await db
          .select({
            id: sceneMedia.id,
            sceneId: sceneMedia.sceneId,
            title: sceneMedia.title,
            kind: sceneMedia.kind,
            layer: sceneMedia.layer,
            imgLen: sql<number>`COALESCE(octet_length(${sceneMedia.dataUrl}), 0)`,
          })
          .from(sceneMedia)
          .where(eq(sceneMedia.id, rawMediaId))
          .limit(1);
        if (!media || media.sceneId !== sceneId || media.kind !== 'image' || Number(media.imgLen) <= 0) {
          throw new HttpError(400, 'A imagem selecionada não pertence a esta cena.');
        }
        fallbackTitle = media.title;
        linkedMediaLen = Number(media.imgLen);
        linkedMediaLayer = normalizeBoardLayer(media.layer, 'prop');
      }
      if (!customImageData && linkedMediaLen <= 0) {
        throw new HttpError(400, 'A imagem do objeto é obrigatória.');
      }
      const rawLabel = typeof body.label === 'string' && body.label.trim() ? body.label.trim() : fallbackTitle || 'Objeto';
      const label = rawLabel.slice(0, 120);
      const layer = body.layer !== undefined ? normalizeBoardLayer(body.layer, linkedMediaLayer) : linkedMediaLayer;
      const x = normalizeCoordinate(body.x ?? 50, 'Posição horizontal');
      const y = normalizeCoordinate(body.y ?? 50, 'Posição vertical');
      const scale = normalizePropScale(body.scale);
      const facingMode = normalizeFacingMode(body.facing_mode);
      const isHidden = body.is_hidden !== undefined ? normalizeBoolean(body.is_hidden, 'Ocultação do objeto') : 0;
      const lightJson = body.light_json !== undefined ? normalizeTokenLightJson(body.light_json) : '{}';
      const [created] = await db
        .insert(boardProps)
        .values({
          sceneId,
          mediaId: rawMediaId,
          label,
          layer,
          x,
          y,
          imageData: customImageData,
          scale,
          facingMode,
          locked: 0,
          isHidden,
          lightJson,
        })
        .returning({ id: boardProps.id });
      const imageUrl = customImageData
        ? `/api/board_props/${created.id}/image?v=${Buffer.byteLength(customImageData, 'utf8')}`
        : `/api/scene_media/${rawMediaId}/file?v=${linkedMediaLen}`;
      return {
        data: {
          id: created.id,
          scene_id: sceneId,
          media_id: rawMediaId,
          label,
          layer,
          x,
          y,
          has_image: 1,
          image_url: imageUrl,
          scale,
          facing_mode: facingMode,
          locked: 0,
          is_hidden: isHidden,
          light_json: lightJson,
        },
        status: 201,
      };
    }

    if (routePath === '/api/scene_links') {
      const campaignId = normalizeId(body.campaign_id, 'Campanha');
      await requireCampaignOwner(campaignId, user);
      const fromSceneId = normalizeId(body.from_scene_id, 'Cena de origem');
      const toSceneId = normalizeId(body.to_scene_id, 'Cena de destino');
      if (fromSceneId === toSceneId) {
        throw new HttpError(400, 'A transição precisa conectar cenas diferentes.');
      }
      const [fromScene] = await db.select().from(scenes).where(eq(scenes.id, fromSceneId)).limit(1);
      const [toScene] = await db.select().from(scenes).where(eq(scenes.id, toSceneId)).limit(1);
      if (!fromScene || !toScene || fromScene.campaignId !== campaignId || toScene.campaignId !== campaignId) {
        throw new HttpError(400, 'As cenas da transição devem pertencer à campanha.');
      }
      const [created] = await db
        .insert(sceneLinks)
        .values({
          campaignId,
          fromSceneId,
          toSceneId,
          label: String(body.label || ''),
        })
        .returning({ id: sceneLinks.id });

      return { data: { id: created.id }, status: 201 };
    }

    if (routePath === '/api/scene_branches') {
      const campaignId = normalizeId(body.campaign_id, 'Campanha');
      await requireCampaignOwner(campaignId, user);
      const fromSceneId = normalizeId(body.from_scene_id, 'Cena de origem');
      const campaignSceneRows = await db
        .select({ id: scenes.id, flowX: scenes.flowX, flowY: scenes.flowY })
        .from(scenes)
        .where(eq(scenes.campaignId, campaignId));
      const validSceneIds = new Set(campaignSceneRows.map((s) => s.id));
      if (!validSceneIds.has(fromSceneId)) {
        throw new HttpError(400, 'A cena de origem deve pertencer à campanha.');
      }
      const targets = normalizeSceneBranchTargets(
        body.targets ?? body.targets_json,
        fromSceneId,
        validSceneIds,
      );
      const fromScene = campaignSceneRows.find((s) => s.id === fromSceneId);
      const targetScenes = campaignSceneRows.filter((s) => targets.some((t) => t.scene_id === s.id));
      const avgTargetX = targetScenes.length
        ? Math.round(targetScenes.reduce((sum, s) => sum + s.flowX, 0) / targetScenes.length)
        : (fromScene?.flowX ?? 60) + 320;
      const avgTargetY = targetScenes.length
        ? Math.round(targetScenes.reduce((sum, s) => sum + s.flowY, 0) / targetScenes.length)
        : (fromScene?.flowY ?? 60);
      const defaultX = Math.max(0, Math.round(((fromScene?.flowX ?? 60) + avgTargetX) / 2));
      const defaultY = Math.max(0, Math.round(((fromScene?.flowY ?? 60) + avgTargetY) / 2));
      const title = String(body.title || 'Bifurcação').trim().slice(0, 120) || 'Bifurcação';
      const flowX = body.flow_x !== undefined ? normalizeBoardOffset(body.flow_x, 'Posição horizontal da bifurcação') : defaultX;
      const flowY = body.flow_y !== undefined ? normalizeBoardOffset(body.flow_y, 'Posição vertical da bifurcação') : defaultY;
      const targetsJson = JSON.stringify(targets);

      const [created] = await db
        .insert(sceneBranches)
        .values({
          campaignId,
          fromSceneId,
          title,
          flowX,
          flowY,
          targetsJson,
        })
        .returning({ id: sceneBranches.id });

      return {
        data: {
          id: created.id,
          campaign_id: campaignId,
          from_scene_id: fromSceneId,
          title,
          flow_x: flowX,
          flow_y: flowY,
          targets_json: targetsJson,
        },
        status: 201,
      };
    }

    if (routePath === '/api/board_tokens') {
      const { sceneId, entityId, scene } = await validateBoardToken(
        body.scene_id,
        body.entity_type,
        body.entity_id,
      );
      await requireCampaignOwner(scene.campaignId, user);

      const existing = await db
        .select({ id: boardTokens.id })
        .from(boardTokens)
        .where(
          and(
            eq(boardTokens.sceneId, sceneId),
            eq(boardTokens.entityType, String(body.entity_type)),
            eq(boardTokens.entityId, entityId),
          ),
        )
        .limit(1);
      if (existing.length > 0) {
        throw new HttpError(409, 'Este token já está posicionado na cena.');
      }
      const x = normalizeCoordinate(body.x ?? 50, 'Posição horizontal');
      const y = normalizeCoordinate(body.y ?? 50, 'Posição vertical');
      const imageData = normalizeImageData(body.image_data || '', 'Imagem do token');
      const isHidden = body.is_hidden !== undefined ? normalizeBoolean(body.is_hidden, 'Ocultação do token') : 0;
      const imagePosition = ['center', 'top', 'bottom', 'left', 'right'].includes(String(body.image_position || 'center'))
        ? String(body.image_position || 'center')
        : 'center';
      const [created] = await db
        .insert(boardTokens)
        .values({
          sceneId,
          entityType: String(body.entity_type),
          entityId,
          x,
          y,
          imageData,
          locked: 0,
          isHidden,
          imagePosition,
        })
        .returning({ id: boardTokens.id });

      return { data: { id: created.id }, status: 201 };
    }

    if (routePath === '/api/board_markers') {
      const { sceneId, targetId, scene } = await validateBoardMarker(
        body.scene_id,
        body.target_type,
        body.target_id,
      );
      await requireCampaignOwner(scene.campaignId, user);

      const existing = await db
        .select({ id: boardMarkers.id })
        .from(boardMarkers)
        .where(
          and(
            eq(boardMarkers.sceneId, sceneId),
            eq(boardMarkers.targetType, String(body.target_type)),
            eq(boardMarkers.targetId, targetId),
          ),
        )
        .limit(1);
      if (existing.length > 0) {
        throw new HttpError(409, 'Este marcador já existe nesta cena.');
      }
      const x = normalizeCoordinate(body.x ?? 50, 'Posição horizontal');
      const y = normalizeCoordinate(body.y ?? 50, 'Posição vertical');
      const isHidden = body.is_hidden !== undefined ? normalizeBoolean(body.is_hidden, 'Ocultação do marcador') : 0;
      const [created] = await db
        .insert(boardMarkers)
        .values({
          sceneId,
          targetType: String(body.target_type),
          targetId,
          x,
          y,
          label: String(body.label || ''),
          locked: 0,
          isHidden,
        })
        .returning({ id: boardMarkers.id });

      return { data: { id: created.id }, status: 201 };
    }

    if (routePath === '/api/scene_steps') {
      const sceneId = normalizeId(body.scene_id, 'Cena');
      await getSceneWithAccess(sceneId, user, true);
      if (typeof body.title !== 'string' || !body.title.trim()) {
        throw new HttpError(400, 'Informe o título da etapa.');
      }
      const existingSteps = await db
        .select({ position: sceneSteps.position })
        .from(sceneSteps)
        .where(eq(sceneSteps.sceneId, sceneId));
      const maxPos = existingSteps.reduce((acc, row) => Math.max(acc, row.position), -1);

      const [created] = await db
        .insert(sceneSteps)
        .values({
          sceneId,
          position: maxPos + 1,
          title: body.title.trim(),
          narration: String(body.narration || ''),
          gmNotes: '',
          completed: normalizeInt(body.completed, 0),
        })
        .returning({ id: sceneSteps.id });

      return { data: { id: created.id }, status: 201 };
    }

    if (routePath === '/api/scene_steps/reorder') {
      const ids = Array.isArray(body.step_ids) ? body.step_ids.map((id) => normalizeId(id, 'Etapa')) : [];
      if (ids.length > 0) {
        const rows = await db.select().from(sceneSteps).where(inArray(sceneSteps.id, ids));
        const sceneIds = Array.from(new Set(rows.map((r) => r.sceneId)));
        for (const scId of sceneIds) {
          await getSceneWithAccess(scId, user, true);
        }
        await db.transaction(async (tx) => {
          for (let idx = 0; idx < ids.length; idx++) {
            await tx.update(sceneSteps).set({ position: idx }).where(eq(sceneSteps.id, ids[idx]));
          }
        });
      }
      return { data: { ok: true }, status: 200 };
    }

    if (routePath === '/api/pois') {
      const sceneId = normalizeId(body.scene_id, 'Cena');
      await getSceneWithAccess(sceneId, user, true);
      const stepId = await validateStepScene(sceneId, body.step_id, true);
      if (typeof body.title !== 'string' || !body.title.trim()) {
        throw new HttpError(400, 'Informe o título do ponto de interesse.');
      }
      const [created] = await db
        .insert(pois)
        .values({
          sceneId,
          stepId,
          poiType: String(body.poi_type || 'Objeto'),
          title: body.title.trim(),
          skill: '',
          dt: 7,
          info: String(body.info || ''),
          discovered: normalizeInt(body.discovered, 0),
          isHidden: body.is_hidden !== undefined ? normalizeBoolean(body.is_hidden, 'Ocultação do ponto') : 0,
        })
        .returning({ id: pois.id });

      return { data: { id: created.id }, status: 201 };
    }

    if (routePath === '/api/tests') {
      const sceneId = normalizeId(body.scene_id, 'Cena');
      await getSceneWithAccess(sceneId, user, true);
      const { stepId, poi } = await validateTestRelations(sceneId, body.step_id, body.poi_id, true);
      if (typeof body.situation !== 'string' || !body.situation.trim()) {
        throw new HttpError(400, 'Informe a situação do teste.');
      }
      const [created] = await db
        .insert(tests)
        .values({
          sceneId,
          stepId,
          poiId: poi!.id,
          situation: body.situation.trim(),
          actionDescription: String(body.action_description || ''),
          mechanicKey: String(body.mechanic_key || 'padrao'),
          mechanicName: String(body.mechanic_name || 'Teste Padrão'),
          attribute: String(body.attribute || ''),
          skill: String(body.skill || ''),
          dt: normalizeInt(body.dt, 7),
          mechanicRules: String(body.mechanic_rules || ''),
          successOutcome: String(body.success_outcome || ''),
          failureOutcome: String(body.failure_outcome || ''),
        })
        .returning({ id: tests.id });

      return { data: { id: created.id }, status: 201 };
    }

    if (routePath === '/api/npcs') {
      const rawSceneId = normalizeOptionalId(body.scene_id, 'Cena');
      let campaignId: number;
      if (rawSceneId !== null) {
        const scene = await getSceneWithAccess(rawSceneId, user, true);
        campaignId = scene.campaignId;
      } else {
        campaignId = normalizeId(body.campaign_id, 'Campanha');
        await requireCampaignOwner(campaignId, user);
      }
      const appearanceMode = (body.appearance_mode ?? null) as string | null;
      if (appearanceMode !== null && appearanceMode !== 'scene' && appearanceMode !== 'steps') {
        throw new HttpError(400, 'O modo de presença do NPC é inválido.');
      }
      if (typeof body.name !== 'string' || !body.name.trim()) {
        throw new HttpError(400, 'Informe o nome do NPC.');
      }
      let skillsRaw: unknown = body.skills_json ?? '{}';
      if (isPlainObject(skillsRaw)) {
        skillsRaw = JSON.stringify(skillsRaw);
      }
      const stepIds = rawSceneId !== null ? await validateNpcStepIds(rawSceneId, body.step_ids || []) : [];
      const resolvedMode = rawSceneId !== null ? (appearanceMode || (stepIds.length > 0 ? 'steps' : 'scene')) : 'scene';
      if (resolvedMode === 'scene' && stepIds.length > 0) {
        throw new HttpError(400, 'O modo de presença do NPC é inválido.');
      }
      const imageData = normalizeImageData(body.image_data || '', 'Imagem da criatura');
      const imagePosition = normalizeImagePosition(body.image_position);
      const sheetJson = normalizeNpcSheetJson(body.sheet_json);

      const npcId = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(npcs)
          .values({
            campaignId,
            sceneId: rawSceneId,
            appearanceMode: resolvedMode,
            name: String(body.name).trim(),
            role: String(body.role || 'Inimigo'),
            element: String(body.element || 'Nenhum'),
            location: String(body.location || ''),
            description: String(body.description || ''),
            hpCurrent: normalizeInt(body.hp_current, 10),
            hpMax: normalizeInt(body.hp_max, 10),
            pdCurrent: normalizeInt(body.pd_current, 10),
            pdMax: normalizeInt(body.pd_max, 10),
            rd: normalizeInt(body.rd, 0),
            attrFisico: normalizeInt(body.attr_fisico, 6),
            attrMente: normalizeInt(body.attr_mente, 6),
            attrEmocao: normalizeInt(body.attr_emocao, 6),
            skillsJson: String(skillsRaw),
            stats: String(body.stats || ''),
            actions: String(body.actions || ''),
            imageData,
            imagePosition,
            sheetJson,
          })
          .returning({ id: npcs.id });
        if (rawSceneId !== null) {
          await replaceNpcStepAppearances(created.id, rawSceneId, stepIds, resolvedMode, tx);
        }
        return created.id;
      });

      return { data: { id: npcId }, status: 201 };
    }

    if (routePath === '/api/items') {
      const sceneId = normalizeId(body.scene_id, 'Cena');
      await getSceneWithAccess(sceneId, user, true);
      const poi = await validatePoiScene(sceneId, body.poi_id, true);
      const testIds = await validateItemTestIds(sceneId, poi!.id, body.test_ids || []);
      if (typeof body.name !== 'string' || !body.name.trim()) {
        throw new HttpError(400, 'Informe o nome do item.');
      }

      const itemId = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(items)
          .values({
            sceneId,
            poiId: poi!.id,
            name: String(body.name).trim(),
            category: String(body.category || 'Pista / Documento'),
            description: String(body.description || ''),
            collected: normalizeInt(body.collected, 0),
          })
          .returning({ id: items.id });
        await replaceItemTests(created.id, testIds, tx);
        return created.id;
      });

      return { data: { id: itemId }, status: 201 };
    }

    if (routePath === '/api/agents') {
      const hasCampaign =
        body.campaign_id !== undefined && body.campaign_id !== null && body.campaign_id !== '';
      const campaignId = hasCampaign ? normalizeId(body.campaign_id, 'Campanha') : null;
      if (campaignId !== null) {
        await requireCampaignOwner(campaignId, user);
      }
      let dataRaw: unknown = body.data_json ?? '{}';
      if (isPlainObject(dataRaw)) {
        dataRaw = JSON.stringify(dataRaw);
      }
      const userIdent = String(user.username || user.email || '').trim().toLowerCase();
      const playerEmail =
        campaignId === null
          ? userIdent
          : String(body.player_email || '').trim().toLowerCase();
      const playerUserId = campaignId === null ? user.id : null;
      const [created] = await db
        .insert(agents)
        .values({
          campaignId,
          playerUserId,
          playerEmail,
          name: String(body.name || 'Nome do Agente'),
          accentColor: String(body.accent_color || '#db2777'),
          softColor: String(body.soft_color || '#fdf2f8'),
          portraitData: String(body.portrait_data || ''),
          dataJson: String(dataRaw),
        })
        .returning({ id: agents.id });

      return { data: { id: created.id }, status: 201 };
    }

    if (routePath === '/api/campaign_note_items') {
      const campaignId = normalizeId(body.campaign_id, 'Campanha');
      await requireCampaignOwner(campaignId, user);
      const category = normalizeNoteCategory(body.category);
      if (typeof body.title !== 'string' || !body.title.trim()) {
        throw new HttpError(400, 'Informe o título da nota.');
      }
      const status = normalizeNoteStatus(body.status);
      const existing = await db
        .select({ sortOrder: campaignNoteItems.sortOrder })
        .from(campaignNoteItems)
        .where(and(eq(campaignNoteItems.campaignId, campaignId), eq(campaignNoteItems.category, category)));
      const maxOrder = existing.reduce((acc, row) => Math.max(acc, row.sortOrder), -1);
      const [created] = await db
        .insert(campaignNoteItems)
        .values({
          campaignId,
          category,
          title: body.title.trim().slice(0, 160),
          body: String(body.body || ''),
          status,
          metaLabel: String(body.meta_label || '').trim().slice(0, 80),
          sortOrder: body.sort_order !== undefined ? normalizeInt(body.sort_order, maxOrder + 1) : maxOrder + 1,
        })
        .returning({ id: campaignNoteItems.id });
      return { data: { id: created.id }, status: 201 };
    }

    if (routePath === '/api/campaign_combats') {
      const campaignId = normalizeId(body.campaign_id, 'Campanha');
      await requireCampaignOwner(campaignId, user);
      const name = String(body.name || 'Novo Combate').trim().slice(0, 120) || 'Novo Combate';
      const status = normalizeCombatStatus(body.status);
      const round = Math.max(1, normalizeInt(body.round, 1));
      const activeUid = String(body.active_uid || '').slice(0, 80);
      const started = body.started !== undefined ? normalizeBoolean(body.started, 'Estado de início do combate') : 0;
      const participantsJson = normalizeCombatParticipantsJson(body.participants_json ?? body.participants ?? '[]');
      const notes = String(body.notes || '').slice(0, 4000);
      const [created] = await db
        .insert(campaignCombats)
        .values({
          campaignId,
          name,
          status,
          round,
          activeUid,
          started,
          participantsJson,
          notes,
        })
        .returning({ id: campaignCombats.id });
      return { data: { id: created.id }, status: 201 };
    }

    if (routePath === '/api/library_entries') {
      const normalized = normalizeLibraryEntryInput(body);
      const [created] = await db
        .insert(libraryEntries)
        .values({
          userId: user.id,
          system: normalized.system,
          kind: normalized.kind,
          name: normalized.name,
          category: normalized.category,
          metaJson: normalized.metaJson,
          summary: normalized.summary,
        })
        .returning();
      return {
        data: {
          id: created.id,
          system: created.system,
          kind: created.kind,
          name: created.name,
          category: created.category,
          meta_json: created.metaJson,
          summary: created.summary,
          is_custom: true,
        },
        status: 201,
      };
    }

    return { data: { error: 'Rota não encontrada' }, status: 404 };
  } catch (error) {
    wrapDbError(`handlePost(${routePath})`, error);
  }
}

async function importCampaign(body: Record<string, unknown>, user: DbUser) {
  const payload = isPlainObject(body.campaign) ? body.campaign : body;
  if (!isPlainObject(payload) || !payload.name) {
    return {
      data: { error: "JSON de campanha inválido: campo 'name' é obrigatório." },
      status: 400,
    };
  }

  return await db.transaction(async (tx) => {
    const inviteCode = generateInviteCode();
    const [newCamp] = await tx
      .insert(campaigns)
      .values({
        ownerUserId: user.id,
        name: String(payload.name || 'Campanha Importada'),
        inviteCode,
        system: normalizeCampaignSystem(payload.system),
        seasonMechanics: String(payload.season_mechanics || ''),
        generalNotes: String(payload.general_notes || ''),
      })
      .returning({ id: campaigns.id });

    const newCampId = newCamp.id;
    const agentIdMap: Record<string, number> = {};
    for (const ag of Array.isArray(payload.agents) ? payload.agents : []) {
      if (!isPlainObject(ag)) continue;
      let dataRaw: unknown = ag.data_json ?? '{}';
      if (isPlainObject(dataRaw)) {
        dataRaw = JSON.stringify(dataRaw);
      }
      const [createdAgent] = await tx
        .insert(agents)
        .values({
          campaignId: newCampId,
          playerEmail: String(ag.player_email || '').trim().toLowerCase(),
          name: String(ag.name || 'Agente'),
          accentColor: String(ag.accent_color || '#db2777'),
          softColor: String(ag.soft_color || '#fdf2f8'),
          portraitData: String(ag.portrait_data || ''),
          dataJson: String(dataRaw),
        })
        .returning({ id: agents.id });
      if (ag.id !== undefined && ag.id !== null) {
        agentIdMap[String(ag.id)] = createdAgent.id;
      }
    }

    const sceneIdMap: Record<string, number> = {};
    const allTestIdMap: Record<string, number> = {};
    const npcIdMap: Record<string, number> = {};
    const allPoiIdMap: Record<string, number> = {};
    const allItemIdMap: Record<string, number> = {};
    const boardSceneRecords: Array<{ sc: Record<string, unknown>; newScId: number }> = [];

    const scenesList = Array.isArray(payload.scenes) ? payload.scenes : [];
    for (let idx = 0; idx < scenesList.length; idx++) {
      const sc = scenesList[idx];
      if (!isPlainObject(sc)) continue;
      const [createdScene] = await tx
        .insert(scenes)
        .values({
          campaignId: newCampId,
          position: normalizeInt(sc.position, idx),
          title: String(sc.title || `Cena ${idx + 1}`),
          narration: String(sc.narration || ''),
          gmNotes: String(sc.gm_notes || ''),
          flowX: normalizeInt(sc.flow_x, 60 + (idx % 3) * 320),
          flowY: normalizeInt(sc.flow_y, 60 + Math.floor(idx / 3) * 210),
          mapImageData: normalizeImageData(sc.map_image_data || '', 'Imagem do mapa'),
          gridEnabled: normalizeBoolean(sc.grid_enabled ?? 0, 'Ativação da grade'),
          gridSize: normalizeGridSize(sc.grid_size ?? 48),
          gridMeters: normalizeGridMeters(sc.grid_meters ?? 1),
          snapToGrid: normalizeBoolean(sc.snap_to_grid ?? 0, 'Encaixe na grade'),
          drawingsJson: normalizeBoardDrawingsJson(sc.drawings_json ?? '[]'),
          fogJson: normalizeBoardFogJson(sc.fog_json ?? '{"enabled":false,"baseMode":"clear","ops":[]}'),
        })
        .returning({ id: scenes.id });

      const newScId = createdScene.id;
      boardSceneRecords.push({ sc, newScId });
      if (sc.id !== undefined && sc.id !== null) {
        sceneIdMap[String(sc.id)] = newScId;
      }

      const stepIdMap: Record<string, number> = {};
      const testIdMap: Record<string, number> = {};
      const pendingItems: Array<{ itm: Record<string, unknown>; mappedPoi: number | null }> = [];

      const stepsList = Array.isArray(sc.steps) ? sc.steps : [];
      for (let sIdx = 0; sIdx < stepsList.length; sIdx++) {
        const st = stepsList[sIdx];
        if (!isPlainObject(st)) continue;
        const [createdStep] = await tx
          .insert(sceneSteps)
          .values({
            sceneId: newScId,
            position: normalizeInt(st.position, sIdx),
            title: String(st.title || `Etapa ${sIdx + 1}`),
            narration: String(st.narration || ''),
            gmNotes: String(st.gm_notes || ''),
            completed: normalizeInt(st.completed, 0),
          })
          .returning({ id: sceneSteps.id });
        if (st.id !== undefined && st.id !== null) {
          stepIdMap[String(st.id)] = createdStep.id;
        }
      }

      const poiIdMap: Record<string, number> = {};
      const poiStepIdMap: Record<number, number | null> = {};
      for (const poi of Array.isArray(sc.pois) ? sc.pois : []) {
        if (!isPlainObject(poi)) continue;
        const mappedStepId =
          poi.step_id !== undefined &&
          poi.step_id !== null &&
          stepIdMap[String(poi.step_id)] !== undefined
            ? stepIdMap[String(poi.step_id)]
            : null;
        const [createdPoi] = await tx
          .insert(pois)
          .values({
            sceneId: newScId,
            stepId: mappedStepId,
            poiType: String(poi.poi_type || 'Objeto'),
            title: String(poi.title || 'Ponto de Interesse'),
            skill: String(poi.skill || ''),
            dt: normalizeInt(poi.dt, 7),
            info: String(poi.info || ''),
            discovered: normalizeInt(poi.discovered, 0),
            isHidden: normalizeBoolean(poi.is_hidden ?? 0, 'Ocultação do ponto'),
          })
          .returning({ id: pois.id });

        const newPoiId = createdPoi.id;
        poiStepIdMap[newPoiId] = mappedStepId;
        if (poi.id !== undefined && poi.id !== null) {
          poiIdMap[String(poi.id)] = newPoiId;
          allPoiIdMap[String(poi.id)] = newPoiId;
        }

        for (const tst of Array.isArray(poi.tests) ? poi.tests : []) {
          if (!isPlainObject(tst)) continue;
          const [createdTest] = await tx
            .insert(tests)
            .values({
              sceneId: newScId,
              stepId: mappedStepId,
              poiId: newPoiId,
              situation: String(tst.situation || 'Teste'),
              actionDescription: String(tst.action_description || ''),
              mechanicKey: String(tst.mechanic_key || 'padrao'),
              mechanicName: String(tst.mechanic_name || 'Teste Padrão'),
              attribute: String(tst.attribute || 'Mente'),
              skill: String(tst.skill || 'Percepção'),
              dt: normalizeInt(tst.dt, 7),
              mechanicRules: String(tst.mechanic_rules || ''),
              successOutcome: String(tst.success_outcome || ''),
              failureOutcome: String(tst.failure_outcome || ''),
            })
            .returning({ id: tests.id });
          if (tst.id !== undefined && tst.id !== null) {
            testIdMap[String(tst.id)] = createdTest.id;
            allTestIdMap[String(tst.id)] = createdTest.id;
          }
        }

        for (const itm of Array.isArray(poi.items) ? poi.items : []) {
          if (!isPlainObject(itm)) continue;
          pendingItems.push({ itm, mappedPoi: newPoiId });
        }
      }

      for (const tst of Array.isArray(sc.tests) ? sc.tests : []) {
        if (!isPlainObject(tst)) continue;
        let mappedStep =
          tst.step_id !== undefined &&
          tst.step_id !== null &&
          stepIdMap[String(tst.step_id)] !== undefined
            ? stepIdMap[String(tst.step_id)]
            : null;
        const mappedPoi =
          tst.poi_id !== undefined &&
          tst.poi_id !== null &&
          poiIdMap[String(tst.poi_id)] !== undefined
            ? poiIdMap[String(tst.poi_id)]
            : null;
        if (mappedPoi !== null) {
          mappedStep = poiStepIdMap[mappedPoi];
        }
        const [createdTest] = await tx
          .insert(tests)
          .values({
            sceneId: newScId,
            stepId: mappedStep,
            poiId: mappedPoi,
            situation: String(tst.situation || 'Teste'),
            actionDescription: String(tst.action_description || ''),
            mechanicKey: String(tst.mechanic_key || 'padrao'),
            mechanicName: String(tst.mechanic_name || 'Teste Padrão'),
            attribute: String(tst.attribute || 'Mente'),
            skill: String(tst.skill || 'Percepção'),
            dt: normalizeInt(tst.dt, 7),
            mechanicRules: String(tst.mechanic_rules || ''),
            successOutcome: String(tst.success_outcome || ''),
            failureOutcome: String(tst.failure_outcome || ''),
          })
          .returning({ id: tests.id });
        if (tst.id !== undefined && tst.id !== null) {
          testIdMap[String(tst.id)] = createdTest.id;
          allTestIdMap[String(tst.id)] = createdTest.id;
        }
      }

      for (const itm of Array.isArray(sc.items) ? sc.items : []) {
        if (!isPlainObject(itm)) continue;
        const mappedPoi =
          itm.poi_id !== undefined &&
          itm.poi_id !== null &&
          poiIdMap[String(itm.poi_id)] !== undefined
            ? poiIdMap[String(itm.poi_id)]
            : null;
        pendingItems.push({ itm, mappedPoi });
      }

      for (const { itm, mappedPoi } of pendingItems) {
        const oldTestIds = itm.test_ids ?? [];
        if (!Array.isArray(oldTestIds)) {
          throw new HttpError(400, 'Os testes vinculados ao item importado são inválidos.');
        }
        const mappedTestIds = oldTestIds.map((oldTestId) => {
          const mapped = testIdMap[String(oldTestId)];
          if (mapped === undefined) {
            throw new HttpError(400, 'Um item está vinculado a um teste inexistente.');
          }
          return mapped;
        });
        const validatedTestIds = await validateItemTestIds(newScId, mappedPoi, mappedTestIds, tx);
        const [createdItem] = await tx
          .insert(items)
          .values({
            sceneId: newScId,
            poiId: mappedPoi,
            name: String(itm.name || 'Item / Pista'),
            category: String(itm.category || 'Pista / Documento'),
            description: String(itm.description || ''),
            collected: normalizeInt(itm.collected, 0),
          })
          .returning({ id: items.id });
        if (itm.id !== undefined && itm.id !== null) {
          allItemIdMap[String(itm.id)] = createdItem.id;
        }
        await replaceItemTests(createdItem.id, validatedTestIds, tx);
      }

      for (const npc of Array.isArray(sc.npcs) ? sc.npcs : []) {
        if (!isPlainObject(npc)) continue;
        const appearanceMode = (npc.appearance_mode ?? null) as string | null;
        if (appearanceMode !== null && appearanceMode !== 'scene' && appearanceMode !== 'steps') {
          throw new HttpError(400, 'O modo de presença do NPC importado é inválido.');
        }
        const oldStepIds = npc.step_ids ?? [];
        if (!Array.isArray(oldStepIds)) {
          throw new HttpError(400, 'As etapas do NPC importado são inválidas.');
        }
        const mappedStepIds = oldStepIds.map((oldStepId) => {
          const mapped = stepIdMap[String(oldStepId)];
          if (mapped === undefined) {
            throw new HttpError(400, 'Um NPC está vinculado a uma etapa inexistente.');
          }
          return mapped;
        });
        let skillsRaw: unknown = npc.skills_json ?? '{}';
        if (isPlainObject(skillsRaw)) {
          skillsRaw = JSON.stringify(skillsRaw);
        }
        const hpMax = normalizeInt(npc.hp_max, 10);
        const pdMax = normalizeInt(npc.pd_max, 10);
        const [createdNpc] = await tx
          .insert(npcs)
          .values({
            campaignId: newCampId,
            sceneId: newScId,
            appearanceMode: appearanceMode || 'scene',
            name: String(npc.name || 'NPC'),
            role: String(npc.role || 'Inimigo'),
            element: String(npc.element || 'Nenhum'),
            location: String(npc.location || ''),
            description: String(npc.description || ''),
            hpCurrent: normalizeInt(npc.hp_current, hpMax),
            hpMax,
            pdCurrent: normalizeInt(npc.pd_current, pdMax),
            pdMax,
            rd: normalizeInt(npc.rd, 0),
            attrFisico: normalizeInt(npc.attr_fisico, 6),
            attrMente: normalizeInt(npc.attr_mente, 6),
            attrEmocao: normalizeInt(npc.attr_emocao, 6),
            skillsJson: String(skillsRaw),
            stats: String(npc.stats || ''),
            actions: String(npc.actions || ''),
            imageData: normalizeImageData(npc.image_data || '', 'Imagem da criatura'),
            imagePosition: normalizeImagePosition(npc.image_position),
            sheetJson: normalizeNpcSheetJson(npc.sheet_json),
          })
          .returning({ id: npcs.id });
        if (npc.id !== undefined && npc.id !== null) {
          npcIdMap[String(npc.id)] = createdNpc.id;
        }
        await replaceNpcStepAppearances(createdNpc.id, newScId, mappedStepIds, appearanceMode, tx);
      }
    }

    // Import campaign-wide NPCs & creatures (scene_id = null or referencing a scene)
    for (const npc of Array.isArray(payload.npcs) ? payload.npcs : []) {
      if (!isPlainObject(npc)) continue;
      const mappedSceneId =
        npc.scene_id !== undefined && npc.scene_id !== null && sceneIdMap[String(npc.scene_id)] !== undefined
          ? sceneIdMap[String(npc.scene_id)]
          : null;
      let skillsRaw: unknown = npc.skills_json ?? '{}';
      if (isPlainObject(skillsRaw)) {
        skillsRaw = JSON.stringify(skillsRaw);
      }
      const hpMax = normalizeInt(npc.hp_max, 10);
      const pdMax = normalizeInt(npc.pd_max, 10);
      const [createdNpc] = await tx
        .insert(npcs)
        .values({
          campaignId: newCampId,
          sceneId: mappedSceneId,
          appearanceMode: 'scene',
          name: String(npc.name || 'NPC'),
          role: String(npc.role || 'Inimigo'),
          element: String(npc.element || 'Nenhum'),
          location: String(npc.location || ''),
          description: String(npc.description || ''),
          hpCurrent: normalizeInt(npc.hp_current, hpMax),
          hpMax,
          pdCurrent: normalizeInt(npc.pd_current, pdMax),
          pdMax,
          rd: normalizeInt(npc.rd, 0),
          attrFisico: normalizeInt(npc.attr_fisico, 6),
          attrMente: normalizeInt(npc.attr_mente, 6),
          attrEmocao: normalizeInt(npc.attr_emocao, 6),
          skillsJson: String(skillsRaw),
          stats: String(npc.stats || ''),
          actions: String(npc.actions || ''),
          imageData: normalizeImageData(npc.image_data || '', 'Imagem da criatura'),
          imagePosition: normalizeImagePosition(npc.image_position),
          sheetJson: normalizeNpcSheetJson(npc.sheet_json),
        })
        .returning({ id: npcs.id });
      if (npc.id !== undefined && npc.id !== null) {
        npcIdMap[String(npc.id)] = createdNpc.id;
      }
    }

    for (const { sc, newScId } of boardSceneRecords) {
      const importedFolders = sc.media_folders ?? [];
      if (Array.isArray(importedFolders)) {
        for (const folderRow of importedFolders) {
          if (!isPlainObject(folderRow)) continue;
          const folderName = normalizeFolderName(folderRow.name, true);
          const folderLayer = normalizeBoardLayer(folderRow.layer, 'prop');
          if (folderName) {
            await tx
              .insert(mediaFolders)
              .values({ sceneId: newScId, layer: folderLayer, name: folderName })
              .onConflictDoNothing({ target: [mediaFolders.sceneId, mediaFolders.layer, mediaFolders.name] });
          }
        }
      }

      const mediaList = sc.scene_media ?? [];
      if (!Array.isArray(mediaList)) {
        throw new HttpError(400, 'As mídias da cena importada são inválidas.');
      }
      const mediaIdMap: Record<string, number> = {};
      for (const media of mediaList) {
        if (!isPlainObject(media)) {
          throw new HttpError(400, 'Uma mídia importada é inválida.');
        }
        const title = media.title;
        if (typeof title !== 'string' || !title.trim() || title.length > 200) {
          throw new HttpError(400, 'O título da mídia importada é inválido.');
        }
        const kind = String(media.kind || '');
        const mediaLayer = normalizeBoardLayer(media.layer, 'prop');
        const folder = normalizeFolderName(media.folder, true);
        if (folder) {
          await tx
            .insert(mediaFolders)
            .values({ sceneId: newScId, layer: mediaLayer, name: folder })
            .onConflictDoNothing({ target: [mediaFolders.sceneId, mediaFolders.layer, mediaFolders.name] });
        }
        // Clean text JSON exports omit binary data_url; preserve folders and skip empty binary rows cleanly
        if (!media.data_url) {
          continue;
        }
        const dataUrl = normalizeSceneMedia(kind, media.data_url);
        const [createdMedia] = await tx
          .insert(sceneMedia)
          .values({
            sceneId: newScId,
            title: title.trim(),
            kind,
            layer: mediaLayer,
            folder,
            dataUrl,
            videoMime: '',
            videoSize: 0,
          })
          .returning({ id: sceneMedia.id });
        if (media.id !== undefined && media.id !== null) {
          mediaIdMap[String(media.id)] = createdMedia.id;
        }
      }

      const importedProps = sc.board_props ?? [];
      if (Array.isArray(importedProps)) {
        for (const prop of importedProps) {
          if (!isPlainObject(prop)) continue;
          const img = normalizeImageData(prop.image_data || '', 'Imagem do objeto');
          if (!img) continue;
          const mappedMediaId =
            prop.media_id !== undefined && prop.media_id !== null
              ? (mediaIdMap[String(prop.media_id)] ?? null)
              : null;
          await tx.insert(boardProps).values({
            sceneId: newScId,
            mediaId: mappedMediaId,
            label: String(prop.label || 'Objeto').trim().slice(0, 120) || 'Objeto',
            layer: normalizeBoardLayer(prop.layer, 'prop'),
            x: normalizeCoordinate(prop.x ?? 50, 'Posição horizontal'),
            y: normalizeCoordinate(prop.y ?? 50, 'Posição vertical'),
            imageData: img,
            scale: normalizePropScale(prop.scale),
            facingMode: normalizeFacingMode(prop.facing_mode),
            locked: normalizeBoolean(prop.locked ?? 0, 'Estado de bloqueio do objeto'),
            isHidden: normalizeBoolean(prop.is_hidden ?? 0, 'Ocultação do objeto'),
            lightJson: prop.light_json !== undefined ? normalizeTokenLightJson(prop.light_json) : '{}',
          });
        }
      }

      const importedTokens = sc.board_tokens ?? [];
      if (!Array.isArray(importedTokens)) {
        throw new HttpError(400, 'Os tokens do tabuleiro importados são inválidos.');
      }
      for (const token of importedTokens) {
        if (!isPlainObject(token)) {
          throw new HttpError(400, 'Um token do tabuleiro importado é inválido.');
        }
        const entityType = String(token.entity_type || '');
        const idMap = entityType === 'agent' ? agentIdMap : npcIdMap;
        const entityId = idMap[String(token.entity_id)];
        if (entityId === undefined) {
          throw new HttpError(400, 'Um token está vinculado a uma ficha inexistente.');
        }
        await validateBoardToken(newScId, entityType, entityId, tx);
        await tx.insert(boardTokens).values({
          sceneId: newScId,
          entityType,
          entityId,
          x: normalizeCoordinate(token.x ?? 50, 'Posição horizontal'),
          y: normalizeCoordinate(token.y ?? 50, 'Posição vertical'),
          imageData: normalizeImageData(token.image_data || '', 'Imagem do token'),
          locked: normalizeBoolean(token.locked ?? 0, 'Estado de bloqueio do token'),
          isHidden: normalizeBoolean(token.is_hidden ?? 0, 'Ocultação do token'),
          imagePosition: ['center', 'top', 'bottom', 'left', 'right'].includes(String(token.image_position || 'center'))
            ? String(token.image_position || 'center')
            : 'center',
        });
      }

      const importedMarkers = sc.board_markers ?? [];
      if (!Array.isArray(importedMarkers)) {
        throw new HttpError(400, 'Os marcadores do tabuleiro importados são inválidos.');
      }
      for (const marker of importedMarkers) {
        if (!isPlainObject(marker)) {
          throw new HttpError(400, 'Um marcador do tabuleiro importado é inválido.');
        }
        const targetType = String(marker.target_type || '');
        let targetId: number | undefined;
        if (targetType === 'scene') {
          targetId = sceneIdMap[String(marker.target_id)];
        } else if (targetType === 'poi') {
          targetId = allPoiIdMap[String(marker.target_id)];
        } else if (targetType === 'item') {
          targetId = allItemIdMap[String(marker.target_id)];
        } else {
          throw new HttpError(400, 'O tipo de destino do marcador é inválido.');
        }
        if (targetId === undefined) {
          throw new HttpError(400, 'Um marcador está vinculado a conteúdo inexistente.');
        }
        await validateBoardMarker(newScId, targetType, targetId, tx);
        await tx.insert(boardMarkers).values({
          sceneId: newScId,
          targetType,
          targetId,
          x: normalizeCoordinate(marker.x ?? 50, 'Posição horizontal'),
          y: normalizeCoordinate(marker.y ?? 50, 'Posição vertical'),
          label: String(marker.label || ''),
          locked: normalizeBoolean(marker.locked ?? 0, 'Estado de bloqueio do marcador'),
          isHidden: normalizeBoolean(marker.is_hidden ?? 0, 'Ocultação do marcador'),
        });
      }
    }

    for (const lnk of Array.isArray(payload.scene_links) ? payload.scene_links : []) {
      if (!isPlainObject(lnk)) continue;
      const newFrom = sceneIdMap[String(lnk.from_scene_id)];
      const newTo = sceneIdMap[String(lnk.to_scene_id)];
      if (newFrom && newTo && newFrom !== newTo) {
        await tx.insert(sceneLinks).values({
          campaignId: newCampId,
          fromSceneId: newFrom,
          toSceneId: newTo,
          label: String(lnk.label || ''),
        });
      }
    }

    for (const br of Array.isArray(payload.scene_branches) ? payload.scene_branches : []) {
      if (!isPlainObject(br)) continue;
      const newFrom = sceneIdMap[String(br.from_scene_id)];
      if (!newFrom) continue;
      const rawTargets = Array.isArray(br.targets)
        ? br.targets
        : typeof br.targets_json === 'string'
          ? (() => {
              try {
                const parsed = JSON.parse(br.targets_json);
                return Array.isArray(parsed) ? parsed : [];
              } catch {
                return [];
              }
            })()
          : [];
      const seenTargets = new Set<number>();
      const remappedTargets: Array<{ scene_id: number; label: string }> = [];
      for (const item of rawTargets) {
        if (!isPlainObject(item)) continue;
        const mappedId = sceneIdMap[String(item.scene_id)];
        if (!mappedId || mappedId === newFrom || seenTargets.has(mappedId)) continue;
        seenTargets.add(mappedId);
        remappedTargets.push({
          scene_id: mappedId,
          label: String(item.label || '').trim().slice(0, 120),
        });
      }
      if (remappedTargets.length < 2) continue;
      await tx.insert(sceneBranches).values({
        campaignId: newCampId,
        fromSceneId: newFrom,
        title: String(br.title || 'Bifurcação').trim().slice(0, 120) || 'Bifurcação',
        flowX: normalizeInt(br.flow_x, 220),
        flowY: normalizeInt(br.flow_y, 120),
        targetsJson: JSON.stringify(remappedTargets),
      });
    }

    for (const note of Array.isArray(payload.campaign_note_items) ? payload.campaign_note_items : []) {
      if (!isPlainObject(note) || !String(note.title || '').trim()) continue;
      await tx.insert(campaignNoteItems).values({
        campaignId: newCampId,
        category: normalizeNoteCategory(note.category),
        title: String(note.title).trim().slice(0, 160),
        body: String(note.body || ''),
        status: normalizeNoteStatus(note.status),
        metaLabel: String(note.meta_label || '').trim().slice(0, 80),
        sortOrder: normalizeInt(note.sort_order, 0),
      });
    }

    const remapImportedParticipants = (rawParticipants: unknown, oldActiveUid: string) => {
      const parsedList = Array.isArray(rawParticipants)
        ? rawParticipants
        : typeof rawParticipants === 'string'
          ? (() => {
              try {
                const parsed = JSON.parse(rawParticipants);
                return Array.isArray(parsed) ? parsed : [];
              } catch {
                return [];
              }
            })()
          : [];
      const uidMap = new Map<string, string>();
      const usedUids = new Set<string>();
      const remapped = parsedList
        .filter((p) => isPlainObject(p))
        .map((p, idx) => {
          const copy = { ...p };
          const oldUid = typeof copy.uid === 'string' ? copy.uid : '';
          const sourceType = copy.sourceType;
          let nextUid = oldUid || `p_imp_${idx + 1}`;
          if (sourceType === 'agent' || sourceType === 'npc') {
            const sourceMap = sourceType === 'agent' ? agentIdMap : npcIdMap;
            const mappedId = sourceMap[String(copy.sourceId)];
            if (mappedId !== undefined) {
              copy.sourceId = mappedId;
              nextUid = copy.isInstanceCopy ? `${sourceType}_${mappedId}_${idx + 1}` : `${sourceType}_${mappedId}`;
            } else {
              copy.sourceType = 'custom';
              copy.sourceId = null;
              nextUid = `custom_imp_${idx + 1}`;
            }
          }
          while (usedUids.has(nextUid)) {
            nextUid = `${nextUid}_${usedUids.size + 1}`;
          }
          usedUids.add(nextUid);
          copy.uid = nextUid;
          if (oldUid) uidMap.set(oldUid, nextUid);
          return copy;
        });
      const nextActiveUid = oldActiveUid ? uidMap.get(oldActiveUid) || '' : '';
      return {
        participantsJson: normalizeCombatParticipantsJson(remapped),
        activeUid: nextActiveUid,
      };
    };

    const importedCombats = Array.isArray(payload.campaign_combats) ? payload.campaign_combats : [];
    for (const combat of importedCombats) {
      if (!isPlainObject(combat)) continue;
      const rawParticipants = combat.participants ?? combat.participants_json ?? [];
      const { participantsJson, activeUid } = remapImportedParticipants(
        rawParticipants,
        String(combat.active_uid ?? combat.activeUid ?? ''),
      );
      await tx.insert(campaignCombats).values({
        campaignId: newCampId,
        name: String(combat.name || 'Combate Importado').trim().slice(0, 120) || 'Combate Importado',
        status: normalizeCombatStatus(combat.status),
        round: Math.max(1, normalizeInt(combat.round, 1)),
        activeUid,
        started: normalizeBoolean(combat.started ?? 0, 'Estado de início do combate'),
        participantsJson,
        notes: String(combat.notes || '').slice(0, 4000),
      });
    }

    // Legacy single combat_state compatibility when campaign_combats is absent
    if (
      importedCombats.length === 0 &&
      isPlainObject(payload.combat_state) &&
      Array.isArray(payload.combat_state.participants) &&
      payload.combat_state.participants.length > 0
    ) {
      const legacy = payload.combat_state;
      const { participantsJson, activeUid } = remapImportedParticipants(
        legacy.participants,
        String(legacy.activeUid || ''),
      );
      await tx.insert(campaignCombats).values({
        campaignId: newCampId,
        name: 'Combate Principal',
        status: legacy.started ? 'active' : 'prep',
        round: Math.max(1, normalizeInt(legacy.round, 1)),
        activeUid,
        started: legacy.started ? 1 : 0,
        participantsJson,
        notes: '',
      });
    }

    return {
      data: {
        id: newCampId,
        invite_code: inviteCode,
        id_maps: {
          agents: agentIdMap,
          npcs: npcIdMap,
          tests: allTestIdMap,
        },
      },
      status: 201,
    };
  });
}

function parseRecordRoute(routePath: string) {
  const parts = routePath.split('/').filter(Boolean);
  if (parts.length !== 3 || parts[0] !== 'api') {
    return { error: { data: { error: 'Rota inválida' }, status: 400 } };
  }
  const table = parts[1];
  if (!ALLOWED_TABLES.has(table)) {
    return { error: { data: { error: 'Tabela inválida' }, status: 400 } };
  }
  if (!/^\d+$/.test(parts[2])) {
    return { error: { data: { error: 'ID inválido' }, status: 400 } };
  }
  const recordId = Number(parts[2]);
  if (!Number.isSafeInteger(recordId) || recordId <= 0) {
    return { error: { data: { error: 'ID inválido' }, status: 400 } };
  }
  return { table, recordId };
}

export async function handlePut(routePath: string, body: unknown, user: DbUser) {
  try {
    const parsed = parseRecordRoute(routePath);
    if ('error' in parsed && parsed.error) return parsed.error;
    const { table, recordId } = parsed as { table: string; recordId: number };

    if (!isPlainObject(body)) {
      return { data: { error: 'O corpo da requisição deve ser um objeto JSON.' }, status: 400 };
    }

    const updates: Record<string, unknown> = { ...body };
    const hasStepIds = table === 'npcs' && Object.prototype.hasOwnProperty.call(updates, 'step_ids');
    const hasAppearanceMode =
      table === 'npcs' && Object.prototype.hasOwnProperty.call(updates, 'appearance_mode');
    const hasItemTestIds = table === 'items' && Object.prototype.hasOwnProperty.call(updates, 'test_ids');
    const stepIds = updates.step_ids;
    const appearanceModeInput = updates.appearance_mode as string | undefined;
    const itemTestIdsInput = updates.test_ids;
    delete updates.step_ids;
    delete updates.appearance_mode;
    delete updates.test_ids;

    if (
      Object.keys(updates).length === 0 &&
      !hasStepIds &&
      !hasAppearanceMode &&
      !hasItemTestIds
    ) {
      return { data: { error: 'Informe ao menos um campo para atualizar.' }, status: 400 };
    }
    if (hasAppearanceMode && appearanceModeInput !== 'scene' && appearanceModeInput !== 'steps') {
      return { data: { error: 'O modo de presença do NPC é inválido.' }, status: 400 };
    }

    if (Object.prototype.hasOwnProperty.call(updates, 'skills_json') && isPlainObject(updates.skills_json)) {
      updates.skills_json = JSON.stringify(updates.skills_json);
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'data_json') && isPlainObject(updates.data_json)) {
      updates.data_json = JSON.stringify(updates.data_json);
    }

    const validColumns = TABLE_COLUMNS[table];
    if (
      Object.prototype.hasOwnProperty.call(updates, 'id') ||
      Object.keys(updates).some((key) => !validColumns.has(key))
    ) {
      return { data: { error: 'Um ou mais campos não podem ser atualizados.' }, status: 400 };
    }

    if (table === 'campaigns') {
      await requireCampaignOwner(recordId, user);
      const setPayload: Partial<typeof campaigns.$inferInsert> = {};
      if (updates.name !== undefined) {
        if (typeof updates.name !== 'string' || !updates.name.trim()) {
          throw new HttpError(400, 'Informe o nome da campanha.');
        }
        setPayload.name = updates.name.trim();
      }
      if (updates.system !== undefined) {
        setPayload.system = normalizeCampaignSystem(updates.system);
      }
      if (updates.season_mechanics !== undefined) {
        setPayload.seasonMechanics = String(updates.season_mechanics || '');
      }
      if (updates.general_notes !== undefined) {
        setPayload.generalNotes = String(updates.general_notes || '');
      }
      await db.update(campaigns).set(setPayload).where(eq(campaigns.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'campaign_note_items') {
      const [existing] = await db.select().from(campaignNoteItems).where(eq(campaignNoteItems.id, recordId)).limit(1);
      if (!existing) return { data: { error: 'Nota não encontrada.' }, status: 404 };
      await requireCampaignOwner(existing.campaignId, user);
      const setPayload: Partial<typeof campaignNoteItems.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (updates.category !== undefined) setPayload.category = normalizeNoteCategory(updates.category);
      if (updates.title !== undefined) {
        if (typeof updates.title !== 'string' || !updates.title.trim()) {
          throw new HttpError(400, 'Informe o título da nota.');
        }
        setPayload.title = updates.title.trim().slice(0, 160);
      }
      if (updates.body !== undefined) setPayload.body = String(updates.body || '');
      if (updates.status !== undefined) setPayload.status = normalizeNoteStatus(updates.status);
      if (updates.meta_label !== undefined) setPayload.metaLabel = String(updates.meta_label || '').trim().slice(0, 80);
      if (updates.sort_order !== undefined) setPayload.sortOrder = normalizeInt(updates.sort_order, existing.sortOrder);
      await db.update(campaignNoteItems).set(setPayload).where(eq(campaignNoteItems.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'campaign_combats') {
      const [existing] = await db.select().from(campaignCombats).where(eq(campaignCombats.id, recordId)).limit(1);
      if (!existing) return { data: { error: 'Combate não encontrado.' }, status: 404 };
      await requireCampaignOwner(existing.campaignId, user);
      const setPayload: Partial<typeof campaignCombats.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (updates.name !== undefined) {
        const cleanedName = String(updates.name || '').trim().slice(0, 120);
        if (!cleanedName) throw new HttpError(400, 'Informe o nome do combate.');
        setPayload.name = cleanedName;
      }
      if (updates.status !== undefined) setPayload.status = normalizeCombatStatus(updates.status);
      if (updates.round !== undefined) setPayload.round = Math.max(1, normalizeInt(updates.round, existing.round));
      if (updates.active_uid !== undefined) setPayload.activeUid = String(updates.active_uid || '').slice(0, 80);
      if (updates.started !== undefined) setPayload.started = normalizeBoolean(updates.started, 'Estado de início do combate');
      if (updates.participants_json !== undefined) {
        setPayload.participantsJson = normalizeCombatParticipantsJson(updates.participants_json);
      }
      if (updates.notes !== undefined) setPayload.notes = String(updates.notes || '').slice(0, 4000);
      await db.update(campaignCombats).set(setPayload).where(eq(campaignCombats.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'scenes') {
      await assertSceneAccess(recordId, user, true);
      const setPayload: Partial<typeof scenes.$inferInsert> = {};
      if (updates.position !== undefined) setPayload.position = normalizeInt(updates.position, 0);
      if (updates.title !== undefined) setPayload.title = String(updates.title || '').trim() || 'Cena';
      if (updates.narration !== undefined) setPayload.narration = String(updates.narration || '');
      if (updates.gm_notes !== undefined) setPayload.gmNotes = String(updates.gm_notes || '');
      if (updates.flow_x !== undefined) setPayload.flowX = normalizeBoardOffset(updates.flow_x, 'Posição horizontal da cena');
      if (updates.flow_y !== undefined) setPayload.flowY = normalizeBoardOffset(updates.flow_y, 'Posição vertical da cena');
      if (updates.map_media_id !== undefined) {
        const mediaId = normalizeId(updates.map_media_id, 'Imagem do mapa');
        const [media] = await db
          .select({ sceneId: sceneMedia.sceneId, kind: sceneMedia.kind, dataUrl: sceneMedia.dataUrl })
          .from(sceneMedia)
          .where(eq(sceneMedia.id, mediaId))
          .limit(1);
        if (!media || media.sceneId !== recordId || media.kind !== 'image' || !media.dataUrl) {
          throw new HttpError(400, 'A imagem selecionada não pertence a esta cena.');
        }
        setPayload.mapImageData = media.dataUrl;
      } else if (updates.map_image_data !== undefined) {
        setPayload.mapImageData = normalizeImageData(updates.map_image_data, 'Imagem do mapa');
      }
      if (updates.grid_enabled !== undefined) setPayload.gridEnabled = normalizeBoolean(updates.grid_enabled, 'Ativação da grade');
      if (updates.snap_to_grid !== undefined) setPayload.snapToGrid = normalizeBoolean(updates.snap_to_grid, 'Encaixe na grade');
      if (updates.grid_size !== undefined) setPayload.gridSize = normalizeGridSize(updates.grid_size);
      if (updates.grid_meters !== undefined) setPayload.gridMeters = normalizeGridMeters(updates.grid_meters);
      if (updates.drawings_json !== undefined) setPayload.drawingsJson = normalizeBoardDrawingsJson(updates.drawings_json);
      if (updates.fog_json !== undefined) setPayload.fogJson = normalizeBoardFogJson(updates.fog_json);
      await db.update(scenes).set(setPayload).where(eq(scenes.id, recordId));
      const mapUrl =
        setPayload.mapImageData !== undefined
          ? setPayload.mapImageData
            ? `/api/scenes/${recordId}/map?v=${Buffer.byteLength(setPayload.mapImageData, 'utf8')}`
            : ''
          : undefined;
      return { data: mapUrl !== undefined ? { ok: true, map_image_url: mapUrl } : { ok: true }, status: 200 };
    }

    if (table === 'scene_links') {
      const [existing] = await db.select().from(sceneLinks).where(eq(sceneLinks.id, recordId)).limit(1);
      if (!existing) return { data: { error: 'Registro não encontrado.' }, status: 404 };
      await requireCampaignOwner(existing.campaignId, user);
      const campaignId = normalizeId(updates.campaign_id ?? existing.campaignId, 'Campanha');
      if (campaignId !== existing.campaignId) {
        throw new HttpError(400, 'Não é permitido mover transições entre campanhas.');
      }
      const fromSceneId = normalizeId(updates.from_scene_id ?? existing.fromSceneId, 'Cena de origem');
      const toSceneId = normalizeId(updates.to_scene_id ?? existing.toSceneId, 'Cena de destino');
      const [fromScene] = await db.select().from(scenes).where(eq(scenes.id, fromSceneId)).limit(1);
      const [toScene] = await db.select().from(scenes).where(eq(scenes.id, toSceneId)).limit(1);
      if (fromSceneId === toSceneId || !fromScene || !toScene || fromScene.campaignId !== campaignId || toScene.campaignId !== campaignId) {
        throw new HttpError(400, 'A transição deve conectar cenas diferentes da campanha.');
      }
      await db
        .update(sceneLinks)
        .set({
          fromSceneId,
          toSceneId,
          label: updates.label !== undefined ? String(updates.label || '') : existing.label,
        })
        .where(eq(sceneLinks.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'scene_branches') {
      const [existing] = await db.select().from(sceneBranches).where(eq(sceneBranches.id, recordId)).limit(1);
      if (!existing) return { data: { error: 'Registro não encontrado.' }, status: 404 };
      await requireCampaignOwner(existing.campaignId, user);
      const campaignId = normalizeId(updates.campaign_id ?? existing.campaignId, 'Campanha');
      if (campaignId !== existing.campaignId) {
        throw new HttpError(400, 'Não é permitido mover bifurcações entre campanhas.');
      }
      const campaignSceneRows = await db
        .select({ id: scenes.id })
        .from(scenes)
        .where(eq(scenes.campaignId, campaignId));
      const validSceneIds = new Set(campaignSceneRows.map((s) => s.id));
      const fromSceneId = updates.from_scene_id !== undefined
        ? normalizeId(updates.from_scene_id, 'Cena de origem')
        : existing.fromSceneId;
      if (!validSceneIds.has(fromSceneId)) {
        throw new HttpError(400, 'A cena de origem deve pertencer à campanha.');
      }
      const nextTargetsJson = updates.targets_json !== undefined
        ? JSON.stringify(normalizeSceneBranchTargets(updates.targets_json, fromSceneId, validSceneIds))
        : existing.targetsJson;
      const setPayload: Partial<typeof sceneBranches.$inferInsert> = {
        fromSceneId,
        targetsJson: nextTargetsJson,
      };
      if (updates.title !== undefined) {
        setPayload.title = String(updates.title || '').trim().slice(0, 120) || 'Bifurcação';
      }
      if (updates.flow_x !== undefined) {
        setPayload.flowX = normalizeBoardOffset(updates.flow_x, 'Posição horizontal da bifurcação');
      }
      if (updates.flow_y !== undefined) {
        setPayload.flowY = normalizeBoardOffset(updates.flow_y, 'Posição vertical da bifurcação');
      }
      await db.update(sceneBranches).set(setPayload).where(eq(sceneBranches.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'scene_steps') {
      const [existing] = await db.select().from(sceneSteps).where(eq(sceneSteps.id, recordId)).limit(1);
      if (!existing) return { data: { error: 'Registro não encontrado.' }, status: 404 };
      await getSceneWithAccess(existing.sceneId, user, true);
      if (updates.scene_id !== undefined && normalizeId(updates.scene_id, 'Cena') !== existing.sceneId) {
        return { data: { error: 'Não é permitido mover registros entre cenas.' }, status: 400 };
      }
      const setPayload: Partial<typeof sceneSteps.$inferInsert> = {};
      if (updates.position !== undefined) setPayload.position = normalizeInt(updates.position, 0);
      if (updates.title !== undefined) setPayload.title = String(updates.title || '').trim() || existing.title;
      if (updates.narration !== undefined) setPayload.narration = String(updates.narration || '');
      if (updates.gm_notes !== undefined) setPayload.gmNotes = String(updates.gm_notes || '');
      if (updates.completed !== undefined) setPayload.completed = normalizeInt(updates.completed, 0);
      await db.update(sceneSteps).set(setPayload).where(eq(sceneSteps.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'pois') {
      const [existing] = await db.select().from(pois).where(eq(pois.id, recordId)).limit(1);
      if (!existing) return { data: { error: 'Registro não encontrado.' }, status: 404 };
      await getSceneWithAccess(existing.sceneId, user, true);
      if (updates.scene_id !== undefined && normalizeId(updates.scene_id, 'Cena') !== existing.sceneId) {
        return { data: { error: 'Não é permitido mover registros entre cenas.' }, status: 400 };
      }
      const nextStepId =
        updates.step_id !== undefined
          ? await validateStepScene(existing.sceneId, updates.step_id)
          : existing.stepId;
      const stepChanged = nextStepId !== existing.stepId;
      await db.transaction(async (tx) => {
        await tx
          .update(pois)
          .set({
            stepId: nextStepId,
            poiType: updates.poi_type !== undefined ? String(updates.poi_type || 'Objeto') : existing.poiType,
            title: updates.title !== undefined ? String(updates.title || '').trim() || existing.title : existing.title,
            skill: updates.skill !== undefined ? String(updates.skill || '') : existing.skill,
            dt: updates.dt !== undefined ? normalizeInt(updates.dt, 7) : existing.dt,
            info: updates.info !== undefined ? String(updates.info || '') : existing.info,
            discovered: updates.discovered !== undefined ? normalizeInt(updates.discovered, 0) : existing.discovered,
            isHidden: updates.is_hidden !== undefined ? normalizeBoolean(updates.is_hidden, 'Ocultação do ponto') : existing.isHidden,
          })
          .where(eq(pois.id, recordId));
        if (stepChanged) {
          await tx.update(tests).set({ stepId: nextStepId }).where(eq(tests.poiId, recordId));
        }
      });
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'tests') {
      const [existing] = await db.select().from(tests).where(eq(tests.id, recordId)).limit(1);
      if (!existing) return { data: { error: 'Registro não encontrado.' }, status: 404 };
      await getSceneWithAccess(existing.sceneId, user, true);
      if (updates.scene_id !== undefined && normalizeId(updates.scene_id, 'Cena') !== existing.sceneId) {
        return { data: { error: 'Não é permitido mover registros entre cenas.' }, status: 400 };
      }
      const effectiveStepId = updates.step_id !== undefined ? updates.step_id : existing.stepId;
      const effectivePoiId = updates.poi_id !== undefined ? updates.poi_id : existing.poiId;
      const { stepId, poi } = await validateTestRelations(existing.sceneId, effectiveStepId, effectivePoiId);
      if (updates.poi_id !== undefined) {
        const targetPoiId = poi ? poi.id : null;
        const linked = await db
          .select({ itemPoiId: items.poiId })
          .from(itemTests)
          .innerJoin(items, eq(itemTests.itemId, items.id))
          .where(eq(itemTests.testId, recordId));
        if (linked.some((row) => row.itemPoiId !== targetPoiId)) {
          throw new HttpError(400, 'Remova ou atualize os itens vinculados antes de mover o teste.');
        }
      }
      await db
        .update(tests)
        .set({
          stepId,
          poiId: poi ? poi.id : null,
          situation: updates.situation !== undefined ? String(updates.situation || '').trim() || existing.situation : existing.situation,
          actionDescription: updates.action_description !== undefined ? String(updates.action_description || '') : existing.actionDescription,
          mechanicKey: updates.mechanic_key !== undefined ? String(updates.mechanic_key || 'padrao') : existing.mechanicKey,
          mechanicName: updates.mechanic_name !== undefined ? String(updates.mechanic_name || 'Teste Padrão') : existing.mechanicName,
          attribute: updates.attribute !== undefined ? String(updates.attribute || '') : existing.attribute,
          skill: updates.skill !== undefined ? String(updates.skill || '') : existing.skill,
          dt: updates.dt !== undefined ? normalizeInt(updates.dt, 7) : existing.dt,
          mechanicRules: updates.mechanic_rules !== undefined ? String(updates.mechanic_rules || '') : existing.mechanicRules,
          successOutcome: updates.success_outcome !== undefined ? String(updates.success_outcome || '') : existing.successOutcome,
          failureOutcome: updates.failure_outcome !== undefined ? String(updates.failure_outcome || '') : existing.failureOutcome,
        })
        .where(eq(tests.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'items') {
      const [existing] = await db.select().from(items).where(eq(items.id, recordId)).limit(1);
      if (!existing) return { data: { error: 'Registro não encontrado.' }, status: 404 };
      await getSceneWithAccess(existing.sceneId, user, true);
      if (updates.scene_id !== undefined && normalizeId(updates.scene_id, 'Cena') !== existing.sceneId) {
        return { data: { error: 'Não é permitido mover registros entre cenas.' }, status: 400 };
      }
      const poi = await validatePoiScene(
        existing.sceneId,
        updates.poi_id !== undefined ? updates.poi_id : existing.poiId,
      );
      const targetPoiId = poi ? poi.id : null;
      let validatedTestIds: number[] | null = null;
      if (hasItemTestIds) {
        validatedTestIds = await validateItemTestIds(existing.sceneId, targetPoiId, itemTestIdsInput);
      } else {
        const currentLinks = await db.select().from(itemTests).where(eq(itemTests.itemId, recordId));
        await validateItemTestIds(
          existing.sceneId,
          targetPoiId,
          currentLinks.map((l) => l.testId),
        );
      }
      await db.transaction(async (tx) => {
        await tx
          .update(items)
          .set({
            poiId: targetPoiId,
            name: updates.name !== undefined ? String(updates.name || '').trim() || existing.name : existing.name,
            category: updates.category !== undefined ? String(updates.category || 'Pista / Documento') : existing.category,
            description: updates.description !== undefined ? String(updates.description || '') : existing.description,
            collected: updates.collected !== undefined ? normalizeInt(updates.collected, 0) : existing.collected,
          })
          .where(eq(items.id, recordId));
        if (hasItemTestIds && validatedTestIds) {
          await replaceItemTests(recordId, validatedTestIds, tx);
        }
      });
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'npcs') {
      const [existing] = await db.select().from(npcs).where(eq(npcs.id, recordId)).limit(1);
      if (!existing) return { data: { error: 'Registro não encontrado.' }, status: 404 };
      let ownerCampaignId = existing.campaignId;
      if (ownerCampaignId === null && existing.sceneId !== null) {
        const existingScene = await getSceneWithAccess(existing.sceneId, user, true);
        ownerCampaignId = existingScene.campaignId;
      } else if (ownerCampaignId !== null) {
        await requireCampaignOwner(ownerCampaignId, user);
      } else {
        throw new HttpError(404, 'Registro não encontrado.');
      }

      let nextSceneId: number | null = existing.sceneId;
      const sceneChanged = Object.prototype.hasOwnProperty.call(updates, 'scene_id');
      if (sceneChanged) {
        const requestedSceneId = normalizeOptionalId(updates.scene_id, 'Cena');
        if (requestedSceneId !== null) {
          const targetScene = await getSceneWithAccess(requestedSceneId, user, true);
          if (targetScene.campaignId !== ownerCampaignId) {
            return { data: { error: 'Não é permitido mover NPCs entre campanhas.' }, status: 400 };
          }
        }
        nextSceneId = requestedSceneId;
      }

      let resolvedMode = nextSceneId === null ? 'scene' : (appearanceModeInput || existing.appearanceMode);
      let validatedStepIds: number[] | null = null;
      const didChangeScene = nextSceneId !== existing.sceneId;
      if (nextSceneId !== null && (hasStepIds || hasAppearanceMode) && !didChangeScene) {
        let appearanceStepIds: unknown;
        if (hasStepIds) {
          appearanceStepIds = stepIds;
        } else if (appearanceModeInput === 'scene') {
          appearanceStepIds = [];
        } else {
          const apps = await db
            .select()
            .from(npcStepAppearances)
            .where(eq(npcStepAppearances.npcId, recordId));
          appearanceStepIds = apps.map((a) => a.stepId);
        }
        validatedStepIds = await validateNpcStepIds(nextSceneId, appearanceStepIds);
        if (!hasAppearanceMode) {
          resolvedMode = validatedStepIds.length > 0 ? 'steps' : 'scene';
        }
      } else if (didChangeScene) {
        resolvedMode = 'scene';
        validatedStepIds = [];
      }

      const nextImageData =
        updates.image_data !== undefined
          ? normalizeImageData(updates.image_data, 'Imagem da criatura')
          : existing.imageData;
      const nextImagePosition =
        updates.image_position !== undefined
          ? normalizeImagePosition(updates.image_position)
          : existing.imagePosition;
      const nextSheetJson =
        updates.sheet_json !== undefined
          ? normalizeNpcSheetJson(updates.sheet_json)
          : existing.sheetJson;

      await db.transaction(async (tx) => {
        await tx
          .update(npcs)
          .set({
            campaignId: ownerCampaignId,
            sceneId: nextSceneId,
            appearanceMode: resolvedMode,
            name: updates.name !== undefined ? String(updates.name || '').trim() || existing.name : existing.name,
            role: updates.role !== undefined ? String(updates.role || 'Inimigo') : existing.role,
            element: updates.element !== undefined ? String(updates.element || 'Nenhum') : existing.element,
            location: updates.location !== undefined ? String(updates.location || '') : existing.location,
            description: updates.description !== undefined ? String(updates.description || '') : existing.description,
            hpCurrent: updates.hp_current !== undefined ? normalizeInt(updates.hp_current, existing.hpCurrent) : existing.hpCurrent,
            hpMax: updates.hp_max !== undefined ? normalizeInt(updates.hp_max, existing.hpMax) : existing.hpMax,
            pdCurrent: updates.pd_current !== undefined ? normalizeInt(updates.pd_current, existing.pdCurrent) : existing.pdCurrent,
            pdMax: updates.pd_max !== undefined ? normalizeInt(updates.pd_max, existing.pdMax) : existing.pdMax,
            rd: updates.rd !== undefined ? normalizeInt(updates.rd, existing.rd) : existing.rd,
            attrFisico: updates.attr_fisico !== undefined ? normalizeInt(updates.attr_fisico, existing.attrFisico) : existing.attrFisico,
            attrMente: updates.attr_mente !== undefined ? normalizeInt(updates.attr_mente, existing.attrMente) : existing.attrMente,
            attrEmocao: updates.attr_emocao !== undefined ? normalizeInt(updates.attr_emocao, existing.attrEmocao) : existing.attrEmocao,
            skillsJson: updates.skills_json !== undefined ? String(updates.skills_json) : existing.skillsJson,
            stats: updates.stats !== undefined ? String(updates.stats || '') : existing.stats,
            actions: updates.actions !== undefined ? String(updates.actions || '') : existing.actions,
            imageData: nextImageData,
            imagePosition: nextImagePosition,
            sheetJson: nextSheetJson,
          })
          .where(eq(npcs.id, recordId));
        if (nextSceneId === null || didChangeScene) {
          await tx.delete(npcStepAppearances).where(eq(npcStepAppearances.npcId, recordId));
        } else if ((hasStepIds || hasAppearanceMode) && validatedStepIds) {
          await replaceNpcStepAppearances(recordId, nextSceneId, validatedStepIds, resolvedMode, tx);
        }
      });
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'agents') {
      const [existing] = await db.select().from(agents).where(eq(agents.id, recordId)).limit(1);
      if (!existing) return { data: { error: 'Registro não encontrado.' }, status: 404 };
      const isMine = isUserAssignedToAgent(existing, user);
      let isOwner = false;
      if (existing.campaignId !== null) {
        const access = await getCampaignAccess(existing.campaignId, user);
        isOwner = access.isOwner;
      }
      if (!isOwner && !isMine) {
        throw new HttpError(403, 'Você só pode editar a sua própria ficha de personagem.');
      }
      if (existing.campaignId !== null && !isOwner && updates.player_email !== undefined) {
        throw new HttpError(403, 'Apenas o Mestre pode atribuir o jogador desta ficha.');
      }
      if (updates.campaign_id !== undefined) {
        const nextCampId = normalizeOptionalId(updates.campaign_id, 'Campanha');
        if (nextCampId !== existing.campaignId) {
          throw new HttpError(400, 'Use a opção de vincular/desvincular para alterar a campanha do personagem.');
        }
      }
      const nextEmail =
        updates.player_email !== undefined
          ? String(updates.player_email || '').trim().toLowerCase()
          : existing.playerEmail;

      let nextPlayerUserId = existing.playerUserId;
      if (existing.campaignId !== null && updates.player_email !== undefined && nextEmail !== existing.playerEmail.toLowerCase()) {
        nextPlayerUserId = null;
      } else if (isMine && !nextPlayerUserId) {
        nextPlayerUserId = user.id;
      }

      await db
        .update(agents)
        .set({
          playerEmail: nextEmail,
          playerUserId: nextPlayerUserId,
          name: updates.name !== undefined ? String(updates.name || '').trim() || existing.name : existing.name,
          accentColor: updates.accent_color !== undefined ? String(updates.accent_color || existing.accentColor) : existing.accentColor,
          softColor: updates.soft_color !== undefined ? String(updates.soft_color || existing.softColor) : existing.softColor,
          portraitData: updates.portrait_data !== undefined ? String(updates.portrait_data || '') : existing.portraitData,
          dataJson: updates.data_json !== undefined ? String(updates.data_json) : existing.dataJson,
        })
        .where(eq(agents.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'board_tokens') {
      const [existing] = await db.select().from(boardTokens).where(eq(boardTokens.id, recordId)).limit(1);
      if (!existing) return { data: { error: 'Registro não encontrado.' }, status: 404 };
      const scene = await getSceneWithAccess(existing.sceneId, user, false);
      const { isOwner } = await getCampaignAccess(scene.campaignId, user);

      if (!isOwner) {
        if (existing.entityType !== 'agent') {
          throw new HttpError(403, 'Apenas o Mestre pode mover tokens de NPCs.');
        }
        const [agent] = await db.select().from(agents).where(eq(agents.id, existing.entityId)).limit(1);
        if (!agent || !isUserAssignedToAgent(agent, user)) {
          throw new HttpError(403, 'Você só pode mover o token do seu próprio agente.');
        }
        const allowedPlayerFields = new Set(['x', 'y', 'light_json']);
        if (Object.keys(updates).some((k) => !allowedPlayerFields.has(k))) {
          throw new HttpError(403, 'Jogadores só podem mover ou ajustar a luz do seu próprio token.');
        }
      }

      const nextSceneId = updates.scene_id !== undefined ? updates.scene_id : existing.sceneId;
      const nextEntityType = updates.entity_type !== undefined ? updates.entity_type : existing.entityType;
      const nextEntityId = updates.entity_id !== undefined ? updates.entity_id : existing.entityId;
      const validated = await validateBoardToken(nextSceneId, nextEntityType, nextEntityId);
      const nextX = updates.x !== undefined ? normalizeCoordinate(updates.x, 'Posição horizontal') : existing.x;
      const nextY = updates.y !== undefined ? normalizeCoordinate(updates.y, 'Posição vertical') : existing.y;
      const nextLocked = updates.locked !== undefined ? normalizeBoolean(updates.locked, 'Estado de bloqueio do token') : existing.locked;

      if (nextLocked === 1) {
        if (
          (updates.x !== undefined && Number(nextX) !== Number(existing.x)) ||
          (updates.y !== undefined && Number(nextY) !== Number(existing.y))
        ) {
          return { data: { error: 'Destrave o elemento antes de mover sua posição.' }, status: 400 };
        }
      }

      const nextHidden = updates.is_hidden !== undefined
        ? normalizeBoolean(updates.is_hidden, 'Ocultação do token')
        : existing.isHidden;
      const nextImagePos = updates.image_position !== undefined
        ? (['center', 'top', 'bottom', 'left', 'right'].includes(String(updates.image_position))
            ? String(updates.image_position)
            : 'center')
        : existing.imagePosition;

      await db
        .update(boardTokens)
        .set({
          sceneId: validated.sceneId,
          entityType: String(nextEntityType),
          entityId: validated.entityId,
          x: nextX,
          y: nextY,
          imageData: updates.image_data !== undefined ? normalizeImageData(updates.image_data, 'Imagem do token') : existing.imageData,
          locked: nextLocked,
          isHidden: nextHidden,
          imagePosition: nextImagePos,
          lightJson: updates.light_json !== undefined ? normalizeTokenLightJson(updates.light_json) : existing.lightJson,
        })
        .where(eq(boardTokens.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'board_markers') {
      const [existing] = await db.select().from(boardMarkers).where(eq(boardMarkers.id, recordId)).limit(1);
      if (!existing) return { data: { error: 'Registro não encontrado.' }, status: 404 };
      await getSceneWithAccess(existing.sceneId, user, true);

      const nextSceneId = updates.scene_id !== undefined ? updates.scene_id : existing.sceneId;
      const nextTargetType = updates.target_type !== undefined ? updates.target_type : existing.targetType;
      const nextTargetId = updates.target_id !== undefined ? updates.target_id : existing.targetId;
      const validated = await validateBoardMarker(nextSceneId, nextTargetType, nextTargetId);
      const nextX = updates.x !== undefined ? normalizeCoordinate(updates.x, 'Posição horizontal') : existing.x;
      const nextY = updates.y !== undefined ? normalizeCoordinate(updates.y, 'Posição vertical') : existing.y;
      const nextLocked = updates.locked !== undefined ? normalizeBoolean(updates.locked, 'Estado de bloqueio do marcador') : existing.locked;

      if (nextLocked === 1) {
        if (
          (updates.x !== undefined && Number(nextX) !== Number(existing.x)) ||
          (updates.y !== undefined && Number(nextY) !== Number(existing.y))
        ) {
          return { data: { error: 'Destrave o elemento antes de mover sua posição.' }, status: 400 };
        }
      }

      const nextHidden = updates.is_hidden !== undefined
        ? normalizeBoolean(updates.is_hidden, 'Ocultação do marcador')
        : existing.isHidden;

      await db
        .update(boardMarkers)
        .set({
          sceneId: validated.sceneId,
          targetType: String(nextTargetType),
          targetId: validated.targetId,
          x: nextX,
          y: nextY,
          label: updates.label !== undefined ? String(updates.label || '') : existing.label,
          locked: nextLocked,
          isHidden: nextHidden,
        })
        .where(eq(boardMarkers.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'scene_media') {
      const [existing] = await db.select().from(sceneMedia).where(eq(sceneMedia.id, recordId)).limit(1);
      if (!existing) return { data: { error: 'Mídia não encontrada.' }, status: 404 };
      await getSceneWithAccess(existing.sceneId, user, true);
      const nextTitle =
        updates.title !== undefined
          ? (typeof updates.title === 'string' && updates.title.trim() && updates.title.trim().length <= 200
              ? updates.title.trim()
              : (() => {
                  throw new HttpError(400, 'O título da mídia deve ter de 1 a 200 caracteres.');
                })())
          : existing.title;
      const existingLayer = normalizeBoardLayer(existing.layer, 'prop');
      const nextLayer = updates.layer !== undefined ? normalizeBoardLayer(updates.layer, existingLayer) : existingLayer;
      const nextFolder =
        updates.folder !== undefined
          ? normalizeFolderName(updates.folder, true)
          : nextLayer !== existingLayer
            ? ''
            : existing.folder;
      const nextDataUrl =
        updates.data_url !== undefined
          ? (existing.kind === 'image'
              ? (() => {
                  const validated = normalizeImageData(updates.data_url, 'Imagem');
                  if (!validated) throw new HttpError(400, 'A imagem é obrigatória.');
                  return validated;
                })()
              : (() => {
                  throw new HttpError(400, 'Não é possível recortar um vídeo.');
                })())
          : existing.dataUrl;
      await db.transaction(async (tx) => {
        if (nextFolder) {
          await tx
            .insert(mediaFolders)
            .values({ sceneId: existing.sceneId, layer: nextLayer, name: nextFolder })
            .onConflictDoNothing({ target: [mediaFolders.sceneId, mediaFolders.layer, mediaFolders.name] });
        }
        await tx
          .update(sceneMedia)
          .set({ title: nextTitle, layer: nextLayer, folder: nextFolder, dataUrl: nextDataUrl })
          .where(eq(sceneMedia.id, recordId));
      });
      return { data: { ok: true, title: nextTitle, layer: nextLayer, folder: nextFolder }, status: 200 };
    }

    if (table === 'media_folders') {
      const [existing] = await db.select().from(mediaFolders).where(eq(mediaFolders.id, recordId)).limit(1);
      if (!existing) return { data: { error: 'Pasta não encontrada.' }, status: 404 };
      await getSceneWithAccess(existing.sceneId, user, true);
      const existingLayer = normalizeBoardLayer(existing.layer, 'prop');
      const nextLayer = updates.layer !== undefined ? normalizeBoardLayer(updates.layer, existingLayer) : existingLayer;
      const nextName = updates.name !== undefined ? normalizeFolderName(updates.name, false) : existing.name;
      if (nextName !== existing.name || nextLayer !== existingLayer) {
        const conflict = await db
          .select({ id: mediaFolders.id })
          .from(mediaFolders)
          .where(
            and(
              eq(mediaFolders.sceneId, existing.sceneId),
              eq(mediaFolders.layer, nextLayer),
              eq(mediaFolders.name, nextName),
            ),
          )
          .limit(1);
        if (conflict.length > 0) {
          throw new HttpError(409, 'Já existe uma pasta com este nome nesta camada.');
        }
      }
      await db.transaction(async (tx) => {
        await tx
          .update(mediaFolders)
          .set({ name: nextName, layer: nextLayer })
          .where(eq(mediaFolders.id, recordId));
        await tx
          .update(sceneMedia)
          .set({ folder: nextName, layer: nextLayer })
          .where(
            and(
              eq(sceneMedia.sceneId, existing.sceneId),
              eq(sceneMedia.layer, existingLayer),
              eq(sceneMedia.folder, existing.name),
            ),
          );
      });
      return { data: { ok: true, name: nextName, layer: nextLayer }, status: 200 };
    }

    if (table === 'board_props') {
      const [existing] = await db.select().from(boardProps).where(eq(boardProps.id, recordId)).limit(1);
      if (!existing) return { data: { error: 'Objeto não encontrado.' }, status: 404 };
      await getSceneWithAccess(existing.sceneId, user, true);
      const nextX = updates.x !== undefined ? normalizeCoordinate(updates.x, 'Posição horizontal') : existing.x;
      const nextY = updates.y !== undefined ? normalizeCoordinate(updates.y, 'Posição vertical') : existing.y;
      const nextLocked = updates.locked !== undefined ? normalizeBoolean(updates.locked, 'Estado de bloqueio do objeto') : existing.locked;
      if (nextLocked === 1) {
        if (
          (updates.x !== undefined && Number(nextX) !== Number(existing.x)) ||
          (updates.y !== undefined && Number(nextY) !== Number(existing.y))
        ) {
          return { data: { error: 'Destrave o elemento antes de mover sua posição.' }, status: 400 };
        }
      }
      const nextHidden = updates.is_hidden !== undefined ? normalizeBoolean(updates.is_hidden, 'Ocultação do objeto') : existing.isHidden;
      const nextScale = updates.scale !== undefined ? normalizePropScale(updates.scale) : existing.scale;
      const nextFacing = updates.facing_mode !== undefined ? normalizeFacingMode(updates.facing_mode) : existing.facingMode;
      const nextLayer =
        updates.layer !== undefined
          ? normalizeBoardLayer(updates.layer, normalizeBoardLayer(existing.layer, 'prop'))
          : normalizeBoardLayer(existing.layer, 'prop');
      const nextLabel =
        updates.label !== undefined
          ? String(updates.label || 'Objeto').trim().slice(0, 120) || 'Objeto'
          : existing.label;
      const nextImageData =
        updates.image_data !== undefined
          ? (() => {
              const validated = normalizeImageData(updates.image_data, 'Imagem do objeto');
              if (!validated) throw new HttpError(400, 'A imagem do objeto é obrigatória.');
              return validated;
            })()
          : existing.imageData;

      const nextLightJson =
        updates.light_json !== undefined
          ? normalizeTokenLightJson(updates.light_json)
          : existing.lightJson;

      await db
        .update(boardProps)
        .set({
          label: nextLabel,
          layer: nextLayer,
          x: nextX,
          y: nextY,
          imageData: nextImageData,
          scale: nextScale,
          facingMode: nextFacing,
          locked: nextLocked,
          isHidden: nextHidden,
          lightJson: nextLightJson,
        })
        .where(eq(boardProps.id, recordId));
      return { data: { ok: true, layer: nextLayer, light_json: nextLightJson }, status: 200 };
    }

    if (table === 'library_entries') {
      const [existing] = await db.select().from(libraryEntries).where(eq(libraryEntries.id, recordId)).limit(1);
      if (!existing) return { data: { error: 'Registro não encontrado.' }, status: 404 };
      if (existing.userId !== user.id) {
        throw new HttpError(403, 'Você só pode editar suas próprias entradas da biblioteca.');
      }
      const nextName =
        updates.name !== undefined
          ? (typeof updates.name === 'string' && updates.name.trim()
              ? updates.name.trim().slice(0, 140)
              : (() => {
                  throw new HttpError(400, 'Informe o nome do item ou magia.');
                })())
          : existing.name;
      const nextSystem = updates.system !== undefined ? normalizeLibrarySystem(updates.system) : normalizeLibrarySystem(existing.system);
      const nextKind = updates.kind !== undefined ? normalizeLibraryKind(updates.kind) : normalizeLibraryKind(existing.kind);
      const nextCategory = updates.category !== undefined ? String(updates.category || '').trim().slice(0, 80) : existing.category;
      const nextSummary = updates.summary !== undefined ? String(updates.summary || '').trim().slice(0, 4000) : existing.summary;
      const nextMetaJson = updates.meta_json !== undefined ? normalizeLibraryMetaJson(updates.meta_json) : existing.metaJson;

      await db
        .update(libraryEntries)
        .set({
          system: nextSystem,
          kind: nextKind,
          name: nextName,
          category: nextCategory,
          metaJson: nextMetaJson,
          summary: nextSummary,
          updatedAt: new Date(),
        })
        .where(eq(libraryEntries.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    return { data: { error: 'Tabela inválida' }, status: 400 };
  } catch (error) {
    wrapDbError(`handlePut(${routePath})`, error);
  }
}

export async function handleDelete(routePath: string, user: DbUser) {
  try {
    const parts = routePath.split('/').filter(Boolean);
    if (parts.length === 3 && parts[0] === 'api' && parts[1] === 'campaign_sounds') {
      const soundId = normalizeId(parts[2], 'Áudio');
      const [sound] = await db.select().from(campaignSounds).where(eq(campaignSounds.id, soundId)).limit(1);
      if (!sound) return { data: { error: 'Áudio não encontrado.' }, status: 404 };
      await requireCampaignOwner(sound.campaignId, user);
      await db.delete(campaignSounds).where(eq(campaignSounds.id, soundId));
      return { data: { ok: true }, status: 200 };
    }

    if (parts.length === 3 && parts[0] === 'api' && parts[1] === 'scene_media') {
      const mediaId = normalizeId(parts[2], 'Mídia');
      const [media] = await db.select().from(sceneMedia).where(eq(sceneMedia.id, mediaId)).limit(1);
      if (!media) return { data: { error: 'Mídia não encontrada.' }, status: 404 };
      await assertSceneAccess(media.sceneId, user, true);
      await db.transaction(async (tx) => {
        if (media.kind === 'image' && media.dataUrl) {
          await tx
            .update(boardProps)
            .set({ imageData: media.dataUrl, mediaId: null })
            .where(and(eq(boardProps.mediaId, mediaId), eq(boardProps.imageData, '')));
        }
        await tx.delete(sceneMedia).where(eq(sceneMedia.id, mediaId));
      });
      return { data: { ok: true }, status: 200 };
    }

    const parsed = parseRecordRoute(routePath);
    if ('error' in parsed && parsed.error) return parsed.error;
    const { table, recordId } = parsed as { table: string; recordId: number };

    if (table === 'campaigns') {
      await requireCampaignOwner(recordId, user);
      await db.delete(campaigns).where(eq(campaigns.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'scenes') {
      await getSceneWithAccess(recordId, user, true);
      await db.transaction(async (tx) => {
        await tx
          .delete(boardMarkers)
          .where(and(eq(boardMarkers.targetType, 'scene'), eq(boardMarkers.targetId, recordId)));
        await tx.delete(scenes).where(eq(scenes.id, recordId));
      });
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'scene_steps') {
      const [step] = await db.select().from(sceneSteps).where(eq(sceneSteps.id, recordId)).limit(1);
      if (!step) return { data: { ok: true }, status: 200 };
      await getSceneWithAccess(step.sceneId, user, true);
      await db.transaction(async (tx) => {
        const stepPois = await tx.select({ id: pois.id }).from(pois).where(eq(pois.stepId, recordId));
        const poiIds = stepPois.map((p) => p.id);
        if (poiIds.length > 0) {
          const poiItems = await tx.select({ id: items.id }).from(items).where(inArray(items.poiId, poiIds));
          const itemIds = poiItems.map((i) => i.id);
          if (itemIds.length > 0) {
            await tx.delete(boardMarkers).where(and(eq(boardMarkers.targetType, 'item'), inArray(boardMarkers.targetId, itemIds)));
            await tx.delete(items).where(inArray(items.id, itemIds));
          }
          await tx.delete(tests).where(inArray(tests.poiId, poiIds));
          await tx.delete(boardMarkers).where(and(eq(boardMarkers.targetType, 'poi'), inArray(boardMarkers.targetId, poiIds)));
          await tx.delete(pois).where(inArray(pois.id, poiIds));
        }
        await tx.delete(tests).where(eq(tests.stepId, recordId));
        await tx.delete(sceneSteps).where(eq(sceneSteps.id, recordId));
      });
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'pois') {
      const [poi] = await db.select().from(pois).where(eq(pois.id, recordId)).limit(1);
      if (!poi) return { data: { ok: true }, status: 200 };
      await getSceneWithAccess(poi.sceneId, user, true);
      await db.transaction(async (tx) => {
        const poiItems = await tx.select({ id: items.id }).from(items).where(eq(items.poiId, recordId));
        const itemIds = poiItems.map((i) => i.id);
        if (itemIds.length > 0) {
          await tx.delete(boardMarkers).where(and(eq(boardMarkers.targetType, 'item'), inArray(boardMarkers.targetId, itemIds)));
          await tx.delete(items).where(inArray(items.id, itemIds));
        }
        await tx.delete(tests).where(eq(tests.poiId, recordId));
        await tx.delete(boardMarkers).where(and(eq(boardMarkers.targetType, 'poi'), eq(boardMarkers.targetId, recordId)));
        await tx.delete(pois).where(eq(pois.id, recordId));
      });
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'tests') {
      const [testRow] = await db.select().from(tests).where(eq(tests.id, recordId)).limit(1);
      if (!testRow) return { data: { ok: true }, status: 200 };
      await getSceneWithAccess(testRow.sceneId, user, true);
      await db.delete(tests).where(eq(tests.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'items') {
      const [item] = await db.select().from(items).where(eq(items.id, recordId)).limit(1);
      if (!item) return { data: { ok: true }, status: 200 };
      await getSceneWithAccess(item.sceneId, user, true);
      await db.transaction(async (tx) => {
        await tx.delete(boardMarkers).where(and(eq(boardMarkers.targetType, 'item'), eq(boardMarkers.targetId, recordId)));
        await tx.delete(items).where(eq(items.id, recordId));
      });
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'npcs') {
      const [npc] = await db.select().from(npcs).where(eq(npcs.id, recordId)).limit(1);
      if (!npc) return { data: { ok: true }, status: 200 };
      if (npc.campaignId !== null) {
        await requireCampaignOwner(npc.campaignId, user);
      } else if (npc.sceneId !== null) {
        await getSceneWithAccess(npc.sceneId, user, true);
      }
      await db.transaction(async (tx) => {
        await tx.delete(boardTokens).where(and(eq(boardTokens.entityType, 'npc'), eq(boardTokens.entityId, recordId)));
        await tx.delete(npcs).where(eq(npcs.id, recordId));
      });
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'agents') {
      const [agent] = await db.select().from(agents).where(eq(agents.id, recordId)).limit(1);
      if (!agent) return { data: { ok: true }, status: 200 };
      if (agent.campaignId === null) {
        if (!isUserAssignedToAgent(agent, user)) {
          throw new HttpError(403, 'Você só pode excluir o seu próprio personagem.');
        }
      } else {
        await requireCampaignOwner(agent.campaignId, user);
      }
      await db.transaction(async (tx) => {
        await tx.delete(boardTokens).where(and(eq(boardTokens.entityType, 'agent'), eq(boardTokens.entityId, recordId)));
        await tx.delete(agents).where(eq(agents.id, recordId));
      });
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'scene_links') {
      const [link] = await db.select().from(sceneLinks).where(eq(sceneLinks.id, recordId)).limit(1);
      if (!link) return { data: { ok: true }, status: 200 };
      await requireCampaignOwner(link.campaignId, user);
      await db.delete(sceneLinks).where(eq(sceneLinks.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'scene_branches') {
      const [branch] = await db.select().from(sceneBranches).where(eq(sceneBranches.id, recordId)).limit(1);
      if (!branch) return { data: { ok: true }, status: 200 };
      await requireCampaignOwner(branch.campaignId, user);
      await db.delete(sceneBranches).where(eq(sceneBranches.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'board_tokens') {
      const [token] = await db.select().from(boardTokens).where(eq(boardTokens.id, recordId)).limit(1);
      if (!token) return { data: { ok: true }, status: 200 };
      await getSceneWithAccess(token.sceneId, user, true);
      await db.delete(boardTokens).where(eq(boardTokens.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'board_markers') {
      const [marker] = await db.select().from(boardMarkers).where(eq(boardMarkers.id, recordId)).limit(1);
      if (!marker) return { data: { ok: true }, status: 200 };
      await getSceneWithAccess(marker.sceneId, user, true);
      await db.delete(boardMarkers).where(eq(boardMarkers.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'board_props') {
      const [prop] = await db.select().from(boardProps).where(eq(boardProps.id, recordId)).limit(1);
      if (!prop) return { data: { ok: true }, status: 200 };
      await getSceneWithAccess(prop.sceneId, user, true);
      await db.delete(boardProps).where(eq(boardProps.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'media_folders') {
      const [folder] = await db.select().from(mediaFolders).where(eq(mediaFolders.id, recordId)).limit(1);
      if (!folder) return { data: { ok: true }, status: 200 };
      await getSceneWithAccess(folder.sceneId, user, true);
      const folderLayer = normalizeBoardLayer(folder.layer, 'prop');
      await db.transaction(async (tx) => {
        await tx
          .update(sceneMedia)
          .set({ folder: '' })
          .where(
            and(
              eq(sceneMedia.sceneId, folder.sceneId),
              eq(sceneMedia.layer, folderLayer),
              eq(sceneMedia.folder, folder.name)
            )
          );
        await tx.delete(mediaFolders).where(eq(mediaFolders.id, recordId));
      });
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'campaign_note_items') {
      const [existing] = await db.select().from(campaignNoteItems).where(eq(campaignNoteItems.id, recordId)).limit(1);
      if (!existing) return { data: { ok: true }, status: 200 };
      await requireCampaignOwner(existing.campaignId, user);
      await db.delete(campaignNoteItems).where(eq(campaignNoteItems.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'campaign_combats') {
      const [existing] = await db.select().from(campaignCombats).where(eq(campaignCombats.id, recordId)).limit(1);
      if (!existing) return { data: { ok: true }, status: 200 };
      await requireCampaignOwner(existing.campaignId, user);
      await db.delete(campaignCombats).where(eq(campaignCombats.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    if (table === 'library_entries') {
      const [existing] = await db.select().from(libraryEntries).where(eq(libraryEntries.id, recordId)).limit(1);
      if (!existing) return { data: { ok: true }, status: 200 };
      if (existing.userId !== user.id) {
        throw new HttpError(403, 'Você só pode excluir suas próprias entradas da biblioteca.');
      }
      await db.delete(libraryEntries).where(eq(libraryEntries.id, recordId));
      return { data: { ok: true }, status: 200 };
    }

    return { data: { error: 'Tabela inválida' }, status: 400 };
  } catch (error) {
    wrapDbError(`handleDelete(${routePath})`, error);
  }
}
