// =========================================================================
// UTILITÁRIOS PUROS DO WORKSPACE E RÉGUA DO TABULEIRO
// =========================================================================
function computeBoardRulerMetrics(start, end, gridStepPx, metersPerSquare = 1.5) {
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
  const safeScale = Number.isFinite(metersPerSquare) && metersPerSquare > 0 ? metersPerSquare : 1.5;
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

function formatNpcMetaText(npc, playerView = false) {
  if (!npc || typeof npc !== "object") return "";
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
  return tilt >= 24 ? -90 : -tilt;
}

function computeBoardDioramaDepth(xPct, yPct, yawDeg = 0, isSelected = false, isMarker = false) {
  const x = Number.isFinite(Number(xPct)) ? Math.max(0, Math.min(100, Number(xPct))) : 50;
  const y = Number.isFinite(Number(yPct)) ? Math.max(0, Math.min(100, Number(yPct))) : 50;
  const rad = (normalizeBoardYaw(yawDeg) * Math.PI) / 180;
  const screenDepth = (x - 50) * Math.sin(rad) + (y - 50) * Math.cos(rad);
  const baseDepth = 160 + Math.round(screenDepth * 2) + (isMarker ? 1 : 0);
  return isSelected ? baseDepth + 400 : Math.max(10, baseDepth);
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

function collectMediaFolderNames(folders, mediaItems) {
  const names = new Set();
  for (const folder of Array.isArray(folders) ? folders : []) {
    const clean = String(folder?.name || "").trim();
    if (clean) names.add(clean);
  }
  for (const item of Array.isArray(mediaItems) ? mediaItems : []) {
    if (item?.kind !== "image") continue;
    const clean = String(item?.folder || "").trim();
    if (clean) names.add(clean);
  }
  return Array.from(names).sort((a, b) => a.localeCompare(b, "pt-BR"));
}

function filterSceneImageMedia(mediaItems, activeFolder = "__all__", searchQuery = "") {
  const norm = (value) =>
    String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  const q = norm(searchQuery);
  return (Array.isArray(mediaItems) ? mediaItems : []).filter((item) => {
    if (!item || item.kind !== "image") return false;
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

function getMediaFolderCounts(folderNames, mediaItems) {
  const byFolder = {};
  for (const name of Array.isArray(folderNames) ? folderNames : []) {
    if (name) byFolder[name] = 0;
  }
  let total = 0;
  let unassigned = 0;
  for (const item of Array.isArray(mediaItems) ? mediaItems : []) {
    if (!item || item.kind !== "image") continue;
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
  const suggestedMaxHp = Math.max(1, hitDie + mods.CON + (level - 1) * Math.max(1, avgGain + mods.CON) + (hasTough ? level * 2 : 0));

  let ac = 10 + mods.DES;
  if (data?.classId === "barbaro") ac = Math.max(ac, 10 + mods.DES + mods.CON);
  if (data?.classId === "monge") ac = Math.max(ac, 10 + mods.DES + mods.SAB);
  if (data?.classId === "guerreiro" || data?.classId === "paladino") ac = 16;
  if (data?.classId === "clerigo" || data?.classId === "guardiao") ac = 14 + Math.min(2, mods.DES);

  const initiative = mods.DES + (data?.originFeatId === "alerta" ? profBonus : 0);
  const saveProfs = Array.isArray(data?.savingThrowProfs) ? data.savingThrowProfs : (cls ? cls.saves : []);
  const skillProfs = Array.isArray(data?.skillProfs) ? data.skillProfs : [];
  const skillsMeta = Array.isArray(catalog.skills) ? catalog.skills : [];
  const skillBonuses = {};
  for (const sk of skillsMeta) {
    const isProf = skillProfs.includes(sk.key);
    skillBonuses[sk.key] = (mods[sk.attr] || 0) + (isProf ? profBonus : 0);
  }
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

function computeOrdemSheetDerived(data) {
  const fisicoMax = ordemDieMaxValue(data?.attrFisico);
  const menteMax = ordemDieMaxValue(data?.attrMente);
  const emocaoMax = ordemDieMaxValue(data?.attrEmocao);
  const nivelMatch = String(data?.nivelNex || "1").match(/\d+/);
  const level = Math.max(1, Math.min(20, nivelMatch ? Number(nivelMatch[0]) : 1));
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
  const curDist = Math.max(6, Number(currentDist) || 6);
  const raw = baseScale * (curDist / baseDist);
  const clamped = Math.max(minScale, Math.min(maxScale, raw));
  return Math.round(clamped * 20) / 20;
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
    computeBoardDioramaDepth,
    computeStandeeFacingTowardAgents,
    collectMediaFolderNames,
    filterSceneImageMedia,
    getMediaFolderCounts,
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
    computeTightPropBoxMetrics
  };
}


