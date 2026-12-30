// =========================================================================
// UTILITÁRIOS PUROS DO WORKSPACE E RÉGUA DO TABULEIRO
// =========================================================================
function computeBoardRulerMetrics(start, end, gridStepPx, metersPerSquare = 1) {
  if (
    !start ||
    !end ||
    typeof start.x !== "number" ||
    typeof start.y !== "number" ||
    typeof end.x !== "number" ||
    typeof end.y !== "number" ||
    !Number.isFinite(start.x) ||
    !Number.isFinite(start.y) ||
    !Number.isFinite(end.x) ||
    !Number.isFinite(end.y)
  ) {
    return {
      distancePx: 0,
      squares: 0,
      meters: 0,
      midX: 0,
      midY: 0,
      label: "0,0 m · 0,0 q"
    };
  }

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const distancePx = Math.hypot(dx, dy);
  const safeStep = Number.isFinite(gridStepPx) && gridStepPx > 0 ? gridStepPx : 48;
  const safeScale = Number.isFinite(metersPerSquare) && metersPerSquare > 0 ? metersPerSquare : 1;
  const squares = distancePx / safeStep;
  const meters = squares * safeScale;
  const formatDecimal = (value) => value.toFixed(1).replace(".", ",");

  return {
    distancePx,
    squares,
    meters,
    midX: (start.x + end.x) / 2,
    midY: (start.y + end.y) / 2,
    label: `${formatDecimal(meters)} m · ${formatDecimal(squares)} q`
  };
}

function formatTestMetaText(test) {
  if (!test || typeof test !== "object") return "";
  const parts = [];
  if (test.attribute || test.skill) {
    const attrSkill = [test.attribute, test.skill].filter(Boolean).join(" + ");
    if (attrSkill) parts.push(attrSkill);
  }
  if (test.mechanic_key && test.mechanic_key !== "padrao" && test.mechanic_name) {
    parts.push(String(test.mechanic_name));
  }
  return parts.join(" · ");
}

function computeNpcAbilityMod(score) {
  const n = Number(score);
  if (!Number.isFinite(n)) return 0;
  return Math.floor((n - 10) / 2);
}

function formatNpcSignedMod(mod) {
  const n = Number(mod) || 0;
  return n >= 0 ? `+${n}` : String(n);
}

function isDndNpc(npc, campaignSystem = "") {
  if (npc && npc.sheet_json) {
    try {
      const parsed = typeof npc.sheet_json === "string" ? JSON.parse(npc.sheet_json) : npc.sheet_json;
      if (parsed && parsed.system === "dnd_2024") return true;
      if (parsed && parsed.system === "ordem_v2") return false;
    } catch {
      // ignora JSON inválido e cai no sistema da campanha
    }
  }
  return campaignSystem === "dnd_2024";
}

function formatNpcMetaText(npc, playerView = false, campaignSystem = "") {
  if (!npc || typeof npc !== "object") return "";
  if (isDndNpc(npc, campaignSystem)) {
    const sheet = typeof parseNpcSheetData === "function" ? parseNpcSheetData(npc.sheet_json) : {};
    const parts = [];
    if (npc.role) parts.push(String(npc.role));
    if (sheet.creature_type) parts.push(String(sheet.creature_type));
    if (!playerView && sheet.vd) parts.push(String(sheet.vd));
    if (!playerView && sheet.defesa) parts.push(`CA ${sheet.defesa}`);
    if (npc.location) parts.push(String(npc.location));
    return parts.join(" · ");
  }
  const parts = [];
  if (npc.role) parts.push(String(npc.role));
  if (npc.element && npc.element !== "Nenhum") parts.push(String(npc.element));
  if (!playerView && npc.rd !== undefined && npc.rd !== null) {
    parts.push(`RD ${Number(npc.rd) || 0}`);
  }
  if (npc.location) parts.push(String(npc.location));
  return parts.join(" · ");
}

function formatPoiStatusParts(poi) {
  if (!poi || typeof poi !== "object") return [];
  const parts = [poi.poi_type === "Local" ? "Local" : "Objeto"];
  if (poi.discovered) parts.push("Inspecionado");
  if (Number(poi.is_hidden) === 1) parts.push("Oculto");
  return parts;
}

function computeDioramaTokenDepth(yPct, isSelected = false, isMarker = false) {
  const clamped = Number.isFinite(Number(yPct))
    ? Math.max(0, Math.min(100, Number(yPct)))
    : 50;
  const baseDepth = 10 + Math.round(clamped * 2) + (isMarker ? 1 : 0);
  return isSelected ? baseDepth + 300 : baseDepth;
}

function isMobileDrawerViewport(width) {
  const w = Number(width);
  return Number.isFinite(w) && w > 0 && w <= 900;
}

function clampBoardContextMenuPosition(
  clientX,
  clientY,
  viewportWidth,
  viewportHeight,
  menuWidth = 204,
  menuHeight = 320
) {
  const vw = Number.isFinite(Number(viewportWidth)) && viewportWidth > 0 ? Number(viewportWidth) : 1280;
  const vh = Number.isFinite(Number(viewportHeight)) && viewportHeight > 0 ? Number(viewportHeight) : 720;
  const maxX = Math.max(8, vw - menuWidth - 8);
  const maxY = Math.max(8, vh - menuHeight - 8);
  const rawX = Number.isFinite(Number(clientX)) ? Number(clientX) : 8;
  const rawY = Number.isFinite(Number(clientY)) ? Number(clientY) : 8;
  return {
    x: Math.round(Math.max(8, Math.min(rawX, maxX))),
    y: Math.round(Math.max(8, Math.min(rawY, maxY)))
  };
}

function normalizeBoardYaw(yawDeg) {
  const num = Number(yawDeg);
  if (!Number.isFinite(num)) return 0;
  return ((Math.round(num) % 360) + 360) % 360;
}

function clampBoardTilt(tiltDeg) {
  const num = Number(tiltDeg);
  if (!Number.isFinite(num)) return 54;
  return Math.max(24, Math.min(72, Math.round(num)));
}

function computeDioramaStandeePitch(tiltDeg) {
  const tilt = clampBoardTilt(tiltDeg);
  return -tilt;
}

function stepBoardZoom(currentZoom, delta, min = 0.5, max = 3) {
  const base = Number.isFinite(Number(currentZoom)) ? Number(currentZoom) : 1;
  const step = Number.isFinite(Number(delta)) ? Number(delta) : 0;
  const next = Math.round((base + step) * 100) / 100;
  return Math.max(min, Math.min(max, next));
}

function parseSceneBranchTargets(raw) {
  let list = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  }
  const seen = new Set();
  const normalized = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const sceneId = Number(entry.scene_id);
    if (!Number.isInteger(sceneId) || sceneId <= 0 || seen.has(sceneId)) continue;
    seen.add(sceneId);
    normalized.push({
      scene_id: sceneId,
      label: String(entry.label || "").trim().slice(0, 120)
    });
  }
  return normalized;
}

function computeFlowEdgeCurve(fromRect, toRect) {
  const fx = Number(fromRect?.x) || 0;
  const fy = Number(fromRect?.y) || 0;
  const fw = Math.max(1, Number(fromRect?.w) || 240);
  const fh = Math.max(1, Number(fromRect?.h) || 136);
  const tx = Number(toRect?.x) || 0;
  const ty = Number(toRect?.y) || 0;
  const tw = Math.max(1, Number(toRect?.w) || 240);
  const th = Math.max(1, Number(toRect?.h) || 136);

  const fcx = fx + fw / 2;
  const fcy = fy + fh / 2;
  const tcx = tx + tw / 2;
  const tcy = ty + th / 2;
  const dx = tcx - fcx;
  const dy = tcy - fcy;

  let sx = fcx;
  let sy = fcy;
  let ex = tcx;
  let ey = tcy;
  let c1x = fcx;
  let c1y = fcy;
  let c2x = tcx;
  let c2y = tcy;

  if (Math.abs(dx) >= Math.abs(dy)) {
    const dir = dx >= 0 ? 1 : -1;
    sx = fcx + dir * (fw / 2);
    sy = fcy;
    ex = tcx - dir * (tw / 2 + 4);
    ey = tcy;
    const bend = Math.max(44, Math.min(180, Math.abs(ex - sx) * 0.45));
    c1x = sx + dir * bend;
    c1y = sy;
    c2x = ex - dir * bend;
    c2y = ey;
  } else {
    const dir = dy >= 0 ? 1 : -1;
    sx = fcx;
    sy = fcy + dir * (fh / 2);
    ex = tcx;
    ey = tcy - dir * (th / 2 + 4);
    const bend = Math.max(40, Math.min(160, Math.abs(ey - sy) * 0.45));
    c1x = sx;
    c1y = sy + dir * bend;
    c2x = ex;
    c2y = ey - dir * bend;
  }

  const r = (n) => Math.round(n * 10) / 10;
  const midX = r(0.125 * sx + 0.375 * c1x + 0.375 * c2x + 0.125 * ex);
  const midY = r(0.125 * sy + 0.375 * c1y + 0.375 * c2y + 0.125 * ey);
  return {
    path: `M ${r(sx)} ${r(sy)} C ${r(c1x)} ${r(c1y)}, ${r(c2x)} ${r(c2y)}, ${r(ex)} ${r(ey)}`,
    midX,
    midY
  };
}

var BOARD_LAYER_ORDER = ["map", "terrain", "prop", "character", "overlay"];

var BOARD_LAYER_META = {
  map: { key: "map", label: "Mapa", shortLabel: "Mapa", icon: "map", z2d: 100, z3d: 100 },
  terrain: { key: "terrain", label: "Terreno", shortLabel: "Terreno", icon: "floor", z2d: 200, z3d: 300 },
  prop: { key: "prop", label: "Objetos", shortLabel: "Objetos", icon: "prop", z2d: 300, z3d: 500 },
  character: { key: "character", label: "Personagens", shortLabel: "Person.", icon: "character", z2d: 400, z3d: 700 },
  overlay: { key: "overlay", label: "Sobreposto", shortLabel: "Sobrep.", icon: "overlay", z2d: 500, z3d: 900 }
};

function normalizeBoardLayerClient(layer, fallback = "prop") {
  const clean = String(layer || "").trim().toLowerCase();
  return BOARD_LAYER_META[clean] ? clean : (BOARD_LAYER_META[fallback] ? fallback : "prop");
}

function computeBoardDioramaDepth(xPct, yPct, yawDeg = 0, isSelected = false, isMarker = false) {
  const x = Number.isFinite(Number(xPct)) ? Math.max(0, Math.min(100, Number(xPct))) : 50;
  const y = Number.isFinite(Number(yPct)) ? Math.max(0, Math.min(100, Number(yPct))) : 50;
  const rad = (normalizeBoardYaw(yawDeg) * Math.PI) / 180;
  const screenDepth = (x - 50) * Math.sin(rad) + (y - 50) * Math.cos(rad);
  const baseDepth = 160 + Math.round(screenDepth * 2) + (isMarker ? 1 : 0);
  return isSelected ? baseDepth + 400 : Math.max(10, baseDepth);
}

function computeBoardElementZIndex(
  layer,
  isDiorama = false,
  xPct = 50,
  yPct = 50,
  yawDeg = 0,
  isSelected = false,
  isMarker = false
) {
  const safeLayer = normalizeBoardLayerClient(layer, "prop");
  const meta = BOARD_LAYER_META[safeLayer];
  if (isMarker) {
    if (!isDiorama) return isSelected ? 670 : 650;
    const x = Number.isFinite(Number(xPct)) ? Math.max(0, Math.min(100, Number(xPct))) : 50;
    const y = Number.isFinite(Number(yPct)) ? Math.max(0, Math.min(100, Number(yPct))) : 50;
    const rad = (normalizeBoardYaw(yawDeg) * Math.PI) / 180;
    const screenDepth = (x - 50) * Math.sin(rad) + (y - 50) * Math.cos(rad);
    return 1150 + Math.round(screenDepth) + 75 + (isSelected ? 4 : 0);
  }
  if (!isDiorama) {
    return meta.z2d + (isSelected ? 20 : 0);
  }
  const x = Number.isFinite(Number(xPct)) ? Math.max(0, Math.min(100, Number(xPct))) : 50;
  const y = Number.isFinite(Number(yPct)) ? Math.max(0, Math.min(100, Number(yPct))) : 50;
  const rad = (normalizeBoardYaw(yawDeg) * Math.PI) / 180;
  const screenDepth = (x - 50) * Math.sin(rad) + (y - 50) * Math.cos(rad);
  return meta.z3d + Math.round(screenDepth) + 75 + (isSelected ? 2 : 0);
}

function computeStandeeFacingTowardAgents(item, agentTokens, yawDeg = 0) {
  const mode = String(item?.facing_mode || "auto").toLowerCase();
  if (mode === "left") {
    return { flipX: true, angleDeg: 180, targetId: null, screenDx: -1, distance: 0 };
  }
  if (mode === "right") {
    return { flipX: false, angleDeg: 0, targetId: null, screenDx: 1, distance: 0 };
  }
  const ix = Number(item?.x);
  const iy = Number(item?.y);
  if (!Number.isFinite(ix) || !Number.isFinite(iy) || !Array.isArray(agentTokens) || !agentTokens.length) {
    return { flipX: false, angleDeg: 0, targetId: null, screenDx: 0, distance: Infinity };
  }

  let nearest = null;
  let nearestDist = Infinity;
  for (const agent of agentTokens) {
    if (!agent || (item.entity_type === "agent" && agent.id === item.id)) continue;
    const ax = Number(agent.x);
    const ay = Number(agent.y);
    if (!Number.isFinite(ax) || !Number.isFinite(ay)) continue;
    const dist = Math.hypot(ax - ix, ay - iy);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearest = { id: agent.id ?? null, dx: ax - ix, dy: ay - iy };
    }
  }
  if (!nearest) {
    return { flipX: false, angleDeg: 0, targetId: null, screenDx: 0, distance: Infinity };
  }

  const rad = (normalizeBoardYaw(yawDeg) * Math.PI) / 180;
  const screenDx = nearest.dx * Math.cos(rad) - nearest.dy * Math.sin(rad);
  const angleDeg = (Math.atan2(nearest.dy, nearest.dx) * 180) / Math.PI;
  const flipX = screenDx < -0.25;
  return {
    flipX,
    angleDeg,
    targetId: nearest.id,
    screenDx,
    distance: nearestDist
  };
}

function collectMediaFolderNames(folders, mediaItems, layer = null) {
  const targetLayer = layer ? normalizeBoardLayerClient(layer, "prop") : null;
  const names = new Set();
  for (const folder of Array.isArray(folders) ? folders : []) {
    if (targetLayer && normalizeBoardLayerClient(folder?.layer, "prop") !== targetLayer) continue;
    const clean = String(folder?.name || "").trim();
    if (clean) names.add(clean);
  }
  for (const item of Array.isArray(mediaItems) ? mediaItems : []) {
    if (item?.kind !== "image") continue;
    if (targetLayer && normalizeBoardLayerClient(item?.layer, "prop") !== targetLayer) continue;
    const clean = String(item?.folder || "").trim();
    if (clean) names.add(clean);
  }
  return Array.from(names).sort((a, b) => a.localeCompare(b, "pt-BR"));
}

function filterSceneImageMedia(mediaItems, activeFolder = "__all__", searchQuery = "", layer = null) {
  const targetLayer = layer ? normalizeBoardLayerClient(layer, "prop") : null;
  const norm = (value) =>
    String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  const q = norm(searchQuery);
  return (Array.isArray(mediaItems) ? mediaItems : []).filter((item) => {
    if (!item || item.kind !== "image") return false;
    if (targetLayer && normalizeBoardLayerClient(item.layer, "prop") !== targetLayer) return false;
    const folder = String(item.folder || "").trim();
    if (activeFolder === "__none__" && folder) return false;
    if (activeFolder && activeFolder !== "__all__" && activeFolder !== "__none__" && folder !== activeFolder) {
      return false;
    }
    if (q) {
      const hay = norm(`${item.title || ""} ${folder}`);
      if (!q.split(/\s+/).every((token) => hay.includes(token))) return false;
    }
    return true;
  });
}

function getMediaFolderCounts(folderNames, mediaItems, layer = null) {
  const targetLayer = layer ? normalizeBoardLayerClient(layer, "prop") : null;
  const byFolder = {};
  for (const name of Array.isArray(folderNames) ? folderNames : []) {
    if (name) byFolder[name] = 0;
  }
  let total = 0;
  let unassigned = 0;
  for (const item of Array.isArray(mediaItems) ? mediaItems : []) {
    if (!item || item.kind !== "image") continue;
    if (targetLayer && normalizeBoardLayerClient(item.layer, "prop") !== targetLayer) continue;
    total += 1;
    const folder = String(item.folder || "").trim();
    if (!folder) {
      unassigned += 1;
    } else {
      byFolder[folder] = (byFolder[folder] || 0) + 1;
    }
  }
  return { total, unassigned, byFolder };
}

function getMediaLayerCounts(mediaItems) {
  const byLayer = { map: 0, terrain: 0, prop: 0, character: 0, overlay: 0 };
  for (const item of Array.isArray(mediaItems) ? mediaItems : []) {
    if (!item || item.kind !== "image") continue;
    const key = normalizeBoardLayerClient(item.layer, "prop");
    byLayer[key] = (byLayer[key] || 0) + 1;
  }
  return byLayer;
}

function computeCropDrawRect(imgW, imgH, boxW, boxH, zoom = 1, panX = 0, panY = 0) {
  const safeImgW = Math.max(1, Number(imgW) || 1);
  const safeImgH = Math.max(1, Number(imgH) || 1);
  const safeBoxW = Math.max(1, Number(boxW) || 1);
  const safeBoxH = Math.max(1, Number(boxH) || 1);
  const safeZoom = Math.max(0.4, Math.min(4, Number(zoom) || 1));
  const fitScale = Math.max(safeBoxW / safeImgW, safeBoxH / safeImgH);
  const drawW = safeImgW * fitScale * safeZoom;
  const drawH = safeImgH * fitScale * safeZoom;
  const drawX = (safeBoxW - drawW) / 2 + (Number(panX) || 0);
  const drawY = (safeBoxH - drawH) / 2 + (Number(panY) || 0);
  return { x: drawX, y: drawY, w: drawW, h: drawH };
}

function getCampaignSystemLabel(system) {
  return system === "dnd_2024" ? "D&D 2024" : "Ordem Paranormal II";
}

function normalizeClientCampaignSystem(system) {
  return system === "dnd_2024" ? "dnd_2024" : "ordem_v2";
}

function dndAbilityModifier(score) {
  const num = Number(score);
  if (!Number.isFinite(num)) return 0;
  return Math.floor((num - 10) / 2);
}

function formatSignedMod(mod) {
  const n = Math.trunc(Number(mod) || 0);
  return n >= 0 ? `+${n}` : `${n}`;
}

function dndProficiencyBonus(level) {
  const lvl = Math.max(1, Math.min(20, Math.trunc(Number(level) || 1)));
  return Math.floor((lvl - 1) / 4) + 2;
}

const DND_POINT_BUY_COSTS = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };

function dndPointBuyCost(scores) {
  const keys = ["FOR", "DES", "CON", "INT", "SAB", "CAR"];
  let total = 0;
  for (const key of keys) {
    const val = Math.trunc(Number(scores?.[key]) || 8);
    if (DND_POINT_BUY_COSTS[val] === undefined) return NaN;
    total += DND_POINT_BUY_COSTS[val];
  }
  return total;
}

const DND_STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];

function assignDndStandardArrayScore(currentScores, targetKey, newValue) {
  const keys = ["FOR", "DES", "CON", "INT", "SAB", "CAR"];
  const val = Number(newValue);
  const next = {};
  keys.forEach((k, idx) => {
    next[k] = Number(currentScores?.[k]) || DND_STANDARD_ARRAY[idx];
  });
  if (!keys.includes(targetKey) || !DND_STANDARD_ARRAY.includes(val)) return next;
  const prevVal = next[targetKey];
  const donorKey = keys.find((k) => k !== targetKey && next[k] === val);
  next[targetKey] = val;
  if (donorKey) {
    next[donorKey] = prevVal;
  }
  return next;
}

function adjustDndPointBuyScore(currentScores, targetKey, delta) {
  const keys = ["FOR", "DES", "CON", "INT", "SAB", "CAR"];
  const next = {};
  keys.forEach((k) => {
    const raw = Math.trunc(Number(currentScores?.[k]) || 8);
    next[k] = Math.max(8, Math.min(15, raw));
  });
  if (!keys.includes(targetKey)) return { scores: next, spent: dndPointBuyCost(next), changed: false };
  const candidateVal = Math.max(8, Math.min(15, next[targetKey] + Math.trunc(Number(delta) || 0)));
  if (candidateVal === next[targetKey]) return { scores: next, spent: dndPointBuyCost(next), changed: false };
  const candidate = { ...next, [targetKey]: candidateVal };
  const spent = dndPointBuyCost(candidate);
  if (spent > 27) {
    return { scores: next, spent: dndPointBuyCost(next), changed: false };
  }
  return { scores: candidate, spent, changed: true };
}

function computeDndSheetDerived(data, catalog = {}) {
  const level = Math.max(1, Math.min(20, Math.trunc(Number(data?.level) || 1)));
  const profBonus = dndProficiencyBonus(level);
  const baseScores = data?.abilityScores || {};
  const bonuses = data?.abilityBonuses || {};
  const finalScores = {};
  const mods = {};
  for (const key of ["FOR", "DES", "CON", "INT", "SAB", "CAR"]) {
    const base = Math.max(1, Math.min(20, Math.trunc(Number(baseScores[key]) || 10)));
    const bonus = Math.trunc(Number(bonuses[key]) || 0);
    const total = Math.max(1, Math.min(20, base + bonus));
    finalScores[key] = total;
    mods[key] = dndAbilityModifier(total);
  }
  const classes = Array.isArray(catalog.classes) ? catalog.classes : [];
  const cls = classes.find((c) => c.id === data?.classId) || null;
  const hitDie = cls ? Number(cls.hitDie) || 8 : Math.max(6, Math.min(12, Number(data?.hitDie) || 8));
  const avgGain = Math.floor(hitDie / 2) + 1;
  const hasTough = data?.originFeatId === "robusto";
  const isDwarf = data?.speciesId === "anao";
  const bonusHpPerLevel = (hasTough ? 2 : 0) + (isDwarf ? 1 : 0);
  const suggestedMaxHp = Math.max(
    1,
    hitDie + mods.CON + (level - 1) * Math.max(1, avgGain + mods.CON) + level * bonusHpPerLevel
  );

  let ac = 10 + mods.DES;
  if (data?.classId === "barbaro") ac = Math.max(ac, 10 + mods.DES + mods.CON);
  if (data?.classId === "monge") ac = Math.max(ac, 10 + mods.DES + mods.SAB);
  if (data?.classId === "guerreiro" || data?.classId === "paladino") ac = 16;
  if (data?.classId === "clerigo" || data?.classId === "guardiao") ac = 14 + Math.min(2, mods.DES);

  const initiative = mods.DES + (data?.originFeatId === "alerta" ? profBonus : 0);
  const saveProfs = Array.isArray(data?.savingThrowProfs) ? data.savingThrowProfs : (cls ? cls.saves : []);
  const skillProfs = Array.isArray(data?.skillProfs) ? data.skillProfs : [];
  const skillExpertise = Array.isArray(data?.skillExpertise) ? data.skillExpertise : [];
  const skillsMeta = Array.isArray(catalog.skills) ? catalog.skills : [];
  const skillBonuses = {};
  for (const sk of skillsMeta) {
    const isProf = skillProfs.includes(sk.key);
    const isExp = isProf && skillExpertise.includes(sk.key);
    skillBonuses[sk.key] = (mods[sk.attr] || 0) + (isExp ? profBonus * 2 : isProf ? profBonus : 0);
  }
  const passivePerception = 10 + (skillBonuses["Percepção"] !== undefined ? skillBonuses["Percepção"] : (mods.SAB || 0));
  const spellAbility = cls?.spellcaster?.ability || null;
  const spellSaveDc = spellAbility ? 8 + profBonus + (mods[spellAbility] || 0) : null;
  const spellAttackBonus = spellAbility ? profBonus + (mods[spellAbility] || 0) : null;

  return {
    level,
    profBonus,
    finalScores,
    mods,
    hitDie,
    suggestedMaxHp,
    suggestedAc: ac,
    initiative,
    passivePerception,
    saveProfs,
    skillBonuses,
    spellAbility,
    spellSaveDc,
    spellAttackBonus
  };
}

function ordemDieMaxValue(dieStr) {
  const m = String(dieStr || "d4").match(/d(\d+)/i);
  return m ? Math.max(4, Number(m[1])) : 4;
}

function parseOrdemLevelFromNivelNex(rawNivelNex) {
  const raw = String(rawNivelNex || "1").trim();
  const slashMatch = raw.match(/(\d+)\s*\//);
  if (slashMatch) {
    return Math.max(1, Math.min(20, Number(slashMatch[1]) || 1));
  }
  const pctOnlyMatch = raw.match(/^(\d+)\s*%$/);
  if (pctOnlyMatch) {
    const nex = Number(pctOnlyMatch[1]) || 5;
    return Math.max(1, Math.min(20, Math.round(nex / 5) || 1));
  }
  const firstNum = raw.match(/\d+/);
  return Math.max(1, Math.min(20, firstNum ? Number(firstNum[0]) : 1));
}

function computeOrdemSheetDerived(data) {
  const fisicoMax = ordemDieMaxValue(data?.attrFisico);
  const menteMax = ordemDieMaxValue(data?.attrMente);
  const emocaoMax = ordemDieMaxValue(data?.attrEmocao);
  const level = parseOrdemLevelFromNivelNex(data?.nivelNex);
  return {
    level,
    fisicoMax,
    menteMax,
    emocaoMax,
    suggestedPvMax: fisicoMax + 8 + (level - 1) * 2,
    suggestedPdMax: emocaoMax + 6 + (level - 1) * 2
  };
}

function parseSheetRouteHash(rawHash) {
  const clean = String(rawHash || "").replace(/^#/, "").trim();
  if (!clean) return null;
  const personalWizardMatch = clean.match(/^meus-personagens\/nova(?:\/([a-z0-9_-]+))?$/i);
  if (personalWizardMatch) {
    return { mode: "wizard", agentId: null, step: (personalWizardMatch[1] || "conceito").toLowerCase(), context: "personal" };
  }
  const personalPrintMatch = clean.match(/^meus-personagens\/(\d+)\/imprimir$/i);
  if (personalPrintMatch) {
    return { mode: "print", agentId: Number(personalPrintMatch[1]), step: null, context: "personal" };
  }
  const personalEditMatch = clean.match(/^meus-personagens\/(\d+)$/i);
  if (personalEditMatch) {
    return { mode: "edit", agentId: Number(personalEditMatch[1]), step: null, context: "personal" };
  }
  if (/^meus-personagens$/i.test(clean)) {
    return { mode: "list", agentId: null, step: null, context: "personal" };
  }
  const wizardMatch = clean.match(/^ficha\/nova(?:\/([a-z0-9_-]+))?$/i);
  if (wizardMatch) {
    return { mode: "wizard", agentId: null, step: (wizardMatch[1] || "conceito").toLowerCase() };
  }
  const printMatch = clean.match(/^ficha\/(\d+)\/imprimir$/i);
  if (printMatch) {
    return { mode: "print", agentId: Number(printMatch[1]), step: null };
  }
  const editMatch = clean.match(/^ficha\/(\d+)$/i);
  if (editMatch) {
    return { mode: "edit", agentId: Number(editMatch[1]), step: null };
  }
  if (clean === "fichas") {
    return { mode: "list", agentId: null, step: null };
  }
  return null;
}

function planA4PrintPages(data, isDnd = false) {
  const d = data && typeof data === "object" ? data : {};
  const spells = isDnd
    ? (Array.isArray(d.spells) ? d.spells : [])
    : (typeof getSheetRitualsOrSpells === "function" ? getSheetRitualsOrSpells(d, "ordem_v2") : (Array.isArray(d.rituals) ? d.rituals : []));
  const items = typeof getSheetEquipmentItems === "function"
    ? getSheetEquipmentItems(d, isDnd ? "dnd_2024" : "ordem_v2")
    : (Array.isArray(isDnd ? d.equipmentItems : d.inventoryItems) ? (isDnd ? d.equipmentItems : d.inventoryItems) : []);
  const needsCompendiumPage = spells.length > 5 || items.length > 6 || items.some((it) => String(it?.summary || "").length > 90);
  return {
    totalPages: needsCompendiumPage ? 3 : 2,
    needsCompendiumPage,
    spellsCount: spells.length,
    itemsCount: items.length
  };
}

function filterDndSpells(spells, filters = {}) {
  const list = Array.isArray(spells) ? spells : [];
  const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const q = norm(filters.query);
  const lvlFilter = filters.level !== undefined && filters.level !== "all" ? String(filters.level) : null;
  const schoolFilter = filters.school && filters.school !== "all" ? norm(filters.school) : null;
  const classFilter = filters.className && filters.className !== "all" ? norm(filters.className) : null;
  return list.filter((sp) => {
    if (lvlFilter !== null && String(sp.level) !== lvlFilter) return false;
    if (schoolFilter && norm(sp.school) !== schoolFilter) return false;
    if (classFilter && !(sp.classes || []).some((c) => norm(c) === classFilter)) return false;
    if (filters.concentrationOnly && !sp.conc) return false;
    if (filters.ritualOnly && !sp.ritual) return false;
    if (q) {
      const hay = norm(`${sp.name} ${sp.school} ${sp.summary} ${(sp.classes || []).join(" ")}`);
      if (!q.split(/\s+/).every((tok) => hay.includes(tok))) return false;
    }
    return true;
  });
}

function computeBoardDeltaPercent(dxPx, dyPx, stageW, stageH, diorama = false, yawDeg = 0, tiltDeg = 54) {
  const safeW = Math.max(1, Number(stageW) || 1);
  const safeH = Math.max(1, Number(stageH) || 1);
  let localDx = Number(dxPx) || 0;
  let localDy = Number(dyPx) || 0;
  if (diorama) {
    const tiltRad = (clampBoardTilt(tiltDeg) * Math.PI) / 180;
    const cosTilt = Math.max(0.32, Math.cos(tiltRad));
    const unprojY = localDy / cosTilt;
    const yawRad = (-normalizeBoardYaw(yawDeg) * Math.PI) / 180;
    const cosY = Math.cos(yawRad);
    const sinY = Math.sin(yawRad);
    const rotX = localDx * cosY - unprojY * sinY;
    const rotY = localDx * sinY + unprojY * cosY;
    localDx = rotX;
    localDy = rotY;
  }
  return {
    dxPct: (localDx / safeW) * 100,
    dyPct: (localDy / safeH) * 100
  };
}

function computePropResizeScale(startScale, startDist, currentDist, minScale = 0.2, maxScale = 8) {
  const baseScale = Number.isFinite(Number(startScale)) && Number(startScale) > 0 ? Number(startScale) : 1;
  const baseDist = Math.max(12, Number(startDist) || 12);
  const curDist = Math.max(0, Number(currentDist) || 0);
  const raw = baseScale * (curDist / baseDist);
  const clamped = Math.max(minScale, Math.min(maxScale, raw));
  return Math.round(clamped * 100) / 100;
}

function computePropCornerResizeScale(
  startScale,
  centerX,
  centerY,
  startX,
  startY,
  curX,
  curY,
  minScale = 0.2,
  maxScale = 8
) {
  const baseScale = Number.isFinite(Number(startScale)) && Number(startScale) > 0 ? Number(startScale) : 1;
  const cx = Number(centerX) || 0;
  const cy = Number(centerY) || 0;
  const vx = (Number(startX) || 0) - cx;
  const vy = (Number(startY) || 0) - cy;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 36) return Math.round(Math.max(minScale, Math.min(maxScale, baseScale)) * 100) / 100;
  const dx = (Number(curX) || 0) - cx;
  const dy = (Number(curY) || 0) - cy;
  const ratio = (dx * vx + dy * vy) / lenSq;
  const raw = baseScale * ratio;
  const clamped = Math.max(minScale, Math.min(maxScale, raw));
  return Math.round(clamped * 100) / 100;
}

function computeTightPropBoxMetrics(naturalWidth, naturalHeight, bounds = null) {
  const nw = Math.max(1, Number(naturalWidth) || 1);
  const nh = Math.max(1, Number(naturalHeight) || 1);
  let u0 = 0;
  let v0 = 0;
  let uw = 1;
  let vh = 1;
  if (bounds && Number.isFinite(bounds.u0) && Number.isFinite(bounds.v0) &&
      Number.isFinite(bounds.uw) && Number.isFinite(bounds.vh) &&
      bounds.uw > 0.02 && bounds.vh > 0.02) {
    u0 = Math.max(0, Math.min(0.95, bounds.u0));
    v0 = Math.max(0, Math.min(0.95, bounds.v0));
    uw = Math.max(0.04, Math.min(1 - u0, bounds.uw));
    vh = Math.max(0.04, Math.min(1 - v0, bounds.vh));
  }
  const visibleAr = Math.max(0.28, Math.min(4.2, (uw * nw) / (vh * nh)));
  const rootAr = Math.sqrt(visibleAr);
  const baseMult = 1.24;
  return {
    widthRatio: Math.round(baseMult * rootAr * 1000) / 1000,
    heightRatio: Math.round((baseMult / rootAr) * 1000) / 1000,
    cropped: uw < 0.94 || vh < 0.94,
    imgWidthPct: Math.round((100 / uw) * 100) / 100,
    imgHeightPct: Math.round((100 / vh) * 100) / 100,
    imgLeftPct: Math.round((-u0 / uw) * 10000) / 100,
    imgTopPct: Math.round((-v0 / vh) * 10000) / 100
  };
}

function sortCombatantsByInitiative(participants) {
  const list = Array.isArray(participants) ? [...participants] : [];
  return list.sort((a, b) => {
    const ai = a && a.initiative !== null && a.initiative !== undefined && a.initiative !== "" ? Number(a.initiative) : -9999;
    const bi = b && b.initiative !== null && b.initiative !== undefined && b.initiative !== "" ? Number(b.initiative) : -9999;
    if (bi !== ai) return bi - ai;
    if ((a?.side === "player") !== (b?.side === "player")) {
      return a?.side === "player" ? -1 : 1;
    }
    return String(a?.name || "").localeCompare(String(b?.name || ""), "pt-BR");
  });
}

function advanceCombatTurn(participants, activeUid, round = 1, direction = 1) {
  const list = Array.isArray(participants) ? participants : [];
  const safeRound = Math.max(1, Number(round) || 1);
  if (!list.length) {
    return { activeUid: "", round: safeRound, started: false };
  }
  const idx = list.findIndex((p) => p && p.uid === activeUid);
  if (idx < 0) {
    return { activeUid: list[0].uid, round: safeRound, started: true };
  }
  if (direction >= 0) {
    const nextIdx = (idx + 1) % list.length;
    return {
      activeUid: list[nextIdx].uid,
      round: nextIdx === 0 ? safeRound + 1 : safeRound,
      started: true
    };
  }
  if (idx === 0) {
    return {
      activeUid: list[list.length - 1].uid,
      round: Math.max(1, safeRound - 1),
      started: true
    };
  }
  return {
    activeUid: list[idx - 1].uid,
    round: safeRound,
    started: true
  };
}

function buildUniqueCombatantCopyName(baseName, existingParticipants = []) {
  const cleanBase = String(baseName || "Criatura").trim() || "Criatura";
  const used = new Set(
    (Array.isArray(existingParticipants) ? existingParticipants : []).map((p) =>
      String(p?.name || "").trim().toLowerCase()
    )
  );
  if (!used.has(cleanBase.toLowerCase())) {
    return cleanBase;
  }
  let n = 2;
  while (used.has(`${cleanBase} #${n}`.toLowerCase())) {
    n += 1;
  }
  return `${cleanBase} #${n}`;
}

function parseNpcSheetData(raw) {
  const defaultStats = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const defaults = {
    system: "",
    vd: "",
    defesa: "",
    deslocamento: "",
    tamanho: "",
    sentidos: "",
    imunidades: "",
    resistencias: "",
    vulnerabilidades: "",
    enigma_medo: "",
    ataques: "",
    habilidades: "",
    notas: "",
    creature_type: "",
    alignment: "",
    xp: "",
    prof_bonus: "",
    init_bonus: "",
    passive_perception: "",
    languages: "",
    saves: "",
    skills_dnd: "",
    bonus_actions: "",
    reactions: "",
    legendary_actions: "",
    dnd_stats: { ...defaultStats }
  };
  if (!raw) return defaults;
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return defaults;
    const rawStats = parsed.dnd_stats && typeof parsed.dnd_stats === "object" ? parsed.dnd_stats : {};
    const clampScore = (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(1, Math.min(30, Math.round(n))) : 10;
    };
    return {
      system: parsed.system === "dnd_2024" ? "dnd_2024" : parsed.system === "ordem_v2" ? "ordem_v2" : "",
      vd: String(parsed.vd || ""),
      defesa: String(parsed.defesa || ""),
      deslocamento: String(parsed.deslocamento || ""),
      tamanho: String(parsed.tamanho || ""),
      sentidos: String(parsed.sentidos || ""),
      imunidades: String(parsed.imunidades || ""),
      resistencias: String(parsed.resistencias || ""),
      vulnerabilidades: String(parsed.vulnerabilidades || ""),
      enigma_medo: String(parsed.enigma_medo || ""),
      ataques: String(parsed.ataques || ""),
      habilidades: String(parsed.habilidades || ""),
      notas: String(parsed.notas || ""),
      creature_type: String(parsed.creature_type || ""),
      alignment: String(parsed.alignment || ""),
      xp: String(parsed.xp || ""),
      prof_bonus: String(parsed.prof_bonus || ""),
      init_bonus: String(parsed.init_bonus || ""),
      passive_perception: String(parsed.passive_perception || ""),
      languages: String(parsed.languages || ""),
      saves: String(parsed.saves || ""),
      skills_dnd: String(parsed.skills_dnd || ""),
      bonus_actions: String(parsed.bonus_actions || ""),
      reactions: String(parsed.reactions || ""),
      legendary_actions: String(parsed.legendary_actions || ""),
      dnd_stats: {
        str: clampScore(rawStats.str),
        dex: clampScore(rawStats.dex),
        con: clampScore(rawStats.con),
        int: clampScore(rawStats.int),
        wis: clampScore(rawStats.wis),
        cha: clampScore(rawStats.cha)
      }
    };
  } catch {
    return defaults;
  }
}

function filterCampaignNpcs(npcsList, filters = {}) {
  const list = Array.isArray(npcsList) ? npcsList : [];
  const norm = (s) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  const q = norm(filters.query);
  const role = filters.role && filters.role !== "all" ? String(filters.role) : null;
  const sceneFilter = filters.sceneId !== undefined && filters.sceneId !== "all" ? String(filters.sceneId) : null;

  return list.filter((npc) => {
    if (!npc) return false;
    if (role && String(npc.role || "") !== role) return false;
    if (sceneFilter === "__general__") {
      if (npc.scene_id !== null && npc.scene_id !== undefined) return false;
    } else if (sceneFilter !== null) {
      if (String(npc.scene_id ?? "") !== sceneFilter) return false;
    }
    if (q) {
      const sheet = parseNpcSheetData(npc.sheet_json);
      const hay = norm(
        `${npc.name || ""} ${npc.role || ""} ${npc.element || ""} ${npc.location || ""} ${npc.description || ""} ${npc.actions || ""} ${sheet.vd} ${sheet.creature_type} ${sheet.alignment} ${sheet.xp} ${sheet.languages} ${sheet.ataques} ${sheet.habilidades} ${sheet.bonus_actions} ${sheet.reactions} ${sheet.legendary_actions}`
      );
      if (!q.split(/\s+/).every((tok) => hay.includes(tok))) return false;
    }
    return true;
  });
}

function stripBinaryMediaFromCampaignJson(value) {
  const BINARY_KEYS = new Set([
    "portrait_data",
    "portraitImage",
    "portrait",
    "avatar",
    "image_data",
    "map_image_data",
    "data_url",
    "video_data",
    "audio_data",
    "image_url",
    "map_url",
    "file_url",
    "video_url",
    "has_map",
    "has_image",
    "has_custom_image"
  ]);
  const BINARY_DATA_URI_RE = /^data:(image|video|audio|application)\//i;

  function clean(node) {
    if (typeof node === "string") {
      if (BINARY_DATA_URI_RE.test(node.trim())) return undefined;
      return node === "" ? undefined : node;
    }
    if (Array.isArray(node)) {
      const arr = node.map(clean).filter((item) => item !== undefined);
      return arr.length ? arr : undefined;
    }
    if (node && typeof node === "object") {
      const obj = {};
      for (const [k, v] of Object.entries(node)) {
        if (BINARY_KEYS.has(k)) continue;
        const cleaned = clean(v);
        if (cleaned !== undefined) {
          obj[k] = cleaned;
        }
      }
      return Object.keys(obj).length ? obj : undefined;
    }
    return node;
  }

  return clean(value);
}

function extractInviteCodeClient(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  try {
    if (/^https?:\/\//i.test(trimmed) || trimmed.includes("convite=")) {
      const urlLike = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://local.invalid/${trimmed.startsWith("?") ? trimmed : `?${trimmed}`}`;
      const parsed = new URL(urlLike);
      const fromQuery =
        parsed.searchParams.get("convite") ||
        parsed.searchParams.get("invite") ||
        parsed.searchParams.get("code");
      if (fromQuery) {
        return fromQuery.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 16);
      }
    }
  } catch {
    // fallback direto
  }
  const match = trimmed.match(/convite=([a-zA-Z0-9_-]+)/i);
  if (match && match[1]) {
    return match[1].replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 16);
  }
  return trimmed.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 16);
}

function buildCampaignInviteUrl(origin, code) {
  const cleanCode = extractInviteCodeClient(code);
  const cleanOrigin = String(origin || "").replace(/\/+$/, "");
  if (!cleanCode) return cleanOrigin || "";
  return `${cleanOrigin}/?convite=${encodeURIComponent(cleanCode)}`;
}

function getAgentSystemClient(agent, fallbackSystem = "ordem_v2") {
  if (agent && agent.data_json) {
    try {
      const parsed = typeof agent.data_json === "string" ? JSON.parse(agent.data_json) : agent.data_json;
      if (parsed && parsed.system === "dnd_2024") return "dnd_2024";
      if (parsed && parsed.system === "ordem_v2") return "ordem_v2";
    } catch {
      // ignora JSON inválido
    }
  }
  return fallbackSystem === "dnd_2024" ? "dnd_2024" : "ordem_v2";
}

function filterDetachedCompatibleAgents(agentsList, campaignSystem) {
  const targetSys = normalizeClientCampaignSystem(campaignSystem);
  return (Array.isArray(agentsList) ? agentsList : []).filter((agent) => {
    if (!agent || !agent.is_mine) return false;
    if (agent.campaign_id !== null && agent.campaign_id !== undefined && agent.campaign_id !== "") {
      return false;
    }
    return getAgentSystemClient(agent, targetSys) === targetSys;
  });
}

function filterSceneMarkerCandidates(sceneId, pois = [], items = [], boardMarkers = []) {
  const targetSceneId = Number(sceneId);
  if (!Number.isFinite(targetSceneId) || targetSceneId <= 0) {
    return { pois: [], items: [] };
  }
  const sceneMarkers = (Array.isArray(boardMarkers) ? boardMarkers : []).filter(
    (marker) => Number(marker?.scene_id) === targetSceneId
  );
  const hasMarker = (type, id) =>
    sceneMarkers.some((marker) => marker.target_type === type && Number(marker.target_id) === Number(id));
  const candidatePois = (Array.isArray(pois) ? pois : []).filter(
    (poi) => Number(poi?.scene_id) === targetSceneId && !hasMarker("poi", poi.id)
  );
  const candidateItems = (Array.isArray(items) ? items : []).filter(
    (item) => Number(item?.scene_id) === targetSceneId && !hasMarker("item", item.id)
  );
  return { pois: candidatePois, items: candidateItems };
}

function shouldReplaceMapOnDrop(mediaLayer, activeDockLayer = "") {
  const normalize = (value) => String(value || "").trim().toLowerCase();
  const layer = normalize(mediaLayer);
  const dock = normalize(activeDockLayer);
  return dock === "map" || layer === "map";
}

function computeMaqueteDiceLayout(count) {
  const total = Math.max(1, Math.min(8, Math.round(Number(count) || 1)));
  const presets = {
    1: [{ xPct: 50, yPct: 50, rotZ: -8 }],
    2: [
      { xPct: 43, yPct: 50, rotZ: -12 },
      { xPct: 57, yPct: 48, rotZ: 14 }
    ],
    3: [
      { xPct: 41, yPct: 47, rotZ: -14 },
      { xPct: 51, yPct: 56, rotZ: 7 },
      { xPct: 59, yPct: 46, rotZ: 18 }
    ],
    4: [
      { xPct: 40, yPct: 45, rotZ: -15 },
      { xPct: 50, yPct: 42, rotZ: 9 },
      { xPct: 46, yPct: 57, rotZ: 12 },
      { xPct: 60, yPct: 52, rotZ: -9 }
    ]
  };
  if (presets[total]) return presets[total];
  const slots = [];
  const cols = Math.min(4, total);
  const rows = Math.ceil(total / cols);
  for (let i = 0; i < total; i += 1) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const xSpread = cols > 1 ? (col / (cols - 1) - 0.5) * 30 : 0;
    const ySpread = rows > 1 ? (row / (rows - 1) - 0.5) * 18 : 0;
    const jitterX = ((i * 17) % 5) - 2;
    const jitterY = ((i * 13) % 5) - 2;
    slots.push({
      xPct: Math.round((50 + xSpread + jitterX) * 10) / 10,
      yPct: Math.round((49 + ySpread + jitterY) * 10) / 10,
      rotZ: ((i % 2 === 0 ? -1 : 1) * (8 + ((i * 7) % 12)))
    });
  }
  return slots;
}

function buildBoardDiceRollPayload(rollResult, rollId = "", options = null) {
  if (!rollResult || typeof rollResult !== "object") return null;
  const dice = [];
  if (rollResult.type === "dual" && Array.isArray(rollResult.rolls)) {
    rollResult.rolls.forEach((die, idx) => {
      const label = String(die?.label || "");
      const sidesMatch = label.match(/d(\d+)/i);
      const sides = sidesMatch ? Number(sidesMatch[1]) : 6;
      const role = /bônus|bonus/i.test(label)
        ? "bonus"
        : /perícia|pericia/i.test(label) || idx === 1
          ? "skill"
          : "attr";
      dice.push({
        sides: Number.isFinite(sides) && sides > 0 ? sides : 6,
        value: Number(die?.val) || 1,
        role,
        cancelled: Boolean(die?.cancelled)
      });
    });
    if (rollResult.pavorVal !== null && rollResult.pavorVal !== undefined && Number(rollResult.pavorDie) > 0) {
      dice.push({
        sides: Number(rollResult.pavorDie) || 6,
        value: Number(rollResult.pavorVal) || 1,
        role: "pavor",
        cancelled: false
      });
    }
  } else if (Array.isArray(rollResult.results)) {
    const titleMatch = String(rollResult.title || "").match(/d(\d+)/i);
    const sides = titleMatch ? Number(titleMatch[1]) : 20;
    rollResult.results.slice(0, 8).forEach((value) => {
      dice.push({
        sides: Number.isFinite(sides) && sides > 0 ? sides : 20,
        value: Number(value) || 1,
        role: "single",
        cancelled: false
      });
    });
  }
  if (!dice.length) return null;
  const opts = options && typeof options === "object" ? options : {};
  const seedRaw = Number(opts.seed);
  const seed = Number.isFinite(seedRaw) && seedRaw >= 0 ? Math.floor(seedRaw) : Math.floor(Math.random() * 999999);
  const color = opts.color ? normalizeHexDiceColor(opts.color) : (rollResult.color ? normalizeHexDiceColor(rollResult.color) : "");
  return {
    rollId: String(rollId || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
    title: String(rollResult.title || "Rolagem"),
    total: Number(rollResult.total) || 0,
    dtStatus: String(rollResult.dtStatus || ""),
    isCrit: Boolean(rollResult.isCrit),
    isFumble: Boolean(rollResult.isFumble),
    color,
    rollerName: String(opts.rollerName || rollResult.rollerName || "").trim().slice(0, 60),
    rollerRole: opts.rollerRole === "mestre" || rollResult.rollerRole === "mestre" ? "mestre" : "player",
    userId: Number.isFinite(Number(opts.userId)) ? Number(opts.userId) : null,
    seed,
    dice: dice.slice(0, 8)
  };
}

var BOARD_DICE_COLOR_PRESETS = [
  { hex: "#38bdf8", name: "Ciano" },
  { hex: "#f59e0b", name: "Âmbar" },
  { hex: "#ef4444", name: "Carmesim" },
  { hex: "#10b981", name: "Esmeralda" },
  { hex: "#a855f7", name: "Violeta" },
  { hex: "#ec4899", name: "Rosa" },
  { hex: "#f8fafc", name: "Marfim" },
  { hex: "#334155", name: "Obsidiana" }
];

function normalizeHexDiceColor(value, fallback = "#38bdf8") {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim().toLowerCase();
  return /^#[0-9a-f]{6}$/.test(trimmed) ? trimmed : fallback;
}

function buildDiceColorPalette(hex) {
  const safe = normalizeHexDiceColor(hex);
  const r = parseInt(safe.slice(1, 3), 16);
  const g = parseInt(safe.slice(3, 5), 16);
  const b = parseInt(safe.slice(5, 7), 16);
  const darken = (factor) => {
    const rr = Math.max(0, Math.min(255, Math.round(r * factor)));
    const gg = Math.max(0, Math.min(255, Math.round(g * factor)));
    const bb = Math.max(0, Math.min(255, Math.round(b * factor)));
    return `#${rr.toString(16).padStart(2, "0")}${gg.toString(16).padStart(2, "0")}${bb.toString(16).padStart(2, "0")}`;
  };
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const text = lum > 0.56 ? "#0f172a" : "#f8fafc";
  const border = lum > 0.72 ? "rgba(15, 23, 42, 0.45)" : `rgba(${Math.min(255, r + 48)}, ${Math.min(255, g + 48)}, ${Math.min(255, b + 48)}, 0.85)`;
  return {
    hex: safe,
    faceBg: safe,
    faceSide: darken(0.58),
    border,
    text,
    glow: `rgba(${r}, ${g}, ${b}, 0.48)`
  };
}

function computeDiceThrowPhysics(index, totalCount = 1, seed = 42) {
  const safeIdx = Math.max(0, Number(index) || 0);
  const safeTotal = Math.max(1, Math.min(8, Number(totalCount) || 1));
  const rawSeed = Math.abs(Number(seed) || 42) + safeIdx * 7919 + safeTotal * 101;
  const rand = (offset) => {
    const x = Math.sin(rawSeed * 12.9898 + offset * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  const sideSign = rand(1) > 0.5 ? 1 : -1;
  const startX = Math.round((sideSign * (95 + rand(2) * 115) + (safeIdx - (safeTotal - 1) / 2) * 18));
  const startY = Math.round(-(90 + rand(3) * 95));
  const startZ = Math.round(210 + rand(4) * 90);
  const bounceX = Math.round((sideSign * -(18 + rand(5) * 16)));
  const bounceY = Math.round(14 + rand(6) * 18);
  const spinX = Math.round((540 + rand(7) * 360) * (rand(8) > 0.5 ? 1 : -1));
  const spinY = Math.round((360 + rand(9) * 360) * sideSign);
  const spinZ = Math.round((270 + rand(10) * 240) * -sideSign);
  const delayMs = safeIdx * 85 + Math.round(rand(11) * 45);
  const durationMs = 1080 + Math.round(rand(12) * 220);
  return {
    startX,
    startY,
    startZ,
    bounceX,
    bounceY,
    spinX,
    spinY,
    spinZ,
    delayMs,
    durationMs
  };
}

function normalizeClientGridMeters(value) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return 1;
  const num = Number(typeof value === "string" ? value.replace(",", ".").trim() : value);
  if (!Number.isFinite(num) || num <= 0) return 1;
  return Math.round(Math.max(0.25, Math.min(100, num)) * 100) / 100;
}

function formatGridMetersLabel(meters) {
  const safe = normalizeClientGridMeters(meters);
  return `${String(safe).replace(".", ",")} m`;
}

function computeAdaptiveBoardGridMetrics(stageWidth, stageHeight, gridStepPx, isDiorama = false, tiltDeg = 54) {
  const width = Math.max(1, Number(stageWidth) || 1);
  const height = Math.max(1, Number(stageHeight) || 1);
  const rawStep = Math.max(8, Number(gridStepPx) || 48);
  const tilt = clampBoardTilt(tiltDeg);

  let cols;
  let rows;
  let cellW;
  let cellH;
  if (isDiorama) {
    // Na maquete 2.5D, ajusta o número de células para fechar inteiro nas bordas do tabuleiro
    cols = Math.max(2, Math.min(80, Math.round(width / rawStep)));
    rows = Math.max(2, Math.min(80, Math.round(height / rawStep)));
    cellW = width / cols;
    cellH = height / rows;
  } else {
    cellW = rawStep;
    cellH = rawStep;
    cols = Math.max(1, Math.min(120, Math.floor(width / cellW)));
    rows = Math.max(1, Math.min(120, Math.floor(height / cellH)));
  }

  const verticalLines = [];
  for (let c = 1; c < (isDiorama ? cols : cols + 1); c += 1) {
    const x = c * cellW;
    if (x < width - 0.5) {
      verticalLines.push({ x: Math.round(x * 100) / 100, major: c % 5 === 0 });
    }
  }
  const horizontalLines = [];
  for (let r = 1; r < (isDiorama ? rows : rows + 1); r += 1) {
    const y = r * cellH;
    if (y < height - 0.5) {
      horizontalLines.push({ y: Math.round(y * 100) / 100, major: r % 5 === 0 });
    }
  }

  const strokeWidth = isDiorama
    ? Math.round(Math.max(1.05, Math.min(1.9, 1.05 + ((tilt - 24) / 48) * 0.7)) * 100) / 100
    : 1;
  const majorStrokeWidth = isDiorama
    ? Math.round((strokeWidth + 0.55) * 100) / 100
    : 1.25;

  return {
    width,
    height,
    cols,
    rows,
    cellW,
    cellH,
    strokeWidth,
    majorStrokeWidth,
    verticalLines,
    horizontalLines
  };
}

var BOARD_DRAW_COLORS = [
  { hex: "#f59e0b", name: "Âmbar" },
  { hex: "#ef4444", name: "Vermelho" },
  { hex: "#38bdf8", name: "Ciano" },
  { hex: "#10b981", name: "Esmeralda" },
  { hex: "#a855f7", name: "Violeta" },
  { hex: "#ec4899", name: "Rosa" },
  { hex: "#f8fafc", name: "Branco" },
  { hex: "#0f172a", name: "Preto" }
];

function parseBoardDrawings(raw) {
  if (!raw) return [];
  try {
    const arr = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(arr)) return [];
    return arr.filter((item) => item && typeof item === "object" && Array.isArray(item.points) && item.points.length >= 1);
  } catch {
    return [];
  }
}

function parseBoardFogState(raw) {
  const fallback = { enabled: false, baseMode: "clear", baseType: "lighting", ops: [] };
  if (!raw) return fallback;
  try {
    const obj = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!obj || typeof obj !== "object") return fallback;
    return {
      enabled: Boolean(obj.enabled),
      baseMode: obj.baseMode === "covered" ? "covered" : "clear",
      baseType: obj.baseType === "mist" ? "mist" : "lighting",
      ops: Array.isArray(obj.ops)
        ? obj.ops
          .filter((op) => op && typeof op === "object" && Array.isArray(op.points) && op.points.length >= 1)
          .map((op) => ({
            ...op,
            action: op.action === "reveal" ? "reveal" : "cover",
            fogType: op.fogType === "mist" ? "mist" : "lighting"
          }))
        : []
    };
  } catch {
    return fallback;
  }
}

function parseTokenLightConfig(raw) {
  const fallback = {
    enabled: false,
    mode: "radius",
    rangeMeters: 9,
    angleDeg: 60,
    directionDeg: 0,
    color: "#fef08a",
    softness: 0.7
  };
  if (!raw) return fallback;
  try {
    const obj = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!obj || typeof obj !== "object") return fallback;
    const rangeMeters = Number(obj.rangeMeters);
    const angleDeg = Number(obj.angleDeg);
    const directionDeg = Number(obj.directionDeg);
    const softness = Number(obj.softness);
    return {
      enabled: Boolean(obj.enabled),
      mode: obj.mode === "cone" ? "cone" : "radius",
      rangeMeters: Number.isFinite(rangeMeters) ? Math.max(1, Math.min(60, rangeMeters)) : 9,
      angleDeg: Number.isFinite(angleDeg) ? Math.max(15, Math.min(180, angleDeg)) : 60,
      directionDeg: Number.isFinite(directionDeg) ? ((directionDeg % 360) + 360) % 360 : 0,
      color: normalizeHexDiceColor(obj.color, "#fef08a"),
      softness: Number.isFinite(softness) ? Math.max(0.1, Math.min(1, softness)) : 0.7
    };
  } catch {
    return fallback;
  }
}

function computeTokenLightRadiusPx(lightConfig, gridStepPx, gridMeters) {
  const cfg = parseTokenLightConfig(lightConfig);
  const metersPerSquare = normalizeClientGridMeters(gridMeters);
  const pxPerSquare = Math.max(8, Number(gridStepPx) || 48);
  return Math.max(24, (cfg.rangeMeters / metersPerSquare) * pxPerSquare);
}

function buildGameRouteUrl(sceneId, origin = "") {
  const id = Number(sceneId);
  if (!Number.isSafeInteger(id) || id <= 0) return "";
  const path = `/jogo/${id}`;
  return origin ? `${String(origin).replace(/\/+$/, "")}${path}` : path;
}

function pointToSegmentDistance2D(pt, a, b) {
  const px = Number(pt?.[0]) || 0;
  const py = Number(pt?.[1]) || 0;
  const ax = Number(a?.[0]) || 0;
  const ay = Number(a?.[1]) || 0;
  const bx = Number(b?.[0]) || 0;
  const by = Number(b?.[1]) || 0;
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-9) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function doesPointHitDrawingShape(shape, pt, threshold = 3.2) {
  if (!shape || !Array.isArray(shape.points) || !shape.points.length || !Array.isArray(pt)) {
    return false;
  }
  const pts = shape.points;
  const strokePad = Math.max(Number(threshold) || 3.2, (Number(shape.width) || 4) * 0.22 + 1.8);
  const p0 = pts[0];
  const pLast = pts[pts.length - 1];

  if (shape.kind === "line") {
    return pointToSegmentDistance2D(pt, p0, pLast) <= strokePad;
  }
  if (shape.kind === "arrow") {
    if (pointToSegmentDistance2D(pt, p0, pLast) <= strokePad) return true;
    const dx = pLast[0] - p0[0];
    const dy = pLast[1] - p0[1];
    const angle = Math.atan2(dy, dx);
    const widthUnit = Math.max(1, Math.min(24, Number(shape.width) || 4)) * 0.14;
    const headLen = Math.max(2.2, widthUnit * 3.4);
    const ax1 = pLast[0] - headLen * Math.cos(angle - Math.PI / 6);
    const ay1 = pLast[1] - headLen * Math.sin(angle - Math.PI / 6);
    const ax2 = pLast[0] - headLen * Math.cos(angle + Math.PI / 6);
    const ay2 = pLast[1] - headLen * Math.sin(angle + Math.PI / 6);
    return (
      pointToSegmentDistance2D(pt, [ax1, ay1], pLast) <= strokePad ||
      pointToSegmentDistance2D(pt, [ax2, ay2], pLast) <= strokePad
    );
  }
  if (shape.kind === "rect") {
    const minX = Math.min(p0[0], pLast[0]);
    const maxX = Math.max(p0[0], pLast[0]);
    const minY = Math.min(p0[1], pLast[1]);
    const maxY = Math.max(p0[1], pLast[1]);
    return (
      pointToSegmentDistance2D(pt, [minX, minY], [maxX, minY]) <= strokePad ||
      pointToSegmentDistance2D(pt, [maxX, minY], [maxX, maxY]) <= strokePad ||
      pointToSegmentDistance2D(pt, [maxX, maxY], [minX, maxY]) <= strokePad ||
      pointToSegmentDistance2D(pt, [minX, maxY], [minX, minY]) <= strokePad
    );
  }
  if (shape.kind === "circle") {
    const cx = (p0[0] + pLast[0]) / 2;
    const cy = (p0[1] + pLast[1]) / 2;
    const rx = Math.abs(pLast[0] - p0[0]) / 2;
    const ry = Math.abs(pLast[1] - p0[1]) / 2;
    if (rx < 0.25 && ry < 0.25) {
      return Math.hypot(pt[0] - cx, pt[1] - cy) <= strokePad;
    }
    const steps = 36;
    let prev = [cx + rx, cy];
    for (let i = 1; i <= steps; i++) {
      const theta = (i / steps) * Math.PI * 2;
      const cur = [cx + rx * Math.cos(theta), cy + ry * Math.sin(theta)];
      if (pointToSegmentDistance2D(pt, prev, cur) <= strokePad) return true;
      prev = cur;
    }
    return false;
  }

  if (pts.length === 1) {
    return Math.hypot(pt[0] - p0[0], pt[1] - p0[1]) <= strokePad;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    if (pointToSegmentDistance2D(pt, pts[i], pts[i + 1]) <= strokePad) return true;
  }
  return false;
}

function eraseDrawingsAtPoint(drawings, pt, threshold = 3.2) {
  if (!Array.isArray(drawings)) return [];
  return drawings.filter((shape) => !doesPointHitDrawingShape(shape, pt, threshold));
}

function isPointInsideFogOp(xPct, yPct, op, stageWidth = 960, stageHeight = 540) {
  if (!op || !Array.isArray(op.points) || !op.points.length) return false;
  const w = Math.max(120, Number(stageWidth) || 960);
  const h = Math.max(120, Number(stageHeight) || 540);
  const pts = op.points;
  const p0 = pts[0];
  const pLast = pts[pts.length - 1];

  if (op.shape === "rect" && pts.length >= 2) {
    const minX = Math.min(p0[0], pLast[0]);
    const maxX = Math.max(p0[0], pLast[0]);
    const minY = Math.min(p0[1], pLast[1]);
    const maxY = Math.max(p0[1], pLast[1]);
    return xPct >= minX && xPct <= maxX && yPct >= minY && yPct <= maxY;
  }
  if (op.shape === "circle" && pts.length >= 2) {
    const cx = (p0[0] + pLast[0]) / 2;
    const cy = (p0[1] + pLast[1]) / 2;
    const rx = Math.abs(pLast[0] - p0[0]) / 2;
    const ry = Math.abs(pLast[1] - p0[1]) / 2;
    if (rx <= 0.01 || ry <= 0.01) return false;
    const norm = Math.pow((xPct - cx) / rx, 2) + Math.pow((yPct - cy) / ry, 2);
    return norm <= 1;
  }

  const radiusPx = Math.max(8, (Number(op.size) || 10) * 0.01 * Math.min(w, h));
  const pxPt = [(xPct / 100) * w, (yPct / 100) * h];
  if (op.shape === "line" && pts.length >= 2) {
    return pointToSegmentDistance2D(
      pxPt,
      [(p0[0] / 100) * w, (p0[1] / 100) * h],
      [(pLast[0] / 100) * w, (pLast[1] / 100) * h]
    ) <= radiusPx;
  }
  if (pts.length === 1) {
    return Math.hypot(pxPt[0] - (p0[0] / 100) * w, pxPt[1] - (p0[1] / 100) * h) <= radiusPx;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = [(pts[i][0] / 100) * w, (pts[i][1] / 100) * h];
    const b = [(pts[i + 1][0] / 100) * w, (pts[i + 1][1] / 100) * h];
    if (pointToSegmentDistance2D(pxPt, a, b) <= radiusPx) return true;
  }
  return false;
}

function isPointIlluminatedByTokens(xPct, yPct, scene = null, tokens = [], stageWidth = 960, stageHeight = 540, effectiveGridStepPx = null) {
  const w = Math.max(120, Number(stageWidth) || 960);
  const h = Math.max(120, Number(stageHeight) || 540);
  const gridStepPx = Math.max(8, Number(effectiveGridStepPx) || Number(scene?.grid_size) || 48);
  const gridMeters = normalizeClientGridMeters(scene?.grid_meters);
  const px = (Number(xPct) / 100) * w;
  const py = (Number(yPct) / 100) * h;

  for (const token of (Array.isArray(tokens) ? tokens : [])) {
    if (!token || Number(token.is_hidden) === 1) continue;
    const cfg = parseTokenLightConfig(token.light_json);
    if (!cfg.enabled) continue;
    const cx = (Number(token.x) / 100) * w;
    const cy = (Number(token.y) / 100) * h;
    const radiusPx = computeTokenLightRadiusPx(cfg, gridStepPx, gridMeters);
    const dist = Math.hypot(px - cx, py - cy);
    if (cfg.mode === "cone") {
      if (dist <= Math.max(26, radiusPx * 0.22)) return true;
      if (dist <= radiusPx * 0.92) {
        const ang = Math.atan2(py - cy, px - cx);
        const dir = (cfg.directionDeg * Math.PI) / 180;
        let diff = Math.abs(ang - dir) % (Math.PI * 2);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        const halfAngle = ((cfg.angleDeg / 2) * Math.PI) / 180;
        if (diff <= halfAngle) return true;
      }
    } else if (dist <= radiusPx * 0.92) {
      return true;
    }
  }
  return false;
}

function getPointFogCoverageType(xPct, yPct, fogState, scene = null, tokens = [], stageWidth = 960, stageHeight = 540, effectiveGridStepPx = null) {
  const fog = parseBoardFogState(fogState);
  if (!fog.enabled) return null;
  let coverage = fog.baseMode === "covered" ? (fog.baseType === "mist" ? "mist" : "lighting") : null;
  const w = Math.max(120, Number(stageWidth) || 960);
  const h = Math.max(120, Number(stageHeight) || 540);
  for (const op of fog.ops) {
    if (isPointInsideFogOp(xPct, yPct, op, w, h)) {
      coverage = op.action === "reveal" ? null : (op.fogType === "mist" ? "mist" : "lighting");
    }
  }
  if (!coverage) return null;
  if (isPointIlluminatedByTokens(xPct, yPct, scene, tokens, w, h, effectiveGridStepPx)) {
    return null;
  }
  return coverage;
}

function isPointCoveredBySceneFog(xPct, yPct, fogState, scene = null, tokens = [], stageWidth = 960, stageHeight = 540, effectiveGridStepPx = null) {
  return getPointFogCoverageType(xPct, yPct, fogState, scene, tokens, stageWidth, stageHeight, effectiveGridStepPx) !== null;
}

function computePerpendicularMistBillows(fogState, scene = null, tokens = [], stageWidth = 960, stageHeight = 540, dioramaYaw = 0, effectiveGridStepPx = null) {
  const fog = parseBoardFogState(fogState);
  if (!fog.enabled) return [];
  const hasMistBase = fog.baseMode === "covered" && fog.baseType === "mist";
  const hasMistOps = fog.ops.some((op) => op.action !== "reveal" && op.fogType === "mist");
  if (!hasMistBase && !hasMistOps) return [];

  const w = Math.max(120, Number(stageWidth) || 960);
  const h = Math.max(120, Number(stageHeight) || 540);
  const cols = 12;
  const rows = 8;
  const billows = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const jitterX = (((r * 7 + c * 13) % 5) - 2) * 0.75;
      const jitterY = (((r * 11 + c * 5) % 5) - 2) * 0.7;
      const x = Math.max(3, Math.min(97, Math.round((((c + 0.5) / cols) * 100 + jitterX) * 10) / 10));
      const y = Math.max(4, Math.min(96, Math.round((((r + 0.5) / rows) * 100 + jitterY) * 10) / 10));
      const cov = getPointFogCoverageType(x, y, fog, scene, tokens, w, h, effectiveGridStepPx);
      if (cov !== "mist") continue;
      const variant = (r * 3 + c) % 3;
      const widthPct = Math.round((100 / cols) * (2.25 + variant * 0.18) * 10) / 10;
      const heightPct = Math.round((100 / rows) * (1.85 + ((variant + 1) % 3) * 0.16) * 10) / 10;
      const zIndex = computeBoardElementZIndex("overlay", true, x, y, dioramaYaw, false, false) + 25;
      billows.push({
        id: `m_${r}_${c}`,
        x,
        y,
        widthPct,
        heightPct,
        variant,
        zIndex
      });
    }
  }
  return billows;
}

function snapPercentToBoardGridCell(xPct, yPct, stageWidth, stageHeight, gridStepPx, isDiorama = false, tiltDeg = 54) {
  const metrics = computeAdaptiveBoardGridMetrics(stageWidth, stageHeight, gridStepPx, Boolean(isDiorama), tiltDeg);
  const clampedX = Math.max(0, Math.min(100, Number(xPct) || 0));
  const clampedY = Math.max(0, Math.min(100, Number(yPct) || 0));
  const px = (clampedX / 100) * metrics.width;
  const py = (clampedY / 100) * metrics.height;
  const maxCol = Math.max(0, isDiorama ? metrics.cols - 1 : Math.max(0, Math.ceil(metrics.width / metrics.cellW) - 1));
  const maxRow = Math.max(0, isDiorama ? metrics.rows - 1 : Math.max(0, Math.ceil(metrics.height / metrics.cellH) - 1));
  const col = Math.max(0, Math.min(maxCol, Math.floor(px / metrics.cellW)));
  const row = Math.max(0, Math.min(maxRow, Math.floor(py / metrics.cellH)));
  const centerX = Math.min(metrics.width, Math.max(0, (col + 0.5) * metrics.cellW));
  const centerY = Math.min(metrics.height, Math.max(0, (row + 0.5) * metrics.cellH));
  return {
    xPct: Math.round(((centerX / metrics.width) * 100) * 1000) / 1000,
    yPct: Math.round(((centerY / metrics.height) * 100) * 1000) / 1000,
    col,
    row,
    cellW: metrics.cellW,
    cellH: metrics.cellH,
    cols: metrics.cols,
    rows: metrics.rows
  };
}

function resolveKeyboardTokenMoveDirection(key, isDiorama = false, yawDeg = 0) {
  const normalized = String(key || "").toLowerCase();
  let sx = 0;
  let sy = 0;
  if (normalized === "arrowup" || normalized === "w") sy = -1;
  else if (normalized === "arrowdown" || normalized === "s") sy = 1;
  else if (normalized === "arrowleft" || normalized === "a") sx = -1;
  else if (normalized === "arrowright" || normalized === "d") sx = 1;
  else return null;

  if (!isDiorama) {
    return { dx: sx, dy: sy };
  }
  const snappedYaw = Math.round(normalizeBoardYaw(yawDeg) / 90) * 90;
  const rad = (snappedYaw * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  const dx = sx * cos + sy * sin;
  const dy = -sx * sin + sy * cos;
  return { dx, dy };
}

function stepPercentByBoardGrid(xPct, yPct, dx, dy, stageWidth, stageHeight, gridStepPx, isDiorama = false, tiltDeg = 54, snapToGrid = false) {
  const metrics = computeAdaptiveBoardGridMetrics(stageWidth, stageHeight, gridStepPx, Boolean(isDiorama), tiltDeg);
  const stepX = Number(dx) || 0;
  const stepY = Number(dy) || 0;
  if (snapToGrid) {
    const current = snapPercentToBoardGridCell(xPct, yPct, stageWidth, stageHeight, gridStepPx, isDiorama, tiltDeg);
    const maxCol = Math.max(0, isDiorama ? metrics.cols - 1 : Math.max(0, Math.ceil(metrics.width / metrics.cellW) - 1));
    const maxRow = Math.max(0, isDiorama ? metrics.rows - 1 : Math.max(0, Math.ceil(metrics.height / metrics.cellH) - 1));
    const nextCol = Math.max(0, Math.min(maxCol, current.col + stepX));
    const nextRow = Math.max(0, Math.min(maxRow, current.row + stepY));
    const cx = Math.min(metrics.width, Math.max(0, (nextCol + 0.5) * metrics.cellW));
    const cy = Math.min(metrics.height, Math.max(0, (nextRow + 0.5) * metrics.cellH));
    return {
      xPct: Math.round(((cx / metrics.width) * 100) * 1000) / 1000,
      yPct: Math.round(((cy / metrics.height) * 100) * 1000) / 1000,
      col: nextCol,
      row: nextRow
    };
  }
  const px = ((Number(xPct) || 0) / 100) * metrics.width + stepX * metrics.cellW;
  const py = ((Number(yPct) || 0) / 100) * metrics.height + stepY * metrics.cellH;
  const nextX = Math.max(0, Math.min(100, (px / metrics.width) * 100));
  const nextY = Math.max(0, Math.min(100, (py / metrics.height) * 100));
  return {
    xPct: Math.round(nextX * 1000) / 1000,
    yPct: Math.round(nextY * 1000) / 1000
  };
}

function unprojectDioramaClientPoint(params) {
  if (!params || typeof params !== "object") return null;
  const {
    mx,
    my,
    stageLeft = 0,
    stageTop = 0,
    stageWidth,
    stageHeight,
    perspectivePx = 1180,
    perspOriginX,
    perspOriginY,
    dioramaScale = 0.86,
    tiltDeg = 54,
    yawDeg = 0
  } = params;
  const sw = Number(stageWidth);
  const sh = Number(stageHeight);
  const p = Number(perspectivePx) || 1180;
  const k = Number(dioramaScale) || 0.86;
  if (!Number.isFinite(mx) || !Number.isFinite(my) || !Number.isFinite(sw) || !Number.isFinite(sh) || sw <= 0 || sh <= 0 || p <= 1 || k <= 0) {
    return null;
  }
  const cx = (Number(stageLeft) || 0) + sw / 2;
  const cy = (Number(stageTop) || 0) + sh / 2;
  const ox = Number.isFinite(Number(perspOriginX)) ? Number(perspOriginX) : cx;
  const oy = Number.isFinite(Number(perspOriginY)) ? Number(perspOriginY) : cy;
  const alpha = ((Number(tiltDeg) || 0) * Math.PI) / 180;
  const gamma = ((Number(yawDeg) || 0) * Math.PI) / 180;
  const cosA = Math.cos(alpha);
  const sinA = Math.sin(alpha);
  const cosG = Math.cos(gamma);
  const sinG = Math.sin(gamma);

  const denomY = p * k * cosA + (my - oy) * sinA;
  if (Math.abs(denomY) < 1e-4) return null;
  const y1 = (p * (my - cy)) / denomY;
  const z3d = y1 * sinA;
  const perspDenom = p - z3d;
  if (perspDenom <= 1) return null;
  const s = p / perspDenom;
  const x1 = ((mx - ox) / s - (cx - ox)) / k;

  const lx = x1 * cosG + y1 * sinG;
  const ly = -x1 * sinG + y1 * cosG;
  const u = lx + sw / 2;
  const v = ly + sh / 2;
  const xPct = Math.round(Math.max(0, Math.min(100, (u / sw) * 100)) * 100) / 100;
  const yPct = Math.round(Math.max(0, Math.min(100, (v / sh) * 100)) * 100) / 100;
  return { xPct, yPct };
}

function parseCssLengthOrPercent(rawToken, totalPx, fallbackPx) {
  const token = String(rawToken || "").trim();
  if (!token) return fallbackPx;
  if (token.endsWith("%")) {
    const pct = parseFloat(token);
    return Number.isFinite(pct) ? (pct / 100) * totalPx : fallbackPx;
  }
  const px = parseFloat(token);
  return Number.isFinite(px) ? px : fallbackPx;
}

function resolveBoardStagePercentCoords(eventOrPoint, stageEl) {
  if (!eventOrPoint || !stageEl || typeof stageEl.getBoundingClientRect !== "function") return null;
  const clientX = Number(eventOrPoint.clientX);
  const clientY = Number(eventOrPoint.clientY);
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;

  const isDiorama = Boolean(stageEl.classList?.contains?.("is-diorama"));
  const canvas = isDiorama
    ? (stageEl.parentElement?.classList?.contains?.("board-map-canvas")
      ? stageEl.parentElement
      : (typeof document !== "undefined" ? document.getElementById?.("boardMapCanvas") : null))
    : null;

  if (isDiorama && canvas && typeof canvas.getBoundingClientRect === "function") {
    const canvasRect = canvas.getBoundingClientRect();
    const cw = Math.max(1, canvas.offsetWidth || canvasRect.width || 1);
    const ch = Math.max(1, canvas.offsetHeight || canvasRect.height || 1);
    const sw = Math.max(1, stageEl.offsetWidth || stageEl.clientWidth || 1);
    const sh = Math.max(1, stageEl.offsetHeight || stageEl.clientHeight || 1);
    const stageLeft = Number(stageEl.offsetLeft) || 0;
    const stageTop = Number(stageEl.offsetTop) || 0;
    if (canvasRect.width > 0 && canvasRect.height > 0 && sw > 0 && sh > 0) {
      const mx = ((clientX - canvasRect.left) * cw) / canvasRect.width;
      const my = ((clientY - canvasRect.top) * ch) / canvasRect.height;
      const csCanvas = typeof window !== "undefined" && typeof window.getComputedStyle === "function"
        ? window.getComputedStyle(canvas)
        : null;
      const csStage = typeof window !== "undefined" && typeof window.getComputedStyle === "function"
        ? window.getComputedStyle(stageEl)
        : null;
      const perspectivePx = parseFloat(csCanvas?.perspective || "") || 1180;
      const originParts = String(csCanvas?.perspectiveOrigin || "50% 42%").trim().split(/\s+/);
      const perspOriginX = parseCssLengthOrPercent(originParts[0], cw, cw * 0.5);
      const perspOriginY = parseCssLengthOrPercent(originParts[1], ch, ch * 0.42);
      const tiltRaw =
        stageEl.style?.getPropertyValue?.("--board-diorama-tilt") ||
        csStage?.getPropertyValue?.("--board-diorama-tilt") ||
        "54";
      const yawRaw =
        stageEl.style?.getPropertyValue?.("--board-diorama-yaw") ||
        csStage?.getPropertyValue?.("--board-diorama-yaw") ||
        "0";
      const tiltDeg = clampBoardTilt(parseFloat(tiltRaw) || 54);
      const yawDeg = parseFloat(yawRaw) || 0;
      const scaleRaw =
        canvas.style?.getPropertyValue?.("--board-diorama-scale") ||
        csCanvas?.getPropertyValue?.("--board-diorama-scale") ||
        stageEl.style?.getPropertyValue?.("--board-diorama-scale") ||
        csStage?.getPropertyValue?.("--board-diorama-scale") ||
        "0.86";
      const dioramaScale = parseFloat(scaleRaw) || 0.86;
      const unprojected = unprojectDioramaClientPoint({
        mx,
        my,
        stageLeft,
        stageTop,
        stageWidth: sw,
        stageHeight: sh,
        perspectivePx,
        perspOriginX,
        perspOriginY,
        dioramaScale,
        tiltDeg,
        yawDeg
      });
      if (unprojected) return unprojected;
    }
  }

  const rect = stageEl.getBoundingClientRect();
  const width = Math.max(1, rect.width > 0 ? rect.width : stageEl.clientWidth || 1);
  const height = Math.max(1, rect.height > 0 ? rect.height : stageEl.clientHeight || 1);
  const px = Math.max(0, Math.min(width, clientX - rect.left - (stageEl.clientLeft || 0)));
  const py = Math.max(0, Math.min(height, clientY - rect.top - (stageEl.clientTop || 0)));
  return {
    xPct: Math.round(((px / width) * 100) * 100) / 100,
    yPct: Math.round(((py / height) * 100) * 100) / 100
  };
}

function normalizeLibrarySystemClient(system) {
  return system === "dnd_2024" ? "dnd_2024" : "ordem_v2";
}

function normalizeLibraryKindClient(kind) {
  return kind === "spell" ? "spell" : "item";
}

function normalizeLibraryTextToken(str) {
  return String(str ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function normalizeSheetItemEntry(raw) {
  if (typeof raw === "string") {
    const clean = raw.trim();
    if (!clean) return null;
    const qtyMatch = clean.match(/^(.*?)\s*\((\d+)x\)$/i);
    return {
      id: "",
      name: qtyMatch ? qtyMatch[1].trim() : clean,
      category: "Equipamento",
      meta: "",
      cost: "",
      weight: "",
      qty: qtyMatch ? Math.max(1, Number(qtyMatch[2]) || 1) : 1,
      summary: ""
    };
  }
  if (!raw || typeof raw !== "object") return null;
  const name = String(raw.name || raw.title || "").trim();
  if (!name) return null;
  return {
    id: String(raw.id || "").trim(),
    name: name.slice(0, 120),
    category: String(raw.category || "Equipamento").trim().slice(0, 80),
    meta: String(raw.meta || raw.stats || "").trim().slice(0, 180),
    cost: String(raw.cost || "").trim().slice(0, 60),
    weight: String(raw.weight || "").trim().slice(0, 60),
    qty: Math.max(1, Math.min(999, Math.trunc(Number(raw.qty) || 1))),
    summary: String(raw.summary || raw.description || "").trim().slice(0, 2000)
  };
}

function normalizeSheetSpellEntry(raw, system = "dnd_2024") {
  const sys = normalizeLibrarySystemClient(system);
  if (typeof raw === "string") {
    const clean = raw.trim();
    if (!clean) return null;
    if (sys === "ordem_v2") {
      return {
        id: "",
        name: clean.slice(0, 120),
        element: "Medo",
        circle: 1,
        cost: "2 PD",
        exec: "1 Ação",
        range: "Curto",
        duration: "Cena",
        summary: ""
      };
    }
    return {
      id: "",
      name: clean.slice(0, 120),
      level: 0,
      school: "",
      time: "",
      range: "",
      duration: "",
      conc: false,
      ritual: false,
      classes: [],
      summary: ""
    };
  }
  if (!raw || typeof raw !== "object") return null;
  const name = String(raw.name || raw.title || "").trim();
  if (!name) return null;
  if (sys === "ordem_v2") {
    const circleRaw = Number(raw.circle ?? raw.level);
    return {
      id: String(raw.id || "").trim(),
      name: name.slice(0, 120),
      element: String(raw.element || raw.category || "Medo").trim().slice(0, 40),
      circle: Number.isFinite(circleRaw) ? Math.max(1, Math.min(4, Math.trunc(circleRaw))) : 1,
      cost: String(raw.cost || "2 PD").trim().slice(0, 40),
      exec: String(raw.exec || raw.time || "1 Ação").trim().slice(0, 60),
      range: String(raw.range || "Curto").trim().slice(0, 60),
      duration: String(raw.duration || "Cena").trim().slice(0, 60),
      summary: String(raw.summary || raw.description || "").trim().slice(0, 2000)
    };
  }
  const lvlRaw = Number(raw.level);
  return {
    id: String(raw.id || "").trim(),
    name: name.slice(0, 120),
    level: Number.isFinite(lvlRaw) ? Math.max(0, Math.min(9, Math.trunc(lvlRaw))) : 0,
    school: String(raw.school || raw.category || "").trim().slice(0, 60),
    time: String(raw.time || "").trim().slice(0, 60),
    range: String(raw.range || "").trim().slice(0, 60),
    duration: String(raw.duration || "").trim().slice(0, 60),
    conc: Boolean(raw.conc),
    ritual: Boolean(raw.ritual),
    classes: Array.isArray(raw.classes) ? raw.classes.map((c) => String(c).trim()).filter(Boolean) : [],
    summary: String(raw.summary || raw.description || "").trim().slice(0, 2000)
  };
}

function getSheetEquipmentItems(sheetData, system) {
  const sys = normalizeLibrarySystemClient(system || sheetData?.system);
  const richKey = sys === "dnd_2024" ? "equipmentItems" : "inventoryItems";
  const legacyKey = sys === "dnd_2024" ? "equipment" : "inventoryLines";
  const rich = Array.isArray(sheetData?.[richKey])
    ? sheetData[richKey].map(normalizeSheetItemEntry).filter(Boolean)
    : [];
  if (rich.length > 0) return rich;
  const legacy = Array.isArray(sheetData?.[legacyKey]) ? sheetData[legacyKey] : [];
  return legacy
    .map((line) => normalizeSheetItemEntry(line))
    .filter(Boolean);
}

function formatLegacyEquipmentLine(item) {
  if (!item || !item.name) return "";
  return item.qty > 1 ? `${item.name} (${item.qty}x)` : item.name;
}

function syncLegacyInventoryFields(sheetData, system) {
  const next = sheetData && typeof sheetData === "object" ? { ...sheetData } : {};
  const sys = normalizeLibrarySystemClient(system || next.system);
  const richItems = getSheetEquipmentItems(next, sys);
  if (sys === "dnd_2024") {
    next.equipmentItems = richItems;
    next.equipment = richItems.map(formatLegacyEquipmentLine).filter(Boolean);
  } else {
    next.inventoryItems = richItems;
    const lines = richItems.map(formatLegacyEquipmentLine).filter(Boolean);
    while (lines.length < 18) lines.push("");
    next.inventoryLines = lines;
  }
  return next;
}

function getSheetRitualsOrSpells(sheetData, system) {
  const sys = normalizeLibrarySystemClient(system || sheetData?.system);
  const key = sys === "dnd_2024" ? "spells" : "rituals";
  const rawList = Array.isArray(sheetData?.[key]) ? sheetData[key] : [];
  return rawList.map((entry) => normalizeSheetSpellEntry(entry, sys)).filter(Boolean);
}

function addLibraryEntryToSheetData(sheetData, entry, system) {
  const sys = normalizeLibrarySystemClient(system || entry?.system || sheetData?.system);
  const kind = normalizeLibraryKindClient(entry?.kind);
  const next = { ...(sheetData && typeof sheetData === "object" ? sheetData : {}), system: sys };

  if (kind === "item") {
    const incoming = normalizeSheetItemEntry(entry);
    if (!incoming) return next;
    const existing = getSheetEquipmentItems(next, sys);
    const matchIdx = existing.findIndex(
      (it) => normalizeLibraryTextToken(it.name) === normalizeLibraryTextToken(incoming.name)
    );
    if (matchIdx >= 0) {
      const prev = existing[matchIdx];
      existing[matchIdx] = {
        ...prev,
        category: prev.category && prev.category !== "Equipamento" ? prev.category : incoming.category,
        meta: prev.meta || incoming.meta,
        cost: prev.cost || incoming.cost,
        weight: prev.weight || incoming.weight,
        summary: prev.summary || incoming.summary,
        qty: Math.min(999, (prev.qty || 1) + (incoming.qty || 1))
      };
    } else {
      existing.push(incoming);
    }
    if (sys === "dnd_2024") {
      next.equipmentItems = existing;
    } else {
      next.inventoryItems = existing;
    }
    return syncLegacyInventoryFields(next, sys);
  }

  const incomingSpell = normalizeSheetSpellEntry(entry, sys);
  if (!incomingSpell) return next;
  const fieldKey = sys === "dnd_2024" ? "spells" : "rituals";
  const existingSpells = getSheetRitualsOrSpells(next, sys);
  const idx = existingSpells.findIndex(
    (sp) => normalizeLibraryTextToken(sp.name) === normalizeLibraryTextToken(incomingSpell.name)
  );
  if (idx >= 0) {
    existingSpells[idx] = {
      ...existingSpells[idx],
      ...incomingSpell,
      summary: incomingSpell.summary || existingSpells[idx].summary
    };
  } else {
    existingSpells.push(incomingSpell);
  }
  next[fieldKey] = existingSpells;
  return next;
}

function filterLibraryEntries(entries, filters = {}) {
  const list = Array.isArray(entries) ? entries : [];
  const q = normalizeLibraryTextToken(filters.query);
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const sysFilter = filters.system && filters.system !== "all" ? normalizeLibrarySystemClient(filters.system) : null;
  const kindFilter = filters.kind && filters.kind !== "all" ? normalizeLibraryKindClient(filters.kind) : null;
  const catFilter = filters.category && filters.category !== "all" ? normalizeLibraryTextToken(filters.category) : null;
  const levelFilter = filters.level !== undefined && filters.level !== null && filters.level !== "all"
    ? String(filters.level)
    : null;
  const onlyCustom = Boolean(filters.onlyCustom);

  return list.filter((entry) => {
    if (!entry || typeof entry !== "object") return false;
    const entrySys = normalizeLibrarySystemClient(entry.system);
    const entryKind = normalizeLibraryKindClient(entry.kind);
    if (sysFilter && entrySys !== sysFilter) return false;
    if (kindFilter && entryKind !== kindFilter) return false;
    if (onlyCustom && !entry.isCustom) return false;
    if (catFilter) {
      const catHay = normalizeLibraryTextToken(entry.category || entry.element || entry.school || "");
      if (catHay !== catFilter) return false;
    }
    if (levelFilter !== null) {
      const lvlVal = entry.circle !== undefined ? entry.circle : entry.level;
      if (lvlVal === undefined || lvlVal === null || String(lvlVal) !== levelFilter) return false;
    }
    if (tokens.length > 0) {
      const hay = normalizeLibraryTextToken([
        entry.name,
        entry.category,
        entry.element,
        entry.school,
        entry.meta,
        entry.cost,
        entry.range,
        entry.time,
        entry.summary,
        Array.isArray(entry.classes) ? entry.classes.join(" ") : ""
      ].filter(Boolean).join(" "));
      if (!tokens.every((tok) => hay.includes(tok))) return false;
    }
    return true;
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    computeBoardRulerMetrics,
    formatTestMetaText,
    formatNpcMetaText,
    formatPoiStatusParts,
    computeDioramaTokenDepth,
    isMobileDrawerViewport,
    clampBoardContextMenuPosition,
    normalizeBoardYaw,
    clampBoardTilt,
    computeDioramaStandeePitch,
    stepBoardZoom,
    parseSceneBranchTargets,
    computeFlowEdgeCurve,
    BOARD_LAYER_ORDER,
    BOARD_LAYER_META,
    normalizeBoardLayerClient,
    computeBoardDioramaDepth,
    computeBoardElementZIndex,
    computeStandeeFacingTowardAgents,
    collectMediaFolderNames,
    filterSceneImageMedia,
    getMediaFolderCounts,
    getMediaLayerCounts,
    computeCropDrawRect,
    getCampaignSystemLabel,
    normalizeClientCampaignSystem,
    dndAbilityModifier,
    formatSignedMod,
    dndProficiencyBonus,
    dndPointBuyCost,
    computeDndSheetDerived,
    ordemDieMaxValue,
    computeOrdemSheetDerived,
    parseSheetRouteHash,
    filterDndSpells,
    computeBoardDeltaPercent,
    computePropResizeScale,
    computePropCornerResizeScale,
    computeTightPropBoxMetrics,
    sortCombatantsByInitiative,
    advanceCombatTurn,
    buildUniqueCombatantCopyName,
    parseNpcSheetData,
    filterCampaignNpcs,
    computeNpcAbilityMod,
    formatNpcSignedMod,
    isDndNpc,
    stripBinaryMediaFromCampaignJson,
    extractInviteCodeClient,
    buildCampaignInviteUrl,
    getAgentSystemClient,
    filterDetachedCompatibleAgents,
    filterSceneMarkerCandidates,
    shouldReplaceMapOnDrop,
    computeMaqueteDiceLayout,
    buildBoardDiceRollPayload,
    normalizeClientGridMeters,
    formatGridMetersLabel,
    computeAdaptiveBoardGridMetrics,
    BOARD_DICE_COLOR_PRESETS,
    normalizeHexDiceColor,
    buildDiceColorPalette,
    computeDiceThrowPhysics,
    BOARD_DRAW_COLORS,
    parseBoardDrawings,
    parseBoardFogState,
    parseTokenLightConfig,
    computeTokenLightRadiusPx,
    buildGameRouteUrl,
    pointToSegmentDistance2D,
    doesPointHitDrawingShape,
    eraseDrawingsAtPoint,
    isPointInsideFogOp,
    isPointIlluminatedByTokens,
    getPointFogCoverageType,
    isPointCoveredBySceneFog,
    computePerpendicularMistBillows,
    snapPercentToBoardGridCell,
    resolveKeyboardTokenMoveDirection,
    stepPercentByBoardGrid,
    unprojectDioramaClientPoint,
    resolveBoardStagePercentCoords,
    normalizeLibrarySystemClient,
    normalizeLibraryKindClient,
    normalizeSheetItemEntry,
    normalizeSheetSpellEntry,
    getSheetEquipmentItems,
    syncLegacyInventoryFields,
    getSheetRitualsOrSpells,
    addLibraryEntryToSheetData,
    filterLibraryEntries
  };
}



