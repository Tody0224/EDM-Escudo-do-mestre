// =========================================================================
// ESTADO DA APLICAÇÃO
// =========================================================================
let state = {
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
  agents: [],
  board_tokens: [],
  board_markers: [],
  board_props: [],
  campaign_note_items: [],
  campaign_combats: [],
  boardSceneAssets: {},
  authUser: null,
  authReady: false,
  authMode: "login",
  activeCampaignId: null,
  activeSceneId: null,
  activeStepId: null,
  activePoiByStep: {},
  activeTestByPoi: {},
  activePoiTab: {}, // "tests" | "items" | testId
  expandedNarrationStepId: null,
  sceneSectionFilter: "etapas",
  sceneRailCollapsed: true,
  activeSceneRailTab: "npcs",
  viewMode: "campaigns", // "campaigns" | "characters" | "rules" | "scene" | "board" | "combat" | "npcs" | "mechanics" | "sheets"
  pendingInviteCode: "",
  inviteModalData: null,
  shareModalCampaignId: null,
  sheetContextMode: "campaign", // "campaign" | "personal"
  newCharacterSystem: "ordem_v2",
  boardMode: "overview",
  boardGameMode: false,
  boardPlayerHudHidden: false,
  boardOverviewPanelTab: "branches",
  boardBranchDraft: null,
  boardZoom: 1,
  boardOverviewOffsets: {},
  boardToolbarCollapsed: true,
  boardToolbarTab: "map",
  boardOverviewSoundOpen: false,
  boardSceneId: null,
  boardSceneHistory: [],
  boardPresentationStatus: "",
  boardVideoUploading: false,
  boardDownloadingMediaIds: {},
  boardMediaTransferStatus: { video: "", image: "" },
  boardVideoPlayback: null,
  boardSelection: null,
  boardContextMenu: null,
  boardDice: { attribute: 6, skill: 6, target: 0 },
  boardRoll: null,
  boardRolling: false,
  boardRulerActive: false,
  boardRulerStart: null,
  boardRulerCurrent: null,
  boardSyncedRuler: null,
  boardActiveDiceRoll: null,
  boardRollCursorByCampaign: {},
  diceColor: (() => {
    try {
      const saved = typeof localStorage !== "undefined" ? localStorage.getItem("escudo_dice_color") : "";
      return /^#[0-9a-f]{6}$/i.test(saved || "") ? saved.toLowerCase() : "#38bdf8";
    } catch {
      return "#38bdf8";
    }
  })(),
  boardDioramaMode: false,
  boardDioramaYaw: 0,
  boardDioramaTilt: 54,
  boardImageLayer: "prop",
  boardImageFolder: "__all__",
  boardImageSearch: "",
  boardDockExpanded: false,
  boardDockSearchOpen: false,
  boardCropModal: null,
  playerDrawerOpen: true,
  combatByCampaign: {},
  activeCombatIdByCampaign: {},
  combatViewLayout: "order", // "order" | "split"
  combatPickerTab: "npcs", // "agents" | "npcs"
  combatPickerQuery: "",
  combatRosterOpen: false,
  combatExpandedUid: null,
  npcCatalogFilter: { query: "", role: "all", sceneId: "all" },
  npcCatalogEditorMode: null, // null | "new" | "edit"
  npcCatalogSelectedId: null,
  npcFormImageDraft: { dataUrl: null, removed: false, position: "center" },
  rulesSearchQuery: "",
  rulesCategoryFilter: "Todas",
  rulesSystemOverride: null, // null = segue sistema da campanha ativa
  rulesSpellLevel: "all",
  rulesSpellSchool: "all",
  rulesSpellClass: "all",
  rulesSpellConc: false,
  rulesSpellRitual: false,
  rulesExpandedSections: {},
  notesSearchQuery: "",
  notesSubTab: "panels", // "panels" | "mechanics"
  notesAddingCategory: null,
  notesEditingItemId: null,
  selectedSheetFilter: "all", // "all" | String(agentId)
  sheetRoute: { mode: "list", agentId: null, step: "conceito" },
  sheetWizardDraft: null,
  sheetCardOpacity: 78,
  showNewStepForm: false,
  editingStepId: null,
  openAddPoiStepId: null,
  editingPoiId: null,
  openAddTestPoiId: null,
  editingTestId: null,
  openAddItemPoiId: null,
  openAddItemTestId: null,
  openLinkItemTestId: null,
  editingItemId: null,
  showNewNpcForm: false,
  editingNpcId: null,
  testLastRolls: {},
  termoGames: {},
  campaignFilter: "",
  campaignSort: "default",
  sceneFilter: "",
  sceneSort: "position",
  diceMode: "dual",
  dualAttrDie: 6,
  dualSkillDie: 6,
  dualBonusDie: 0,
  dualPavorDie: 0,
  dualTargetDt: 0,
  dualLabel: "Teste Duplo",
  singleQty: 1,
  singleDie: 20,
  singleMod: 0,
  lastRoll: null,
  rollHistory: []
};

const boardSyncChannel = typeof BroadcastChannel === "function" &&
  window.location.protocol !== "file:"
  ? new BroadcastChannel("escudo-do-mestre-board-sync")
  : null;
let boardSyncRefreshTimer = null;

if (boardSyncChannel) {
  boardSyncChannel.addEventListener("message", (event) => {
    if (event.data?.type === "presentation") {
      if (state.boardGameMode || event.data.action === "dice-roll" || event.data.action === "dice-clear") {
        handleBoardPresentation(event.data);
      }
      return;
    }
    if (state.boardGameMode && event.data?.type === "presentation-video-query" &&
        event.data.campaignId === state.activeCampaignId && boardActiveVideo) {
      publishBoardVideoState();
      return;
    }
    if (!state.boardGameMode && event.data?.type === "presentation-state-query" &&
        event.data.campaignId === state.activeCampaignId &&
        typeof publishBoardLiveState === "function") {
      publishBoardLiveState();
      return;
    }
    if (event.data?.type === "presentation-ack") {
      acknowledgeBoardPresentation(event.data);
      return;
    }
    if (!state.boardGameMode && event.data?.type === "presentation-video-state") {
      updateBoardVideoPlayback(event.data);
      return;
    }
    if (event.data?.type !== "data-updated" || state.viewMode !== "board") return;
    window.clearTimeout(boardSyncRefreshTimer);
    boardSyncRefreshTimer = window.setTimeout(() => {
      if (state.boardSceneId !== null) {
        delete state.boardSceneAssets[state.boardSceneId];
      }
      loadAllData().catch((error) => {
        console.error("Falha ao sincronizar o tabuleiro entre janelas:", error);
      });
    }, 80);
  });
}

const $ = (id) => document.getElementById(id);

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseSkills(raw) {
  const base = {};
  ORDEM_SKILLS_META.forEach((s) => (base[s.key] = 4));
  if (!raw) return base;
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    return { ...base, ...parsed };
  } catch {
    return base;
  }
}

// Cria o payload padrão de uma ficha 100% genérica (atributos e perícias em d4)
function createDefaultAgentData() {
  const skills = {};
  SHEET_SKILLS_LIST.forEach((sk) => {
    skills[sk] = "d4";
  });
  return {
    eyebrow: "ORDEM PARANORMAL · FICHA DE AGENTE",
    meta: "Perfil • Ocupação • Nível 1 • NEX 5%",
    sideMark: "FICHA<br>DE AGENTE",
    pvAtual: "",
    pvMax: "12",
    pdAtual: "",
    pdMax: "10",
    attrFisico: "d4",
    attrMente: "d4",
    attrEmocao: "d4",
    perfil: "Perfil",
    ocupacao: "Ocupação",
    nivelNex: "1 / 5%",
    skills,
    aptidao: "Aptidão (Especialidade) d4",
    personalidade: "Descreva aqui a personalidade, comportamento e motivações do agente...",
    dejavuTitle: "MECÂNICA",
    dejavuDesc: "Descreva aqui se possuir a mecânica exclusiva da sua campanha.",
    dejavuPoints: ["○", "○", "○"],
    abilities: [
      { title: "Habilidade 1", desc: "Descreva o efeito mecânico da habilidade." }
    ],
    system: "ordem_v2",
    playerNotes: "",
    history: "",
    allies: "",
    clues: "",
    inventoryNotes: [],
    inventoryLines: Array(18).fill("")
  };
}

function createDefaultDndAgentData() {
  return {
    system: "dnd_2024",
    level: 1,
    classId: "guerreiro",
    subclass: "",
    speciesId: "humano",
    backgroundId: "soldado",
    originFeatId: "atacante_selvagem",
    alignment: "Neutro",
    abilityScores: { FOR: 15, DES: 13, CON: 14, INT: 10, SAB: 12, CAR: 8 },
    abilityBonuses: { FOR: 2, DES: 0, CON: 1, INT: 0, SAB: 0, CAR: 0 },
    scoreMethod: "array",
    savingThrowProfs: ["FOR", "CON"],
    skillProfs: ["Atletismo", "Intimidação", "Percepção", "Sobrevivência"],
    hpCurrent: "",
    hpMax: "12",
    hpTemp: "",
    hitDiceUsed: "0",
    ac: "16",
    speed: "9 m",
    attacks: [
      { name: "Espada longa", bonus: "+5", damage: "1d8 + 3 cortante" }
    ],
    features: [],
    spells: [],
    spellSlotsUsed: {},
    equipment: [],
    coins: { pc: 0, pp: 0, po: 10, pl: 0 },
    languages: "Comum",
    tools: "",
    playerNotes: "",
    history: "",
    allies: "",
    clues: ""
  };
}

function parseAgentData(raw) {
  const base = createDefaultAgentData();
  if (!raw) return base;
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (parsed && parsed.system === "dnd_2024") {
      const dndBase = createDefaultDndAgentData();
      return {
        ...dndBase,
        ...parsed,
        abilityScores: { ...dndBase.abilityScores, ...(parsed.abilityScores || {}) },
        abilityBonuses: { ...dndBase.abilityBonuses, ...(parsed.abilityBonuses || {}) },
        savingThrowProfs: Array.isArray(parsed.savingThrowProfs) ? parsed.savingThrowProfs : dndBase.savingThrowProfs,
        skillProfs: Array.isArray(parsed.skillProfs) ? parsed.skillProfs : dndBase.skillProfs,
        attacks: Array.isArray(parsed.attacks) ? parsed.attacks : dndBase.attacks,
        features: Array.isArray(parsed.features) ? parsed.features : dndBase.features,
        spells: Array.isArray(parsed.spells) ? parsed.spells : dndBase.spells,
        spellSlotsUsed: parsed.spellSlotsUsed && typeof parsed.spellSlotsUsed === "object" ? parsed.spellSlotsUsed : {},
        equipment: Array.isArray(parsed.equipment) ? parsed.equipment : dndBase.equipment,
        coins: { ...dndBase.coins, ...(parsed.coins || {}) }
      };
    }
    return {
      ...base,
      ...parsed,
      skills: { ...base.skills, ...(parsed.skills || {}) },
      dejavuPoints: Array.isArray(parsed.dejavuPoints) && parsed.dejavuPoints.length === 3
        ? parsed.dejavuPoints
        : base.dejavuPoints,
      abilities: Array.isArray(parsed.abilities) ? parsed.abilities : base.abilities,
      inventoryNotes: Array.isArray(parsed.inventoryNotes) ? parsed.inventoryNotes : base.inventoryNotes,
      inventoryLines: Array.isArray(parsed.inventoryLines) ? parsed.inventoryLines : base.inventoryLines
    };
  } catch {
    return base;
  }
}

// =========================================================================
// PERFIL MESTRE / JOGADOR & COMUNICAÇÃO AUTENTICADA COM O SERVIDOR
// =========================================================================
function getActiveCampaign() {
  return state.campaigns.find((c) => c.id === state.activeCampaignId) || null;
}

function getActiveCampaignSystem() {
  const camp = getActiveCampaign();
  return camp?.system === "dnd_2024" ? "dnd_2024" : "ordem_v2";
}

function isActiveCampaignOwner() {
  const camp = getActiveCampaign();
  return Boolean(camp && camp.is_owner);
}

function isPlayerView() {
  const camp = getActiveCampaign();
  if (camp && !camp.is_owner) return true;
  return false;
}

function authMediaUrl(url) {
  if (!url || typeof url !== "string" || url.startsWith("data:")) return url;
  if (typeof EscudoAuth === "undefined" || typeof EscudoAuth.getCachedToken !== "function") {
    return url;
  }
  const token = EscudoAuth.getCachedToken();
  if (!token) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}token=${encodeURIComponent(token)}`;
}

async function api(path, method = "GET", body = null, contentType = "application/json") {
  const status = $("saveStatus");
  const isWrite = method !== "GET";
  if (isWrite && state.boardGameMode) {
    const error = new Error("No modo apresentação não é possível fazer alterações.");
    if (status) {
      status.textContent = "Modo apresentação · leitura";
      status.title = error.message;
    }
    throw error;
  }
  if (isWrite && status) {
    status.textContent = "Salvando...";
    status.removeAttribute("title");
  }

  let requestPath = path;
  if (requestPath === "/api/data" && state.viewAsPlayer) {
    requestPath = "/api/data?viewAs=player";
  }

  const headers = {
    "Content-Type": contentType,
    "X-Requested-With": "EscudoDoMestre"
  };
  if (typeof EscudoAuth !== "undefined" && typeof EscudoAuth.getToken === "function") {
    const token = await EscudoAuth.getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const opts = { method, headers, credentials: "same-origin" };
  if (body) opts.body = contentType === "application/json" ? JSON.stringify(body) : body;
  try {
    const res = await fetch(requestPath, opts);
    const respType = (res.headers.get("Content-Type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    if (respType !== "application/json") {
      throw new Error(
        `Não foi possível concluir a ação (${res.status}). Verifique sua conexão e tente novamente.`
      );
    }

    let data;
    try {
      data = await res.json();
    } catch {
      throw new Error(
        `Não foi possível ler os dados (${res.status}). Tente novamente em instantes.`
      );
    }
    if (res.status === 401 && typeof handleUnauthorizedSession === "function") {
      handleUnauthorizedSession(data?.error);
    }
    if (!res.ok) {
      throw new Error(data.error || `Não foi possível concluir (${res.status}).`);
    }
    if (isWrite && status) {
      status.textContent = "Salvo";
      boardSyncChannel?.postMessage({ type: "data-updated" });
    }
    return data;
  } catch (error) {
    if (status) {
      status.textContent = isWrite ? "Falha ao salvar" : "Falha ao carregar";
      status.title = error.message || "Sem conexão no momento.";
    }
    console.error("Erro na requisição:", error);
    throw error;
  }
}

async function loadAllData() {
  const data = await api("/api/data");
  state.campaigns = data.campaigns;
  state.scenes = data.scenes;
  state.scene_links = data.scene_links || [];
  state.scene_branches = data.scene_branches || [];
  state.scene_media = data.scene_media || [];
  state.media_folders = data.media_folders || [];
  state.campaign_sounds = data.campaign_sounds || [];
  state.scene_steps = data.scene_steps || [];
  state.pois = data.pois;
  state.tests = data.tests;
  state.npcs = data.npcs;
  state.npc_step_appearances = data.npc_step_appearances || [];
  state.items = data.items;
  state.item_tests = data.item_tests;
  state.agents = data.agents || [];
  state.board_tokens = data.board_tokens || [];
  state.board_markers = data.board_markers || [];
  state.board_props = data.board_props || [];
  state.campaign_note_items = data.campaign_note_items || [];
  state.campaign_combats = data.campaign_combats || [];

  const searchParams = new URLSearchParams(window.location.search);
  const requestedGameSceneId = Number(searchParams.get("board_game_scene"));
  const gameScene = Number.isSafeInteger(requestedGameSceneId)
    ? state.scenes.find((scene) => scene.id === requestedGameSceneId)
    : null;
  if (gameScene) {
    state.activeCampaignId = gameScene.campaign_id;
    state.activeSceneId = gameScene.id;
    state.boardSceneId = gameScene.id;
    state.boardMode = "map";
    state.boardGameMode = true;
    state.viewMode = "board";
    boardSyncChannel?.postMessage({
      type: "presentation-state-query",
      campaignId: gameScene.campaign_id
    });
  } else if (searchParams.has("board_game_scene")) {
    state.boardSceneId = null;
    state.boardMode = "overview";
    state.boardGameMode = false;
    state.viewMode = "board";
  }

  if (!state.campaigns.some((c) => c.id === state.activeCampaignId)) {
    state.activeCampaignId = state.campaigns.length ? state.campaigns[0].id : null;
  }

  const campScenes = getFilteredCampaignScenes();
  if (!gameScene && !campScenes.some((s) => s.id === state.activeSceneId)) {
    state.activeSceneId = campScenes.length ? campScenes[0].id : null;
  }

  renderAll();
}

function getFilteredCampaigns() {
  let list = [...state.campaigns];
  if (state.campaignFilter.trim()) {
    const q = state.campaignFilter.toLowerCase();
    list = list.filter((c) => c.name.toLowerCase().includes(q));
  }
  if (state.campaignSort === "az") list.sort((a, b) => a.name.localeCompare(b.name));
  if (state.campaignSort === "za") list.sort((a, b) => b.name.localeCompare(a.name));
  return list;
}

function getFilteredCampaignScenes() {
  let list = state.scenes.filter((s) => s.campaign_id === state.activeCampaignId);
  if (state.sceneFilter.trim()) {
    const q = state.sceneFilter.toLowerCase();
    list = list.filter((s) => s.title.toLowerCase().includes(q));
  }
  if (state.sceneSort === "az") list.sort((a, b) => a.title.localeCompare(b.title));
  if (state.sceneSort === "za") list.sort((a, b) => b.title.localeCompare(a.title));
  return list;
}

function getActiveScene() {
  return state.scenes.find((s) => s.id === state.activeSceneId) || null;
}

function getSceneSteps(sceneId) {
  return state.scene_steps
    .filter((st) => st.scene_id === sceneId)
    .sort((a, b) => (a.position - b.position) || (a.id - b.id));
}

function getCampaignAgents() {
  return state.agents.filter((a) => a.campaign_id === state.activeCampaignId);
}

function getCampaignNpcs(campId = state.activeCampaignId) {
  if (!campId) return [];
  const campSceneIds = new Set(
    state.scenes.filter((s) => s.campaign_id === campId).map((s) => s.id)
  );
  return state.npcs.filter(
    (n) => n.campaign_id === campId || (n.scene_id !== null && n.scene_id !== undefined && campSceneIds.has(n.scene_id))
  );
}

function getCampaignCombats(campId = state.activeCampaignId) {
  if (!campId) return [];
  return (state.campaign_combats || []).filter((c) => c.campaign_id === campId);
}

// =========================================================================
// PRESERVAÇÃO DE POSIÇÃO DE ROLAGEM (SCROLL) ENTRE RENDERIZAÇÕES
// =========================================================================
let _lastRenderContext = {
  viewMode: null,
  campaignId: null,
  sceneId: null,
  stepId: null,
  sectionFilter: null,
  sheetFilter: null
};

function preserveScrollAround(fn, options = {}) {
  const {
    keepSceneScroll = true,
    keepSheetsScroll = true,
    keepSidebarScroll = true,
    keepDiceScroll = true
  } = options;

  const sceneEl = document.querySelector(".scene-scroll-body");
  const sceneTop = sceneEl ? sceneEl.scrollTop : null;

  const sheetsEl = document.querySelector(".fichas-scroll-area");
  const sheetsTop = sheetsEl ? sheetsEl.scrollTop : null;
  const sheetsLeft = sheetsEl ? sheetsEl.scrollLeft : null;

  const sidebarEl = $("sceneList");
  const sidebarTop = sidebarEl ? sidebarEl.scrollTop : null;

  const diceBodyEl = $("diceBody");
  const diceBodyTop = diceBodyEl ? diceBodyEl.scrollTop : null;

  const historyEl = document.querySelector(".history-list");
  const historyTop = historyEl ? historyEl.scrollTop : null;

  const winX = window.scrollX;
  const winY = window.scrollY;

  fn();

  const restore = () => {
    if (keepSceneScroll && sceneTop !== null) {
      const nextSceneEl = document.querySelector(".scene-scroll-body");
      if (nextSceneEl) nextSceneEl.scrollTop = sceneTop;
    }
    if (keepSheetsScroll && sheetsTop !== null) {
      const nextSheetsEl = document.querySelector(".fichas-scroll-area");
      if (nextSheetsEl) {
        nextSheetsEl.scrollTop = sheetsTop;
        if (sheetsLeft !== null) nextSheetsEl.scrollLeft = sheetsLeft;
      }
    }
    if (keepSidebarScroll && sidebarTop !== null) {
      const nextSidebarEl = $("sceneList");
      if (nextSidebarEl) nextSidebarEl.scrollTop = sidebarTop;
    }
    if (keepDiceScroll) {
      if (diceBodyTop !== null) {
        const nextDiceBody = $("diceBody");
        if (nextDiceBody) nextDiceBody.scrollTop = diceBodyTop;
      }
      if (historyTop !== null) {
        const nextHistory = document.querySelector(".history-list");
        if (nextHistory) nextHistory.scrollTop = historyTop;
      }
    }
    if (window.scrollX !== winX || window.scrollY !== winY) {
      window.scrollTo(winX, winY);
    }
  };

  restore();
  requestAnimationFrame(restore);
}
