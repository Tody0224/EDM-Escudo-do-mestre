// =========================================================================
// ESTADO GLOBAL, API AUTENTICADA, PARSERS E PRESERVAÇÃO DE ROLAGEM
// =========================================================================
function readInitialDiceColor() {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem("escudo_dice_color") : "";
    if (raw && /^#[0-9a-f]{6}$/i.test(raw.trim())) return raw.trim().toLowerCase();
  } catch {
    // Ignorar storage indisponível
  }
  return "#38bdf8";
}

const state = {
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
  library_entries: [],

  authMode: "login",
  authReady: false,
  authUser: null,
  currentUser: null,
  viewAsPlayer: false,
  pendingInviteCode: "",

  activeCampaignId: null,
  activeSceneId: null,
  activeStepId: null,
  activePoiByStep: {},
  activePoiTab: {},
  activeCombatIdByCampaign: {},
  combatByCampaign: {},
  combatExpandedUid: null,
  combatPickerQuery: "",
  combatPickerTab: "agents",
  combatRosterOpen: false,
  combatViewLayout: "order",

  campaignFilter: "",
  campaignSort: "default",
  sceneFilter: "",
  sceneSort: "position",
  sceneSectionFilter: "etapas",
  sceneRailCollapsed: false,
  activeSceneRailTab: "npcs",

  viewMode: "campaigns",
  sheetContextMode: "campaign",
  sheetRoute: { mode: "list", agentId: null, step: null },
  sheetWizardDraft: null,
  selectedSheetFilter: "all",
  newCharacterSystem: "ordem_v2",

  showNewStepForm: false,
  showNewNpcForm: false,
  editingStepId: null,
  editingPoiId: null,
  editingTestId: null,
  editingItemId: null,
  editingNpcId: null,
  expandedNarrationStepId: null,
  openAddPoiStepId: null,
  openAddTestPoiId: null,
  openAddItemPoiId: null,
  openAddItemTestId: null,
  openLinkItemTestId: null,

  npcCatalogEditorMode: null,
  npcCatalogFilter: { query: "", role: "all", sceneId: "all" },
  npcCatalogSelectedId: null,
  npcFormImageDraft: { dataUrl: null, removed: false, position: "center" },

  notesSubTab: "panels",
  notesSearchQuery: "",
  notesAddingCategory: null,
  notesEditingItemId: null,

  rulesCategoryFilter: "Todas",
  rulesExpandedSections: {},
  rulesSearchQuery: "",
  rulesSpellClass: "all",
  rulesSpellConc: false,
  rulesSpellLevel: "all",
  rulesSpellRitual: false,
  rulesSpellSchool: "all",
  rulesSystemOverride: null,

  librarySystem: null,
  libraryKind: "all",
  libraryCategory: "all",
  libraryLevel: "all",
  librarySearchQuery: "",
  libraryOnlyCustom: false,
  libraryExpandedIds: {},
  libraryPickerModal: null,
  libraryCreateModal: null,
  libraryAssignModal: null,

  diceColor: readInitialDiceColor(),
  diceMode: "dual",
  dualAttrDie: 6,
  dualSkillDie: 6,
  dualBonusDie: 0,
  dualPavorDie: 0,
  dualTargetDt: 7,
  dualLabel: "Teste Duplo",
  singleQty: 1,
  singleDie: 20,
  singleMod: 0,
  lastRoll: null,
  rollHistory: [],
  testLastRolls: {},
  termoGames: {},

  boardMode: "overview",
  boardSceneId: null,
  boardSceneHistory: [],
  boardSceneAssets: {},
  boardOverviewOffsets: {},
  boardOverviewPanelTab: "branches",
  boardOverviewSoundOpen: false,
  boardBranchDraft: null,
  boardToolbarCollapsed: false,
  boardToolbarTab: null,
  boardDockExpanded: false,
  boardDockSearchOpen: false,
  boardAssetsModalOpen: false,
  boardImageLayer: "map",
  boardImageFolder: "",
  boardImageSearch: "",
  boardDownloadingMediaIds: {},
  boardMediaTransferStatus: "",
  boardPresentationStatus: "",
  boardVideoPlayback: null,
  boardVideoUploading: false,
  boardZoom: 1,
  boardSelection: null,
  boardContextMenu: null,
  boardCropModal: null,
  boardLightModalTokenId: null,
  boardHoveredMarkerId: null,
  boardPinnedMarkerId: null,
  boardGameMode: false,
  boardPlayerHudHidden: false,
  playerDrawerOpen: false,

  boardDioramaMode: false,
  boardDioramaTilt: 54,
  boardDioramaYaw: 0,
  boardRulerActive: false,
  boardRulerStart: null,
  boardRulerCurrent: null,
  boardSyncedRuler: null,
  boardPingActive: false,
  boardActivePings: [],
  boardPingCursorByCampaign: {},
  boardDrawTool: "freehand",
  boardDrawColor: "#f59e0b",
  boardDrawWidth: 4,
  boardDrawOpacity: 1,
  boardFogAction: "cover",
  boardFogTool: "brush",
  boardFogSize: 10,
  boardActivePresentation: null,
  boardImpactFitMode: "contain",

  boardDice: { attribute: 6, skill: 6, target: 0 },
  boardRoll: null,
  boardRolling: false,
  boardActiveDiceRoll: null,
  boardRollCursorByCampaign: {},

  inviteModalData: null,
  shareModalCampaignId: null
};

let _lastRenderContext = {
  viewMode: null,
  campaignId: null,
  sceneId: null,
  stepId: null,
  sectionFilter: null,
  sheetFilter: null
};

function $(id) {
  return typeof document !== "undefined" ? document.getElementById(id) : null;
}

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function setSaveStatus() {
  // Indicador visual "Salvo" removido da interface.
}

function showAppToast(message, tone = "info", durationMs = 3400) {
  if (typeof document === "undefined" || !document.body) return;
  let stack = document.getElementById("appToastStack");
  if (!stack) {
    stack = document.createElement("div");
    stack.id = "appToastStack";
    stack.className = "app-toast-stack";
    stack.setAttribute("aria-live", "polite");
    document.body.appendChild(stack);
  }
  const toast = document.createElement("div");
  toast.className = `app-toast is-${tone}`;
  toast.textContent = String(message || "");
  stack.appendChild(toast);
  window.setTimeout(() => {
    toast.classList.add("is-leaving");
    window.setTimeout(() => toast.remove(), 220);
  }, durationMs);
}

function notifyUser(message, tone = "info", durationMs = 3600) {
  if (typeof document !== "undefined" && document.body) {
    showAppToast(message, tone, durationMs);
    return;
  }
  if (typeof console !== "undefined") {
    console.warn(message);
  }
}

function confirmAction(messageOrOpts) {
  const opts = typeof messageOrOpts === "string"
    ? { message: messageOrOpts }
    : (messageOrOpts || {});
  const title = String(opts.title || "Confirmar ação");
  const message = String(opts.message || "Deseja continuar?");
  const confirmLabel = String(opts.confirmLabel || "Confirmar");
  const cancelLabel = String(opts.cancelLabel || "Cancelar");
  const isDanger = opts.danger !== false;

  if (typeof document === "undefined" || !document.body) {
    return Promise.resolve(true);
  }

  return new Promise((resolve) => {
    const existing = document.getElementById("appConfirmModal");
    if (existing) existing.remove();

    const overlay = document.createElement("div");
    overlay.id = "appConfirmModal";
    overlay.className = "app-modal-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.innerHTML = `
      <div class="app-modal-card" style="max-width:440px;">
        <div class="app-modal-header">
          <div>
            <h3>${esc(title)}</h3>
          </div>
          <button type="button" class="icon-btn" data-confirm-cancel aria-label="Fechar">✕</button>
        </div>
        <p class="app-modal-sub" style="color:var(--text);font-size:13.5px;line-height:1.5;margin:4px 0 8px;">${esc(message)}</p>
        <div class="app-modal-actions">
          <button type="button" class="icon-btn" data-confirm-cancel>${esc(cancelLabel)}</button>
          <button type="button" class="${isDanger ? "danger" : "primary"}" data-confirm-ok>${esc(confirmLabel)}</button>
        </div>
      </div>
    `;

    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", onKey);
      overlay.remove();
      resolve(Boolean(val));
    };
    const onKey = (ev) => {
      if (ev.key === "Escape") finish(false);
    };

    overlay.addEventListener("click", (ev) => {
      if (ev.target === overlay) finish(false);
    });
    overlay.querySelectorAll("[data-confirm-cancel]").forEach((btn) => {
      btn.addEventListener("click", () => finish(false));
    });
    const okBtn = overlay.querySelector("[data-confirm-ok]");
    okBtn?.addEventListener("click", () => finish(true));

    document.addEventListener("keydown", onKey);
    document.body.appendChild(overlay);
    okBtn?.focus();
  });
}

function askText(messageOrOpts, defaultValue = "") {
  const opts = typeof messageOrOpts === "string"
    ? { title: messageOrOpts, defaultValue }
    : (messageOrOpts || {});
  const title = String(opts.title || "Informar texto");
  const message = String(opts.message || "");
  const placeholder = String(opts.placeholder || "");
  const initial = String(opts.defaultValue !== undefined ? opts.defaultValue : defaultValue || "");
  const confirmLabel = String(opts.confirmLabel || "Salvar");

  if (typeof document === "undefined" || !document.body) {
    return Promise.resolve(initial || null);
  }

  return new Promise((resolve) => {
    const existing = document.getElementById("appPromptModal");
    if (existing) existing.remove();

    const overlay = document.createElement("div");
    overlay.id = "appPromptModal";
    overlay.className = "app-modal-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.innerHTML = `
      <div class="app-modal-card" style="max-width:440px;">
        <div class="app-modal-header">
          <div>
            <h3>${esc(title)}</h3>
            ${message ? `<p class="app-modal-sub">${esc(message)}</p>` : ""}
          </div>
          <button type="button" class="icon-btn" data-prompt-cancel aria-label="Fechar">✕</button>
        </div>
        <form id="appPromptForm" class="app-modal-form">
          <div class="app-modal-field">
            <input id="appPromptInput" type="text" value="${esc(initial)}" placeholder="${esc(placeholder)}" maxlength="200" />
          </div>
          <div class="app-modal-actions">
            <button type="button" class="icon-btn" data-prompt-cancel>Cancelar</button>
            <button type="submit" class="primary">${esc(confirmLabel)}</button>
          </div>
        </form>
      </div>
    `;

    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", onKey);
      overlay.remove();
      resolve(val);
    };
    const onKey = (ev) => {
      if (ev.key === "Escape") finish(null);
    };

    overlay.addEventListener("click", (ev) => {
      if (ev.target === overlay) finish(null);
    });
    overlay.querySelectorAll("[data-prompt-cancel]").forEach((btn) => {
      btn.addEventListener("click", () => finish(null));
    });
    const form = overlay.querySelector("#appPromptForm");
    const input = overlay.querySelector("#appPromptInput");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      finish(input ? input.value : "");
    });

    document.addEventListener("keydown", onKey);
    document.body.appendChild(overlay);
    if (input) {
      input.focus();
      input.select();
    }
  });
}

function getAuthTokenSync() {
  if (typeof EscudoAuth !== "undefined") {
    return EscudoAuth.getCachedToken?.() || "";
  }
  return "";
}

async function getAuthTokenAsync() {
  if (typeof EscudoAuth !== "undefined") {
    if (typeof EscudoAuth.getToken === "function") {
      try {
        const tok = await EscudoAuth.getToken();
        if (tok) return tok;
      } catch {
        // fallback ao token em cache
      }
    }
    return EscudoAuth.getCachedToken?.() || "";
  }
  return "";
}

function authMediaUrl(url) {
  if (!url || typeof url !== "string") return "";
  if (url.startsWith("data:") || url.startsWith("blob:")) return url;
  if (!url.startsWith("/api/")) return url;
  const token = getAuthTokenSync();
  if (!token || /[?&]token=/.test(url)) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}token=${encodeURIComponent(token)}`;
}

async function api(path, method = "GET", body = undefined, contentType = undefined) {
  const upperMethod = String(method || "GET").toUpperCase();
  const isSilentBg = /\/(pings|rolls)(\?|$)/.test(String(path || ""));
  if (upperMethod !== "GET" && !isSilentBg) {
    setSaveStatus("Salvando...", "saving");
  }

  const headers = {
    "X-Requested-With": "EscudoDoMestre"
  };
  const token = await getAuthTokenAsync();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const options = {
    method: upperMethod,
    headers,
    credentials: "same-origin"
  };

  if (body !== undefined) {
    const isBinary =
      (typeof Blob !== "undefined" && body instanceof Blob) ||
      (typeof ArrayBuffer !== "undefined" && body instanceof ArrayBuffer);
    const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
    if (isBinary) {
      headers["Content-Type"] = contentType || body.type || "application/octet-stream";
      options.body = body;
    } else if (isFormData) {
      options.body = body;
    } else {
      headers["Content-Type"] = contentType || "application/json";
      options.body = typeof body === "string" ? body : JSON.stringify(body);
    }
  }

  let response;
  try {
    response = await fetch(path, options);
  } catch (err) {
    if (upperMethod !== "GET" && !isSilentBg) setSaveStatus("Erro", "error");
    throw err;
  }

  const rawText = await response.text().catch(() => "");
  let data = {};
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = { error: rawText };
    }
  }

  if (response.status === 401) {
    if (upperMethod !== "GET" && !isSilentBg) setSaveStatus("Sessão expirada", "error");
    if (typeof handleUnauthorizedSession === "function") {
      handleUnauthorizedSession(data?.error || "Sua sessão expirou. Entre novamente.");
    }
    throw new Error(data?.error || "Não autenticado.");
  }

  if (!response.ok) {
    if (upperMethod !== "GET" && !isSilentBg) setSaveStatus("Erro", "error");
    throw new Error(data?.error || `Erro na requisição (${response.status})`);
  }

  if (upperMethod !== "GET" && !isSilentBg) {
    setSaveStatus("Salvo", "saved");
  }
  return data;
}

const SCROLL_PRESERVE_SELECTORS = [
  "#mainWorkspace",
  ".scene-scroll-body",
  ".scene-rail-scroll",
  ".hub-shell",
  ".sheets-scroll-body",
  ".sheet-editor-scroll",
  ".wizard-scroll-body",
  ".rules-content-scroll",
  ".rules-cat-nav",
  ".npc-catalog-list",
  ".npc-catalog-detail",
  ".notes-scroll-body",
  ".board-side-panel",
  ".board-assets-grid",
  ".board-assets-modal-sidebar",
  ".board-dock-thumbs",
  ".board-floating-card",
  ".combat-roster-list",
  "#leftSidebar",
  ".scene-list",
  "#diceBody",
  ".history-list"
];

function buildScrollableElementKey(el) {
  if (!el) return "";
  if (el.id) return `#${el.id}`;
  const classList = typeof el.className === "string"
    ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3).join(".")
    : "";
  const tag = (el.tagName || "div").toLowerCase();
  const base = classList ? `${tag}.${classList}` : tag;
  const parent = el.parentElement;
  if (!parent || !parent.children) return base;
  const siblings = Array.from(parent.children);
  const sameClassIdx = siblings.filter((s) => {
    const sc = typeof s.className === "string" ? s.className.trim().split(/\s+/).filter(Boolean).slice(0, 3).join(".") : "";
    return `${(s.tagName || "div").toLowerCase()}${sc ? "." + sc : ""}` === base;
  }).indexOf(el);
  return `${base}:nth(${Math.max(0, sameClassIdx)})`;
}

function shouldKeepScrollForElement(el, opts = {}) {
  if (!el || typeof el.closest !== "function") return true;
  if (opts.keepSidebarScroll === false && el.closest("#leftSidebar")) return false;
  if (opts.keepDiceScroll === false && el.closest("#diceSidebar")) return false;
  if (opts.skipWorkspaceScroll === true && el.closest("#mainWorkspace")) return false;
  return true;
}

function captureAllScrollSnapshots(opts = {}) {
  if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return [];
  const snapshots = [];
  const seen = new Set();

  const recordElement = (el) => {
    if (!el || seen.has(el)) return;
    seen.add(el);
    if (!shouldKeepScrollForElement(el, opts)) return;
    const top = Number(el.scrollTop) || 0;
    const left = Number(el.scrollLeft) || 0;
    if (top <= 0 && left <= 0) return;
    const key = buildScrollableElementKey(el);
    if (!key) return;
    snapshots.push({
      key,
      id: el.id || "",
      classAttr: typeof el.className === "string" ? el.className : "",
      top,
      left
    });
  };

  SCROLL_PRESERVE_SELECTORS.forEach((selector) => {
    try {
      document.querySelectorAll(selector).forEach(recordElement);
    } catch {
      // Ignora seletor inválido em mocks de teste
    }
  });

  const scanRoots = [document.getElementById?.("mainWorkspace"), document.getElementById?.("leftSidebar"), document.getElementById?.("diceSidebar")];
  scanRoots.forEach((root) => {
    if (!root || typeof root.querySelectorAll !== "function") return;
    try {
      root.querySelectorAll("*").forEach((el) => {
        if ((el.scrollTop > 0 || el.scrollLeft > 0) && !el.closest?.(".board-map-scroll")) {
          recordElement(el);
        }
      });
    } catch {
      // Ignora ambientes de DOM simulados
    }
  });

  return snapshots;
}

function restoreScrollSnapshots(snapshots) {
  if (!snapshots || !snapshots.length || typeof document === "undefined") return;
  const allCandidates = [];
  const collectCandidates = () => {
    if (allCandidates.length) return allCandidates;
    const seen = new Set();
    SCROLL_PRESERVE_SELECTORS.forEach((sel) => {
      try {
        document.querySelectorAll?.(sel).forEach((el) => {
          if (!seen.has(el)) {
            seen.add(el);
            allCandidates.push(el);
          }
        });
      } catch {}
    });
    const ws = document.getElementById?.("mainWorkspace");
    ws?.querySelectorAll?.("*").forEach((el) => {
      if (!seen.has(el) && el.scrollHeight > el.clientHeight) {
        seen.add(el);
        allCandidates.push(el);
      }
    });
    return allCandidates;
  };

  snapshots.forEach((snap) => {
    let target = snap.id ? document.getElementById?.(snap.id) : null;
    if (!target) {
      const candidates = collectCandidates();
      target = candidates.find((el) => buildScrollableElementKey(el) === snap.key) || null;
      if (!target && snap.classAttr) {
        const primaryClass = snap.classAttr.trim().split(/\s+/).find(Boolean);
        if (primaryClass) {
          target = document.querySelector?.(`.${primaryClass}`) || null;
        }
      }
    }
    if (!target) return;
    if (snap.top > 0) target.scrollTop = snap.top;
    if (snap.left > 0) target.scrollLeft = snap.left;
  });
}

function preserveScrollAround(renderFn, opts = {}) {
  const snapshots = captureAllScrollSnapshots(opts);
  const result = renderFn();
  if (!snapshots.length) return result;
  restoreScrollSnapshots(snapshots);
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => restoreScrollSnapshots(snapshots));
  }
  return result;
}

async function loadAllData() {
  const data = await api("/api/data");
  state.campaigns = Array.isArray(data.campaigns) ? data.campaigns : [];
  state.scenes = Array.isArray(data.scenes) ? data.scenes : [];
  state.scene_links = Array.isArray(data.scene_links) ? data.scene_links : [];
  state.scene_branches = Array.isArray(data.scene_branches) ? data.scene_branches : [];
  state.scene_media = Array.isArray(data.scene_media) ? data.scene_media : [];
  state.media_folders = Array.isArray(data.media_folders) ? data.media_folders : [];
  state.campaign_sounds = Array.isArray(data.campaign_sounds) ? data.campaign_sounds : [];
  state.scene_steps = Array.isArray(data.scene_steps) ? data.scene_steps : [];
  state.pois = Array.isArray(data.pois) ? data.pois : [];
  state.tests = Array.isArray(data.tests) ? data.tests : [];
  state.npcs = Array.isArray(data.npcs) ? data.npcs : [];
  state.npc_step_appearances = Array.isArray(data.npc_step_appearances) ? data.npc_step_appearances : [];
  state.items = Array.isArray(data.items) ? data.items : [];
  state.item_tests = Array.isArray(data.item_tests) ? data.item_tests : [];
  state.agents = Array.isArray(data.agents) ? data.agents : [];
  state.board_tokens = Array.isArray(data.board_tokens) ? data.board_tokens : [];
  state.board_markers = Array.isArray(data.board_markers) ? data.board_markers : [];
  state.board_props = Array.isArray(data.board_props) ? data.board_props : [];
  state.campaign_note_items = Array.isArray(data.campaign_note_items) ? data.campaign_note_items : [];
  state.campaign_combats = Array.isArray(data.campaign_combats) ? data.campaign_combats : [];
  state.library_entries = Array.isArray(data.library_entries) ? data.library_entries : [];

  if (!state.campaigns.some((c) => c.id === state.activeCampaignId)) {
    state.activeCampaignId = state.campaigns.length ? state.campaigns[0].id : null;
  }

  const activeCampScenes = state.scenes.filter((s) => s.campaign_id === state.activeCampaignId);
  if (!activeCampScenes.some((s) => s.id === state.activeSceneId)) {
    state.activeSceneId = activeCampScenes.length ? activeCampScenes[0].id : null;
  }

  if (state.boardSceneId && !state.scenes.some((s) => s.id === state.boardSceneId)) {
    state.boardSceneId = activeCampScenes.length ? activeCampScenes[0].id : null;
  }

  const validSceneIds = new Set(state.scenes.map((s) => String(s.id)));
  Object.keys(state.boardSceneAssets || {}).forEach((sid) => {
    if (!validSceneIds.has(String(sid))) {
      delete state.boardSceneAssets[sid];
    }
  });

  if (typeof renderAll === "function") {
    renderAll();
  }
  return data;
}

function getActiveCampaign() {
  if (!state.activeCampaignId) return null;
  return state.campaigns.find((c) => c.id === state.activeCampaignId) || null;
}

function getActiveCampaignSystem() {
  const camp = getActiveCampaign();
  return camp && camp.system === "dnd_2024" ? "dnd_2024" : "ordem_v2";
}

function isActiveCampaignOwner() {
  const camp = getActiveCampaign();
  return Boolean(camp && camp.is_owner);
}

function isPlayerView() {
  if (state.viewAsPlayer) return true;
  const camp = getActiveCampaign();
  if (!camp) return false;
  return !camp.is_owner;
}

function getActiveScene() {
  if (!state.activeSceneId) return null;
  return state.scenes.find((s) => s.id === state.activeSceneId) || null;
}

function getFilteredCampaigns() {
  const q = String(state.campaignFilter || "").trim().toLowerCase();
  let list = (state.campaigns || []).slice();
  if (q) {
    list = list.filter((c) => String(c.name || "").toLowerCase().includes(q));
  }
  if (state.campaignSort === "az") {
    list.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pt-BR"));
  } else if (state.campaignSort === "za") {
    list.sort((a, b) => String(b.name || "").localeCompare(String(a.name || ""), "pt-BR"));
  }
  return list;
}

function getFilteredCampaignScenes() {
  if (!state.activeCampaignId) return [];
  const q = String(state.sceneFilter || "").trim().toLowerCase();
  let list = (state.scenes || []).filter((s) => s.campaign_id === state.activeCampaignId);
  if (q) {
    list = list.filter((s) => String(s.title || "").toLowerCase().includes(q));
  }
  if (state.sceneSort === "az") {
    list.sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "pt-BR"));
  } else if (state.sceneSort === "za") {
    list.sort((a, b) => String(b.title || "").localeCompare(String(a.title || ""), "pt-BR"));
  } else {
    list.sort((a, b) => (Number(a.position || 0) - Number(b.position || 0)) || (a.id - b.id));
  }
  return list;
}

function getSceneSteps(sceneId = state.activeSceneId) {
  if (!sceneId) return [];
  return (state.scene_steps || [])
    .filter((st) => st.scene_id === Number(sceneId))
    .sort((a, b) => (Number(a.position || 0) - Number(b.position || 0)) || (a.id - b.id));
}

function getCampaignAgents(campaignId = state.activeCampaignId) {
  if (!campaignId) return [];
  return (state.agents || []).filter((a) => a.campaign_id === Number(campaignId));
}

function getCampaignCombats(campaignId = state.activeCampaignId) {
  if (!campaignId) return [];
  return (state.campaign_combats || []).filter((c) => c.campaign_id === Number(campaignId));
}

function getCampaignNpcs(campaignId = state.activeCampaignId) {
  if (!campaignId) return [];
  const campSceneIds = new Set(
    (state.scenes || []).filter((s) => s.campaign_id === Number(campaignId)).map((s) => s.id)
  );
  return (state.npcs || []).filter(
    (n) => n.campaign_id === Number(campaignId) || (n.scene_id !== null && campSceneIds.has(n.scene_id))
  );
}

function createDefaultAgentData() {
  const skillKeys = typeof SHEET_SKILLS_LIST !== "undefined" && Array.isArray(SHEET_SKILLS_LIST)
    ? SHEET_SKILLS_LIST
    : [
        "Acrobacia", "Animais", "Aptidão", "Atletismo", "Bruxaria",
        "Crime", "Disciplina", "Enganação", "Furtividade", "Inspecionar",
        "Intimidar", "Intuição", "Luta", "Medicina", "Ofício",
        "Percepção", "Persuasão", "Pontaria", "Sobrevivência", "Vigor"
      ];
  const skills = {};
  skillKeys.forEach((key) => {
    skills[key] = "d4";
  });
  return {
    system: "ordem_v2",
    perfil: "",
    ocupacao: "",
    nivelNex: "1 / 5%",
    meta: "",
    pvAtual: "12",
    pvMax: "12",
    pdAtual: "10",
    pdMax: "10",
    attrFisico: "d4",
    attrMente: "d4",
    attrEmocao: "d4",
    skills,
    aptidao: "",
    abilities: [{ title: "Habilidade 1", desc: "" }],
    personalidade: "",
    dejavuTitle: "Mecânica Especial",
    dejavuDesc: "",
    dejavuPoints: ["○", "○", "○"],
    defesa: "",
    protecaoPa: "",
    attacks: [],
    inventoryLines: Array(18).fill(""),
    inventoryItems: [],
    rituals: [],
    playerNotes: "",
    allies: "",
    clues: "",
    history: ""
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
    scoreMethod: "array",
    abilityScores: { FOR: 15, DES: 14, CON: 13, INT: 12, SAB: 10, CAR: 8 },
    abilityBonuses: { FOR: 2, DES: 0, CON: 1, INT: 0, SAB: 0, CAR: 0 },
    savingThrowProfs: ["FOR", "CON"],
    skillProfs: ["Atletismo", "Intimidação"],
    skillExpertise: [],
    hpCurrent: "12",
    hpMax: "12",
    hpTemp: "0",
    ac: "16",
    speed: "9 m",
    heroicInspiration: false,
    deathSaves: { success: 0, failure: 0 },
    spellSlots: {},
    languages: "Comum",
    tools: "",
    attacks: [{ name: "Espada Longa", bonus: "+5", damage: "1d8 + 3 cortante" }],
    equipment: [],
    equipmentItems: [],
    features: [],
    spells: [],
    coins: { pc: 0, pp: 0, po: 0, pl: 0 },
    playerNotes: "",
    allies: "",
    clues: "",
    history: ""
  };
}

function parseAgentData(raw) {
  let parsed = {};
  if (raw && typeof raw === "object") {
    parsed = raw;
  } else if (typeof raw === "string" && raw.trim()) {
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === "object") parsed = obj;
    } catch {
      parsed = {};
    }
  }
  if (parsed.system === "dnd_2024") {
    const base = createDefaultDndAgentData();
    const rawEquipment = Array.isArray(parsed.equipment) ? parsed.equipment : [];
    const rawEqItems = Array.isArray(parsed.equipmentItems) && parsed.equipmentItems.length
      ? parsed.equipmentItems
      : rawEquipment;
    const eqItems = typeof normalizeSheetItemEntry === "function"
      ? rawEqItems.map(normalizeSheetItemEntry).filter(Boolean)
      : (Array.isArray(parsed.equipmentItems) ? parsed.equipmentItems : []);
    const rawSpells = Array.isArray(parsed.spells) ? parsed.spells : [];
    const normSpells = typeof normalizeSheetSpellEntry === "function"
      ? rawSpells.map((s) => normalizeSheetSpellEntry(s, "dnd_2024")).filter(Boolean)
      : rawSpells;
    return {
      ...base,
      ...parsed,
      system: "dnd_2024",
      abilityScores: { ...base.abilityScores, ...(parsed.abilityScores || {}) },
      abilityBonuses: { ...base.abilityBonuses, ...(parsed.abilityBonuses || {}) },
      savingThrowProfs: Array.isArray(parsed.savingThrowProfs) ? parsed.savingThrowProfs : base.savingThrowProfs,
      skillProfs: Array.isArray(parsed.skillProfs) ? parsed.skillProfs : [],
      attacks: Array.isArray(parsed.attacks) ? parsed.attacks : [],
      equipment: eqItems.length ? eqItems.map((i) => (i.qty > 1 ? `${i.name} (${i.qty}x)` : i.name)) : rawEquipment,
      equipmentItems: eqItems,
      features: Array.isArray(parsed.features) ? parsed.features : [],
      spells: normSpells,
      coins: { ...base.coins, ...(parsed.coins || {}) }
    };
  }
  const base = createDefaultAgentData();
  const mergedSkills = { ...base.skills, ...(parsed.skills && typeof parsed.skills === "object" ? parsed.skills : {}) };
  const inv = Array.isArray(parsed.inventoryLines) ? [...parsed.inventoryLines] : [...base.inventoryLines];
  const rawInvItems = Array.isArray(parsed.inventoryItems) && parsed.inventoryItems.length
    ? parsed.inventoryItems
    : inv.filter((line) => typeof line === "string" && line.trim());
  const invItems = typeof normalizeSheetItemEntry === "function"
    ? rawInvItems.map(normalizeSheetItemEntry).filter(Boolean)
    : (Array.isArray(parsed.inventoryItems) ? parsed.inventoryItems : []);
  const normInvLines = invItems.length
    ? invItems.map((i) => (i.qty > 1 ? `${i.name} (${i.qty}x)` : i.name))
    : inv;
  while (normInvLines.length < 18) normInvLines.push("");
  const rawRituals = Array.isArray(parsed.rituals) ? parsed.rituals : [];
  const normRituals = typeof normalizeSheetSpellEntry === "function"
    ? rawRituals.map((r) => normalizeSheetSpellEntry(r, "ordem_v2")).filter(Boolean)
    : rawRituals;
  return {
    ...base,
    ...parsed,
    system: "ordem_v2",
    skills: mergedSkills,
    abilities: Array.isArray(parsed.abilities) && parsed.abilities.length ? parsed.abilities : base.abilities,
    dejavuPoints: Array.isArray(parsed.dejavuPoints) && parsed.dejavuPoints.length ? parsed.dejavuPoints : base.dejavuPoints,
    inventoryLines: normInvLines,
    inventoryItems: invItems,
    rituals: normRituals
  };
}

function parseSkills(raw) {
  let parsed = {};
  if (raw && typeof raw === "object") {
    parsed = raw;
  } else if (typeof raw === "string" && raw.trim()) {
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === "object") parsed = obj;
    } catch {
      parsed = {};
    }
  }
  const metaList = typeof ORDEM_SKILLS_META !== "undefined" && Array.isArray(ORDEM_SKILLS_META)
    ? ORDEM_SKILLS_META.map((s) => s.key)
    : [];
  const result = {};
  metaList.forEach((key) => {
    result[key] = 4;
  });
  Object.entries(parsed).forEach(([key, val]) => {
    const num = typeof val === "number"
      ? val
      : Number(String(val ?? "").replace(/^d/i, ""));
    if (Number.isFinite(num) && num >= 4) {
      result[key] = Math.round(num);
    }
  });
  return result;
}
