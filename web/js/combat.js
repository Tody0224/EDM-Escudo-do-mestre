// =========================================================================
// ABA: COMBATES DA CAMPANHA (PERSISTIDOS NO SERVIDOR) & RASTREADOR TÁTICO
// =========================================================================
const COMBAT_STATUS_OPTIONS = [
  { value: "prep", label: "Preparação" },
  { value: "active", label: "Em andamento" },
  { value: "finished", label: "Encerrado" }
];

let _combatSaveTimers = new Map();
let _combatInlineCreateOpen = false;
let _combatInlineRenameId = null;
let _combatQuickAddOpen = false;
let _combatFeedbackBanner = "";
let _combatFeedbackTimer = null;

function showCombatFeedback(message) {
  _combatFeedbackBanner = String(message || "");
  if (_combatFeedbackTimer) clearTimeout(_combatFeedbackTimer);
  if (_combatFeedbackBanner && typeof notifyUser === "function") {
    notifyUser(_combatFeedbackBanner, "info", 2400);
  }
  _combatFeedbackTimer = setTimeout(() => {
    _combatFeedbackBanner = "";
    if (state.viewMode === "combat") {
      const toast = $("combatFeedbackToast");
      if (toast) toast.remove();
    }
  }, 2600);
}

function parseDieSides(raw, fallback = 4) {
  if (typeof raw === "number" && raw > 0) return raw;
  const str = String(raw ?? "").trim().toLowerCase();
  const match = str.match(/d(\d+)/);
  if (match) return Number(match[1]) || fallback;
  const num = Number(str);
  return num > 0 ? num : fallback;
}

function getLegacyLocalCombatState(campId) {
  if (!campId) return null;
  try {
    const raw = localStorage.getItem(`em_combat_${campId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.participants) && parsed.participants.length > 0) {
      return parsed;
    }
  } catch {}
  return null;
}

function getCombatStateForCampaign(campId) {
  const combats = getCampaignCombats(campId);
  if (combats.length > 0) {
    const active = getActiveCampaignCombat(campId);
    if (active) {
      return {
        round: active.round || 1,
        activeUid: active.active_uid || null,
        started: Boolean(active.started),
        participants: active.participants || []
      };
    }
  }
  return getLegacyLocalCombatState(campId) || {
    round: 1,
    activeUid: null,
    started: false,
    participants: []
  };
}

function parseCombatParticipants(raw) {
  if (!raw) return [];
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p === "object")
      .map((p, idx) => {
        const sourceType = p.sourceType === "agent" || p.sourceType === "npc" ? p.sourceType : "custom";
        const side = p.side === "player" || p.side === "ally" || p.side === "neutral" || p.side === "enemy"
          ? p.side
          : sourceType === "agent"
            ? "player"
            : p.role === "Aliado"
              ? "ally"
              : p.role === "Neutro"
                ? "neutral"
                : "enemy";
        return {
          uid: String(p.uid || `p_${idx}`),
          sourceType,
          sourceId: p.sourceId !== undefined && p.sourceId !== null ? Number(p.sourceId) : null,
          isInstanceCopy: Boolean(p.isInstanceCopy),
          side,
          name: String(p.name || "Participante"),
          role: String(p.role || (sourceType === "agent" ? "Agente" : "Ameaça")),
          element: String(p.element || (sourceType === "agent" ? "Ordem" : "Nenhum")),
          accent: String(p.accent || (side === "player" ? "#2563eb" : side === "ally" ? "#16a34a" : side === "neutral" ? "#d97706" : "#dc2626")),
          initiative: Number.isFinite(Number(p.initiative)) ? Number(p.initiative) : 0,
          initDetail: String(p.initDetail || p.lastInitDetail || ""),
          attrDie: parseDieSides(p.attrDie ?? p.attr_fisico, 4),
          skillDie: parseDieSides(p.skillDie ?? p.percepcao, 4),
          hpCurrent: Math.max(0, Number(p.hpCurrent ?? p.hp_current ?? p.hpMax ?? p.hp_max ?? 10) || 0),
          hpMax: Math.max(1, Number(p.hpMax ?? p.hp_max ?? 10) || 1),
          pdCurrent: Math.max(0, Number(p.pdCurrent ?? p.pd_current ?? p.pdMax ?? p.pd_max ?? 10) || 0),
          pdMax: Math.max(0, Number(p.pdMax ?? p.pd_max ?? 10) || 0),
          rd: Math.max(0, Number(p.rd ?? 0) || 0),
          defesa: String(p.defesa || ""),
          conditions: Array.isArray(p.conditions) ? p.conditions.map((c) => String(c)) : [],
          note: String(p.note || p.notes || "")
        };
      });
  } catch {
    return [];
  }
}

function getActiveCampaignCombat(campId = state.activeCampaignId) {
  const combats = getCampaignCombats(campId);
  if (!combats.length) return null;
  const savedId = state.activeCombatIdByCampaign[campId];
  let row = combats.find((c) => c.id === savedId) || combats[0];
  state.activeCombatIdByCampaign[campId] = row.id;
  if (!Array.isArray(row._participants)) {
    row._participants = parseCombatParticipants(row.participants_json);
  }
  return {
    row,
    id: row.id,
    campaign_id: row.campaign_id,
    name: row.name,
    status: row.status === "active" || row.status === "finished" ? row.status : "prep",
    round: Math.max(1, Number(row.round) || 1),
    active_uid: row.active_uid || "",
    started: Boolean(row.started),
    notes: row.notes || "",
    participants: row._participants
  };
}

function selectCampaignCombat(combatId) {
  if (!state.activeCampaignId) return;
  state.activeCombatIdByCampaign[state.activeCampaignId] = Number(combatId);
  _combatInlineRenameId = null;
  state.combatExpandedUid = null;
  updateTopBreadcrumb();
  renderCombatWorkspace();
}

function persistCampaignCombat(combat, immediate = true) {
  if (!combat || !combat.row) return;
  const row = combat.row;
  row.name = combat.name;
  row.status = combat.status;
  row.round = Math.max(1, Number(combat.round) || 1);
  row.active_uid = combat.active_uid || "";
  row.started = combat.started ? 1 : 0;
  row.notes = combat.notes || "";
  row._participants = combat.participants;
  row.participants_json = JSON.stringify(combat.participants);

  const payload = {
    name: row.name,
    status: row.status,
    round: row.round,
    active_uid: row.active_uid,
    started: row.started,
    notes: row.notes,
    participants_json: combat.participants
  };

  const prevTimer = _combatSaveTimers.get(row.id);
  if (prevTimer) clearTimeout(prevTimer);

  const runSave = () => {
    _combatSaveTimers.delete(row.id);
    api(`/api/campaign_combats/${row.id}`, "PUT", payload).catch((err) => {
      console.error("Falha ao salvar combate:", err);
    });
  };

  if (immediate) {
    runSave();
  } else {
    _combatSaveTimers.set(row.id, setTimeout(runSave, 350));
  }
}

function toggleCreateCombatInline(open) {
  _combatInlineCreateOpen = open !== undefined ? Boolean(open) : !_combatInlineCreateOpen;
  _combatInlineRenameId = null;
  renderCombatWorkspace();
  if (_combatInlineCreateOpen) {
    requestAnimationFrame(() => $("newCombatNameInput")?.focus());
  }
}

async function submitCreateCampaignCombat(event) {
  if (event) event.preventDefault();
  if (!state.activeCampaignId || isPlayerView()) return;
  const combats = getCampaignCombats(state.activeCampaignId);
  const inputVal = ($("newCombatNameInput")?.value || "").trim();
  const name = inputVal || `Combate ${combats.length + 1}`;
  const res = await api("/api/campaign_combats", "POST", {
    campaign_id: state.activeCampaignId,
    name,
    status: "prep",
    round: 1,
    active_uid: "",
    started: 0,
    notes: "",
    participants_json: []
  });
  _combatInlineCreateOpen = false;
  if (res && res.id) {
    state.activeCombatIdByCampaign[state.activeCampaignId] = res.id;
  }
  await loadAllData();
}

async function createQuickDefaultCombat(initialParticipants = [], customName = "") {
  if (!state.activeCampaignId || isPlayerView()) return null;
  const combats = getCampaignCombats(state.activeCampaignId);
  const name = customName || `Combate ${combats.length + 1}`;
  const res = await api("/api/campaign_combats", "POST", {
    campaign_id: state.activeCampaignId,
    name,
    status: "prep",
    round: 1,
    active_uid: initialParticipants[0]?.uid || "",
    started: 0,
    notes: "",
    participants_json: initialParticipants
  });
  if (res && res.id) {
    const newRow = {
      id: res.id,
      campaign_id: state.activeCampaignId,
      name,
      status: "prep",
      round: 1,
      active_uid: initialParticipants[0]?.uid || "",
      started: 0,
      notes: "",
      participants_json: JSON.stringify(initialParticipants),
      _participants: initialParticipants
    };
    state.campaign_combats.push(newRow);
    state.activeCombatIdByCampaign[state.activeCampaignId] = res.id;
    return getActiveCampaignCombat(state.activeCampaignId);
  }
  return null;
}

function startRenameActiveCombat() {
  const combat = getActiveCampaignCombat();
  if (!combat) return;
  _combatInlineRenameId = combat.id;
  _combatInlineCreateOpen = false;
  renderCombatWorkspace();
  requestAnimationFrame(() => {
    const inp = $("renameCombatInput");
    if (inp) {
      inp.focus();
      inp.select();
    }
  });
}

function cancelRenameActiveCombat() {
  _combatInlineRenameId = null;
  renderCombatWorkspace();
}

function submitRenameActiveCombat(event) {
  if (event) event.preventDefault();
  const combat = getActiveCampaignCombat();
  if (!combat) return;
  const nextName = ($("renameCombatInput")?.value || "").trim();
  if (!nextName) return;
  combat.name = nextName;
  _combatInlineRenameId = null;
  persistCampaignCombat(combat, true);
  updateTopBreadcrumb();
  renderCombatWorkspace();
}

async function duplicateActiveCombat() {
  const combat = getActiveCampaignCombat();
  if (!combat || isPlayerView()) return;
  const copyName = `${combat.name} (Cópia)`;
  const copyParticipants = combat.participants.map((p) => ({ ...p, conditions: [...(p.conditions || [])] }));
  const res = await api("/api/campaign_combats", "POST", {
    campaign_id: combat.campaign_id,
    name: copyName,
    status: "prep",
    round: 1,
    active_uid: copyParticipants[0]?.uid || "",
    started: 0,
    notes: combat.notes || "",
    participants_json: copyParticipants
  });
  if (res && res.id) {
    state.activeCombatIdByCampaign[combat.campaign_id] = res.id;
  }
  await loadAllData();
}

async function deleteActiveCombat() {
  const combat = getActiveCampaignCombat();
  if (!combat || isPlayerView()) return;
  if (!(await confirmAction(`Excluir o combate "${combat.name}" da campanha?`))) return;
  await api(`/api/campaign_combats/${combat.id}`, "DELETE");
  delete state.activeCombatIdByCampaign[combat.campaign_id];
  await loadAllData();
}

async function importLegacyLocalCombat() {
  if (!state.activeCampaignId || isPlayerView()) return;
  const legacy = getLegacyLocalCombatState(state.activeCampaignId);
  if (!legacy) return;
  const participants = parseCombatParticipants(legacy.participants);
  const res = await api("/api/campaign_combats", "POST", {
    campaign_id: state.activeCampaignId,
    name: "Combate Anterior",
    status: legacy.started ? "active" : "prep",
    round: Math.max(1, Number(legacy.round) || 1),
    active_uid: legacy.activeUid || "",
    started: legacy.started ? 1 : 0,
    notes: "",
    participants_json: participants
  });
  try {
    localStorage.removeItem(`em_combat_${state.activeCampaignId}`);
  } catch {}
  if (res && res.id) {
    state.activeCombatIdByCampaign[state.activeCampaignId] = res.id;
  }
  await loadAllData();
}

function buildAgentCombatant(agent) {
  const d = parseAgentData(agent.data_json);
  const isDnd = d.system === "dnd_2024";
  const pvMax = Math.max(1, parseInt(isDnd ? d.hpMax : d.pvMax, 10) || 12);
  const rawPvCur = isDnd ? d.hpCurrent : d.pvAtual;
  const pvCur = rawPvCur === "" || rawPvCur === null || rawPvCur === undefined
    ? pvMax
    : Math.max(0, parseInt(rawPvCur, 10) || 0);
  const pdMax = Math.max(0, parseInt(isDnd ? "0" : d.pdMax, 10) || (isDnd ? 0 : 10));
  const pdCur = d.pdAtual === "" || d.pdAtual === null || d.pdAtual === undefined
    ? pdMax
    : Math.max(0, parseInt(d.pdAtual, 10) || 0);

  const attrFis = parseDieSides(d.attrFisico, 4);
  const skillInit = parseDieSides((d.skills && (d.skills["Acrobacia"] || d.skills["Percepção"])) || "d4", 4);

  return {
    uid: `agent_${agent.id}`,
    sourceType: "agent",
    sourceId: agent.id,
    isInstanceCopy: false,
    side: "player",
    name: agent.name || "Agente",
    role: "Agente",
    element: "Ordem",
    accent: agent.accent_color || "#2563eb",
    initiative: 0,
    initDetail: "",
    attrDie: attrFis,
    skillDie: skillInit,
    hpCurrent: pvCur,
    hpMax: pvMax,
    pdCurrent: pdCur,
    pdMax: pdMax,
    rd: 0,
    defesa: isDnd ? String(d.ac || "") : "",
    conditions: [],
    note: d.meta || ""
  };
}

function buildNpcCombatant(npc, existingParticipants = []) {
  const skills = parseSkills(npc.skills_json);
  const sheet = parseNpcSheetData(npc.sheet_json);
  const attrFis = parseDieSides(npc.attr_fisico, 6);
  const skillInit = parseDieSides(skills["Acrobacia"] || skills["Percepção"] || 6, 6);

  const hasBaseAlready = existingParticipants.some(
    (p) => p.sourceType === "npc" && p.sourceId === npc.id
  );
  const uniqueName = typeof buildUniqueCombatantCopyName === "function"
    ? buildUniqueCombatantCopyName(npc.name || "Ameaça", existingParticipants)
    : (npc.name || "Ameaça");
  const uid = hasBaseAlready
    ? `npc_${npc.id}_c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`
    : `npc_${npc.id}`;
  const isDnd = typeof isDndNpc === "function" && isDndNpc(npc, getActiveCampaignSystem());
  const side = npc.role === "Aliado" ? "ally" : npc.role === "Neutro" ? "neutral" : "enemy";

  return {
    uid,
    sourceType: "npc",
    sourceId: npc.id,
    isInstanceCopy: hasBaseAlready,
    side,
    name: uniqueName,
    role: npc.role || "Criatura",
    element: isDnd ? (sheet.creature_type || "") : (npc.element || "Nenhum"),
    accent: side === "ally" ? "#16a34a" : side === "neutral" ? "#d97706" : "#dc2626",
    initiative: 0,
    initDetail: "",
    attrDie: attrFis,
    skillDie: skillInit,
    hpCurrent: hasBaseAlready ? Math.max(1, Number(npc.hp_max ?? 10)) : Number(npc.hp_current ?? npc.hp_max ?? 10),
    hpMax: Math.max(1, Number(npc.hp_max ?? 10)),
    pdCurrent: isDnd ? 0 : (hasBaseAlready ? Math.max(0, Number(npc.pd_max ?? 10)) : Number(npc.pd_current ?? npc.pd_max ?? 10)),
    pdMax: isDnd ? 0 : Math.max(0, Number(npc.pd_max ?? 10)),
    rd: isDnd ? 0 : Number(npc.rd ?? 0),
    defesa: sheet.defesa || "",
    conditions: [],
    note: npc.location || ""
  };
}

function syncCombatantsFromLiveSources(combat) {
  if (!combat || !Array.isArray(combat.participants)) return;
  combat.participants.forEach((p) => {
    if (p.sourceType === "agent") {
      const ag = state.agents.find((a) => a.id === p.sourceId);
      if (ag) {
        const fresh = buildAgentCombatant(ag);
        p.name = fresh.name;
        p.accent = fresh.accent;
        p.hpCurrent = fresh.hpCurrent;
        p.hpMax = fresh.hpMax;
        p.pdCurrent = fresh.pdCurrent;
        p.pdMax = fresh.pdMax;
        p.attrDie = fresh.attrDie;
        p.skillDie = fresh.skillDie;
        p.defesa = fresh.defesa;
      }
    } else if (p.sourceType === "npc") {
      const npc = state.npcs.find((n) => n.id === p.sourceId);
      if (npc) {
        const sheet = parseNpcSheetData(npc.sheet_json);
        const skills = parseSkills(npc.skills_json);
        const isDnd = typeof isDndNpc === "function" && isDndNpc(npc, getActiveCampaignSystem());
        p.role = npc.role || p.role;
        p.element = isDnd ? (sheet.creature_type || "") : (npc.element || p.element);
        p.rd = isDnd ? 0 : Number(npc.rd ?? p.rd);
        p.defesa = sheet.defesa || p.defesa;
        p.attrDie = parseDieSides(npc.attr_fisico, 6);
        p.skillDie = parseDieSides(skills["Acrobacia"] || skills["Percepção"] || 6, 6);
        if (!p.isInstanceCopy) {
          p.name = npc.name;
          p.hpCurrent = Number(npc.hp_current ?? p.hpCurrent);
          p.hpMax = Math.max(1, Number(npc.hp_max ?? p.hpMax));
          p.pdCurrent = isDnd ? 0 : Number(npc.pd_current ?? p.pdCurrent);
          p.pdMax = isDnd ? 0 : Math.max(0, Number(npc.pd_max ?? p.pdMax));
        }
      }
    }
  });
}

function getCombatantAvatarSrc(p) {
  if (p.sourceType === "agent") {
    const ag = state.agents.find((a) => a.id === p.sourceId);
    return ag?.portrait_data || "";
  }
  if (p.sourceType === "npc") {
    const npc = state.npcs.find((n) => n.id === p.sourceId);
    return npc?.image_url ? authMediaUrl(npc.image_url) : "";
  }
  return "";
}

function getCombatantImagePos(p) {
  if (p.sourceType === "npc") {
    const npc = state.npcs.find((n) => n.id === p.sourceId);
    return npc?.image_position || "center";
  }
  return "center";
}

function sortActiveCombatParticipants(combat) {
  combat.participants = typeof sortCombatantsByInitiative === "function"
    ? sortCombatantsByInitiative(combat.participants)
    : combat.participants.sort((a, b) => (b.initiative - a.initiative) || a.name.localeCompare(b.name, "pt-BR"));
}

async function addAgentToActiveCombat(agentId) {
  let combat = getActiveCampaignCombat();
  if (!combat) {
    combat = await createQuickDefaultCombat([]);
    if (!combat) return;
  }
  const uid = `agent_${agentId}`;
  if (combat.participants.some((p) => p.uid === uid)) return;
  const ag = state.agents.find((a) => a.id === agentId);
  if (!ag) return;
  combat.participants.push(buildAgentCombatant(ag));
  if (!combat.active_uid && combat.participants.length > 0) {
    combat.active_uid = combat.participants[0].uid;
  }
  persistCampaignCombat(combat, true);
  updateTopBreadcrumb();
  renderCombatWorkspace();
}

async function addAllCampaignAgentsToCombat() {
  let combat = getActiveCampaignCombat();
  if (!combat) {
    combat = await createQuickDefaultCombat([]);
    if (!combat) return;
  }
  const campAgents = getCampaignAgents();
  let added = 0;
  campAgents.forEach((ag) => {
    const uid = `agent_${ag.id}`;
    if (!combat.participants.some((p) => p.uid === uid)) {
      combat.participants.push(buildAgentCombatant(ag));
      added += 1;
    }
  });
  if (!combat.active_uid && combat.participants.length > 0) {
    combat.active_uid = combat.participants[0].uid;
  }
  if (added > 0) {
    persistCampaignCombat(combat, true);
    updateTopBreadcrumb();
    renderCombatWorkspace();
  }
}

async function addNpcToActiveCombat(npcId) {
  let combat = getActiveCampaignCombat();
  if (!combat) {
    combat = await createQuickDefaultCombat([]);
    if (!combat) return;
  }
  const npc = state.npcs.find((n) => n.id === npcId);
  if (!npc) return;
  const entry = buildNpcCombatant(npc, combat.participants);
  combat.participants.push(entry);
  if (!combat.active_uid && combat.participants.length > 0) {
    combat.active_uid = combat.participants[0].uid;
  }
  persistCampaignCombat(combat, true);
  updateTopBreadcrumb();
  renderCombatWorkspace();
}

async function sendNpcToActiveCombat(npcId, openCombatTab = false) {
  if (isPlayerView()) return;
  const npc = state.npcs.find((n) => n.id === npcId);
  if (!npc) return;
  let combat = getActiveCampaignCombat();
  if (!combat) {
    combat = await createQuickDefaultCombat([]);
    if (!combat) return;
  }
  const entry = buildNpcCombatant(npc, combat.participants);
  combat.participants.push(entry);
  if (!combat.active_uid) combat.active_uid = entry.uid;
  persistCampaignCombat(combat, true);
  showCombatFeedback(`${entry.name} adicionado a "${combat.name}"`);
  if (openCombatTab) {
    setMainView("combat");
  } else {
    updateTopBreadcrumb();
  }
}

async function loadSceneEncounterIntoCombat(resetExisting = false) {
  if (!state.activeCampaignId || isPlayerView()) return null;
  const scene = typeof getActiveScene === "function" ? getActiveScene() : null;
  const campAgents = typeof getCampaignAgents === "function" ? getCampaignAgents() : [];
  const sceneNpcs = scene
    ? (state.npcs || []).filter((n) => n.scene_id === scene.id)
    : [];
  let combat = resetExisting ? null : getActiveCampaignCombat();
  if (!combat) {
    combat = await createQuickDefaultCombat([], scene ? `Combate · ${scene.title}` : "");
    if (!combat) return null;
  }
  let changed = false;
  campAgents.forEach((ag) => {
    const uid = `agent_${ag.id}`;
    if (!combat.participants.some((p) => p.uid === uid)) {
      combat.participants.push(buildAgentCombatant(ag));
      changed = true;
    }
  });
  sceneNpcs.forEach((npc) => {
    const alreadyPresent = combat.participants.some((p) => p.sourceType === "npc" && p.sourceId === npc.id);
    if (!alreadyPresent) {
      combat.participants.push(buildNpcCombatant(npc, combat.participants));
      changed = true;
    }
  });
  if (!combat.active_uid && combat.participants.length > 0) {
    combat.active_uid = combat.participants[0].uid;
    changed = true;
  }
  if (changed) {
    persistCampaignCombat(combat, true);
  }
  if (typeof updateTopBreadcrumb === "function") updateTopBreadcrumb();
  if (state.viewMode === "combat") renderCombatWorkspace();
  return combat;
}

async function duplicateCombatantCopy(uid) {
  const combat = getActiveCampaignCombat();
  if (!combat) return;
  const source = combat.participants.find((p) => p.uid === uid);
  if (!source) return;
  if (source.sourceType === "npc" && source.sourceId) {
    await addNpcToActiveCombat(source.sourceId);
    return;
  }
  const uniqueName = typeof buildUniqueCombatantCopyName === "function"
    ? buildUniqueCombatantCopyName(source.name, combat.participants)
    : `${source.name} #2`;
  combat.participants.push({
    ...source,
    uid: `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    isInstanceCopy: true,
    name: uniqueName,
    hpCurrent: source.hpMax,
    pdCurrent: source.pdMax,
    conditions: []
  });
  persistCampaignCombat(combat, true);
  renderCombatWorkspace();
}

async function submitQuickCombatParticipant(event) {
  if (event) event.preventDefault();
  let combat = getActiveCampaignCombat();
  if (!combat) {
    combat = await createQuickDefaultCombat([]);
    if (!combat) return;
  }
  const baseName = ($("quickPartName")?.value || "").trim();
  if (!baseName) return;
  const side = $("quickPartSide")?.value || "enemy";
  const hpMax = Math.max(1, parseInt($("quickPartHp")?.value, 10) || 20);
  const pdMax = Math.max(0, parseInt($("quickPartPd")?.value, 10) || 0);
  const rd = Math.max(0, parseInt($("quickPartRd")?.value, 10) || 0);
  const uniqueName = typeof buildUniqueCombatantCopyName === "function"
    ? buildUniqueCombatantCopyName(baseName, combat.participants)
    : baseName;

  const entry = {
    uid: `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    sourceType: "custom",
    sourceId: null,
    isInstanceCopy: false,
    side,
    name: uniqueName,
    role: side === "ally" ? "Aliado" : side === "neutral" ? "Neutro" : "Ameaça",
    element: "Nenhum",
    accent: side === "ally" ? "#16a34a" : side === "neutral" ? "#d97706" : "#dc2626",
    initiative: 0,
    initDetail: "",
    attrDie: 6,
    skillDie: 6,
    hpCurrent: hpMax,
    hpMax,
    pdCurrent: pdMax,
    pdMax,
    rd,
    defesa: "",
    conditions: [],
    note: ""
  };
  combat.participants.push(entry);
  if (!combat.active_uid) combat.active_uid = entry.uid;
  _combatQuickAddOpen = false;
  persistCampaignCombat(combat, true);
  updateTopBreadcrumb();
  renderCombatWorkspace();
}

function removeCombatParticipant(uid) {
  const combat = getActiveCampaignCombat();
  if (!combat) return;
  const idx = combat.participants.findIndex((p) => p.uid === uid);
  if (idx === -1) return;

  const wasActive = combat.active_uid === uid;
  combat.participants.splice(idx, 1);

  if (combat.participants.length === 0) {
    combat.active_uid = "";
    combat.started = false;
    combat.round = 1;
    combat.status = "prep";
  } else if (wasActive) {
    const nextIdx = idx % combat.participants.length;
    combat.active_uid = combat.participants[nextIdx].uid;
  }

  if (state.combatExpandedUid === uid) state.combatExpandedUid = null;
  persistCampaignCombat(combat, true);
  updateTopBreadcrumb();
  renderCombatWorkspace();
}

function rollParticipantInitiative(uid, silent = false) {
  const combat = getActiveCampaignCombat();
  if (!combat) return;
  const p = combat.participants.find((x) => x.uid === uid);
  if (!p) return;

  const attrDie = p.attrDie || 4;
  const skillDie = p.skillDie || 4;
  const outcome = computeDualRollOutcome(attrDie, skillDie, 0, 0, 0, `Iniciativa · ${p.name}`);

  p.initiative = outcome.total;
  const rollNums = outcome.rolls.map((r) => r.val).join("+");
  p.initDetail = `${rollNums}${outcome.isCrit ? " ★" : ""}`;

  state.lastRoll = outcome;
  state.rollHistory.unshift(outcome);
  if (state.rollHistory.length > 15) state.rollHistory.pop();

  if (!silent) {
    sortActiveCombatParticipants(combat);
    if (!combat.started && combat.participants.length > 0) {
      combat.active_uid = combat.participants[0].uid;
    }
    persistCampaignCombat(combat, true);
    renderCombatWorkspace();
    renderDicePanel();
  }
}

function rollAllInitiatives(mode = "all") {
  const combat = getActiveCampaignCombat();
  if (!combat || combat.participants.length === 0) return;

  combat.participants.forEach((p) => {
    if (mode === "npcs" && p.sourceType === "agent") return;
    rollParticipantInitiative(p.uid, true);
  });

  sortActiveCombatParticipants(combat);
  if (combat.participants.length > 0) {
    combat.active_uid = combat.participants[0].uid;
    combat.round = 1;
    combat.started = true;
    combat.status = "active";
  }

  persistCampaignCombat(combat, true);
  updateTopBreadcrumb();
  renderCombatWorkspace();
  renderDicePanel();
}

function setManualInitiative(uid, val) {
  const combat = getActiveCampaignCombat();
  if (!combat) return;
  const p = combat.participants.find((x) => x.uid === uid);
  if (!p) return;
  p.initiative = parseInt(val, 10) || 0;
  p.initDetail = "Manual";
  sortActiveCombatParticipants(combat);
  if (!combat.started && combat.participants.length > 0) {
    combat.active_uid = combat.participants[0].uid;
  }
  persistCampaignCombat(combat, true);
  renderCombatWorkspace();
}

function setCombatStatus(nextStatus) {
  const combat = getActiveCampaignCombat();
  if (!combat) return;
  combat.status = nextStatus;
  if (nextStatus === "active" && !combat.started && combat.participants.length > 0) {
    sortActiveCombatParticipants(combat);
    combat.started = true;
    combat.active_uid = combat.active_uid || combat.participants[0].uid;
  }
  if (nextStatus === "prep") {
    combat.started = false;
  }
  persistCampaignCombat(combat, true);
  renderCombatWorkspace();
}

function startOrResetCombat() {
  const combat = getActiveCampaignCombat();
  if (!combat || combat.participants.length === 0) return;
  sortActiveCombatParticipants(combat);
  combat.round = 1;
  combat.started = true;
  combat.status = "active";
  combat.active_uid = combat.participants[0].uid;
  persistCampaignCombat(combat, true);
  updateTopBreadcrumb();
  renderCombatWorkspace();
}

function nextCombatTurn() {
  const combat = getActiveCampaignCombat();
  if (!combat || combat.participants.length === 0) return;

  if (!combat.started) {
    startOrResetCombat();
    return;
  }

  const next = typeof advanceCombatTurn === "function"
    ? advanceCombatTurn(combat.participants, combat.active_uid, combat.round, 1)
    : { activeUid: combat.participants[0].uid, round: combat.round, started: true };

  combat.active_uid = next.activeUid;
  combat.round = next.round;
  combat.started = next.started;
  combat.status = "active";
  persistCampaignCombat(combat, true);
  updateTopBreadcrumb();
  renderCombatWorkspace();
}

function prevCombatTurn() {
  const combat = getActiveCampaignCombat();
  if (!combat || combat.participants.length === 0) return;

  const prev = typeof advanceCombatTurn === "function"
    ? advanceCombatTurn(combat.participants, combat.active_uid, combat.round, -1)
    : { activeUid: combat.participants[0].uid, round: combat.round, started: true };

  combat.active_uid = prev.activeUid;
  combat.round = prev.round;
  combat.started = prev.started;
  persistCampaignCombat(combat, true);
  updateTopBreadcrumb();
  renderCombatWorkspace();
}

function setActiveCombatant(uid) {
  const combat = getActiveCampaignCombat();
  if (!combat) return;
  combat.active_uid = uid;
  combat.started = true;
  combat.status = "active";
  persistCampaignCombat(combat, true);
  updateTopBreadcrumb();
  renderCombatWorkspace();
}

function updateCombatNotes(val) {
  const combat = getActiveCampaignCombat();
  if (!combat) return;
  combat.notes = val;
  persistCampaignCombat(combat, false);
}

async function adjustCombatantStat(uid, field, delta) {
  const combat = getActiveCampaignCombat();
  if (!combat) return;
  const p = combat.participants.find((x) => x.uid === uid);
  if (!p || !Number.isFinite(delta) || delta === 0) return;

  if (field === "hp") {
    p.hpCurrent = Math.max(0, Math.min(p.hpMax, (Number(p.hpCurrent) || 0) + delta));
    if (p.hpCurrent === 0 && !p.conditions.includes("Morrendo")) {
      p.conditions.push("Morrendo");
    } else if (p.hpCurrent > 0) {
      p.conditions = p.conditions.filter((c) => c !== "Morrendo");
    }
    if (p.hpCurrent > 0 && p.hpCurrent <= Math.floor(p.hpMax / 2)) {
      if (!p.conditions.includes("Machucado")) p.conditions.push("Machucado");
    } else if (p.hpCurrent > Math.floor(p.hpMax / 2)) {
      p.conditions = p.conditions.filter((c) => c !== "Machucado");
    }
  } else if (field === "pd") {
    p.pdCurrent = Math.max(0, Math.min(p.pdMax, (Number(p.pdCurrent) || 0) + delta));
    if (p.pdCurrent === 0 && p.pdMax > 0 && !p.conditions.includes("Enlouquecendo")) {
      p.conditions.push("Enlouquecendo");
    } else if (p.pdCurrent > 0) {
      p.conditions = p.conditions.filter((c) => c !== "Enlouquecendo");
    }
  }

  persistCampaignCombat(combat, true);
  renderCombatWorkspace();

  if (p.sourceType === "npc" && !p.isInstanceCopy && p.sourceId) {
    const npc = state.npcs.find((n) => n.id === p.sourceId);
    if (npc) {
      npc.hp_current = p.hpCurrent;
      npc.pd_current = p.pdCurrent;
      await api(`/api/npcs/${npc.id}`, "PUT", {
        hp_current: p.hpCurrent,
        pd_current: p.pdCurrent
      });
    }
  } else if (p.sourceType === "agent" && p.sourceId) {
    const ag = state.agents.find((a) => a.id === p.sourceId);
    if (ag) {
      const d = parseAgentData(ag.data_json);
      if (d.system === "dnd_2024") {
        d.hpCurrent = String(p.hpCurrent);
      } else {
        d.pvAtual = String(p.hpCurrent);
        d.pdAtual = String(p.pdCurrent);
      }
      ag.data_json = JSON.stringify(d);
      await api(`/api/agents/${ag.id}`, "PUT", { data_json: d });
    }
  }
}

function applyCustomCombatantDelta(uid, field, sign) {
  const input = $(`combatDelta_${field}_${uid}`);
  const amount = Math.abs(parseInt(input?.value, 10) || 0);
  if (amount <= 0) return;
  if (input) input.value = "";
  adjustCombatantStat(uid, field, sign * amount);
}

function toggleCombatCondition(uid, condKey) {
  const combat = getActiveCampaignCombat();
  if (!combat) return;
  const p = combat.participants.find((x) => x.uid === uid);
  if (!p) return;

  if (p.conditions.includes(condKey)) {
    p.conditions = p.conditions.filter((c) => c !== condKey);
  } else {
    p.conditions.push(condKey);
  }

  persistCampaignCombat(combat, true);
  renderCombatWorkspace();
}

function submitCustomCombatCondition(event, uid) {
  if (event) event.preventDefault();
  const inp = $(`customCondInput_${uid}`);
  const val = (inp?.value || "").trim();
  if (!val) return;
  toggleCombatCondition(uid, val);
}

function toggleCombatExpanded(uid) {
  state.combatExpandedUid = state.combatExpandedUid === uid ? null : uid;
  renderCombatWorkspace();
}

function setCombatViewLayout(layout) {
  state.combatViewLayout = layout === "split" ? "split" : "order";
  renderCombatWorkspace();
}

function setCombatPickerTab(tab) {
  state.combatPickerTab = tab === "agents" ? "agents" : "npcs";
  renderCombatWorkspace();
}

function setCombatPickerQuery(val) {
  state.combatPickerQuery = val;
  const activeEl = document.activeElement;
  const keepFocus = activeEl && activeEl.id === "combatRosterSearchInput";
  const caret = keepFocus ? activeEl.selectionStart : null;
  renderCombatWorkspace();
  if (keepFocus) {
    const nextEl = $("combatRosterSearchInput");
    if (nextEl) {
      nextEl.focus();
      if (caret !== null) {
        try { nextEl.setSelectionRange(caret, caret); } catch {}
      }
    }
  }
}

function toggleCombatRosterMobile(force) {
  state.combatRosterOpen = force !== undefined ? Boolean(force) : !state.combatRosterOpen;
  renderCombatWorkspace();
}

function renderCombatantInlineSheetHtml(p) {
  if (p.sourceType === "npc" && p.sourceId) {
    const npc = state.npcs.find((n) => n.id === p.sourceId);
    if (!npc) return `<div class="combat-inline-sheet"><span style="color:var(--text-muted);">Ficha original não encontrada.</span></div>`;
    const sheet = parseNpcSheetData(npc.sheet_json);
    const isDnd = typeof isDndNpc === "function" && isDndNpc(npc, getActiveCampaignSystem());
    if (isDnd) {
      const ds = sheet.dnd_stats || { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
      const abilList = [
        { k: "str", label: "FOR", score: ds.str },
        { k: "dex", label: "DES", score: ds.dex },
        { k: "con", label: "CON", score: ds.con },
        { k: "int", label: "INT", score: ds.int },
        { k: "wis", label: "SAB", score: ds.wis },
        { k: "cha", label: "CAR", score: ds.cha }
      ];
      const statLine = [
        sheet.defesa ? `CA ${sheet.defesa}` : "",
        sheet.deslocamento ? `Desl. ${sheet.deslocamento}` : "",
        sheet.vd ? `ND ${sheet.vd.replace(/^ND\s*/i, "")}` : "",
        sheet.prof_bonus ? `Prof. ${sheet.prof_bonus}` : "",
        sheet.init_bonus ? `Inic. ${sheet.init_bonus}` : ""
      ].filter(Boolean).join(" · ");
      return `
        <div class="combat-inline-sheet">
          ${statLine ? `<div class="combat-inline-stats mono">${esc(statLine)}</div>` : ""}
          <div class="combat-inline-skills">
            ${abilList.map((ab) => {
              const mod = computeNpcAbilityMod(ab.score);
              return `<button type="button" class="icon-btn mono monster-skill-btn" onclick="rollNpcDndCheck(${npc.id}, '${ab.label}', ${mod})" title="Rolar 1d20${formatNpcSignedMod(mod)}">${ab.label} ${ab.score} (${formatNpcSignedMod(mod)})</button>`;
            }).join("")}
          </div>
          ${(sheet.saves || sheet.skills_dnd || sheet.imunidades || sheet.resistencias || sheet.vulnerabilidades) ? `
            <div class="combat-inline-defenses">
              ${sheet.saves ? `<span><strong>Salvag.:</strong> ${esc(sheet.saves)}</span>` : ""}
              ${sheet.skills_dnd ? `<span><strong>Perícias:</strong> ${esc(sheet.skills_dnd)}</span>` : ""}
              ${sheet.imunidades ? `<span><strong>Imune:</strong> ${esc(sheet.imunidades)}</span>` : ""}
              ${sheet.resistencias ? `<span><strong>Resist.:</strong> ${esc(sheet.resistencias)}</span>` : ""}
              ${sheet.vulnerabilidades ? `<span><strong>Vulner.:</strong> ${esc(sheet.vulnerabilidades)}</span>` : ""}
            </div>
          ` : ""}
          ${sheet.habilidades ? `<div class="combat-inline-text"><strong>Traços &amp; Habilidades</strong>\n${esc(sheet.habilidades)}</div>` : ""}
          ${sheet.ataques ? `<div class="combat-inline-text"><strong>Ações &amp; Ataques</strong>\n${esc(sheet.ataques)}</div>` : ""}
          ${sheet.bonus_actions ? `<div class="combat-inline-text"><strong>Ações Bônus</strong>\n${esc(sheet.bonus_actions)}</div>` : ""}
          ${sheet.reactions ? `<div class="combat-inline-text"><strong>Reações</strong>\n${esc(sheet.reactions)}</div>` : ""}
          ${sheet.legendary_actions ? `<div class="combat-inline-text"><strong>Ações Lendárias</strong>\n${esc(sheet.legendary_actions)}</div>` : ""}
          ${!sheet.ataques && !sheet.habilidades && npc.actions ? `<div class="combat-inline-text"><strong>Ações &amp; Habilidades</strong>\n${esc(npc.actions)}</div>` : ""}
          <div class="combat-inline-actions">
            <button type="button" class="icon-btn" onclick="openEditCatalogNpcSheet(${npc.id})">Abrir ficha completa</button>
          </div>
        </div>
      `;
    }
    const skills = parseSkills(npc.skills_json);
    const trained = ORDEM_SKILLS_META.filter((s) => (skills[s.key] || 4) > 4);
    const statLine = [
      `FÍS d${npc.attr_fisico || 4}`,
      `MEN d${npc.attr_mente || 4}`,
      `EMO d${npc.attr_emocao || 4}`,
      sheet.defesa ? `Defesa ${sheet.defesa}` : "",
      `RD ${npc.rd || 0}`,
      sheet.deslocamento ? `Desl. ${sheet.deslocamento}` : "",
      sheet.vd ? sheet.vd : ""
    ].filter(Boolean).join(" · ");

    return `
      <div class="combat-inline-sheet">
        <div class="combat-inline-stats mono">${esc(statLine)}</div>
        ${(sheet.imunidades || sheet.resistencias || sheet.vulnerabilidades) ? `
          <div class="combat-inline-defenses">
            ${sheet.imunidades ? `<span><strong>Imune:</strong> ${esc(sheet.imunidades)}</span>` : ""}
            ${sheet.resistencias ? `<span><strong>Resist.:</strong> ${esc(sheet.resistencias)}</span>` : ""}
            ${sheet.vulnerabilidades ? `<span><strong>Vulner.:</strong> ${esc(sheet.vulnerabilidades)}</span>` : ""}
          </div>
        ` : ""}
        ${trained.length ? `
          <div class="combat-inline-skills">
            ${trained.map((s) => {
              const attrVal = s.attr === "Físico" ? (npc.attr_fisico || 4) : s.attr === "Mente" ? (npc.attr_mente || 4) : (npc.attr_emocao || 4);
              const skillVal = skills[s.key];
              return `<button type="button" class="icon-btn mono monster-skill-btn" onclick="rollNpcSkillById(${npc.id}, '${s.key}', ${attrVal}, ${skillVal})">${s.key} d${skillVal}</button>`;
            }).join("")}
          </div>
        ` : ""}
        ${sheet.ataques ? `<div class="combat-inline-text"><strong>Ataques</strong>\n${esc(sheet.ataques)}</div>` : ""}
        ${sheet.habilidades ? `<div class="combat-inline-text"><strong>Habilidades</strong>\n${esc(sheet.habilidades)}</div>` : ""}
        ${!sheet.ataques && !sheet.habilidades && npc.actions ? `<div class="combat-inline-text"><strong>Ações &amp; Habilidades</strong>\n${esc(npc.actions)}</div>` : ""}
        ${sheet.enigma_medo ? `<div class="combat-inline-text"><strong>Enigma de Medo</strong>\n${esc(sheet.enigma_medo)}</div>` : ""}
        <div class="combat-inline-actions">
          <button type="button" class="icon-btn" onclick="openEditCatalogNpcSheet(${npc.id})">Abrir ficha completa</button>
        </div>
      </div>
    `;
  }

  if (p.sourceType === "agent" && p.sourceId) {
    const ag = state.agents.find((a) => a.id === p.sourceId);
    if (!ag) return "";
    const d = parseAgentData(ag.data_json);
    const summary = d.system === "dnd_2024"
      ? `CA ${d.ac || "—"} · Desl. ${d.speed || "9 m"} · Nível ${d.level || 1}`
      : `FÍS ${d.attrFisico || "d4"} · MEN ${d.attrMente || "d4"} · EMO ${d.attrEmocao || "d4"} · ${d.meta || ""}`;
    return `
      <div class="combat-inline-sheet">
        <div class="combat-inline-stats mono">${esc(summary)}</div>
        ${Array.isArray(d.abilities) && d.abilities.length ? `
          <div class="combat-inline-text">${d.abilities.slice(0, 3).map((ab) => `• ${esc(ab.title || "")}: ${esc(ab.desc || "")}`).join("\n")}</div>
        ` : ""}
        <div class="combat-inline-actions">
          <button type="button" class="icon-btn" onclick="openAgentFromBoard(${ag.id})">Abrir ficha do agente</button>
        </div>
      </div>
    `;
  }
  return "";
}

function renderCombatantRowHtml(p, idx, isTurnActive) {
  const hpPct = p.hpMax > 0 ? Math.max(0, Math.min(100, Math.round((p.hpCurrent / p.hpMax) * 100))) : 0;
  const pdPct = p.pdMax > 0 ? Math.max(0, Math.min(100, Math.round((p.pdCurrent / p.pdMax) * 100))) : 0;
  const isDown = p.hpCurrent <= 0;
  const avatarSrc = getCombatantAvatarSrc(p);
  const avatarPos = getCombatantImagePos(p);
  const isExpanded = state.combatExpandedUid === p.uid;
  const hasSheetRef = (p.sourceType === "npc" || p.sourceType === "agent") && Boolean(p.sourceId);

  const metaParts = [
    p.sourceType === "agent" ? "Agente" : p.role,
    p.element && p.element !== "Nenhum" && p.element !== "Ordem" ? p.element : "",
    p.defesa ? `Def ${p.defesa}` : "",
    p.rd > 0 ? `RD ${p.rd}` : "",
    p.isInstanceCopy ? "Cópia independente" : ""
  ].filter(Boolean);

  return `
    <article class="combat-row ${isTurnActive ? "active-turn" : ""} ${isDown ? "downed" : ""} side-${esc(p.side)}">
      <div class="combat-init-box">
        <span class="combat-order-num mono" title="Posição na ordem">#${idx + 1}</span>
        <input
          type="number"
          class="combat-init-input mono"
          value="${p.initiative}"
          title="Valor de iniciativa"
          aria-label="Iniciativa de ${esc(p.name)}"
          onchange="setManualInitiative('${esc(p.uid)}', this.value)"
        />
        <button
          type="button"
          class="icon-btn combat-roll-init-btn mono"
          onclick="rollParticipantInitiative('${esc(p.uid)}')"
          title="Rolar iniciativa (d${p.attrDie}+d${p.skillDie})"
        >d${p.attrDie}+d${p.skillDie}</button>
        ${p.initDetail ? `<span class="combat-init-sub mono">${esc(p.initDetail)}</span>` : ""}
      </div>

      <div class="combat-identity-col">
        <div class="combat-identity-head">
          <div class="combat-avatar ${avatarSrc ? "has-image" : ""}" style="--avatar-accent:${esc(p.accent)};">
            ${avatarSrc
              ? `<img src="${esc(avatarSrc)}" alt="" style="object-position:${esc(avatarPos)};" loading="lazy" />`
              : `<span class="mono">${esc(getNpcInitials(p.name))}</span>`}
          </div>
          <div class="combat-identity-text">
            <div class="combat-name-line">
              ${isTurnActive ? `<span class="combat-active-tag mono">TURNO</span>` : ""}
              <strong class="combat-name">${esc(p.name)}</strong>
            </div>
            <div class="combat-meta-inline mono">${esc(metaParts.join(" · "))}</div>
          </div>
        </div>

        <div class="combat-conditions-area">
          <div class="combat-active-conditions">
            ${p.conditions.length === 0 ? `<span class="combat-no-cond">Sem condições</span>` : ""}
            ${p.conditions.map((c) => {
              const meta = COMBAT_CONDITIONS.find((x) => x.key === c);
              const tone = meta ? meta.tone : "warning";
              return `
                <button
                  type="button"
                  class="combat-cond-pill ${tone}"
                  title="${meta ? esc(meta.desc) : "Clique para remover"}"
                  onclick="toggleCombatCondition('${esc(p.uid)}', '${esc(c)}')"
                >${esc(c)} ×</button>
              `;
            }).join("")}
          </div>

          <details class="combat-cond-picker">
            <summary>+ Condição</summary>
            <div class="combat-cond-menu">
              ${COMBAT_CONDITIONS.map((c) => {
                const active = p.conditions.includes(c.key);
                return `
                  <button
                    type="button"
                    class="combat-cond-option ${active ? "selected" : ""}"
                    title="${esc(c.desc)}"
                    onclick="toggleCombatCondition('${esc(p.uid)}', '${esc(c.key)}')"
                  >${active ? "✓ " : ""}${esc(c.key)}</button>
                `;
              }).join("")}
              <form class="combat-cond-custom-form" onsubmit="submitCustomCombatCondition(event, '${esc(p.uid)}')">
                <input id="customCondInput_${esc(p.uid)}" type="text" placeholder="Condição personalizada..." />
                <button type="submit" class="icon-btn primary">+</button>
              </form>
            </div>
          </details>
        </div>
      </div>

      <div class="combat-row-actions">
        ${!isTurnActive ? `
          <button type="button" class="icon-btn" onclick="setActiveCombatant('${esc(p.uid)}')" title="Definir como turno atual">▶ Turno</button>
        ` : ""}
        ${hasSheetRef ? `
          <button type="button" class="icon-btn ${isExpanded ? "primary" : ""}" onclick="toggleCombatExpanded('${esc(p.uid)}')" title="Ver ficha rápida e perícias">${isExpanded ? "Ocultar" : "Ficha"}</button>
        ` : ""}
        ${p.sourceType !== "agent" ? `
          <button type="button" class="icon-btn" onclick="duplicateCombatantCopy('${esc(p.uid)}')" title="Adicionar mais uma cópia igual">+1</button>
        ` : ""}
        <button type="button" class="icon-btn danger" onclick="removeCombatParticipant('${esc(p.uid)}')" title="Remover do combate">✕</button>
      </div>

      <div class="combat-vitals-col">
        <div class="combat-vital-block">
          <div class="combat-vital-header">
            <span class="mono combat-vital-name hp">PV</span>
            <span class="mono"><strong>${p.hpCurrent}</strong> / ${p.hpMax}</span>
          </div>
          <div class="npc-vital-bar-track"><div class="npc-vital-bar-fill hp" style="width:${hpPct}%;"></div></div>
          <div class="combat-vital-controls">
            <button type="button" class="icon-btn danger" onclick="adjustCombatantStat('${esc(p.uid)}', 'hp', -5)">-5</button>
            <button type="button" class="icon-btn danger" onclick="adjustCombatantStat('${esc(p.uid)}', 'hp', -1)">-1</button>
            <input
              id="combatDelta_hp_${esc(p.uid)}"
              type="number"
              min="1"
              class="combat-delta-input mono"
              placeholder="Valor"
              aria-label="Valor de dano ou cura de PV"
              onkeydown="if(event.key==='Enter'){event.preventDefault();applyCustomCombatantDelta('${esc(p.uid)}','hp',-1);}"
            />
            <button type="button" class="icon-btn danger" onclick="applyCustomCombatantDelta('${esc(p.uid)}', 'hp', -1)" title="Aplicar dano digitado">Dano</button>
            <button type="button" class="icon-btn" onclick="adjustCombatantStat('${esc(p.uid)}', 'hp', 1)">+1</button>
            <button type="button" class="icon-btn" onclick="adjustCombatantStat('${esc(p.uid)}', 'hp', 5)">+5</button>
          </div>
        </div>

        ${p.pdMax > 0 ? `
          <div class="combat-vital-block">
            <div class="combat-vital-header">
              <span class="mono combat-vital-name pd">PD</span>
              <span class="mono"><strong>${p.pdCurrent}</strong> / ${p.pdMax}</span>
            </div>
            <div class="npc-vital-bar-track"><div class="npc-vital-bar-fill pd" style="width:${pdPct}%;"></div></div>
            <div class="combat-vital-controls">
              <button type="button" class="icon-btn danger" onclick="adjustCombatantStat('${esc(p.uid)}', 'pd', -5)">-5</button>
              <button type="button" class="icon-btn danger" onclick="adjustCombatantStat('${esc(p.uid)}', 'pd', -1)">-1</button>
              <input
                id="combatDelta_pd_${esc(p.uid)}"
                type="number"
                min="1"
                class="combat-delta-input mono"
                placeholder="Valor"
                aria-label="Valor de ajuste de PD"
                onkeydown="if(event.key==='Enter'){event.preventDefault();applyCustomCombatantDelta('${esc(p.uid)}','pd',-1);}"
              />
              <button type="button" class="icon-btn danger" onclick="applyCustomCombatantDelta('${esc(p.uid)}', 'pd', -1)" title="Subtrair PD digitado">-PD</button>
              <button type="button" class="icon-btn" onclick="adjustCombatantStat('${esc(p.uid)}', 'pd', 1)">+1</button>
              <button type="button" class="icon-btn" onclick="adjustCombatantStat('${esc(p.uid)}', 'pd', 5)">+5</button>
            </div>
          </div>
        ` : `
          <div class="combat-vital-block combat-vital-muted">
            <span class="mono" style="font-size:11.5px; color:var(--text-muted);">Sem PD configurado</span>
          </div>
        `}
      </div>

      ${isExpanded ? renderCombatantInlineSheetHtml(p) : ""}
    </article>
  `;
}

function renderCombatRosterPanelHtml(combat, campAgents, campNpcs) {
  const tab = state.combatPickerTab === "agents" ? "agents" : "npcs";
  const query = String(state.combatPickerQuery || "").trim();
  const norm = (s) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  const qNorm = norm(query);

  const inCombatAgentIds = new Set(
    (combat?.participants || [])
      .filter((p) => p.sourceType === "agent")
      .map((p) => p.sourceId)
  );
  const npcCountMap = new Map();
  (combat?.participants || []).forEach((p) => {
    if (p.sourceType === "npc" && p.sourceId) {
      npcCountMap.set(p.sourceId, (npcCountMap.get(p.sourceId) || 0) + 1);
    }
  });

  const filteredAgents = qNorm
    ? campAgents.filter((a) => norm(a.name).includes(qNorm))
    : campAgents;

  const filteredNpcs = qNorm
    ? campNpcs.filter((n) => {
        const sheet = parseNpcSheetData(n.sheet_json);
        const hay = norm(`${n.name} ${n.role} ${n.element} ${getNpcSceneTitle(n)} ${sheet.vd}`);
        return qNorm.split(/\s+/).every((tok) => hay.includes(tok));
      })
    : campNpcs;

  return `
    <aside class="combat-roster-panel ${state.combatRosterOpen ? "mobile-open" : ""}" aria-label="Adicionar combatentes">
      <div class="combat-roster-head">
        <div>
          <strong>Adicionar ao Combate</strong>
          <span class="combat-roster-sub">Agentes e criaturas de toda a campanha</span>
        </div>
        <button type="button" class="icon-btn combat-roster-close-mobile" onclick="toggleCombatRosterMobile(false)" aria-label="Fechar painel">✕</button>
      </div>

      <div class="combat-roster-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected="${tab === "npcs"}"
          class="icon-btn ${tab === "npcs" ? "primary" : ""}"
          onclick="setCombatPickerTab('npcs')"
        >Monstros &amp; NPCs (${campNpcs.length})</button>
        <button
          type="button"
          role="tab"
          aria-selected="${tab === "agents"}"
          class="icon-btn ${tab === "agents" ? "primary" : ""}"
          onclick="setCombatPickerTab('agents')"
        >Agentes (${campAgents.length})</button>
      </div>

      <div class="combat-roster-search-row">
        <input
          id="combatRosterSearchInput"
          type="search"
          value="${esc(query)}"
          placeholder="${tab === "agents" ? "Filtrar agentes..." : "Filtrar monstros, elementos ou cenas..."}"
          oninput="setCombatPickerQuery(this.value)"
        />
      </div>

      <div class="combat-roster-body">
        ${tab === "agents" ? `
          ${campAgents.length > 0 ? `
            <button type="button" class="icon-btn primary combat-roster-fullbtn" onclick="addAllCampaignAgentsToCombat()">
              + Adicionar todos os agentes (${campAgents.length})
            </button>
          ` : ""}
          ${filteredAgents.length ? filteredAgents.map((a) => {
            const added = inCombatAgentIds.has(a.id);
            const d = parseAgentData(a.data_json);
            const pvText = d.system === "dnd_2024" ? `PV ${d.hpCurrent || d.hpMax || 12}/${d.hpMax || 12}` : `PV ${d.pvAtual || d.pvMax || 12}/${d.pvMax || 12}`;
            return `
              <div class="combat-roster-item ${added ? "is-added" : ""}">
                <div class="combat-roster-avatar">
                  ${a.portrait_data
                    ? `<img src="${esc(a.portrait_data)}" alt="" loading="lazy" />`
                    : `<span class="mono">${esc(getNpcInitials(a.name))}</span>`}
                </div>
                <div class="combat-roster-info">
                  <strong title="${esc(a.name)}">${esc(a.name)}</strong>
                  <span class="mono">${esc(pvText)}</span>
                </div>
                ${added
                  ? `<span class="combat-roster-in mono">No combate</span>`
                  : `<button type="button" class="icon-btn primary" onclick="addAgentToActiveCombat(${a.id})">+ Adicionar</button>`}
              </div>
            `;
          }).join("") : `
            <div class="combat-roster-empty">
              ${campAgents.length ? "Nenhum agente encontrado." : "Nenhum personagem criado em Personagens da Mesa."}
            </div>
          `}
        ` : `
          <div class="combat-roster-toolbar-mini">
            <button type="button" class="icon-btn" onclick="openNewCatalogNpcSheet()">+ Nova Ficha de Monstro</button>
          </div>
          ${filteredNpcs.length ? filteredNpcs.map((n) => {
            const count = npcCountMap.get(n.id) || 0;
            const imgSrc = getNpcImageSrc(n);
            const sheet = parseNpcSheetData(n.sheet_json);
            const sub = [
              n.role || "NPC",
              sheet.vd || (n.element && n.element !== "Nenhum" ? n.element : ""),
              `PV ${n.hp_max || 10}`,
              getNpcSceneTitle(n)
            ].filter(Boolean).join(" · ");
            return `
              <div class="combat-roster-item">
                <div class="combat-roster-avatar">
                  ${imgSrc
                    ? `<img src="${esc(imgSrc)}" alt="" style="object-position:${esc(n.image_position || "center")};" loading="lazy" />`
                    : `<span class="mono">${esc(getNpcInitials(n.name))}</span>`}
                </div>
                <div class="combat-roster-info">
                  <strong title="${esc(n.name)}">${esc(n.name)}</strong>
                  <span title="${esc(sub)}">${esc(sub)}</span>
                </div>
                <button
                  type="button"
                  class="icon-btn ${count > 0 ? "" : "primary"}"
                  onclick="addNpcToActiveCombat(${n.id})"
                  title="${count > 0 ? "Adicionar outra cópia numerada" : "Adicionar ao combate"}"
                >${count > 0 ? `+1 (${count})` : "+ Adicionar"}</button>
              </div>
            `;
          }).join("") : `
            <div class="combat-roster-empty">
              ${campNpcs.length
                ? "Nenhuma criatura ou NPC encontrado."
                : "Cadastre criaturas na aba NPCs & Criaturas para adicionar aqui."}
            </div>
          `}
        `}
      </div>

      <div class="combat-roster-quick">
        <button
          type="button"
          class="icon-btn combat-roster-fullbtn"
          onclick="_combatQuickAddOpen = !_combatQuickAddOpen; renderCombatWorkspace();"
        >${_combatQuickAddOpen ? "Fechar participante rápido" : "+ Participante rápido (avulso)"}</button>

        ${_combatQuickAddOpen ? `
          <form class="combat-quick-form" onsubmit="submitQuickCombatParticipant(event)">
            <input id="quickPartName" type="text" placeholder="Nome (ex: Capanga, Armadilha)" required />
            <div class="combat-quick-grid">
              <select id="quickPartSide" aria-label="Lado">
                <option value="enemy">Ameaça</option>
                <option value="ally">Aliado</option>
                <option value="neutral">Neutro</option>
              </select>
              <input id="quickPartHp" class="mono" type="number" min="1" value="20" placeholder="PV" aria-label="PV" />
              <input id="quickPartPd" class="mono" type="number" min="0" value="0" placeholder="PD" aria-label="PD" />
              <input id="quickPartRd" class="mono" type="number" min="0" value="0" placeholder="RD" aria-label="RD" />
            </div>
            <button type="submit" class="primary">Adicionar participante</button>
          </form>
        ` : ""}
      </div>
    </aside>
  `;
}

function renderCombatWorkspace() {
  const main = $("mainWorkspace");
  if (!main) return;

  if (!state.activeCampaignId) {
    main.innerHTML = `
      <div class="empty-state">
        <h2>Nenhuma campanha ativa</h2>
        <p>Crie ou selecione uma campanha na barra lateral para criar e conduzir combates.</p>
        <button class="primary" onclick="createCampaign()">+ Criar Primeira Campanha</button>
      </div>
    `;
    return;
  }

  const combats = getCampaignCombats(state.activeCampaignId);
  const combat = getActiveCampaignCombat(state.activeCampaignId);
  if (combat) {
    syncCombatantsFromLiveSources(combat);
  }

  const campAgents = getCampaignAgents();
  const campNpcs = getCampaignNpcs(state.activeCampaignId);
  const legacyLocal = !combats.length ? getLegacyLocalCombatState(state.activeCampaignId) : null;
  const participants = combat ? combat.participants : [];
  const indexedParticipants = participants.map((p, idx) => ({ p, idx }));
  const playerCombatants = indexedParticipants.filter(({ p }) => p.side === "player" || p.side === "ally");
  const threatCombatants = indexedParticipants.filter(({ p }) => p.side !== "player" && p.side !== "ally");
  const activeCombatant = combat ? participants.find((p) => p.uid === combat.active_uid) || null : null;
  const viewLayout = state.combatViewLayout === "split" ? "split" : "order";

  _lastRenderContext = {
    viewMode: "combat",
    campaignId: state.activeCampaignId,
    sceneId: null,
    stepId: null,
    sectionFilter: null,
    sheetFilter: null
  };

  preserveScrollAround(() => {
    main.innerHTML = `
      <div class="scene-topbar combat-topbar" style="flex-shrink:0;">
        <!-- FAIXA 1: SELETOR DE COMBATES DA CAMPANHA -->
        <div class="combat-encounter-strip">
          <div class="combat-encounter-tabs" role="tablist" aria-label="Combates da campanha">
            ${combats.map((c) => {
              const isSelected = combat && c.id === combat.id;
              const pCount = (c._participants || parseCombatParticipants(c.participants_json)).length;
              const statusLabel = c.status === "active" ? "Em andamento" : c.status === "finished" ? "Encerrado" : "Preparação";
              return `
                <button
                  type="button"
                  role="tab"
                  aria-selected="${isSelected}"
                  class="combat-encounter-tab ${isSelected ? "is-active" : ""}"
                  onclick="selectCampaignCombat(${c.id})"
                >
                  <span class="combat-encounter-tab-name">${esc(c.name)}</span>
                  <span class="combat-encounter-tab-meta mono">${pCount} · ${statusLabel}</span>
                </button>
              `;
            }).join("")}

            ${_combatInlineCreateOpen ? `
              <form class="combat-inline-name-form" onsubmit="submitCreateCampaignCombat(event)">
                <input
                  id="newCombatNameInput"
                  type="text"
                  maxlength="120"
                  placeholder="Nome do combate..."
                  value="Combate ${combats.length + 1}"
                />
                <button type="submit" class="primary icon-btn">Criar</button>
                <button type="button" class="icon-btn" onclick="toggleCreateCombatInline(false)">✕</button>
              </form>
            ` : `
              <button type="button" class="icon-btn primary combat-new-btn" onclick="toggleCreateCombatInline(true)">+ Novo Combate</button>
            `}
          </div>

          ${combat ? `
            <div class="combat-encounter-manage">
              ${_combatInlineRenameId === combat.id ? `
                <form class="combat-inline-name-form" onsubmit="submitRenameActiveCombat(event)">
                  <input id="renameCombatInput" type="text" maxlength="120" value="${esc(combat.name)}" />
                  <button type="submit" class="primary icon-btn">Salvar</button>
                  <button type="button" class="icon-btn" onclick="cancelRenameActiveCombat()">✕</button>
                </form>
              ` : `
                <button type="button" class="icon-btn" onclick="startRenameActiveCombat()" title="Renomear combate">Renomear</button>
                <button type="button" class="icon-btn" onclick="duplicateActiveCombat()" title="Duplicar combate">Duplicar</button>
                <button type="button" class="icon-btn danger" onclick="deleteActiveCombat()" title="Excluir combate">Excluir</button>
              `}
            </div>
          ` : ""}
        </div>

        <!-- FAIXA 2: BARRA DE COMANDO TÁTICO -->
        ${combat ? `
          <div class="combat-command-bar">
            <div class="combat-command-left">
              <div class="combat-round-box mono">
                <span class="combat-round-label">RODADA</span>
                <strong>${combat.round}</strong>
              </div>
              <button type="button" class="icon-btn" onclick="prevCombatTurn()" ${participants.length === 0 ? "disabled" : ""} title="Turno anterior">&laquo; Anterior</button>
              <button type="button" class="primary" onclick="nextCombatTurn()" ${participants.length === 0 ? "disabled" : ""}>
                ${combat.started ? "Próximo Turno &raquo;" : "▶ Iniciar Combate"}
              </button>
              <select
                class="combat-status-select"
                onchange="setCombatStatus(this.value)"
                aria-label="Situação do combate"
              >
                ${COMBAT_STATUS_OPTIONS.map((opt) => `
                  <option value="${opt.value}" ${combat.status === opt.value ? "selected" : ""}>${opt.label}</option>
                `).join("")}
              </select>
            </div>

            <div class="combat-command-right">
              <button type="button" class="icon-btn" onclick="rollAllInitiatives('all')" ${participants.length === 0 ? "disabled" : ""} title="Rolar iniciativa de todos e ordenar">
                Rolar Todos
              </button>
              <button type="button" class="icon-btn" onclick="rollAllInitiatives('npcs')" ${participants.length === 0 ? "disabled" : ""} title="Rolar iniciativa apenas para monstros e NPCs">
                Só Ameaças
              </button>
              <div class="combat-layout-toggle" role="group" aria-label="Modo de visualização">
                <button type="button" class="icon-btn ${viewLayout === "order" ? "primary" : ""}" onclick="setCombatViewLayout('order')">Ordem</button>
                <button type="button" class="icon-btn ${viewLayout === "split" ? "primary" : ""}" onclick="setCombatViewLayout('split')">Colunas</button>
              </div>
              <button type="button" class="icon-btn primary combat-roster-toggle-mobile" onclick="toggleCombatRosterMobile()">
                + Participantes
              </button>
            </div>
          </div>
        ` : ""}
      </div>

      <div class="scene-scroll-body combat-scroll-body">
        ${!combat ? `
          <div class="empty-state" style="min-height: 320px;">
            <h2>Combates da campanha</h2>
            <p>Crie combates salvos diretamente na campanha e monte encontros combinando qualquer agente ou criatura do seu bestiário.</p>
            <div style="display:flex; gap:10px; flex-wrap:wrap; justify-content:center;">
              <button type="button" class="primary" style="padding:10px 18px;" onclick="createQuickDefaultCombat([]).then(() => renderCombatWorkspace())">
                + Criar Primeiro Combate
              </button>
              ${legacyLocal ? `
                <button type="button" class="icon-btn" style="padding:10px 14px;" onclick="importLegacyLocalCombat()">
                  Recuperar combate anterior (${legacyLocal.participants.length} participantes)
                </button>
              ` : ""}
            </div>
          </div>
        ` : `
          <div class="combat-workspace-grid">
            <div class="combat-main-stage">
              ${activeCombatant && combat.started ? `
                <div class="combat-spotlight-bar">
                  <div class="combat-spotlight-info">
                    <span class="mono combat-spotlight-kicker">TURNO ATUAL · RODADA ${combat.round}</span>
                    <strong>${esc(activeCombatant.name)}</strong>
                    <span class="mono combat-spotlight-stats">
                      Inic. ${activeCombatant.initiative} · PV ${activeCombatant.hpCurrent}/${activeCombatant.hpMax}${activeCombatant.pdMax > 0 ? ` · PD ${activeCombatant.pdCurrent}/${activeCombatant.pdMax}` : ""}
                    </span>
                  </div>
                  <button type="button" class="primary icon-btn" onclick="nextCombatTurn()">Encerrar turno &raquo;</button>
                </div>
              ` : ""}

              ${participants.length === 0 ? `
                <div class="combat-empty-stage">
                  <h3>Nenhum combatente em "${esc(combat.name)}"</h3>
                  <p>Adicione agentes da campanha e monstros ou NPCs pelo painel ao lado. Você pode adicionar várias cópias da mesma criatura.</p>
                  <div class="combat-empty-actions">
                    ${campAgents.length ? `
                      <button type="button" class="primary" onclick="addAllCampaignAgentsToCombat()">+ Adicionar todos os agentes (${campAgents.length})</button>
                    ` : ""}
                    <button type="button" class="icon-btn" onclick="setMainView('npcs')">Abrir NPCs &amp; Criaturas</button>
                  </div>
                </div>
              ` : viewLayout === "order" ? `
                <div class="combat-tracker-list">
                  ${indexedParticipants.map(({ p, idx }) => renderCombatantRowHtml(p, idx, combat.active_uid === p.uid)).join("")}
                </div>
              ` : `
                <div class="combat-split-grid">
                  <section class="combat-side-column players-col" aria-label="Agentes e Aliados">
                    <div class="combat-side-header">
                      <span class="combat-side-title">Agentes &amp; Aliados</span>
                      <span class="mono combat-side-count">${playerCombatants.length}</span>
                    </div>
                    ${playerCombatants.length ? `
                      <div class="combat-tracker-list">
                        ${playerCombatants.map(({ p, idx }) => renderCombatantRowHtml(p, idx, combat.active_uid === p.uid)).join("")}
                      </div>
                    ` : `<div class="combat-side-empty">Nenhum agente neste combate.</div>`}
                  </section>

                  <section class="combat-side-column monsters-col" aria-label="Ameaças e NPCs">
                    <div class="combat-side-header">
                      <span class="combat-side-title">Monstros &amp; Ameaças</span>
                      <span class="mono combat-side-count">${threatCombatants.length}</span>
                    </div>
                    ${threatCombatants.length ? `
                      <div class="combat-tracker-list">
                        ${threatCombatants.map(({ p, idx }) => renderCombatantRowHtml(p, idx, combat.active_uid === p.uid)).join("")}
                      </div>
                    ` : `<div class="combat-side-empty">Nenhuma ameaça adicionada ainda.</div>`}
                  </section>
                </div>
              `}

              <section class="combat-notes-panel">
                <label for="combatNotesInput">Notas do Encontro</label>
                <textarea
                  id="combatNotesInput"
                  rows="2"
                  placeholder="Terreno, reforços previstos, objetivos do combate ou gatilhos por rodada..."
                  oninput="updateCombatNotes(this.value)"
                >${esc(combat.notes || "")}</textarea>
              </section>
            </div>

            ${renderCombatRosterPanelHtml(combat, campAgents, campNpcs)}
          </div>
        `}
      </div>
    `;
  }, { keepSceneScroll: true, keepSheetsScroll: false, keepSidebarScroll: false, keepDiceScroll: false });
}
