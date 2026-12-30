// =========================================================================
// TABULEIRO DA CAMPANHA
// =========================================================================
let boardDragState = null;
let boardResizeState = null;
let boardAssetDragState = null;
let boardPanState = null;
let boardOverviewPanState = null;
let boardRulerDragState = null;
let boardCropDragState = null;
let boardCropSourceImage = null;
let boardLastDragAt = 0;
let boardTempPropSeq = -1;
let boardMapGridScale = 1;
const boardTokenBaseSize = 60;
const BOARD_MAX_IMAGE_MB = 32;
const BOARD_MAX_IMAGE_BYTES = BOARD_MAX_IMAGE_MB * 1024 * 1024;
const boardPropBoundsCache = new Map();
const boardTokenKeyboardQueues = new Map();
const boardTokenPersistedPositions = new Map();
const boardPresentationRequests = new Map();
let boardPresentationSequence = 0;
let boardActiveVideo = null;
let boardActiveVideoId = null;
let boardVideoNeedsGesture = false;
let boardVideoPlaybackBlocked = false;
const boardSoundPlayers = new Map();
let boardDioramaInteractTimer = null;
let boardRulerSyncTimer = null;
let boardDioramaSyncTimer = null;
let boardRenderedDiceRollId = null;
let boardStageDiceTimer = null;
let boardDiceRollTimers = [];
let boardRollPollTimer = null;
let boardRollPollInFlight = false;
const boardSeenRollIds = new Set();
let boardLiveRemoteTimer = null;
let boardSoundRemoteTimer = null;
var boardSyncChannel = typeof boardSyncChannel !== "undefined"
  ? boardSyncChannel
  : (typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("escudo-mestre-board-sync") : null);

function bindBoardSyncChannelListener() {
  if (!boardSyncChannel || typeof boardSyncChannel.addEventListener !== "function" || boardSyncChannel.__escudoBound) {
    return;
  }
  boardSyncChannel.__escudoBound = true;
  boardSyncChannel.addEventListener("message", (event) => {
    const data = event?.data || {};
    if (!data || typeof data !== "object") return;
    if (data.type === "presentation-ack") {
      acknowledgeBoardPresentation(data);
      return;
    }
    if (data.type === "presentation-video-state") {
      updateBoardVideoPlayback(data);
      return;
    }
    if (data.type === "presentation") {
      if (state.boardGameMode || data.silent) {
        handleBoardPresentation(data);
      }
      return;
    }
    if (data.type === "presentation-video-query" && state.boardGameMode && data.campaignId === state.activeCampaignId && boardActiveVideo) {
      publishBoardVideoState();
      return;
    }
    if (data.type === "presentation-state-query" && !state.boardGameMode && state.activeCampaignId && data.campaignId === state.activeCampaignId) {
      publishBoardLiveState();
      if (state.boardActivePresentation?.mediaId) {
        sendBoardSilentSync("media", {
          mediaId: state.boardActivePresentation.mediaId,
          fitMode: state.boardActivePresentation.fitMode || state.boardImpactFitMode || "contain"
        });
      }
      publishBoardSoundSync(true);
    }
  });
}

bindBoardSyncChannelListener();

function boardIsPlayerView() {
  return typeof isPlayerView === "function" ? isPlayerView() : false;
}

function boardIsPlayerOrGameView() {
  return boardIsPlayerView() || Boolean(state.boardGameMode);
}

function getBoardBranchTargets(branch) {
  if (!branch) return [];
  if (typeof parseSceneBranchTargets === "function") {
    return parseSceneBranchTargets(branch.targets_json);
  }
  try {
    const parsed = Array.isArray(branch.targets_json)
      ? branch.targets_json
      : JSON.parse(branch.targets_json || "[]");
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    return parsed
      .map((entry) => ({
        scene_id: Number(entry?.scene_id),
        label: String(entry?.label || "").trim().slice(0, 120)
      }))
      .filter((entry) => {
        if (!Number.isInteger(entry.scene_id) || entry.scene_id <= 0 || seen.has(entry.scene_id)) return false;
        seen.add(entry.scene_id);
        return true;
      });
  } catch {
    return [];
  }
}

function computeOverviewEdge(fromRect, toRect) {
  if (typeof computeFlowEdgeCurve === "function") {
    return computeFlowEdgeCurve(fromRect, toRect);
  }
  const fcx = (Number(fromRect?.x) || 0) + (Number(fromRect?.w) || 240) / 2;
  const fcy = (Number(fromRect?.y) || 0) + (Number(fromRect?.h) || 136) / 2;
  const tcx = (Number(toRect?.x) || 0) + (Number(toRect?.w) || 240) / 2;
  const tcy = (Number(toRect?.y) || 0) + (Number(toRect?.h) || 136) / 2;
  return {
    path: `M ${fcx} ${fcy} C ${fcx + 60} ${fcy}, ${tcx - 60} ${tcy}, ${tcx} ${tcy}`,
    midX: (fcx + tcx) / 2,
    midY: (fcy + tcy) / 2
  };
}

function boardMediaUrl(url) {
  return typeof authMediaUrl === "function" ? authMediaUrl(url) : url;
}

function boardImgUrl(src) {
  if (!src || typeof src !== "string") return "";
  if (src.startsWith("/api/")) return boardMediaUrl(src);
  return src;
}

function measurePropImageBounds(img) {
  const key = img?.currentSrc || img?.src || "";
  if (!key || typeof document?.createElement !== "function") return null;
  if (boardPropBoundsCache.has(key)) return boardPropBoundsCache.get(key);
  const nw = Number(img.naturalWidth) || 0;
  const nh = Number(img.naturalHeight) || 0;
  if (!nw || !nh) return null;
  try {
    const maxDim = 96;
    const scale = Math.min(1, maxDim / Math.max(nw, nh));
    const w = Math.max(2, Math.round(nw * scale));
    const h = Math.max(2, Math.round(nh * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 14) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) {
      boardPropBoundsCache.set(key, null);
      return null;
    }
    const padX = Math.min(1, Math.floor(w * 0.02));
    const padY = Math.min(1, Math.floor(h * 0.02));
    const x0 = Math.max(0, minX - padX);
    const y0 = Math.max(0, minY - padY);
    const x1 = Math.min(w, maxX + 1 + padX);
    const y1 = Math.min(h, maxY + 1 + padY);
    const result = {
      u0: x0 / w,
      v0: y0 / h,
      uw: (x1 - x0) / w,
      vh: (y1 - y0) / h
    };
    boardPropBoundsCache.set(key, result);
    return result;
  } catch {
    return null;
  }
}

function syncBoardPropAspect(img) {
  if (!img || !img.naturalWidth || !img.naturalHeight) return;
  const propNode = img.closest?.(".board-prop");
  if (!propNode) return;
  const bounds = measurePropImageBounds(img);
  const metrics = typeof computeTightPropBoxMetrics === "function"
    ? computeTightPropBoxMetrics(img.naturalWidth, img.naturalHeight, bounds)
    : { widthRatio: 1.24, heightRatio: 1.24, cropped: false };
  propNode.style.setProperty("--prop-w-ratio", String(metrics.widthRatio));
  propNode.style.setProperty("--prop-h-ratio", String(metrics.heightRatio));
  const visual = propNode.querySelector?.(".board-standee-visual");
  if (visual) {
    visual.classList.toggle("is-tight-cropped", Boolean(metrics.cropped));
    if (metrics.cropped) {
      img.style.width = `${metrics.imgWidthPct}%`;
      img.style.height = `${metrics.imgHeightPct}%`;
      img.style.left = `${metrics.imgLeftPct}%`;
      img.style.top = `${metrics.imgTopPct}%`;
    } else {
      img.style.width = "";
      img.style.height = "";
      img.style.left = "";
      img.style.top = "";
    }
  }
}

function refreshBoardSelectionDom() {
  const stage = typeof document !== "undefined" ? document.getElementById?.("boardMapStage") : null;
  if (!stage) return false;
  const sel = state.boardSelection;
  stage.querySelectorAll("[data-board-kind][data-board-id]").forEach((node) => {
    const kind = node.dataset.boardKind;
    const id = Number(node.dataset.boardId);
    const isSel = Boolean(sel && sel.type === kind && sel.id === id);
    node.classList.toggle("selected", isSel);
  });
  refreshBoardDioramaDepths(stage);
  return true;
}

function refreshBoardContextMenuDom() {
  const host = typeof document !== "undefined" ? document.getElementById?.("boardContextMenuHost") : null;
  if (!host) return false;
  host.innerHTML = renderBoardContextMenu();
  return true;
}

function refreshBoardDockDom() {
  const host = typeof document !== "undefined" ? document.getElementById?.("boardDockHost") : null;
  const sceneId = state.boardSceneId;
  if (!host || !sceneId || boardIsPlayerView() || state.boardGameMode) return false;
  const sceneMedia = (state.scene_media || []).filter((media) => media.scene_id === sceneId);
  host.innerHTML = renderBoardAssetDock(sceneId, sceneMedia);
  return true;
}

function refreshBoardAssetsModalDom() {
  const host = typeof document !== "undefined" ? document.getElementById?.("boardAssetsModalHost") : null;
  const sceneId = state.boardSceneId;
  if (!host || !sceneId || boardIsPlayerView()) return false;
  const sceneMedia = (state.scene_media || []).filter((media) => media.scene_id === sceneId);
  host.innerHTML = renderBoardMediaPanel(sceneId, "image", sceneMedia);
  return true;
}

function getBoardTokenLabel(token) {
  if (!token) return "Personagem";
  const list = token.entity_type === "agent" ? (state.agents || []) : (state.npcs || []);
  const entity = list.find((entry) => entry.id === token.entity_id);
  return entity?.name || "Personagem";
}

function boardCanEditToken(token) {
  if (state.boardGameMode || !token || Number(token.locked) === 1) return false;
  if (!boardIsPlayerView()) return true;
  if (token.entity_type !== "agent") return false;
  const agent = (state.agents || []).find((entry) => entry.id === token.entity_id);
  return Boolean(agent && agent.is_mine);
}

function roundToDevicePixel(value) {
  const pixelRatio = Number(window.devicePixelRatio) || 1;
  return Math.round(value * pixelRatio) / pixelRatio;
}

function getBoardGridStep(scene, zoom = state.boardZoom) {
  const sourceSize = Number(scene?.grid_size) || 48;
  const safeScale = Number(boardMapGridScale) > 0 ? Number(boardMapGridScale) : 1;
  const safeZoom = Number(zoom) > 0 ? Number(zoom) : 1;
  const step = roundToDevicePixel(sourceSize * safeScale * safeZoom);
  return Math.max(1, Number.isFinite(step) ? step : sourceSize);
}

function getBoardGridMeters(scene) {
  if (typeof normalizeClientGridMeters === "function") {
    return normalizeClientGridMeters(scene?.grid_meters);
  }
  const num = Number(scene?.grid_meters);
  if (!Number.isFinite(num) || num <= 0) return 1;
  return Math.round(Math.max(0.25, Math.min(100, num)) * 100) / 100;
}

function computeBoardGridLayout(stageWidth, stageHeight, gridStepPx, isDiorama, tiltDeg) {
  if (typeof computeAdaptiveBoardGridMetrics === "function") {
    return computeAdaptiveBoardGridMetrics(stageWidth, stageHeight, gridStepPx, isDiorama, tiltDeg);
  }
  const width = Math.max(1, Number(stageWidth) || 1);
  const height = Math.max(1, Number(stageHeight) || 1);
  const rawStep = Math.max(8, Number(gridStepPx) || 48);
  const tilt = Math.max(24, Math.min(72, Number(tiltDeg) || 54));
  const cols = isDiorama ? Math.max(2, Math.min(80, Math.round(width / rawStep))) : Math.max(1, Math.min(120, Math.floor(width / rawStep)));
  const rows = isDiorama ? Math.max(2, Math.min(80, Math.round(height / rawStep))) : Math.max(1, Math.min(120, Math.floor(height / rawStep)));
  const cellW = isDiorama ? width / cols : rawStep;
  const cellH = isDiorama ? height / rows : rawStep;
  const verticalLines = [];
  for (let c = 1; c < (isDiorama ? cols : cols + 1); c += 1) {
    const x = c * cellW;
    if (x < width - 0.5) verticalLines.push({ x: Math.round(x * 100) / 100, major: c % 5 === 0 });
  }
  const horizontalLines = [];
  for (let r = 1; r < (isDiorama ? rows : rows + 1); r += 1) {
    const y = r * cellH;
    if (y < height - 0.5) horizontalLines.push({ y: Math.round(y * 100) / 100, major: r % 5 === 0 });
  }
  const strokeWidth = isDiorama ? Math.round(Math.max(1.05, Math.min(1.9, 1.05 + ((tilt - 24) / 48) * 0.7)) * 100) / 100 : 1;
  const majorStrokeWidth = isDiorama ? Math.round((strokeWidth + 0.55) * 100) / 100 : 1.25;
  return { width, height, cols, rows, cellW, cellH, strokeWidth, majorStrokeWidth, verticalLines, horizontalLines };
}

function buildBoardStageGridSvgMarkup(stageWidth, stageHeight, gridStepPx, isDiorama = false, tiltDeg = 54) {
  const metrics = computeBoardGridLayout(stageWidth, stageHeight, gridStepPx, Boolean(isDiorama), tiltDeg);
  const verticals = metrics.verticalLines.map((line) =>
    `<line x1="${line.x}" y1="0" x2="${line.x}" y2="${metrics.height}" stroke-width="${line.major ? metrics.majorStrokeWidth : metrics.strokeWidth}"${line.major ? ' class="is-major"' : ""} />`
  ).join("");
  const horizontals = metrics.horizontalLines.map((line) =>
    `<line x1="0" y1="${line.y}" x2="${metrics.width}" y2="${line.y}" stroke-width="${line.major ? metrics.majorStrokeWidth : metrics.strokeWidth}"${line.major ? ' class="is-major"' : ""} />`
  ).join("");
  return `<svg id="boardStageGridSvg" class="board-stage-grid-svg" viewBox="0 0 ${metrics.width} ${metrics.height}" preserveAspectRatio="none" aria-hidden="true">${verticals}${horizontals}</svg>`;
}

function refreshBoardStageGridSvg(scene, stageWidth, stageHeight, gridStepPx) {
  const gridEl = typeof document !== "undefined" ? document.getElementById?.("boardStageGrid") : null;
  if (!gridEl) return;
  const enabled = Number(scene?.grid_enabled) === 1;
  gridEl.hidden = !enabled;
  if (!enabled) return;
  const w = Math.max(1, Math.round(Number(stageWidth) || 1));
  const h = Math.max(1, Math.round(Number(stageHeight) || 1));
  const step = Math.max(8, Math.round((Number(gridStepPx) || 48) * 100) / 100);
  const isDiorama = Boolean(state.boardDioramaMode);
  const tilt = typeof clampBoardTilt === "function" ? clampBoardTilt(state.boardDioramaTilt) : (Number(state.boardDioramaTilt) || 54);
  const sig = `${w}|${h}|${step}|${isDiorama ? 1 : 0}|${tilt}`;
  if (gridEl.dataset && gridEl.dataset.gridSig === sig && gridEl.innerHTML) return;
  if (gridEl.dataset) gridEl.dataset.gridSig = sig;
  gridEl.innerHTML = buildBoardStageGridSvgMarkup(w, h, step, isDiorama, tilt);
}

function openSceneBoard(sceneId, preserveHistory = false) {
  if (!preserveHistory) state.boardSceneHistory = [];
  if (state.boardSceneId !== sceneId) {
    state.boardZoom = 1;
    state.boardRulerStart = null;
    state.boardRulerCurrent = null;
  }
  state.boardSceneId = sceneId;
  state.boardPresentationStatus = "";
  state.activeSceneId = sceneId;
  state.boardMode = "map";
  state.boardSelection = null;
  state.boardContextMenu = null;
  state.viewMode = "board";
  renderAll();
}

function getNextBoardScenes(sceneId) {
  const scenes = state.scenes
    .filter((scene) => scene.campaign_id === state.activeCampaignId)
    .sort((a, b) => (a.position - b.position) || (a.id - b.id));
  const links = state.scene_links.filter((link) =>
    link.campaign_id === state.activeCampaignId && link.from_scene_id === sceneId
  );
  const branches = (state.scene_branches || []).filter((branch) =>
    branch.campaign_id === state.activeCampaignId && branch.from_scene_id === sceneId
  );
  if (links.length || branches.length) {
    const results = [];
    const seenIds = new Set();
    links.forEach((link) => {
      const scene = scenes.find((entry) => entry.id === link.to_scene_id);
      if (scene && !seenIds.has(scene.id)) {
        seenIds.add(scene.id);
        results.push({ scene, label: link.label || "" });
      }
    });
    branches.forEach((branch) => {
      getBoardBranchTargets(branch).forEach((target) => {
        const scene = scenes.find((entry) => entry.id === target.scene_id);
        if (scene && !seenIds.has(scene.id)) {
          seenIds.add(scene.id);
          const branchLabel = target.label
            ? (branch.title ? `${branch.title}: ${target.label}` : target.label)
            : (branch.title || "");
          results.push({ scene, label: branchLabel });
        }
      });
    });
    return results;
  }
  const index = scenes.findIndex((scene) => scene.id === sceneId);
  return index >= 0 && scenes[index + 1] ? [{ scene: scenes[index + 1], label: "" }] : [];
}

function getPreviousBoardScenes(sceneId) {
  const scenes = state.scenes
    .filter((scene) => scene.campaign_id === state.activeCampaignId)
    .sort((a, b) => (a.position - b.position) || (a.id - b.id));
  const previousId = state.boardSceneHistory[state.boardSceneHistory.length - 1];
  const previous = scenes.find((scene) => scene.id === previousId);
  if (previous) return [{ scene: previous, label: "" }];
  const links = state.scene_links.filter((link) =>
    link.campaign_id === state.activeCampaignId && link.to_scene_id === sceneId
  );
  const branches = (state.scene_branches || []).filter((branch) =>
    branch.campaign_id === state.activeCampaignId &&
    getBoardBranchTargets(branch).some((target) => target.scene_id === sceneId)
  );
  if (links.length || branches.length) {
    const results = [];
    const seenIds = new Set();
    links.forEach((link) => {
      const scene = scenes.find((entry) => entry.id === link.from_scene_id);
      if (scene && !seenIds.has(scene.id)) {
        seenIds.add(scene.id);
        results.push({ scene, label: link.label || "" });
      }
    });
    branches.forEach((branch) => {
      const scene = scenes.find((entry) => entry.id === branch.from_scene_id);
      const matchTarget = getBoardBranchTargets(branch).find((target) => target.scene_id === sceneId);
      if (scene && !seenIds.has(scene.id)) {
        seenIds.add(scene.id);
        results.push({ scene, label: matchTarget?.label || branch.title || "" });
      }
    });
    return results;
  }
  const index = scenes.findIndex((scene) => scene.id === sceneId);
  return index > 0 ? [{ scene: scenes[index - 1], label: "" }] : [];
}

function advanceBoardScene(sceneId) {
  if (!getNextBoardScenes(state.boardSceneId).some((entry) => entry.scene.id === sceneId)) {
    notifyUser("A próxima cena não está disponível. Atualize as cenas e tente novamente.");
    return;
  }
  state.boardSceneHistory.push(state.boardSceneId);
  openSceneBoard(sceneId, true);
  sendBoardPresentation("scene", { sceneId }, { optionalReceiver: true });
}

function returnBoardScene(sceneId) {
  if (!getPreviousBoardScenes(state.boardSceneId).some((entry) => entry.scene.id === sceneId)) {
    notifyUser("A cena anterior não está disponível. Atualize as cenas e tente novamente.");
    return;
  }
  if (state.boardSceneHistory[state.boardSceneHistory.length - 1] === sceneId) {
    state.boardSceneHistory.pop();
  } else {
    state.boardSceneHistory = [];
  }
  openSceneBoard(sceneId, true);
  sendBoardPresentation("scene", { sceneId }, { optionalReceiver: true });
}

async function loadBoardSceneAssets(sceneId) {
  state.boardSceneAssets[sceneId] = { loading: true };
  try {
    state.boardSceneAssets[sceneId] = await api(
      `/api/board/scenes/${sceneId}/assets`
    );
  } catch (error) {
    state.boardSceneAssets[sceneId] = {
      error: error.message || "Não foi possível carregar as imagens da cena.",
      map_image_data: "",
      token_images: {},
      prop_images: {},
      media_images: {}
    };
  }
  if (
    state.viewMode === "board" &&
    state.boardMode === "map" &&
    state.boardSceneId === sceneId
  ) {
    renderBoardWorkspace();
  }
}

function showBoardOverview() {
  state.boardGameMode = false;
  state.boardPlayerHudHidden = false;
  state.boardMode = "overview";
  state.boardSelection = null;
  state.boardContextMenu = null;
  state.boardRulerStart = null;
  state.boardRulerCurrent = null;
  renderBoardWorkspace();
}

function retryBoardSceneAssets(sceneId) {
  delete state.boardSceneAssets[sceneId];
  if (state.viewMode === "board" && state.boardSceneId === sceneId) {
    renderBoardWorkspace();
  }
}

function syncBoardPlayerHudBodyClass() {
  const hideHud = Boolean(
    state.viewMode === "board" &&
    state.boardMode === "map" &&
    boardIsPlayerOrGameView() &&
    state.boardPlayerHudHidden
  );
  if (typeof document !== "undefined" && document.body?.classList) {
    document.body.classList.toggle("board-player-hud-hidden", hideHud);
  }
  return hideHud;
}

function toggleBoardPlayerHud(forceState = null) {
  if (!boardIsPlayerOrGameView() || state.viewMode !== "board" || state.boardMode !== "map") return;
  state.boardPlayerHudHidden = typeof forceState === "boolean"
    ? forceState
    : !state.boardPlayerHudHidden;
  syncBoardPlayerHudBodyClass();
  renderBoardWorkspace();
}

function refreshBoardWorkspacePreservingFocus() {
  const active = typeof document !== "undefined" ? document.activeElement : null;
  const activeId = active?.id || "";
  const selStart = typeof active?.selectionStart === "number" ? active.selectionStart : null;
  const selEnd = typeof active?.selectionEnd === "number" ? active.selectionEnd : null;
  const run = () => renderBoardWorkspace();
  if (typeof preserveScrollAround === "function") preserveScrollAround(run);
  else run();
  if (activeId && typeof document !== "undefined") {
    const restored = document.getElementById(activeId);
    if (restored && typeof restored.focus === "function") {
      try {
        restored.focus({ preventScroll: true });
        if (selStart !== null && selEnd !== null && typeof restored.setSelectionRange === "function") {
          restored.setSelectionRange(selStart, selEnd);
        }
      } catch {}
    }
  }
}

function renderBoardWorkspace() {
  document.body.classList.toggle(
    "board-game-mode",
    state.viewMode === "board" && state.boardGameMode
  );
  syncBoardPlayerHudBodyClass();
  const main = $("mainWorkspace");
  const playerView = boardIsPlayerView();
  if (!state.activeCampaignId) {
    main.innerHTML = playerView
      ? `
      <div class="empty-state">
        <h2>NENHUMA CAMPANHA ATIVA</h2>
        <p>Entre em uma campanha com o código do Mestre para abrir o tabuleiro.</p>
        <div class="player-join-inline-box">
          <input id="boardEmptyJoinCode" placeholder="Código ou link de convite" aria-label="Código ou link de convite da campanha" />
          <button class="primary" onclick="joinCampaignByCode('boardEmptyJoinCode')">Entrar na Campanha</button>
        </div>
      </div>
    `
      : `
      <div class="empty-state">
        <h2>NENHUMA CAMPANHA ATIVA</h2>
        <p>Crie ou selecione uma campanha para abrir o tabuleiro.</p>
        <button class="primary" onclick="createCampaign()">+ Criar campanha</button>
      </div>
    `;
    return;
  }
  if (state.boardMode === "map") {
    const scene = state.scenes.find(
      (candidate) =>
        candidate.id === state.boardSceneId &&
        candidate.campaign_id === state.activeCampaignId
    );
    if (scene) {
      if (!Object.prototype.hasOwnProperty.call(state.boardSceneAssets, scene.id)) {
        void loadBoardSceneAssets(scene.id);
      }
      renderSceneBoard(scene);
      return;
    }
    state.boardMode = "overview";
  }
  renderCampaignBoard();
}

function buildBoardOverviewLinksSvgMarkup(scenes, links, branches) {
  const sceneMap = new Map(scenes.map((scene) => [scene.id, scene]));
  const linkPairSet = new Set(links.map((l) => `${l.from_scene_id}->${l.to_scene_id}`));
  const linkEdges = links.map((link) => {
    const from = sceneMap.get(link.from_scene_id);
    const to = sceneMap.get(link.to_scene_id);
    if (!from || !to) return "";
    const curve = computeOverviewEdge(
      { x: from.flow_x, y: from.flow_y, w: 240, h: 136 },
      { x: to.flow_x, y: to.flow_y, w: 240, h: 136 }
    );
    const hasReverse = linkPairSet.has(`${link.to_scene_id}->${link.from_scene_id}`);
    const labelOffsetY = hasReverse ? (link.from_scene_id < link.to_scene_id ? -12 : 14) : -8;
    return `
      <g class="board-overview-link" title="${esc(link.label || "Transição")}">
        <path d="${curve.path}" marker-end="url(#boardArrow)"></path>
        ${link.label ? `<text x="${curve.midX}" y="${curve.midY + labelOffsetY}">${esc(link.label)}</text>` : ""}
      </g>
    `;
  }).join("");

  const branchEdges = branches.map((branch) => {
    const from = sceneMap.get(branch.from_scene_id);
    if (!from) return "";
    const branchRect = { x: Number(branch.flow_x) || 0, y: Number(branch.flow_y) || 0, w: 248, h: 112 };
    const inCurve = computeOverviewEdge(
      { x: from.flow_x, y: from.flow_y, w: 240, h: 136 },
      branchRect
    );
    const targets = getBoardBranchTargets(branch);
    const outCurves = targets.map((target) => {
      const to = sceneMap.get(target.scene_id);
      if (!to) return "";
      const curve = computeOverviewEdge(
        branchRect,
        { x: to.flow_x, y: to.flow_y, w: 240, h: 136 }
      );
      return `
        <g class="board-overview-link is-branch-out" title="${esc(target.label || to.title)}">
          <path d="${curve.path}" marker-end="url(#boardBranchArrow)"></path>
          ${target.label ? `<text x="${curve.midX}" y="${curve.midY - 8}">${esc(target.label)}</text>` : ""}
        </g>
      `;
    }).join("");
    return `
      <g class="board-overview-link is-branch-in" title="${esc(branch.title || "Bifurcação")}">
        <path d="${inCurve.path}" marker-end="url(#boardBranchArrow)"></path>
      </g>
      ${outCurves}
    `;
  }).join("");

  return `
    <defs>
      <marker id="boardArrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
        <path d="M0,0 L0,6 L9,3 z" fill="currentColor"></path>
      </marker>
      <marker id="boardBranchArrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
        <path d="M0,0 L0,6 L9,3 z" fill="#f59e0b"></path>
      </marker>
    </defs>
    ${linkEdges}
    ${branchEdges}
  `;
}

function refreshBoardOverviewLinksSvg() {
  const svg = typeof document !== "undefined" ? document.getElementById?.("boardOverviewLinksSvg") : null;
  if (!svg) return;
  const scenes = state.scenes
    .filter((scene) => scene.campaign_id === state.activeCampaignId)
    .sort((a, b) => (a.position - b.position) || (a.id - b.id));
  const sceneIds = new Set(scenes.map((scene) => scene.id));
  const links = state.scene_links.filter(
    (link) =>
      link.campaign_id === state.activeCampaignId &&
      sceneIds.has(link.from_scene_id) &&
      sceneIds.has(link.to_scene_id)
  );
  const branches = (state.scene_branches || []).filter(
    (branch) =>
      branch.campaign_id === state.activeCampaignId &&
      sceneIds.has(branch.from_scene_id)
  );
  svg.innerHTML = buildBoardOverviewLinksSvgMarkup(scenes, links, branches);
}

function getOrInitBoardBranchDraft(scenes) {
  const validIds = new Set(scenes.map((s) => s.id));
  let draft = state.boardBranchDraft;
  if (
    !draft ||
    draft.campaignId !== state.activeCampaignId ||
    !validIds.has(Number(draft.fromSceneId))
  ) {
    const fromId = scenes[0]?.id || null;
    const otherScenes = scenes.filter((s) => s.id !== fromId);
    draft = {
      id: null,
      campaignId: state.activeCampaignId,
      title: "",
      fromSceneId: fromId,
      targets: [
        { scene_id: otherScenes[0]?.id || "", label: "" },
        { scene_id: otherScenes[1]?.id || "", label: "" }
      ]
    };
    state.boardBranchDraft = draft;
  }
  while (draft.targets.length < 2) {
    draft.targets.push({ scene_id: "", label: "" });
  }
  return draft;
}

function setBoardOverviewPanelTab(tab) {
  state.boardOverviewPanelTab = tab === "links" ? "links" : "branches";
  renderCampaignBoard();
}

function updateBoardBranchDraftField(field, value) {
  const scenes = state.scenes
    .filter((scene) => scene.campaign_id === state.activeCampaignId)
    .sort((a, b) => (a.position - b.position) || (a.id - b.id));
  const draft = getOrInitBoardBranchDraft(scenes);
  if (field === "title") {
    draft.title = String(value || "");
    return;
  }
  if (field === "fromSceneId") {
    const nextFrom = Number(value) || scenes[0]?.id || null;
    draft.fromSceneId = nextFrom;
    draft.targets = draft.targets.map((t) =>
      Number(t.scene_id) === nextFrom ? { ...t, scene_id: "" } : t
    );
    renderCampaignBoard();
  }
}

function updateBoardBranchDraftTarget(index, field, value) {
  const scenes = state.scenes
    .filter((scene) => scene.campaign_id === state.activeCampaignId)
    .sort((a, b) => (a.position - b.position) || (a.id - b.id));
  const draft = getOrInitBoardBranchDraft(scenes);
  if (!draft.targets[index]) return;
  if (field === "scene_id") {
    draft.targets[index].scene_id = value ? Number(value) : "";
  } else {
    draft.targets[index].label = String(value || "");
  }
}

function addBoardBranchDraftRow() {
  const scenes = state.scenes
    .filter((scene) => scene.campaign_id === state.activeCampaignId)
    .sort((a, b) => (a.position - b.position) || (a.id - b.id));
  const draft = getOrInitBoardBranchDraft(scenes);
  if (draft.targets.length >= 12) return;
  const used = new Set([Number(draft.fromSceneId), ...draft.targets.map((t) => Number(t.scene_id))]);
  const suggestion = scenes.find((s) => !used.has(s.id));
  draft.targets.push({ scene_id: suggestion?.id || "", label: "" });
  renderCampaignBoard();
}

function removeBoardBranchDraftRow(index) {
  const scenes = state.scenes
    .filter((scene) => scene.campaign_id === state.activeCampaignId)
    .sort((a, b) => (a.position - b.position) || (a.id - b.id));
  const draft = getOrInitBoardBranchDraft(scenes);
  if (draft.targets.length <= 2) return;
  draft.targets.splice(index, 1);
  renderCampaignBoard();
}

function startEditBoardBranch(branchId) {
  const branch = (state.scene_branches || []).find((entry) => entry.id === branchId);
  if (!branch) return;
  const targets = getBoardBranchTargets(branch);
  state.boardOverviewPanelTab = "branches";
  state.boardBranchDraft = {
    id: branch.id,
    campaignId: branch.campaign_id,
    title: branch.title || "",
    fromSceneId: branch.from_scene_id,
    targets: targets.length >= 2
      ? targets.map((t) => ({ scene_id: t.scene_id, label: t.label || "" }))
      : [{ scene_id: "", label: "" }, { scene_id: "", label: "" }]
  };
  renderCampaignBoard();
}

function cancelEditBoardBranch() {
  state.boardBranchDraft = null;
  renderCampaignBoard();
}

async function saveBoardBranch() {
  const scenes = state.scenes
    .filter((scene) => scene.campaign_id === state.activeCampaignId)
    .sort((a, b) => (a.position - b.position) || (a.id - b.id));
  const draft = getOrInitBoardBranchDraft(scenes);
  const fromSceneId = Number(draft.fromSceneId);
  const title = String(draft.title || "").trim() || "Bifurcação";
  const cleanedTargets = [];
  const seen = new Set();
  for (const row of draft.targets) {
    const sid = Number(row.scene_id);
    if (!sid || sid === fromSceneId || seen.has(sid)) continue;
    seen.add(sid);
    cleanedTargets.push({ scene_id: sid, label: String(row.label || "").trim().slice(0, 120) });
  }
  if (!fromSceneId || cleanedTargets.length < 2) {
    notifyUser("Escolha uma cena de origem e pelo menos duas cenas de destino diferentes.");
    return;
  }
  const fromScene = scenes.find((s) => s.id === fromSceneId);
  const targetScenes = cleanedTargets
    .map((t) => scenes.find((s) => s.id === t.scene_id))
    .filter(Boolean);
  const avgTargetX = targetScenes.length
    ? targetScenes.reduce((sum, s) => sum + Number(s.flow_x || 0), 0) / targetScenes.length
    : (Number(fromScene?.flow_x) || 60) + 280;
  const avgTargetY = targetScenes.length
    ? targetScenes.reduce((sum, s) => sum + Number(s.flow_y || 0), 0) / targetScenes.length
    : (Number(fromScene?.flow_y) || 60) + 120;
  const baseFlowX = Math.max(20, Math.round(((Number(fromScene?.flow_x) || 60) + avgTargetX) / 2));
  const baseFlowY = Math.max(20, Math.round(((Number(fromScene?.flow_y) || 60) + avgTargetY) / 2));

  const occupied = [
    ...scenes.map((s) => ({ x: Number(s.flow_x) || 0, y: Number(s.flow_y) || 0, w: 248, h: 146 })),
    ...(state.scene_branches || [])
      .filter((b) => b.campaign_id === state.activeCampaignId && b.id !== draft.id)
      .map((b) => ({ x: Number(b.flow_x) || 0, y: Number(b.flow_y) || 0, w: 256, h: 130 }))
  ];
  const collides = (cx, cy) =>
    occupied.some(
      (box) => cx < box.x + box.w && cx + 256 > box.x && cy < box.y + box.h && cy + 130 > box.y
    );
  let defaultFlowX = baseFlowX;
  let defaultFlowY = baseFlowY;
  if (collides(defaultFlowX, defaultFlowY)) {
    const candidates = [
      [0, 150], [0, -150], [270, 0], [-270, 0],
      [270, 150], [-270, 150], [0, 300], [270, 300],
      [540, 0], [540, 150], [0, 450], [270, 450]
    ];
    for (const [ox, oy] of candidates) {
      const nx = Math.max(20, baseFlowX + ox);
      const ny = Math.max(20, baseFlowY + oy);
      if (!collides(nx, ny)) {
        defaultFlowX = nx;
        defaultFlowY = ny;
        break;
      }
    }
  }

  try {
    if (draft.id) {
      await api(`/api/scene_branches/${draft.id}`, "PUT", {
        from_scene_id: fromSceneId,
        title,
        targets: cleanedTargets
      });
    } else {
      await api("/api/scene_branches", "POST", {
        campaign_id: state.activeCampaignId,
        from_scene_id: fromSceneId,
        title,
        flow_x: defaultFlowX,
        flow_y: defaultFlowY,
        targets: cleanedTargets
      });
    }
    state.boardBranchDraft = null;
    await loadAllData();
  } catch (error) {
    notifyUser(error.message || "Não foi possível salvar o ponto de bifurcação.");
  }
}

async function deleteBoardBranch(branchId) {
  if (state.boardBranchDraft?.id === branchId) {
    state.boardBranchDraft = null;
  }
  await api(`/api/scene_branches/${branchId}`, "DELETE");
  await loadAllData();
}

function startBranchNodeDrag(event, branchId) {
  if (boardIsPlayerView() || boardOverviewPanState || boardDragState || event.button !== 0 || event.target.closest("button")) return;
  const node = event.currentTarget;
  const stage = node.parentElement;
  const nodeRect = node.getBoundingClientRect();
  boardDragState = {
    kind: "branch",
    id: branchId,
    node,
    stage,
    offsetX: event.clientX - nodeRect.left,
    offsetY: event.clientY - nodeRect.top,
    moved: false
  };
  document.addEventListener("pointermove", moveBoardElement);
  document.addEventListener("pointerup", stopBoardElement, { once: true });
}

function renderCampaignBoard() {
  const main = $("mainWorkspace");
  const playerView = boardIsPlayerView();
  const offset = state.boardOverviewOffsets[state.activeCampaignId] || { x: 0, y: 0 };
  const scenes = state.scenes
    .filter((scene) => scene.campaign_id === state.activeCampaignId)
    .sort((a, b) => (a.position - b.position) || (a.id - b.id));
  const sceneIds = new Set(scenes.map((scene) => scene.id));
  const links = state.scene_links.filter(
    (link) =>
      link.campaign_id === state.activeCampaignId &&
      sceneIds.has(link.from_scene_id) &&
      sceneIds.has(link.to_scene_id)
  );
  const branches = (state.scene_branches || []).filter(
    (branch) =>
      branch.campaign_id === state.activeCampaignId &&
      sceneIds.has(branch.from_scene_id)
  );
  const maxX = Math.max(
    800,
    ...scenes.map((scene) => Number(scene.flow_x) + 280),
    ...branches.map((branch) => Number(branch.flow_x) + 260)
  );
  const maxY = Math.max(
    500,
    ...scenes.map((scene) => Number(scene.flow_y) + 180),
    ...branches.map((branch) => Number(branch.flow_y) + 160)
  );
  const panelTab = state.boardOverviewPanelTab === "links" ? "links" : "branches";
  const branchDraft = !playerView && scenes.length >= 3 ? getOrInitBoardBranchDraft(scenes) : null;
  const renderOverviewMarkup = () => {
    main.innerHTML = `
    <section class="board-workspace">
      <header class="board-toolbar board-overview-toolbar">
        <div>
          <div class="board-eyebrow">VISÃO GERAL DA CAMPANHA</div>
          <h2>Tabuleiro de cenas</h2>
          <p>${playerView ? "Arraste o fundo para navegar e selecione uma cena para abrir seu mapa." : "Arraste o fundo para navegar e organize cenas e bifurcações no fluxo. Selecione uma cena para abrir seu mapa."}</p>
        </div>
        <div class="board-toolbar-actions">
          <button type="button" aria-expanded="${!!state.boardOverviewSoundOpen}" onclick="toggleBoardOverviewSound()">Mesa de som</button>
          ${!playerView ? `<button class="primary" onclick="createScene()">+ Criar cena</button>` : ""}
        </div>
        ${state.boardOverviewSoundOpen ? renderBoardSoundPanel(true) : ""}
      </header>

      <div class="board-overview-layout">
        <div class="board-overview-scroll ${scenes.length ? "has-scenes" : ""}"
          style="background-position:${offset.x}px ${offset.y}px"
          ${scenes.length ? `tabindex="0" role="region" aria-label="Malha de cenas; use as setas para navegar"` : ""}
          onpointerdown="startBoardOverviewPan(event)" onkeydown="moveBoardOverviewWithKeyboard(event)">
          ${scenes.length ? `
            <div class="board-overview-stage" style="width:${maxX}px;height:${maxY}px;transform:translate(${offset.x}px, ${offset.y}px);">
              <svg id="boardOverviewLinksSvg" class="board-overview-links" width="${maxX}" height="${maxY}" aria-hidden="true">
                ${buildBoardOverviewLinksSvgMarkup(scenes, links, branches)}
              </svg>
              ${scenes.map((scene, index) => `
                <article
                  class="board-scene-node"
                  style="left:${Math.max(0, Number(scene.flow_x) || 0)}px;top:${Math.max(0, Number(scene.flow_y) || 0)}px;"
                  data-scene-id="${scene.id}"
                  onclick="openBoardSceneFromNode(event, ${scene.id})"
                  ${!playerView ? `onpointerdown="startSceneNodeDrag(event, ${scene.id})"` : ""}
                  role="button"
                  tabindex="0"
                  onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openSceneBoard(${scene.id});}"
                  title="${playerView ? "Clique para abrir o mapa" : "Arraste para organizar; clique para abrir o mapa"}"
                >
                  <div class="board-scene-node-top">
                    <span class="board-scene-number">CENA ${String(index + 1).padStart(2, "0")}</span>
                    ${!playerView ? `<span class="board-scene-drag" aria-hidden="true">⠿</span>` : ""}
                  </div>
                  <strong>${esc(scene.title)}</strong>
                  <span class="board-scene-node-meta">
                    ${scene.has_map ? "Mapa configurado" : "Sem mapa"}
                    · ${state.board_tokens.filter((token) => token.scene_id === scene.id).length} tokens
                  </span>
                  <button type="button" class="board-node-open" onclick="event.stopPropagation();openSceneBoard(${scene.id})">
                    Abrir mapa →
                  </button>
                </article>
              `).join("")}
              ${branches.map((branch) => {
                const targets = getBoardBranchTargets(branch)
                  .map((target) => ({
                    ...target,
                    scene: scenes.find((s) => s.id === target.scene_id)
                  }))
                  .filter((target) => target.scene);
                return `
                  <article
                    class="board-branch-node"
                    style="left:${Math.max(0, Number(branch.flow_x) || 0)}px;top:${Math.max(0, Number(branch.flow_y) || 0)}px;"
                    data-branch-id="${branch.id}"
                    ${!playerView ? `onpointerdown="startBranchNodeDrag(event, ${branch.id})"` : ""}
                    title="${playerView ? esc(branch.title || "Bifurcação") : "Arraste para posicionar este ponto de bifurcação"}"
                  >
                    <div class="board-branch-node-top">
                      <span class="board-branch-kicker">⑂ BIFURCAÇÃO · ${targets.length} CAMINHOS</span>
                      ${!playerView ? `
                        <div class="board-branch-node-actions">
                          <button type="button" class="icon-btn" title="Editar bifurcação" aria-label="Editar ${esc(branch.title || "bifurcação")}" onclick="event.stopPropagation();startEditBoardBranch(${branch.id})">✎</button>
                          <button type="button" class="icon-btn danger" title="Excluir bifurcação" aria-label="Excluir ${esc(branch.title || "bifurcação")}" onclick="event.stopPropagation();deleteBoardBranch(${branch.id})">×</button>
                        </div>
                      ` : ""}
                    </div>
                    <strong>${esc(branch.title || "Bifurcação")}</strong>
                    <div class="board-branch-targets">
                      ${targets.map((target) => `
                        <button type="button" class="board-branch-target-btn" onclick="event.stopPropagation();openSceneBoard(${target.scene.id})" title="Abrir ${esc(target.scene.title)}">
                          ${target.label ? `<em>${esc(target.label)}</em> · ` : ""}<span>${esc(target.scene.title)}</span>
                        </button>
                      `).join("")}
                    </div>
                  </article>
                `;
              }).join("")}
            </div>
          ` : `
            <div class="board-empty">
              <strong>Esta campanha ainda não tem cenas.</strong>
              ${playerView
                ? `<p>Aguarde o Mestre cadastrar cenas nesta campanha.</p>`
                : `<p>Crie uma cena para começar a montar o fluxo e adicionar mapas.</p>
                   <button class="primary" onclick="createScene()">+ Criar primeira cena</button>`}
            </div>
          `}
        </div>

        <aside class="board-side-panel board-links-panel">
          <div class="board-overview-panel-tabs" role="tablist" aria-label="Fluxo da campanha">
            <button type="button" role="tab" aria-selected="${panelTab === "branches"}" class="${panelTab === "branches" ? "active" : ""}" onclick="setBoardOverviewPanelTab('branches')">
              Bifurcações (${branches.length})
            </button>
            <button type="button" role="tab" aria-selected="${panelTab === "links"}" class="${panelTab === "links" ? "active" : ""}" onclick="setBoardOverviewPanelTab('links')">
              Transições (${links.length})
            </button>
          </div>

          ${panelTab === "branches" ? `
            <div class="board-panel-section">
              <h3>${branchDraft?.id ? "Editar bifurcação" : "Ponto de bifurcação"}</h3>
              ${!playerView ? (scenes.length >= 3 && branchDraft ? `
                <label for="boardBranchTitle">Nome da bifurcação</label>
                <input id="boardBranchTitle" maxlength="120" value="${esc(branchDraft.title)}" placeholder="Ex.: Decisão no pátio" oninput="updateBoardBranchDraftField('title', this.value)" />
                <label for="boardBranchFrom">Cena de origem</label>
                <select id="boardBranchFrom" onchange="updateBoardBranchDraftField('fromSceneId', this.value)">
                  ${scenes.map((scene) => `
                    <option value="${scene.id}" ${Number(branchDraft.fromSceneId) === scene.id ? "selected" : ""}>${esc(scene.title)}</option>
                  `).join("")}
                </select>
                <div class="board-branch-dest-header">
                  <span>Cenas de destino (mín. 2)</span>
                  ${branchDraft.targets.length < 12 ? `<button type="button" class="icon-btn" onclick="addBoardBranchDraftRow()">+ Caminho</button>` : ""}
                </div>
                <div class="board-branch-dest-rows">
                  ${branchDraft.targets.map((row, idx) => `
                    <div class="board-branch-dest-row">
                      <select aria-label="Cena de destino ${idx + 1}" onchange="updateBoardBranchDraftTarget(${idx}, 'scene_id', this.value)">
                        <option value="">Escolha a cena ${idx + 1}</option>
                        ${scenes
                          .filter((s) => s.id !== Number(branchDraft.fromSceneId))
                          .map((s) => `<option value="${s.id}" ${Number(row.scene_id) === s.id ? "selected" : ""}>${esc(s.title)}</option>`)
                          .join("")}
                      </select>
                      <div class="board-branch-dest-meta">
                        <input maxlength="120" value="${esc(row.label)}" placeholder="Condição (opcional)" aria-label="Condição do caminho ${idx + 1}" oninput="updateBoardBranchDraftTarget(${idx}, 'label', this.value)" />
                        ${branchDraft.targets.length > 2 ? `<button type="button" class="icon-btn danger" title="Remover caminho" onclick="removeBoardBranchDraftRow(${idx})">×</button>` : ""}
                      </div>
                    </div>
                  `).join("")}
                </div>
                <div class="board-branch-form-actions">
                  <button type="button" class="primary board-wide-button" onclick="saveBoardBranch()">
                    ${branchDraft.id ? "Salvar bifurcação" : "+ Criar bifurcação"}
                  </button>
                  ${branchDraft.id ? `<button type="button" class="board-wide-button" onclick="cancelEditBoardBranch()">Cancelar</button>` : ""}
                </div>
              ` : `<p class="board-muted">Adicione pelo menos três cenas para criar pontos de bifurcação (uma origem levando a duas ou mais cenas).</p>`) : ""}

              <div class="board-link-list">
                ${branches.length ? branches.map((branch) => {
                  const from = scenes.find((scene) => scene.id === branch.from_scene_id);
                  const targets = getBoardBranchTargets(branch)
                    .map((t) => ({ ...t, scene: scenes.find((s) => s.id === t.scene_id) }))
                    .filter((t) => t.scene);
                  return `
                    <div class="board-link-row board-branch-row">
                      <div>
                        <strong>⑂ ${esc(branch.title || "Bifurcação")}</strong>
                        <span>${esc(from?.title || "Cena")} → ${targets.map((t) => esc(t.label ? `${t.scene.title} (${t.label})` : t.scene.title)).join(" · ")}</span>
                      </div>
                      ${!playerView ? `
                        <div class="board-link-row-actions">
                          <button type="button" class="icon-btn" title="Editar bifurcação" onclick="startEditBoardBranch(${branch.id})">✎</button>
                          <button type="button" class="icon-btn danger" title="Remover bifurcação" onclick="deleteBoardBranch(${branch.id})">×</button>
                        </div>
                      ` : ""}
                    </div>
                  `;
                }).join("") : `<p class="board-muted">Nenhuma bifurcação cadastrada.</p>`}
              </div>
            </div>
          ` : `
            <div class="board-panel-section">
              <h3>Transições diretas</h3>
              ${!playerView ? (scenes.length > 1 ? `
                <label for="boardLinkFrom">Cena de origem</label>
                <select id="boardLinkFrom">
                  ${scenes.map((scene) => `<option value="${scene.id}">${esc(scene.title)}</option>`).join("")}
                </select>
                <label for="boardLinkTo">Cena de destino</label>
                <select id="boardLinkTo">
                  ${scenes.map((scene) => `<option value="${scene.id}">${esc(scene.title)}</option>`).join("")}
                </select>
                <label for="boardLinkLabel">Rótulo (opcional)</label>
                <input id="boardLinkLabel" maxlength="120" placeholder="Ex.: Se encontrarem a pista" />
                <button class="primary board-wide-button" onclick="createBoardTransition()">+ Conectar cenas</button>
              ` : `<p class="board-muted">Adicione pelo menos duas cenas para criar transições.</p>`) : ""}

              <div class="board-link-list">
                ${links.length ? links.map((link) => {
                  const from = scenes.find((scene) => scene.id === link.from_scene_id);
                  const to = scenes.find((scene) => scene.id === link.to_scene_id);
                  return `
                    <div class="board-link-row">
                      <div>
                        <strong>${esc(from.title)} → ${esc(to.title)}</strong>
                        ${link.label ? `<span>${esc(link.label)}</span>` : ""}
                      </div>
                      ${!playerView ? `<button class="icon-btn danger" title="Remover transição" onclick="deleteEntity('scene_links', ${link.id})">×</button>` : ""}
                    </div>
                  `;
                }).join("") : `<p class="board-muted">Nenhuma transição cadastrada.</p>`}
              </div>
            </div>
          `}
        </aside>
      </div>
    </section>
  `;
  };
  if (typeof preserveScrollAround === "function") preserveScrollAround(renderOverviewMarkup);
  else renderOverviewMarkup();
}

function startBoardOverviewPan(event) {
  if (boardOverviewPanState || boardDragState || event.button !== 0 ||
      !event.currentTarget.querySelector(".board-overview-stage") ||
      event.target.closest(".board-scene-node, .board-branch-node, button, input, select, label")) return;
  const scroll = event.currentTarget;
  const offset = state.boardOverviewOffsets[state.activeCampaignId] || { x: 0, y: 0 };
  boardOverviewPanState = {
    scroll,
    stage: scroll.querySelector(".board-overview-stage"),
    campaignId: state.activeCampaignId,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    x: offset.x,
    y: offset.y
  };
  scroll.setPointerCapture?.(event.pointerId);
  scroll.classList.add("panning");
  scroll.addEventListener("lostpointercapture", stopBoardOverviewPan);
  document.addEventListener("pointermove", moveBoardOverviewPan);
  document.addEventListener("pointerup", stopBoardOverviewPan);
  document.addEventListener("pointercancel", stopBoardOverviewPan);
  event.preventDefault();
}

function moveBoardOverviewPan(event) {
  const pan = boardOverviewPanState;
  if (!pan || event.pointerId !== pan.pointerId) return;
  const x = pan.x + event.clientX - pan.startX;
  const y = pan.y + event.clientY - pan.startY;
  setBoardOverviewOffset(pan.scroll, pan.stage, pan.campaignId, x, y);
}

function setBoardOverviewOffset(scroll, stage, campaignId, x, y) {
  state.boardOverviewOffsets[campaignId] = { x, y };
  stage.style.transform = `translate(${x}px, ${y}px)`;
  scroll.style.backgroundPosition = `${x}px ${y}px`;
}

function moveBoardOverviewWithKeyboard(event) {
  if (event.target !== event.currentTarget) return;
  const directions = {
    ArrowLeft: [50, 0], ArrowRight: [-50, 0],
    ArrowUp: [0, 50], ArrowDown: [0, -50]
  };
  const direction = directions[event.key];
  const stage = event.currentTarget.querySelector(".board-overview-stage");
  if (!direction || !stage) return;
  event.preventDefault();
  const offset = state.boardOverviewOffsets[state.activeCampaignId] || { x: 0, y: 0 };
  setBoardOverviewOffset(event.currentTarget, stage, state.activeCampaignId,
    offset.x + direction[0], offset.y + direction[1]);
}

function stopBoardOverviewPan(event) {
  if (!boardOverviewPanState || event.pointerId !== boardOverviewPanState.pointerId) return;
  document.removeEventListener("pointermove", moveBoardOverviewPan);
  document.removeEventListener("pointerup", stopBoardOverviewPan);
  document.removeEventListener("pointercancel", stopBoardOverviewPan);
  boardOverviewPanState.scroll.removeEventListener("lostpointercapture", stopBoardOverviewPan);
  boardOverviewPanState.scroll.classList.remove("panning");
  boardOverviewPanState = null;
}

function openBoardSceneFromNode(event, sceneId) {
  if (Date.now() - boardLastDragAt < 300) return;
  if (event.target.closest("button")) return;
  openSceneBoard(sceneId);
}

function startSceneNodeDrag(event, sceneId) {
  if (boardIsPlayerView() || boardOverviewPanState || boardDragState || event.button !== 0 || event.target.closest("button")) return;
  const node = event.currentTarget;
  const stage = node.parentElement;
  const nodeRect = node.getBoundingClientRect();
  boardDragState = {
    kind: "scene",
    id: sceneId,
    node,
    stage,
    offsetX: event.clientX - nodeRect.left,
    offsetY: event.clientY - nodeRect.top,
    moved: false
  };
  document.addEventListener("pointermove", moveBoardElement);
  document.addEventListener("pointerup", stopBoardElement, { once: true });
}

async function createBoardTransition() {
  const fromSceneId = Number($("boardLinkFrom").value);
  const toSceneId = Number($("boardLinkTo").value);
  if (!fromSceneId || !toSceneId || fromSceneId === toSceneId) {
    notifyUser("Escolha duas cenas diferentes para criar uma transição.");
    return;
  }
  await api("/api/scene_links", "POST", {
    campaign_id: state.activeCampaignId,
    from_scene_id: fromSceneId,
    to_scene_id: toSceneId,
    label: $("boardLinkLabel").value.trim()
  });
  await loadAllData();
}

function renderSceneBoard(scene) {
  const main = $("mainWorkspace");
  const previousScroll = main.querySelector(".board-map-scroll");
  const scrollLeft = previousScroll?.scrollLeft || 0;
  const scrollTop = previousScroll?.scrollTop || 0;
  const previousSceneId = previousScroll?.dataset.sceneId || null;
  const previousStage = main.querySelector("#boardMapStage");
  const previousStageWidth = previousStage?.offsetWidth || 0;
  const previousStageHeight = previousStage?.offsetHeight || 0;
  const playerView = boardIsPlayerView();
  const hideGmMeta = boardIsPlayerOrGameView();
  const hidePlayerHud = syncBoardPlayerHudBodyClass();
  const tokens = state.board_tokens.filter((token) =>
    token.scene_id === scene.id && (!hideGmMeta || Number(token.is_hidden) !== 1)
  );
  const props = (state.board_props || []).filter((prop) =>
    prop.scene_id === scene.id && (!hideGmMeta || Number(prop.is_hidden) !== 1)
  );
  const markers = state.board_markers.filter((marker) =>
    marker.scene_id === scene.id &&
    (!hideGmMeta || (Number(marker.is_hidden) !== 1 && marker.target_type !== "poi"))
  );
  const assets = state.boardSceneAssets[scene.id] || {};
  const image = assets.map_image_data || "";
  const sceneMarkers = state.board_markers.filter((marker) => Number(marker.scene_id) === Number(scene.id));
  const hasMarker = (type, id) =>
    sceneMarkers.some((marker) => marker.target_type === type && Number(marker.target_id) === Number(id));
  const markerCandidates = typeof filterSceneMarkerCandidates === "function"
    ? filterSceneMarkerCandidates(scene.id, state.pois, state.items, state.board_markers)
    : {
        pois: state.pois.filter((poi) => Number(poi.scene_id) === Number(scene.id) && !hasMarker("poi", poi.id)),
        items: state.items.filter((item) => Number(item.scene_id) === Number(scene.id) && !hasMarker("item", item.id))
      };
  const candidatePois = markerCandidates.pois;
  const candidateItems = markerCandidates.items;
  const candidateScenes = state.scenes.filter(
    (candidate) => candidate.campaign_id === state.activeCampaignId &&
      Number(candidate.id) !== Number(scene.id) && !hasMarker("scene", candidate.id)
  );
  const sceneMedia = state.scene_media.filter((media) => media.scene_id === scene.id);
  const nextScenes = getNextBoardScenes(scene.id);
  const previousScenes = getPreviousBoardScenes(scene.id);

  const diorama = Boolean(state.boardDioramaMode);
  const dioramaYaw = typeof normalizeBoardYaw === "function" ? normalizeBoardYaw(state.boardDioramaYaw) : (((Math.round(Number(state.boardDioramaYaw) || 0) % 360) + 360) % 360);
  const dioramaTilt = typeof clampBoardTilt === "function" ? clampBoardTilt(state.boardDioramaTilt) : Math.max(24, Math.min(72, Math.round(Number(state.boardDioramaTilt) || 54)));
  const standeePitch = typeof computeDioramaStandeePitch === "function" ? computeDioramaStandeePitch(dioramaTilt) : -dioramaTilt;
  const activeTab = playerView && state.boardToolbarTab !== "sound"
    ? null
    : state.boardToolbarTab;
  const gridSizePx = Math.max(8, Math.min(256, Math.round(Number(scene.grid_size) || 48)));
  const gridEnabled = Number(scene.grid_enabled) === 1;
  const gridMeters = getBoardGridMeters(scene);

  const stageDiceWasRendered = Boolean(state.boardActiveDiceRoll && boardRenderedDiceRollId === state.boardActiveDiceRoll.rollId);
  main.innerHTML = `
    <section class="board-workspace board-scene-workspace ${diorama ? "is-diorama" : ""} ${hidePlayerHud ? "is-hud-hidden" : ""}">
      <header class="board-toolbar board-map-toolbar ${state.boardToolbarCollapsed ? "is-collapsed" : ""}">
        ${state.boardToolbarCollapsed ? `
          <div class="board-toolbar-compact-title">${esc(scene.title)}</div>
          <button type="button" class="board-toolbar-expand" onclick="toggleBoardToolbar()" aria-label="Mostrar controles do mapa" title="Mostrar controles do mapa">☰</button>
        ` : `
          <div class="board-map-heading">
            <button class="board-back-button" onclick="showBoardOverview()">← Visão geral</button>
            <h2 title="${esc(scene.title)}">${esc(scene.title)}</h2>
          </div>
          <div class="board-map-toolbar-content">
            <div class="board-map-toolbar-top">
              <div class="board-toolbar-tabs" role="group" aria-label="Controles do mapa">
                ${!playerView ? `
                  <button type="button" data-board-toolbar-tab="map" aria-pressed="${activeTab === "map"}" onclick="setBoardToolbarTab('map')" title="Cenas e navegação" aria-label="Cenas e navegação">${getBoardSvgIcon("route")}<span>Cenas</span></button>
                  <button type="button" data-board-toolbar-tab="tools" aria-pressed="${activeTab === "tools"}" onclick="setBoardToolbarTab('tools')" title="Marcadores desta cena" aria-label="Marcadores">${getBoardSvgIcon("pin")}<span>Marcadores</span></button>
                  <button type="button" data-board-toolbar-tab="video" aria-pressed="${activeTab === "video"}" onclick="setBoardToolbarTab('video')" title="Vídeos da cena" aria-label="Vídeos">${getBoardSvgIcon("video")}<span>Vídeos</span></button>
                  <button type="button" data-board-toolbar-tab="image" aria-pressed="${activeTab === "image"}" onclick="setBoardToolbarTab('image')" title="Imagens de impacto para o Modo jogo" aria-label="Imagens de impacto">${getBoardSvgIcon("image")}<span>Imagens</span></button>
                  <button type="button" data-board-toolbar-tab="draw" aria-pressed="${activeTab === "draw"}" onclick="setBoardToolbarTab('draw')" title="Desenhar e adicionar formas no mapa" aria-label="Desenhar">${getBoardSvgIcon("pencil")}<span>Desenhar</span></button>
                  <button type="button" data-board-toolbar-tab="fog" aria-pressed="${activeTab === "fog"}" onclick="setBoardToolbarTab('fog')" title="Névoa de guerra e luz" aria-label="Névoa">${getBoardSvgIcon("fog")}<span>Névoa</span></button>
                ` : ""}
                <button type="button" data-board-toolbar-tab="sound" aria-pressed="${activeTab === "sound"}" onclick="setBoardToolbarTab('sound')" title="Mesa de som" aria-label="Mesa de som">${getBoardSvgIcon("sound")}<span>Som</span></button>
                ${!playerView ? `
                  <button type="button" data-board-toolbar-tab="grid" aria-pressed="${activeTab === "grid"}" onclick="setBoardToolbarTab('grid')" title="Configurações da grade" aria-label="Grade">${getBoardSvgIcon("grid")}<span>Grade</span></button>
                ` : ""}
              </div>
              ${!playerView ? `
                <div class="board-game-btn-group">
                  <button class="icon-btn board-game-toggle" onclick="toggleBoardGameMode()" title="Abrir transmissão isolada do Modo jogo">${getBoardSvgIcon("monitor")}<span>Modo jogo</span></button>
                  <button type="button" class="icon-btn board-game-copy-btn" onclick="copyBoardGameModeLink()" title="Copiar link da transmissão do Modo jogo" aria-label="Copiar link do Modo jogo">⧉</button>
                </div>
              ` : ""}
              <button type="button" class="board-panel-collapse board-toolbar-collapse" onclick="toggleBoardToolbar()" aria-label="Recolher controles do mapa" title="Recolher controles"><span class="board-icon-chevron" aria-hidden="true"></span></button>
            </div>
            ${!playerView ? `
            <div class="board-toolbar-actions" data-board-toolbar-panel="map" ${activeTab !== "map" ? "hidden" : ""}>
            ${previousScenes.length === 1 ? `
              <button type="button" class="icon-btn" onclick="returnBoardScene(${previousScenes[0].scene.id})" title="${esc(previousScenes[0].label || previousScenes[0].scene.title)}">← Voltar: ${esc(previousScenes[0].scene.title)}</button>
            ` : previousScenes.length > 1 ? `
              <details class="board-next-scenes">
                <summary>Voltar cena</summary>
                <div class="board-next-scenes-list">
                  ${previousScenes.map(({ scene: previous, label }) => `
                    <button type="button" onclick="returnBoardScene(${previous.id})">${esc(label ? `${label} · ${previous.title}` : previous.title)}</button>
                  `).join("")}
                </div>
              </details>
            ` : `<button type="button" class="icon-btn" disabled title="Não há cena anterior.">Voltar cena</button>`}
            ${nextScenes.length === 1 ? `
              <button type="button" class="icon-btn" onclick="advanceBoardScene(${nextScenes[0].scene.id})" title="${esc(nextScenes[0].label || nextScenes[0].scene.title)}">Avançar → ${esc(nextScenes[0].scene.title)}</button>
            ` : nextScenes.length > 1 ? `
              <details class="board-next-scenes">
                <summary>Avançar cena</summary>
                <div class="board-next-scenes-list">
                  ${nextScenes.map(({ scene: next, label }) => `
                    <button type="button" onclick="advanceBoardScene(${next.id})">${esc(label ? `${label} · ${next.title}` : next.title)}</button>
                  `).join("")}
                </div>
              </details>
            ` : `<button type="button" class="icon-btn" disabled title="Não há próxima cena.">Avançar cena</button>`}
            <span id="boardPresentationStatus" class="board-presentation-status" role="status">${esc(state.boardPresentationStatus)}</span>
            </div>
            <section class="board-floating-card board-toolbar-popover" data-board-toolbar-panel="tools" ${activeTab !== "tools" ? "hidden" : ""}>
              <section class="board-tool-section">
                <h3>Adicionar marcador</h3>
                <label for="boardMarkerSelect">Conteúdo de ${esc(scene.title)}</label>
                <select id="boardMarkerSelect">
                  <option value="">Escolha um ponto ou pista desta cena</option>
                  ${candidatePois.length ? `
                    <optgroup label="Pontos desta cena">
                      ${candidatePois.map((poi) => `
                        <option value="poi:${poi.id}">Ponto · ${esc(poi.title)}</option>
                      `).join("")}
                    </optgroup>
                  ` : ""}
                  ${candidateItems.length ? `
                    <optgroup label="Pistas desta cena">
                      ${candidateItems.map((item) => `
                        <option value="item:${item.id}">Pista · ${esc(item.name)}</option>
                      `).join("")}
                    </optgroup>
                  ` : ""}
                  ${candidateScenes.length ? `
                    <optgroup label="Transição de cena">
                      ${candidateScenes.map((candidate) => `
                        <option value="scene:${candidate.id}">Cena · ${esc(candidate.title)}</option>
                      `).join("")}
                    </optgroup>
                  ` : ""}
                </select>
                <button class="board-wide-button" onclick="addBoardMarker(${scene.id})">+ Colocar marcador</button>
              </section>
            </section>
            ${renderBoardMediaPanel(scene.id, "video", sceneMedia)}
            ${renderBoardImpactImagesPanel(scene.id, sceneMedia)}
            ${typeof renderBoardDrawPanel === "function" ? renderBoardDrawPanel(scene) : ""}
            ${typeof renderBoardFogPanel === "function" ? renderBoardFogPanel(scene) : ""}
            ` : ""}
            ${renderBoardSoundPanel()}
            ${!playerView ? `
            <div class="board-toolbar-actions" data-board-toolbar-panel="grid" ${activeTab !== "grid" ? "hidden" : ""}>
            <label class="board-grid-toggle">
              <input id="boardGridEnabledInput" type="checkbox" ${gridEnabled ? "checked" : ""} onchange="updateBoardSettings(${scene.id}, 'grid_enabled', this.checked ? 1 : 0)" />
              Grade
            </label>
            <label class="board-grid-size">
              <span>Quadro</span>
              <input id="boardGridSizeInput" type="number" min="8" max="256" step="4" value="${gridSizePx}" onchange="updateBoardSettings(${scene.id}, 'grid_size', this.value)" />
              <span>px</span>
            </label>
            <label class="board-grid-size board-grid-size-scale" title="Metros representados por cada quadrado da grade (padrão: 1 m)">
              <span>Escala</span>
              <input id="boardGridMetersInput" type="number" min="0.25" max="100" step="0.25" value="${gridMeters}" onchange="updateBoardSettings(${scene.id}, 'grid_meters', this.value)" />
              <span>m/q</span>
            </label>
            <button type="button" class="icon-btn board-grid-fit-token" onclick="setBoardGridToTokenSize(${scene.id})" title="Ajustar uma célula da grade ao diâmetro do token">Grade = token</button>
            <label class="board-grid-toggle">
              <input id="boardSnapGridInput" type="checkbox" ${scene.snap_to_grid ? "checked" : ""} onchange="updateBoardSettings(${scene.id}, 'snap_to_grid', this.checked ? 1 : 0)" />
              Encaixar
            </label>
            </div>
            ` : ""}
          </div>
        `}
      </header>

      <div class="board-map-layout">
        <div class="board-map-main">
          <div class="board-map-scroll ${state.boardRulerActive ? "ruler-active" : ""}" onwheel="handleBoardMapWheel(event)" onpointerdown="startBoardMapPan(event)" onclick="clearBoardSelectionOnBackdrop(event)">
            <div id="boardMapCanvas" class="board-map-canvas ${diorama ? "is-diorama" : ""}">
              <div
                id="boardMapGround"
                class="board-map-ground ${diorama ? "is-diorama" : ""} ${gridEnabled ? "has-grid" : ""}"
                style="--board-grid-size:${gridSizePx}px;--board-diorama-tilt:${dioramaTilt}deg;--board-diorama-yaw:${dioramaYaw}deg;"
              >
                ${image ? `
                  <img id="boardMapImage" class="board-map-image" src="${esc(boardImgUrl(image))}" alt="Mapa de ${esc(scene.title)}" onload="fitBoardMapImage()" />
                ` : assets.error ? "" : assets.loading || scene.has_map ? `
                  <div class="board-map-placeholder">
                    <span class="board-map-loading"></span>
                    <strong>Carregando mapa e imagens...</strong>
                  </div>
                ` : `
                  <div class="board-map-placeholder">
                    <span>◇</span>
                    <strong>Mapa ainda não definido</strong>
                    <small>Escolha um mapa ou defina uma imagem como fundo na biblioteca (até ${BOARD_MAX_IMAGE_MB} MB).</small>
                  </div>
                `}
                <div id="boardStageGrid" class="board-stage-grid" ${gridEnabled ? "" : "hidden"} aria-hidden="true"></div>
              </div>
              <div
                id="boardMapStage"
                class="board-map-stage ${diorama ? "is-diorama" : ""} ${gridEnabled ? "has-grid" : ""}"
                style="--board-grid-size:${gridSizePx}px;--board-token-size:${boardTokenBaseSize}px;--board-marker-size:32px;--board-diorama-tilt:${dioramaTilt}deg;--board-diorama-yaw:${dioramaYaw}deg;--board-standee-pitch:${standeePitch}deg;--board-standee-yaw:${-dioramaYaw}deg;"
              >
                ${!image && assets.error ? `
                  <div class="board-map-placeholder board-map-error">
                    <strong>Falha ao carregar o mapa</strong>
                    <small>${esc(assets.error)}</small>
                    <button class="icon-btn" onclick="retryBoardSceneAssets(${scene.id})">Tentar novamente</button>
                  </div>
                ` : ""}
                ${tokens.map((token) => renderBoardToken(token, tokens)).join("")}
                ${props.map((prop) => renderBoardProp(prop, tokens)).join("")}
                ${markers.map((marker) => renderBoardMarker(marker)).join("")}
                ${typeof renderBoardFogMistLayer === "function" ? renderBoardFogMistLayer(scene) : ""}
              </div>
              <div
                id="boardMapOverlay"
                class="board-map-overlay ${diorama ? "is-diorama" : ""}"
                style="--board-diorama-tilt:${dioramaTilt}deg;--board-diorama-yaw:${dioramaYaw}deg;"
              >
                ${typeof renderBoardDrawingsLayer === "function" ? renderBoardDrawingsLayer(scene) : ""}
                ${typeof renderBoardFogLayer === "function" ? renderBoardFogLayer(scene) : ""}
                ${typeof renderBoardPingsLayer === "function" ? renderBoardPingsLayer() : ""}
                ${renderBoardRulerOverlay(scene)}
              </div>
            </div>
          </div>
          ${renderBoardStageDiceLayer()}
          <div id="boardMarkerCardHost">${renderActiveBoardMarkerCard()}</div>
          <div class="board-map-controls">
            <div class="board-zoom-controls" role="group" aria-label="Controles de visualização do mapa">
              <button type="button" onclick="zoomBoardMap(-0.1)" aria-label="Diminuir zoom" title="Diminuir zoom (−10%)">−</button>
              <span id="boardZoomLabel">100%</span>
              <button type="button" onclick="zoomBoardMap(0.1)" aria-label="Aumentar zoom" title="Aumentar zoom (+10%)">+</button>
              <button type="button" onclick="resetBoardMapZoom()" title="Ajustar mapa à tela">Ajustar</button>
              <button type="button" class="${state.boardRulerActive ? "active" : ""}" aria-pressed="${Boolean(state.boardRulerActive)}" onclick="toggleBoardRuler()" title="Medir distâncias no mapa">Régua</button>
              <button type="button" class="${state.boardPingActive ? "active" : ""}" aria-pressed="${Boolean(state.boardPingActive)}" onclick="toggleBoardPingTool()" title="Ponteiro / Ping temporário no mapa">Ping</button>
              <button type="button" class="${diorama ? "active-diorama" : ""}" aria-pressed="${diorama}" onclick="toggleBoardDiorama()" title="Alternar visão Maquete 2.5D">Maquete</button>
              ${hideGmMeta ? `
                <button type="button" class="board-hud-hide-btn" onclick="toggleBoardPlayerHud()" title="Ocultar interface do jogador (atalho H)" aria-label="Ocultar interface">Ocultar interface</button>
              ` : ""}
            </div>
            ${diorama ? `
              <div class="board-zoom-controls board-diorama-controls" role="group" aria-label="Giro e inclinação da maquete">
                <span class="board-diorama-mini-label" aria-hidden="true">Girar</span>
                <button type="button" onclick="rotateBoardDiorama(-45)" title="Girar maquete para a esquerda (tecla Q)">⟲</button>
                <span id="boardDioramaYawLabel" title="Rotação atual da maquete">${dioramaYaw}°</span>
                <button type="button" onclick="rotateBoardDiorama(45)" title="Girar maquete para a direita (tecla E)">⟳</button>
                <input id="boardDioramaYawSlider" type="range" min="0" max="360" step="1" value="${dioramaYaw}" aria-label="Rotação da maquete" title="Girar maquete (${dioramaYaw}°)" onpointerdown="setBoardDioramaInteracting(true)" onpointerup="setBoardDioramaInteracting(false)" onchange="setBoardDioramaInteracting(false)" oninput="setBoardDioramaYaw(this.value)" />
                <span class="board-diorama-sep" aria-hidden="true"></span>
                <span class="board-diorama-mini-label" aria-hidden="true">Inclinar</span>
                <span id="boardDioramaTiltLabel" title="Inclinação atual da câmera">${dioramaTilt}°</span>
                <input id="boardDioramaTiltSlider" type="range" min="24" max="72" step="1" value="${dioramaTilt}" aria-label="Inclinação da maquete" title="Inclinar câmera (${dioramaTilt}°)" onpointerdown="setBoardDioramaInteracting(true)" onpointerup="setBoardDioramaInteracting(false)" onchange="setBoardDioramaInteracting(false)" oninput="setBoardDioramaTilt(this.value)" />
                <button type="button" onclick="resetBoardDioramaCamera()" title="Voltar para a visão padrão da maquete">Visão padrão</button>
              </div>
            ` : ""}
            ${renderBoardPlayerDrawer(scene)}
            ${state.boardGameMode ? `
              <button type="button" class="board-game-exit" onclick="toggleBoardGameMode()">
                Sair do modo jogo <span aria-hidden="true">×</span>
              </button>
            ` : ""}
          </div>
          ${hidePlayerHud ? `
            <button type="button" class="board-hud-restore-btn" onclick="toggleBoardPlayerHud()" title="Mostrar interface (atalho H)" aria-label="Mostrar interface">
              Mostrar interface
            </button>
          ` : ""}
          <div id="boardDockHost">${!playerView && !state.boardGameMode ? renderBoardAssetDock(scene.id, sceneMedia) : ""}</div>
        </div>

        <div id="boardAssetsModalHost">${!playerView ? renderBoardMediaPanel(scene.id, "image", sceneMedia) : ""}</div>
        <div id="boardContextMenuHost">${renderBoardContextMenu()}</div>
        ${typeof renderTokenLightModal === "function" ? renderTokenLightModal() : ""}
        ${renderBoardCropModal(scene.id)}
      </div>
    </section>
  `;
  fitBoardMapImage();
  refreshBoardRulerOverlay();
  if (typeof renderBoardFogCanvas === "function") renderBoardFogCanvas(scene);
  if (state.boardActiveDiceRoll) {
    startBoardDiceTumbleNumbers(
      typeof document !== "undefined" ? document.getElementById?.("boardStageDiceLayer") : null,
      state.boardActiveDiceRoll,
      stageDiceWasRendered
    );
  }
  const nextScroll = main.querySelector(".board-map-scroll");
  nextScroll.dataset.sceneId = String(scene.id);
  const nextStage = main.querySelector("#boardMapStage");
  if (
    previousScroll &&
    previousSceneId === String(scene.id) &&
    previousStageWidth === nextStage.offsetWidth &&
    previousStageHeight === nextStage.offsetHeight
  ) {
    nextScroll.scrollLeft = scrollLeft;
    nextScroll.scrollTop = scrollTop;
  } else {
    centerBoardMapViewport();
  }
}

function renderBoardSoundPanel(overview = false) {
  const playerView = boardIsPlayerView();
  const sounds = state.campaign_sounds.filter((sound) => sound.campaign_id === state.activeCampaignId);
  return `
    <section class="board-floating-card board-toolbar-popover board-sound-panel ${overview ? "board-overview-sound" : ""}"
      ${overview ? "" : `data-board-toolbar-panel="sound" ${state.boardToolbarTab !== "sound" ? "hidden" : ""}`}>
      <section class="board-tool-section">
        <h3>Mesa de som</h3>
        ${!playerView ? `
          <label for="boardSoundFile">Áudio MP3, WAV, OGG ou M4A</label>
          <input id="boardSoundFile" type="file" accept=".mp3,.wav,.ogg,.m4a,audio/mpeg,audio/wav,audio/ogg,audio/mp4" />
          <button type="button" class="board-wide-button" onclick="addCampaignSound()">+ Salvar áudio</button>
          <p class="board-muted">Toque várias faixas ao mesmo tempo. Os áudios ficam salvos apenas nesta campanha.</p>
        ` : `<p class="board-muted">Reproduza e ajuste o volume das trilhas liberadas pelo Mestre.</p>`}
        ${sounds.map((sound) => {
          const player = boardSoundPlayers.get(sound.id);
          return `
            <div class="board-sound-row">
              <strong title="${esc(sound.title)}">${esc(sound.title)}</strong>
              <div class="board-sound-actions">
                <button type="button" id="boardSoundPlay${sound.id}" onclick="toggleBoardSound(${sound.id})">${player && !player.paused ? "Pausar" : "Reproduzir"}</button>
                <label><input type="checkbox" ${player?.loop ? "checked" : ""} onchange="setBoardSoundLoop(${sound.id}, this.checked)" /> Loop</label>
                ${!playerView ? `<button type="button" class="danger" onclick="deleteCampaignSound(${sound.id})" aria-label="Excluir ${esc(sound.title)}">×</button>` : ""}
              </div>
              <label class="board-sound-volume">Volume <input type="range" min="0" max="1" step="0.05" value="${player ? player.volume : 1}" aria-label="Volume de ${esc(sound.title)}" oninput="setBoardSoundVolume(${sound.id}, this.value)" /></label>
            </div>`;
        }).join("")}
        ${sounds.length ? "" : `<p class="board-muted">Nenhum áudio nesta campanha.</p>`}
        <span id="boardSoundStatus" class="board-presentation-status" role="status"></span>
      </section>
    </section>`;
}

function syncBoardSounds() {
  for (const [id, player] of boardSoundPlayers) {
    if (!state.campaign_sounds.some((sound) =>
      sound.id === id && sound.campaign_id === state.activeCampaignId
    )) {
      player.pause();
      player.removeAttribute("src");
      player.load();
      boardSoundPlayers.delete(id);
    }
  }
}

function getBoardSoundPlayer(id) {
  if (!state.campaign_sounds.some((sound) =>
    sound.id === id && sound.campaign_id === state.activeCampaignId
  )) throw new Error("Áudio não encontrado nesta campanha.");
  if (!boardSoundPlayers.has(id)) {
    const player = new Audio(boardMediaUrl(`/api/campaign_sounds/${id}/audio`));
    const updateButton = () => {
      const button = $(`boardSoundPlay${id}`);
      if (button) button.textContent = player.paused ? "Reproduzir" : "Pausar";
    };
    player.addEventListener("play", updateButton);
    player.addEventListener("pause", updateButton);
    player.addEventListener("ended", updateButton);
    player.addEventListener("error", () => {
      const status = $("boardSoundStatus");
      const message = "Não foi possível carregar o áudio. Verifique o arquivo e o formato.";
      if (status) status.textContent = message;
      console.error(message, player.error);
    });
    boardSoundPlayers.set(id, player);
  }
  return boardSoundPlayers.get(id);
}

function buildBoardSoundSyncPayload() {
  const list = [];
  for (const [id, player] of boardSoundPlayers.entries()) {
    if (!state.campaign_sounds.some((sound) => sound.id === id && sound.campaign_id === state.activeCampaignId)) continue;
    list.push({
      id: Number(id),
      playing: Boolean(player && !player.paused),
      loop: Boolean(player?.loop),
      volume: Number.isFinite(Number(player?.volume)) ? Math.round(Math.max(0, Math.min(1, Number(player.volume))) * 100) / 100 : 1
    });
  }
  return list;
}

function publishBoardSoundSync(immediate = false) {
  if (state.boardGameMode || boardIsPlayerView() || !state.activeCampaignId) return;
  const sounds = buildBoardSoundSyncPayload();
  sendBoardSilentSync("sound-sync", { sounds });
  publishBoardLiveStateRemote({ sounds }, immediate);
}

async function toggleBoardSound(id) {
  try {
    const player = getBoardSoundPlayer(id);
    if (player.paused) await player.play();
    else player.pause();
    publishBoardSoundSync(true);
  } catch (error) {
    notifyUser(`Não foi possível reproduzir o áudio: ${error.message}`);
  }
}

function setBoardSoundLoop(id, enabled) {
  getBoardSoundPlayer(id).loop = enabled;
  publishBoardSoundSync(true);
}

function setBoardSoundVolume(id, value) {
  getBoardSoundPlayer(id).volume = Math.max(0, Math.min(1, Number(value)));
  publishBoardSoundSync(false);
}

function toggleBoardOverviewSound() {
  state.boardOverviewSoundOpen = !state.boardOverviewSoundOpen;
  renderCampaignBoard();
}

async function addCampaignSound() {
  const file = $("boardSoundFile").files[0];
  if (!file) {
    notifyUser("Selecione um áudio MP3, WAV, OGG ou M4A.");
    return;
  }
  const title = file.name.trim();
  const extension = title.split(".").pop().toLowerCase();
  const mime = { mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4" }[extension];
  if (!mime || !title || Array.from(title).length > 200) {
    notifyUser("Selecione um áudio MP3, WAV, OGG ou M4A com nome de até 200 caracteres.");
    return;
  }
  if (!file.size || file.size > 4 * 1024 * 1024 * 1024) {
    notifyUser("O áudio deve ter até 4 GB e não pode estar vazio.");
    return;
  }
  try {
    const params = new URLSearchParams({ campaign_id: String(state.activeCampaignId), title });
    await api(`/api/campaign_sounds/audio?${params}`, "POST", file, mime);
    await loadAllData();
  } catch (error) {
    notifyUser(`Não foi possível adicionar o áudio: ${error.message}`);
  }
}

async function deleteCampaignSound(id) {
  if (!(await confirmAction("Excluir este áudio da campanha?"))) return;
  try {
    await api(`/api/campaign_sounds/${id}`, "DELETE");
    const player = boardSoundPlayers.get(id);
    if (player) {
      player.pause();
      player.removeAttribute("src");
      player.load();
      boardSoundPlayers.delete(id);
    }
    publishBoardSoundSync(true);
    await loadAllData();
  } catch (error) {
    notifyUser(`Não foi possível excluir o áudio: ${error.message}`);
  }
}

function getBoardLayersList() {
  if (typeof BOARD_LAYER_ORDER !== "undefined" && typeof BOARD_LAYER_META !== "undefined") {
    return BOARD_LAYER_ORDER.map((key) => BOARD_LAYER_META[key]);
  }
  return [
    { key: "map", label: "Mapa", shortLabel: "Mapa", icon: "map", z2d: 100, z3d: 100 },
    { key: "terrain", label: "Terreno", shortLabel: "Terreno", icon: "floor", z2d: 200, z3d: 300 },
    { key: "prop", label: "Objetos", shortLabel: "Objetos", icon: "prop", z2d: 300, z3d: 500 },
    { key: "character", label: "Personagens", shortLabel: "Person.", icon: "character", z2d: 400, z3d: 700 },
    { key: "overlay", label: "Sobreposto", shortLabel: "Sobrep.", icon: "overlay", z2d: 500, z3d: 900 }
  ];
}

function getBoardLayerInfo(layerKey) {
  const safe = typeof normalizeBoardLayerClient === "function"
    ? normalizeBoardLayerClient(layerKey, "prop")
    : (["map", "terrain", "prop", "character", "overlay"].includes(layerKey) ? layerKey : "prop");
  return getBoardLayersList().find((entry) => entry.key === safe) || getBoardLayersList()[2];
}

function getBoardActiveLayer() {
  return getBoardLayerInfo(state.boardImageLayer).key;
}

function getBoardSceneMediaFolders(sceneId, layer = getBoardActiveLayer()) {
  const safeLayer = getBoardLayerInfo(layer).key;
  const folders = (state.media_folders || []).filter(
    (folder) => folder.scene_id === sceneId && getBoardLayerInfo(folder.layer).key === safeLayer
  );
  const mediaItems = (state.scene_media || []).filter(
    (media) => media.scene_id === sceneId && getBoardLayerInfo(media.layer).key === safeLayer
  );
  if (typeof collectMediaFolderNames === "function") {
    return collectMediaFolderNames(folders, mediaItems, safeLayer);
  }
  const names = new Set();
  for (const folder of folders) {
    if (folder.name) names.add(folder.name);
  }
  for (const item of mediaItems) {
    if (item.kind === "image" && item.folder) names.add(item.folder);
  }
  return Array.from(names).sort((a, b) => a.localeCompare(b, "pt-BR"));
}

function guessBoardFolderIconKind(name) {
  const clean = String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (/mapa|cenario|terreno|sala|casa|fazenda|exterior|interior/.test(clean)) return "map";
  if (/chao|piso|tapete|tabua/.test(clean)) return "floor";
  if (/cozinha|mesa|fogao|comida/.test(clean)) return "kitchen";
  if (/quarto|cama|dorm/.test(clean)) return "bed";
  if (/banheiro|banho|pia|vaso|agua/.test(clean)) return "bath";
  if (/arvore|flora|mato|natureza|floresta|planta/.test(clean)) return "tree";
  if (/npc|personag|agente|criatura|monstro|inimigo|aliado/.test(clean)) return "character";
  if (/mobilia|movel|objeto|prop|decor|cadeira|porta/.test(clean)) return "prop";
  if (/pista|nota|doc|livro|item/.test(clean)) return "note";
  return "folder";
}

function getBoardSvgIcon(kind) {
  const icons = {
    search: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
    all: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>`,
    unassigned: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 15-5-5L5 20"/></svg>`,
    folder: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`,
    folderPlus: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 11v4"/><path d="M10 13h4"/></svg>`,
    map: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15"/><path d="M15 6v15"/></svg>`,
    floor: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 9 4.5-9 4.5-9-4.5z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/></svg>`,
    overlay: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 9 5-9 5-9-5z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/></svg>`,
    kitchen: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10h16"/><path d="M6 10v8"/><path d="M18 10v8"/><path d="M9 10v4"/><path d="M15 10v4"/><path d="M5 7h14"/></svg>`,
    bed: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7v11"/><path d="M21 11v7"/><path d="M3 15h18"/><path d="M7 11h11a3 3 0 0 1 3 3"/><circle cx="7" cy="10" r="1.5"/></svg>`,
    bath: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c2.5 3.4 5 6.3 5 9.2A5 5 0 1 1 7 12.2C7 9.3 9.5 6.4 12 3z"/></svg>`,
    tree: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3-5 7h3l-4 6h12l-4-6h3z"/><path d="M12 16v5"/></svg>`,
    character: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6"/><path d="m16 16 4 4"/></svg>`,
    prop: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 4 7.5v9L12 21l8-4.5v-9z"/><path d="M12 12 4 7.5"/><path d="M12 12v9"/><path d="m12 12 8-4.5"/></svg>`,
    note: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6"/><path d="M9 17h4"/></svg>`,
    gridPlus: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M17.5 14v7"/><path d="M14 17.5h7"/></svg>`,
    route: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="5" r="2.5"/><path d="M8.5 19h5.5a3.5 3.5 0 0 0 0-7h-4a3.5 3.5 0 0 1 0-7h5.5"/></svg>`,
    pin: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/></svg>`,
    video: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="13.5" height="12" rx="2"/><path d="m16 10 5.5-3v10L16 14z"/></svg>`,
    image: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 15-4.8-4.8L5 20"/></svg>`,
    sound: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>`,
    grid: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/><path d="M15 3v18"/></svg>`,
    dice: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><circle cx="8.5" cy="8.5" r="1" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1" fill="currentColor"/></svg>`,
    monitor: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/></svg>`,
    upload: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4"/><path d="m7 9 5-5 5 5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>`,
    trash: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/></svg>`,
    tag: `<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h9.2a2 2 0 0 1 1.5.68l4.8 5.52a1.2 1.2 0 0 1 0 1.6l-4.8 5.52a2 2 0 0 1-1.5.68H5a2 2 0 0 1-2-2z"/></svg>`,
    pencil: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>`,
    fog: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2"/><path d="M6 19h12"/><path d="M8 22h8"/></svg>`,
    pointer: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8" stroke-dasharray="3 3"/></svg>`
  };
  return icons[kind] || icons.folder;
}

function getBoardImageFolderContext(sceneId, sceneMedia) {
  const layers = getBoardLayersList();
  const activeLayer = getBoardActiveLayer();
  const layerMeta = getBoardLayerInfo(activeLayer);
  const allImageMedia = (sceneMedia || []).filter((media) => media.kind === "image");
  const layerCounts = typeof getMediaLayerCounts === "function"
    ? getMediaLayerCounts(allImageMedia)
    : (() => {
        const countsMap = { map: 0, terrain: 0, prop: 0, character: 0, overlay: 0 };
        allImageMedia.forEach((m) => {
          const key = getBoardLayerInfo(m.layer).key;
          countsMap[key] = (countsMap[key] || 0) + 1;
        });
        return countsMap;
      })();
  const mediaItems = allImageMedia.filter((media) => getBoardLayerInfo(media.layer).key === activeLayer);
  const folderNames = getBoardSceneMediaFolders(sceneId, activeLayer);
  const folderRecords = (state.media_folders || []).filter(
    (folder) => folder.scene_id === sceneId && getBoardLayerInfo(folder.layer).key === activeLayer
  );
  let activeFolder = state.boardImageFolder || "__all__";
  if (activeFolder === "__none__" || (activeFolder !== "__all__" && !folderNames.includes(activeFolder))) {
    activeFolder = "__all__";
    state.boardImageFolder = "__all__";
  }
  const counts = typeof getMediaFolderCounts === "function"
    ? getMediaFolderCounts(folderNames, mediaItems, activeLayer)
    : (() => {
        const byFolder = {};
        folderNames.forEach((name) => { byFolder[name] = 0; });
        let unassigned = 0;
        mediaItems.forEach((item) => {
          const f = String(item.folder || "").trim();
          if (!f) unassigned += 1;
          else byFolder[f] = (byFolder[f] || 0) + 1;
        });
        return { total: mediaItems.length, unassigned, byFolder };
      })();
  const searchQuery = String(state.boardImageSearch || "").trim();
  const visibleImages = typeof filterSceneImageMedia === "function"
    ? filterSceneImageMedia(mediaItems, activeFolder, searchQuery, activeLayer)
    : mediaItems.filter((media) => {
        const f = media.folder || "";
        if (activeFolder !== "__all__" && f !== activeFolder) return false;
        const q = searchQuery.toLowerCase();
        return !q || String(media.title || "").toLowerCase().includes(q);
      });
  const looseImages = mediaItems.filter((media) => !String(media.folder || "").trim());
  const activeFolderLabel = activeFolder === "__all__" ? layerMeta.label : activeFolder;
  return {
    layers,
    activeLayer,
    layerMeta,
    layerCounts,
    mediaItems,
    looseImages,
    folderNames,
    folderRecords,
    activeFolder,
    activeFolderLabel,
    searchQuery,
    counts,
    visibleImages,
    mediaImages: state.boardSceneAssets?.[sceneId]?.media_images || {}
  };
}

function renderBoardDockThumbsHtml(sceneId, ctx) {
  const isRoot = ctx.activeFolder === "__all__" && !ctx.searchQuery;
  const folderChips = isRoot
    ? ctx.folderNames.map((name) => {
        const count = ctx.counts.byFolder[name] || 0;
        return `
          <button
            type="button"
            class="board-dock-folder-chip"
            onclick="setBoardImageFolder(${JSON.stringify(name).replace(/"/g, "&quot;")})"
            aria-label="Abrir pasta ${esc(name)} na camada ${esc(ctx.layerMeta.label)} (${count})"
          >
            <span class="board-dock-folder-chip-icon">${getBoardSvgIcon("folder")}</span>
            <span class="board-dock-folder-chip-name">${esc(name)}</span>
            <span class="board-dock-folder-chip-count">${count}</span>
          </button>
        `;
      }).join("")
    : (!ctx.searchQuery ? `
        <button
          type="button"
          class="board-dock-folder-chip is-back"
          onclick="setBoardImageFolder('__all__')"
          aria-label="Voltar para ${esc(ctx.layerMeta.label)}"
        >
          <span>←</span>
          <span class="board-dock-folder-chip-name">${esc(ctx.layerMeta.label)}</span>
        </button>
      ` : "");

  const itemsToShow = isRoot ? ctx.looseImages : ctx.visibleImages;
  if (!folderChips && !itemsToShow.length) {
    return `<span class="board-dock-empty">Nenhuma imagem na camada ${esc(ctx.layerMeta.label)}</span>`;
  }
  const thumbsHtml = itemsToShow.map((media) => {
    const thumb = boardImgUrl(ctx.mediaImages[String(media.id)] || "");
    const shortTitle = String(media.title || "Imagem").replace(/\.[^.]+$/, "");
    return `
      <button
        type="button"
        class="board-dock-thumb"
        data-media-id="${media.id}"
        data-board-layer="${esc(ctx.activeLayer)}"
        onpointerdown="startBoardAssetDrag(event, ${sceneId}, ${media.id}, false)"
        onclick="handleBoardAssetThumbClick(event, ${sceneId}, ${media.id})"
        aria-label="Arrastar ou colocar ${esc(shortTitle)} na camada ${esc(ctx.layerMeta.label)}"
      >
        ${thumb ? `<img src="${esc(thumb)}" alt="${esc(shortTitle)}" loading="lazy" draggable="false" />` : `<span>IMG</span>`}
        <span class="board-dock-thumb-tip">${esc(shortTitle)}</span>
      </button>
    `;
  }).join("");
  return `${folderChips}${thumbsHtml}`;
}

function renderBoardAssetsGridHtml(sceneId, ctx) {
  const isRootBrowse = ctx.activeFolder === "__all__" && !ctx.searchQuery;
  const foldersHtml = isRootBrowse
    ? ctx.folderNames.map((name) => {
        const record = ctx.folderRecords.find((entry) => entry.name === name);
        const inside = ctx.mediaItems.filter((m) => (m.folder || "") === name);
        const previews = inside.slice(0, 4).map((m) => boardImgUrl(ctx.mediaImages[String(m.id)] || ""));
        return `
          <article
            class="board-folder-card"
            data-drop-folder="${esc(name)}"
            onclick="setBoardImageFolder(${JSON.stringify(name).replace(/"/g, "&quot;")})"
            role="button"
            tabindex="0"
            onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();setBoardImageFolder(${JSON.stringify(name).replace(/"/g, "&quot;")});}"
          >
            <div class="board-folder-card-preview">
              ${previews.length
                ? `<div class="board-folder-mosaic count-${Math.min(4, previews.length)}">
                    ${previews.map((src) => src ? `<img src="${esc(src)}" alt="" loading="lazy" draggable="false" />` : `<span class="board-folder-mosaic-empty"></span>`).join("")}
                   </div>`
                : `<div class="board-folder-empty-icon">${getBoardSvgIcon("folder")}</div>`}
              ${record ? `
                <div class="board-folder-card-tools" onclick="event.stopPropagation()">
                  <button type="button" onclick="renameBoardMediaFolder(${record.id})" aria-label="Renomear pasta ${esc(name)}" title="Renomear pasta">✎</button>
                  <button type="button" class="danger" onclick="deleteBoardMediaFolder(${record.id})" aria-label="Excluir pasta ${esc(name)}" title="Excluir pasta">×</button>
                </div>
              ` : ""}
            </div>
            <div class="board-folder-card-meta">
              <span class="board-folder-card-icon" aria-hidden="true">${getBoardSvgIcon("folder")}</span>
              <strong title="${esc(name)}">${esc(name)}</strong>
              <span class="board-folder-card-count">${inside.length}</span>
            </div>
          </article>
        `;
      }).join("")
    : "";

  const imagesToRender = isRootBrowse ? ctx.looseImages : ctx.visibleImages;
  if (!foldersHtml && !imagesToRender.length) {
    return `
      <div class="board-assets-empty">
        <strong>${ctx.searchQuery ? "Nenhuma imagem encontrada" : isRootBrowse ? `Camada “${esc(ctx.layerMeta.label)}” vazia` : `Pasta “${esc(ctx.activeFolder)}” vazia`}</strong>
        <p>Adicione imagens PNG, JPEG ou WebP (até ${BOARD_MAX_IMAGE_MB} MB) ou arraste para o tabuleiro na camada ${esc(ctx.layerMeta.label)}.</p>
      </div>
    `;
  }

  const imagesHtml = imagesToRender.map((media) => {
    const thumb = boardImgUrl(ctx.mediaImages[String(media.id)] || "");
    const currentFolder = media.folder || "";
    const currentLayer = getBoardLayerInfo(media.layer).key;
    const displayTitle = String(media.title || "Imagem").replace(/\.[^.]+$/, "");
    return `
      <article class="board-asset-card" data-media-id="${media.id}" data-board-layer="${esc(currentLayer)}">
        <div class="board-asset-thumb" onpointerdown="startBoardAssetDrag(event, ${sceneId}, ${media.id}, true)">
          ${thumb ? `<img src="${esc(thumb)}" alt="${esc(media.title)}" loading="lazy" draggable="false" />` : `<span class="board-asset-fallback">IMG</span>`}
          <div class="board-asset-card-top" onpointerdown="event.stopPropagation()">
            <div class="board-asset-card-pickers">
              <label class="board-asset-move-btn" title="${currentFolder ? `Pasta: ${esc(currentFolder)} (clique para mover)` : "Mover para uma pasta desta camada"}">
                <span aria-hidden="true">${getBoardSvgIcon("folder")}</span>
                <select aria-label="Mover ${esc(media.title)} para pasta" onchange="moveSceneMediaToFolder(${media.id}, this.value)">
                  <option value="" ${!currentFolder ? "selected" : ""}>Raiz (${esc(ctx.layerMeta.label)})</option>
                  ${ctx.folderNames.map((name) => `<option value="${esc(name)}" ${currentFolder === name ? "selected" : ""}>${esc(name)}</option>`).join("")}
                </select>
              </label>
              <label class="board-asset-move-btn is-layer-picker" title="Camada: ${esc(ctx.layerMeta.label)} (clique para mudar de camada)">
                <span aria-hidden="true">${getBoardSvgIcon("overlay")}</span>
                <select aria-label="Alterar camada de ${esc(media.title)}" onchange="moveSceneMediaToLayer(${media.id}, this.value)">
                  ${ctx.layers.map((layer) => `<option value="${esc(layer.key)}" ${currentLayer === layer.key ? "selected" : ""}>Camada: ${esc(layer.label)}</option>`).join("")}
                </select>
              </label>
            </div>
            <div class="board-asset-card-tools">
              <button type="button" onclick="openBoardImageCropperForMedia(${sceneId}, ${media.id})" aria-label="Cortar ${esc(displayTitle)}" title="Cortar">✂</button>
              <button type="button" onclick="presentSceneMedia(${media.id})" aria-label="Exibir ${esc(displayTitle)} aos jogadores" title="Exibir na tela de jogo">👁</button>
              <button type="button" class="board-media-download-btn ${state.boardDownloadingMediaIds?.[media.id] ? "is-loading" : ""}" data-media-download-id="${media.id}" onclick="downloadSceneMedia(${media.id})" aria-label="${state.boardDownloadingMediaIds?.[media.id] ? `Baixando ${esc(displayTitle)}` : `Baixar ${esc(displayTitle)}`}" title="${state.boardDownloadingMediaIds?.[media.id] ? "Baixando imagem..." : "Baixar imagem"}" ${state.boardDownloadingMediaIds?.[media.id] ? "disabled" : ""}>${state.boardDownloadingMediaIds?.[media.id] ? `<span class="board-btn-spinner" aria-hidden="true"></span>` : "↓"}</button>
              <button type="button" class="danger" onclick="deleteSceneMedia(${media.id})" aria-label="Excluir ${esc(displayTitle)}" title="Excluir imagem">×</button>
            </div>
          </div>
          <div class="board-asset-overlay" onpointerdown="event.stopPropagation()">
            <div class="board-asset-title-row">
              <strong title="${esc(media.title)}">${esc(displayTitle)}</strong>
              <button type="button" class="board-asset-rename-btn" onclick="renameSceneMediaTitle(${media.id})" aria-label="Renomear ${esc(displayTitle)}" title="Renomear">✎</button>
            </div>
            <div class="board-asset-card-actions">
              <button type="button" class="board-asset-map-btn" onclick="setSceneMapFromMedia(${sceneId}, ${media.id})" title="Definir esta imagem como mapa de fundo da cena">Fundo</button>
              <button type="button" class="board-asset-place-btn" onclick="placeMediaAsBoardProp(${sceneId}, ${media.id})" title="Colocar na camada ${esc(ctx.layerMeta.label)} (ou arraste)">+ ${esc(ctx.layerMeta.shortLabel)}</button>
            </div>
          </div>
        </div>
      </article>
    `;
  }).join("");

  return `${foldersHtml}${imagesHtml}`;
}

function renderBoardAssetDock(sceneId, sceneMedia) {
  const ctx = getBoardImageFolderContext(sceneId, sceneMedia);
  const showShelf = Boolean(state.boardDockExpanded || state.boardDockSearchOpen);
  const isMapLayer = ctx.activeLayer === "map";
  const hasSceneMap = Boolean(
    state.boardSceneAssets?.[sceneId]?.map_image_data ||
    state.scenes?.find((entry) => entry.id === sceneId)?.has_map
  );
  const shelfCount = ctx.activeFolder === "__all__" && !ctx.searchQuery
    ? ctx.counts.total
    : ctx.visibleImages.length;
  const shelfTitle = ctx.activeFolder === "__all__"
    ? `Camada: ${ctx.layerMeta.label}`
    : `${ctx.layerMeta.label} › ${ctx.activeFolder}`;
  const dockHint = isMapLayer ? "Arraste para substituir o mapa" : "Arraste para o mapa";
  return `
    <aside class="board-owlbear-dock ${showShelf ? "is-expanded" : ""}" aria-label="Camadas de sobreposição e pastas">
      ${showShelf ? `
        <div class="board-dock-shelf">
          <div class="board-dock-shelf-head">
            <span class="board-dock-shelf-title">${esc(shelfTitle)} · ${shelfCount} <small class="board-dock-hint">${dockHint}</small></span>
            ${isMapLayer ? `
              <div class="board-dock-map-actions">
                <label class="board-dock-map-btn" for="boardDockMapUpload" title="Escolher imagem como mapa da cena">${getBoardSvgIcon("upload")}<span>Escolher mapa</span></label>
                <input id="boardDockMapUpload" type="file" accept="image/png,image/jpeg,image/webp" hidden onchange="uploadBoardMap(event, ${sceneId})" />
                ${hasSceneMap ? `<button type="button" class="board-dock-map-btn is-danger" onclick="clearBoardMap(${sceneId})" title="Remover mapa atual" aria-label="Remover mapa">${getBoardSvgIcon("trash")}</button>` : ""}
              </div>
            ` : ""}
            ${state.boardDockSearchOpen ? `
              <input
                id="boardDockSearchInput"
                type="search"
                class="board-dock-search-input"
                placeholder="Pesquisar em ${esc(ctx.layerMeta.label)}..."
                value="${esc(state.boardImageSearch || "")}"
                oninput="setBoardImageSearch(this.value, 'dock')"
              />
            ` : ""}
          </div>
          <div class="board-dock-thumbs" id="boardDockThumbs">
            ${renderBoardDockThumbsHtml(sceneId, ctx)}
          </div>
        </div>
      ` : ""}
      <div class="board-dock-bar">
        <button
          type="button"
          class="board-dock-icon-btn ${state.boardDockSearchOpen ? "active" : ""}"
          onclick="toggleBoardDockSearch()"
          aria-label="Pesquisar imagens"
          title="Pesquisar"
        >
          ${getBoardSvgIcon("search")}
        </button>
        <button
          type="button"
          class="board-dock-collection ${state.boardDockExpanded ? "active" : ""}"
          onclick="toggleBoardDockExpanded()"
          title="Abrir ou fechar bandeja (${esc(ctx.layerMeta.label)})"
        >
          <span class="board-dock-star" aria-hidden="true">✦</span>
          <span>${esc(ctx.layerMeta.label)}</span>
        </button>
        <span class="board-dock-divider" aria-hidden="true"></span>
        <div class="board-dock-folders board-dock-layers" role="tablist" aria-label="Camadas de sobreposição">
          ${ctx.layers.map((layer) => {
            const count = ctx.layerCounts[layer.key] || 0;
            const isActive = ctx.activeLayer === layer.key;
            return `
              <button
                type="button"
                role="tab"
                aria-selected="${isActive ? "true" : "false"}"
                data-board-layer-tab="${esc(layer.key)}"
                class="board-dock-folder-btn board-dock-layer-btn ${isActive ? "active" : ""}"
                onclick="selectBoardDockLayer('${layer.key}')"
                title="Camada: ${esc(layer.label)} (${count})"
                aria-label="Camada: ${esc(layer.label)} (${count})"
              >
                ${getBoardSvgIcon(layer.icon)}
                ${count > 0 ? `<span class="board-dock-layer-dot" aria-hidden="true"></span>` : ""}
              </button>
            `;
          }).join("")}
        </div>
        <span class="board-dock-divider" aria-hidden="true"></span>
        <button
          type="button"
          class="board-dock-icon-btn board-dock-expand-btn"
          onclick="openBoardAssetsModal()"
          aria-label="Abrir biblioteca completa"
          title="Biblioteca completa"
        >
          ${getBoardSvgIcon("gridPlus")}
        </button>
      </div>
    </aside>
  `;
}

function refreshBoardImpactImagesPanelDom() {
  if (typeof document === "undefined") return false;
  const panel = document.querySelector?.('.board-impact-panel[data-board-toolbar-panel="image"]');
  if (!panel) return false;
  const sceneId = state.boardSceneId;
  const sceneMedia = (state.scene_media || []).filter((entry) => entry.scene_id === sceneId);
  const prevScrollTop = Number(panel.scrollTop) || 0;
  const temp = document.createElement("div");
  temp.innerHTML = renderBoardImpactImagesPanel(sceneId, sceneMedia);
  const nextPanel = temp.firstElementChild;
  if (!nextPanel) return false;
  panel.innerHTML = nextPanel.innerHTML;
  panel.hidden = nextPanel.hidden;
  panel.scrollTop = prevScrollTop;
  return true;
}

function setBoardImpactFitMode(mode) {
  state.boardImpactFitMode = mode === "cover" ? "cover" : "contain";
  if (state.boardActivePresentation?.mediaId) {
    state.boardActivePresentation.fitMode = state.boardImpactFitMode;
    sendBoardSilentSync("media", {
      mediaId: state.boardActivePresentation.mediaId,
      fitMode: state.boardImpactFitMode
    });
    publishBoardLiveStateRemote({
      sceneId: state.boardSceneId,
      presentation: { ...state.boardActivePresentation }
    }, true);
  }
  if (state.viewMode === "board" && !refreshBoardImpactImagesPanelDom()) {
    refreshBoardWorkspacePreservingFocus();
  }
}

function handleBoardImpactDrop(event, sceneId) {
  event.preventDefault();
  event.currentTarget?.classList?.remove("is-dragover");
  const file = event.dataTransfer?.files?.[0];
  if (file) addBoardImpactImage(sceneId, file);
}

function renderBoardImpactImagesPanel(sceneId, sceneMedia) {
  const imageItems = (sceneMedia || [])
    .filter((media) => media.kind === "image")
    .slice()
    .sort((a, b) => (a.layer === "overlay" ? -1 : 1) - (b.layer === "overlay" ? -1 : 1) || (b.id - a.id));
  const impactStatusText = state.boardMediaTransferStatus?.impact || state.boardPresentationStatus || "";
  const fitMode = state.boardImpactFitMode === "cover" ? "cover" : "contain";
  const activeId = Number(state.boardActivePresentation?.mediaId || 0);
  const activeItem = activeId ? imageItems.find((media) => Number(media.id) === activeId) : null;
  return `
    <section class="board-floating-card board-toolbar-popover board-impact-panel" data-board-toolbar-panel="image" ${state.boardToolbarTab !== "image" ? "hidden" : ""}>
      <section class="board-tool-section">
        <h3>Imagens de impacto</h3>
        ${activeItem ? `
          <div class="board-impact-active-banner" role="status">
            <span title="${esc(activeItem.title)}">Exibindo: <strong>${esc(activeItem.title)}</strong></span>
            <button type="button" onclick="stopBoardPresentation()">Voltar ao mapa</button>
          </div>
        ` : ""}
        <div class="board-impact-dropzone"
          ondragover="event.preventDefault();this.classList.add('is-dragover')"
          ondragleave="this.classList.remove('is-dragover')"
          ondrop="handleBoardImpactDrop(event, ${sceneId})">
          <label for="boardImpactImageFile" class="board-impact-file-trigger">
            <strong>+ Enviar imagem do computador</strong>
            <small>PNG, JPEG ou WebP (até ${BOARD_MAX_IMAGE_MB} MB) · clique ou arraste aqui</small>
          </label>
          <input id="boardImpactImageFile" type="file" accept="image/png,image/jpeg,image/webp" onchange="addBoardImpactImage(${sceneId}, this.files?.[0])" />
        </div>
        <div class="board-impact-fit-row" role="group" aria-label="Enquadramento no Modo jogo">
          <button type="button" class="board-tool-chip ${fitMode === "contain" ? "active" : ""}" onclick="setBoardImpactFitMode('contain')">Ajustar inteira</button>
          <button type="button" class="board-tool-chip ${fitMode === "cover" ? "active" : ""}" onclick="setBoardImpactFitMode('cover')">Tela cheia (preencher)</button>
        </div>
        ${imageItems.map((media) => {
          const thumb = boardImgUrl(state.boardSceneAssets?.[sceneId]?.media_images?.[String(media.id)] || `/api/scene_media/${media.id}/file`);
          const isPresenting = activeId === Number(media.id);
          return `
          <div class="board-media-row board-impact-row ${isPresenting ? "is-presenting" : ""}">
            <img class="board-impact-thumb" src="${esc(thumb)}" alt="" loading="lazy" />
            <span title="${esc(media.title)}">${esc(media.title)}</span>
            <button type="button" class="${isPresenting ? "active" : ""}" onclick="presentSceneMedia(${media.id})">${isPresenting ? "Exibindo" : "Exibir"}</button>
            <button type="button" class="board-media-download-btn" onclick="downloadSceneMedia(${media.id})" title="Baixar imagem" aria-label="Baixar ${esc(media.title)}">↓</button>
            <button type="button" class="danger" onclick="deleteSceneMedia(${media.id})" aria-label="Excluir ${esc(media.title)}">×</button>
          </div>
        `;
        }).join("")}
        ${imageItems.length ? "" : `<p class="board-muted">Nenhuma imagem de impacto enviada nesta cena.</p>`}
        <span id="boardImpactPresentationStatus" class="board-presentation-status" role="status">${esc(impactStatusText)}</span>
        <div class="board-tool-action-row">
          <button type="button" class="board-wide-button" onclick="stopBoardPresentation()">Voltar ao mapa</button>
          <button type="button" class="icon-btn" onclick="openBoardAssetsModal()">Objetos e camadas</button>
        </div>
      </section>
    </section>`;
}

async function addBoardImpactImage(sceneId, droppedFile = null) {
  const input = $("boardImpactImageFile");
  const file = droppedFile || input?.files?.[0];
  if (!file) {
    notifyUser?.("Selecione uma imagem PNG, JPEG ou WebP.", "warning");
    return;
  }
  const title = file.name.trim();
  if (!title || Array.from(title).length > 200) {
    notifyUser?.("O nome do arquivo deve ter de 1 a 200 caracteres.", "warning");
    return;
  }
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    notifyUser?.("Selecione uma imagem PNG, JPEG ou WebP.", "warning");
    return;
  }
  if (file.size > BOARD_MAX_IMAGE_BYTES || !file.size) {
    notifyUser?.(`O arquivo deve ter no máximo ${BOARD_MAX_IMAGE_MB} MB e não pode estar vazio.`, "warning");
    return;
  }
  try {
    const dataUrl = await readBoardImage(file);
    const created = await api("/api/scene_media", "POST", {
      scene_id: sceneId,
      title,
      kind: "image",
      folder: "",
      layer: "overlay",
      data_url: dataUrl
    });
    if (created?.id && Array.isArray(state.scene_media)) {
      state.scene_media.push({ id: created.id, scene_id: sceneId, title, kind: "image", folder: "", layer: "overlay" });
      if (!state.boardSceneAssets) state.boardSceneAssets = {};
      const assets = state.boardSceneAssets[sceneId] || { map_image_data: "", token_images: {}, prop_images: {}, media_images: {} };
      assets.media_images = { ...(assets.media_images || {}), [String(created.id)]: dataUrl };
      state.boardSceneAssets[sceneId] = assets;
      if (input) input.value = "";
      notifyUser?.("Imagem de impacto enviada.", "success");
      if (state.viewMode === "board") renderBoardWorkspace();
    } else {
      await loadAllData();
    }
  } catch (error) {
    notifyUser?.(error.message || "Não foi possível salvar a imagem de impacto.", "error");
  }
}

function renderBoardMediaPanel(sceneId, kind, sceneMedia) {
  const isVideo = kind === "video";
  const mediaItems = sceneMedia.filter((media) => media.kind === kind);
  const inputId = isVideo ? "boardVideoFile" : "boardImageFile";
  const statusId = isVideo ? "boardVideoPresentationStatus" : "boardImagePresentationStatus";
  if (isVideo) {
    const uploadingVideo = Boolean(state.boardVideoUploading);
    const downloadingMap = state.boardDownloadingMediaIds || {};
    const videoStatusText = state.boardMediaTransferStatus?.video || state.boardPresentationStatus || "";
    return `
      <section class="board-floating-card board-toolbar-popover" data-board-toolbar-panel="video" ${state.boardToolbarTab !== "video" ? "hidden" : ""}>
        <section class="board-tool-section">
          <h3>Vídeos</h3>
          <label for="${inputId}">Escolher vídeo MP4 ou WebM</label>
          <input id="${inputId}" type="file" accept="video/mp4,video/webm" ${uploadingVideo ? "disabled" : ""} />
          <p class="board-muted">O nome do arquivo será usado como título.</p>
          <button type="button" id="boardVideoSaveBtn" class="board-wide-button ${uploadingVideo ? "is-loading" : ""}" onclick="addSceneMedia(${sceneId}, 'video')" ${uploadingVideo ? "disabled" : ""}>
            ${uploadingVideo ? `<span class="board-btn-spinner" aria-hidden="true"></span><span>Enviando vídeo...</span>` : `+ Salvar vídeo`}
          </button>
          ${mediaItems.map((media) => {
            const isDownloading = Boolean(downloadingMap[media.id]);
            return `
            <div class="board-media-row">
              <span>${esc(media.title)} · Vídeo</span>
              <button type="button" onclick="presentSceneMedia(${media.id})">Exibir</button>
              <button type="button" class="board-media-download-btn ${isDownloading ? "is-loading" : ""}" data-media-download-id="${media.id}" onclick="downloadSceneMedia(${media.id})" aria-label="${isDownloading ? `Baixando ${esc(media.title)}` : `Baixar ${esc(media.title)}`}" title="${isDownloading ? "Baixando mídia..." : "Baixar mídia"}" ${isDownloading ? "disabled" : ""}>${isDownloading ? `<span class="board-btn-spinner" aria-hidden="true"></span>` : "↓"}</button>
              <button type="button" class="danger" onclick="deleteSceneMedia(${media.id})" aria-label="Excluir ${esc(media.title)}">×</button>
            </div>
          `;
          }).join("")}
          ${mediaItems.length ? "" : `<p class="board-muted">Nenhum vídeo nesta cena.</p>`}
          <div id="boardVideoControls">${renderBoardVideoControls()}</div>
          <span id="${statusId}" class="board-presentation-status" role="status">${esc(videoStatusText)}</span>
          <button class="board-wide-button" onclick="stopBoardPresentation()">Voltar ao mapa</button>
        </section>
      </section>`;
  }

  const ctx = getBoardImageFolderContext(sceneId, sceneMedia);
  const campaignScenes = (state.scenes || [])
    .filter((entry) => entry.campaign_id === state.activeCampaignId)
    .sort((a, b) => (a.position - b.position) || (a.id - b.id));
  const subtitleCount = ctx.activeFolder === "__all__" && !ctx.searchQuery
    ? `${ctx.folderNames.length} ${ctx.folderNames.length === 1 ? "pasta" : "pastas"} · ${ctx.counts.total} ${ctx.counts.total === 1 ? "imagem" : "imagens"}`
    : `${ctx.visibleImages.length} ${ctx.visibleImages.length === 1 ? "imagem" : "imagens"}`;

  return `
    <div class="board-assets-backdrop" data-board-assets-modal="true" ${state.boardAssetsModalOpen ? "" : "hidden"} onclick="if(event.target===this) closeBoardAssetsModal()">
      <section class="board-assets-modal" role="dialog" aria-modal="true" aria-label="Biblioteca de camadas e imagens">
        <button type="button" class="board-assets-close-btn" onclick="closeBoardAssetsModal()" aria-label="Fechar biblioteca de imagens" title="Fechar">×</button>
        <aside class="board-assets-sidebar" aria-label="Navegação da biblioteca">
          <div class="board-assets-sidebar-section">
            <div class="board-assets-sidebar-head">
              <span>Pastas · ${esc(ctx.layerMeta.label)}</span>
              <button type="button" class="board-assets-icon-btn" onclick="focusBoardNewFolderInput()" aria-label="Nova pasta na camada ${esc(ctx.layerMeta.label)}" title="Nova pasta">+</button>
            </div>
            <div class="board-assets-folder-list" role="tablist" aria-label="Pastas da camada ${esc(ctx.layerMeta.label)}">
              <button type="button" class="board-assets-folder-item ${ctx.activeFolder === "__all__" ? "active" : ""}" onclick="setBoardImageFolder('__all__')">
                <span class="board-assets-folder-name"><span aria-hidden="true">✦</span> Raiz (${esc(ctx.layerMeta.label)})</span>
                <span class="board-assets-folder-count">${ctx.counts.total}</span>
              </button>
              ${ctx.folderNames.map((name) => {
                const record = ctx.folderRecords.find((entry) => entry.name === name);
                return `
                  <div class="board-assets-folder-row ${ctx.activeFolder === name ? "active" : ""}">
                    <button type="button" class="board-assets-folder-item ${ctx.activeFolder === name ? "active" : ""}" onclick="setBoardImageFolder(${JSON.stringify(name).replace(/"/g, "&quot;")})">
                      <span class="board-assets-folder-name">${getBoardSvgIcon("folder")} ${esc(name)}</span>
                      <span class="board-assets-folder-count">${ctx.counts.byFolder[name] || 0}</span>
                    </button>
                    ${record ? `
                      <div class="board-assets-folder-row-actions">
                        <button type="button" onclick="renameBoardMediaFolder(${record.id})" aria-label="Renomear pasta ${esc(name)}" title="Renomear pasta">✎</button>
                        <button type="button" class="danger" onclick="deleteBoardMediaFolder(${record.id})" aria-label="Excluir pasta ${esc(name)}" title="Excluir pasta">×</button>
                      </div>
                    ` : ""}
                  </div>
                `;
              }).join("")}
            </div>
            <div class="board-assets-folder-create">
              <input id="boardNewFolderName" type="text" maxlength="60" placeholder="Nova pasta em ${esc(ctx.layerMeta.label)}..." onkeydown="if(event.key==='Enter'){event.preventDefault();createBoardMediaFolder(${sceneId});}" />
              <button type="button" onclick="createBoardMediaFolder(${sceneId})" title="Criar pasta na camada ${esc(ctx.layerMeta.label)}">+</button>
            </div>
          </div>

          <div class="board-assets-sidebar-section board-assets-scenes-section">
            <div class="board-assets-sidebar-head">
              <span>Cenas</span>
              <span class="board-assets-folder-count">${campaignScenes.length}</span>
            </div>
            <div class="board-assets-scene-list" role="navigation" aria-label="Cenas da campanha">
              ${campaignScenes.map((sc, idx) => `
                <button type="button" class="board-assets-scene-item ${sc.id === sceneId ? "active" : ""}" onclick="openSceneBoard(${sc.id})">
                  <span class="board-assets-scene-num">${String(idx + 1).padStart(2, "0")}</span>
                  <span class="board-assets-scene-title" title="${esc(sc.title)}">${esc(sc.title)}</span>
                  ${sc.has_map ? `<span class="board-assets-scene-dot" title="Mapa configurado"></span>` : ""}
                </button>
              `).join("")}
            </div>
          </div>

          <div class="board-assets-sidebar-shortcuts">
            <button type="button" onclick="setBoardToolbarTab('video')">Vídeos</button>
            <button type="button" onclick="setBoardToolbarTab('sound')">Sons</button>
          </div>
        </aside>

        <div class="board-assets-main">
          <header class="board-assets-header">
            <div class="board-assets-title">
              ${ctx.activeFolder !== "__all__" ? `
                <button type="button" class="board-assets-back-btn" onclick="setBoardImageFolder('__all__')" title="Voltar para ${esc(ctx.layerMeta.label)}">←</button>
              ` : ""}
              <h3>${ctx.activeFolder === "__all__" ? esc(ctx.layerMeta.label) : esc(ctx.activeFolder)}</h3>
              <span class="board-assets-subtitle" id="boardAssetsSubtitle">${esc(subtitleCount)}</span>
            </div>
            <div class="board-assets-toolbar">
              <div class="board-assets-search">
                <span aria-hidden="true">${getBoardSvgIcon("search")}</span>
                <input
                  id="boardAssetsSearchInput"
                  type="search"
                  placeholder="Pesquisar em ${esc(ctx.layerMeta.label)}..."
                  aria-label="Pesquisar imagens"
                  value="${esc(state.boardImageSearch || "")}"
                  oninput="setBoardImageSearch(this.value, 'modal')"
                />
              </div>
              <button type="button" class="board-assets-icon-btn" onclick="focusBoardNewFolderInput()" aria-label="Criar nova pasta" title="Criar nova pasta">${getBoardSvgIcon("folderPlus")}</button>
              <button type="button" class="board-assets-secondary-btn" onclick="importAndCropBoardImage(${sceneId})" title="Recortar nova imagem">✂ Importar e cortar</button>
              <label class="board-assets-add-btn" for="${inputId}" title="Enviar imagens PNG, JPEG ou WebP (até ${BOARD_MAX_IMAGE_MB} MB)">+ Adicionar</label>
              <input id="${inputId}" type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onchange="addSceneMedia(${sceneId}, 'image')" />
              <input id="boardCropFile" type="file" accept="image/png,image/jpeg,image/webp" hidden />
            </div>
          </header>

          <div class="board-assets-tabs" role="tablist" aria-label="Camadas de sobreposição">
            ${ctx.layers.map((layer) => {
              const count = ctx.layerCounts[layer.key] || 0;
              const isActive = ctx.activeLayer === layer.key;
              return `
                <button
                  type="button"
                  role="tab"
                  aria-selected="${isActive ? "true" : "false"}"
                  data-board-modal-layer-tab="${esc(layer.key)}"
                  class="board-assets-tab ${isActive ? "active" : ""}"
                  onclick="setBoardImageLayer('${layer.key}')"
                >
                  ${getBoardSvgIcon(layer.icon)}
                  <span>${esc(layer.label)}</span>
                  <span class="board-assets-tab-count">${count}</span>
                </button>
              `;
            }).join("")}
          </div>

          <div class="board-assets-grid-wrap">
            <div class="board-assets-grid" id="boardAssetsGrid">
              ${renderBoardAssetsGridHtml(sceneId, ctx)}
            </div>
          </div>

          <footer class="board-assets-footer">
            <small>Camada ativa: <strong>${esc(ctx.layerMeta.label)}</strong>${ctx.activeFolder !== "__all__" ? ` › ${esc(ctx.activeFolder)}` : ""} · Arraste para o mapa ou clique em + ${esc(ctx.layerMeta.shortLabel)}.</small>
            <span id="${statusId}" class="board-presentation-status" role="status">${esc(state.boardMediaTransferStatus?.image || state.boardPresentationStatus || "")}</span>
            <button type="button" class="board-assets-secondary-btn" onclick="stopBoardPresentation()">Voltar ao mapa</button>
          </footer>
        </div>
      </section>
    </div>`;
}

function renderBoardDieOptions(selected) {
  return [4, 6, 8, 10, 12, 20]
    .map((sides) => `<option value="${sides}" ${sides === selected ? "selected" : ""}>d${sides}</option>`)
    .join("");
}

function getBoardElementZIndex(layer, xPct, yPct, selected = false, isMarker = false) {
  if (typeof computeBoardElementZIndex === "function") {
    return computeBoardElementZIndex(
      layer,
      Boolean(state.boardDioramaMode),
      xPct,
      yPct,
      state.boardDioramaYaw || 0,
      selected,
      isMarker
    );
  }
  const meta = getBoardLayerInfo(layer);
  if (isMarker) return state.boardDioramaMode ? 1200 : 650;
  return (state.boardDioramaMode ? meta.z3d : meta.z2d) + (selected ? 20 : 0);
}

function getBoardDioramaZIndex(xPct, yPct, selected = false, isMarker = false, layer = "prop") {
  return getBoardElementZIndex(layer, xPct, yPct, selected, isMarker);
}

function getStandeeFacing(item, sceneTokens) {
  const agentTokens = (sceneTokens || []).filter((token) => token.entity_type === "agent");
  if (typeof computeStandeeFacingTowardAgents === "function") {
    return computeStandeeFacingTowardAgents(item, agentTokens, state.boardDioramaYaw || 0);
  }
  return { flipX: false, angleDeg: 0, targetId: null, screenDx: 0, distance: Infinity };
}

function renderBoardToken(token) {
  const entity = token.entity_type === "agent"
    ? state.agents.find((agent) => agent.id === token.entity_id)
    : state.npcs.find((npc) => npc.id === token.entity_id);
  if (!entity) return "";
  const hideMeta = boardIsPlayerOrGameView();
  const image = boardImgUrl(
    state.boardSceneAssets[token.scene_id]?.token_images?.[token.id] ||
    entity.portrait_data ||
    entity.image_url ||
    ""
  );
  const initials = String(entity.name || "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || "")
    .join("")
    .toUpperCase();
  const selected = state.boardSelection?.type === "token" &&
    state.boardSelection.id === token.id;
  const locked = Number(token.locked) === 1;
  const hidden = Number(token.is_hidden) === 1;
  const showLock = !hideMeta && locked;
  const showHidden = !hideMeta && hidden;
  const imagePos = token.image_position || entity.image_position || "center";
  const isMine = token.entity_type === "agent" && Boolean(entity.is_mine);
  const depthStyle = `z-index:${getBoardElementZIndex("character", token.x, token.y, selected, false)};`;
  return `
    <button
      class="board-token ${selected ? "selected" : ""} ${showLock ? "is-locked" : ""} ${showHidden ? "is-hidden" : ""} ${isMine ? "is-mine" : ""} ${token.entity_type === "npc" ? "is-npc" : "is-agent"}"
      style="left:${token.x}%;top:${token.y}%;${depthStyle}"
      data-board-kind="token"
      data-board-id="${token.id}"
      data-board-layer="character"
      data-entity-type="${token.entity_type}"
      onpointerdown="startBoardElementDrag(event, 'token', ${token.id})"
      onclick="selectBoardToken(event, ${token.id})"
      oncontextmenu="openBoardContextMenu(event, 'token', ${token.id})"
      title="${esc(entity.name)}${showLock ? " · posição travada" : ""}${showHidden ? " · oculto dos jogadores" : ""}"
    >
      <div class="board-standee-visual">
        ${image
          ? `<img src="${esc(image)}" alt="" draggable="false" style="object-position: ${esc(imagePos)};" />`
          : `<span>${esc(initials)}</span>`}
      </div>
      ${showHidden ? `<span class="board-hidden-badge" aria-hidden="true">◌</span>` : ""}
      ${showLock ? `<span class="board-lock-badge" aria-hidden="true">🔒</span>` : ""}
      <small>${esc(entity.name)}</small>
    </button>
  `;
}

function renderBoardProp(prop) {
  const hideMeta = boardIsPlayerOrGameView();
  const image = boardImgUrl(state.boardSceneAssets?.[prop.scene_id]?.prop_images?.[String(prop.id)] || "");
  const selected = !hideMeta && state.boardSelection?.type === "prop" && state.boardSelection.id === prop.id;
  const locked = Number(prop.locked) === 1;
  const hidden = Number(prop.is_hidden) === 1;
  const showLock = !hideMeta && locked;
  const showHidden = !hideMeta && hidden;
  const scale = Number.isFinite(Number(prop.scale)) && Number(prop.scale) > 0 ? Number(prop.scale) : 1;
  const propLayer = getBoardLayerInfo(prop.layer).key;
  const layerLabel = getBoardLayerInfo(propLayer).label;
  const depthStyle = `z-index:${getBoardElementZIndex(propLayer, prop.x, prop.y, selected, false)};`;
  const canResize = !hideMeta && !locked;
  const ariaLabel = hideMeta
    ? "Objeto do cenário"
    : `${prop.label || "Objeto"} · Camada ${layerLabel}${showLock ? " · posição travada" : ""}${showHidden ? " · oculto dos jogadores" : ""}`;
  return `
    <div
      role="button"
      tabindex="${hideMeta ? "-1" : "0"}"
      class="board-prop ${selected ? "selected" : ""} ${showLock ? "is-locked" : ""} ${showHidden ? "is-hidden" : ""}"
      style="left:${prop.x}%;top:${prop.y}%;--prop-scale:${scale};${depthStyle}"
      data-board-kind="prop"
      data-board-id="${prop.id}"
      data-board-layer="${esc(propLayer)}"
      onpointerdown="startBoardElementDrag(event, 'prop', ${prop.id})"
      onclick="selectBoardProp(event, ${prop.id})"
      onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();selectBoardProp(event, ${prop.id});}"
      oncontextmenu="openBoardContextMenu(event, 'prop', ${prop.id})"
      aria-label="${esc(ariaLabel)}"
    >
      <div class="board-standee-visual">
        ${image ? `<img src="${esc(image)}" alt="" draggable="false" onload="syncBoardPropAspect(this)" />` : `<span>IMG</span>`}
      </div>
      ${canResize ? `
        <span class="board-prop-resize-handle is-nw" data-prop-resize-handle="nw" onpointerdown="startBoardPropResize(event, ${prop.id}, 'nw')" aria-hidden="true"></span>
        <span class="board-prop-resize-handle is-ne" data-prop-resize-handle="ne" onpointerdown="startBoardPropResize(event, ${prop.id}, 'ne')" aria-hidden="true"></span>
        <span class="board-prop-resize-handle is-sw" data-prop-resize-handle="sw" onpointerdown="startBoardPropResize(event, ${prop.id}, 'sw')" aria-hidden="true"></span>
        <span class="board-prop-resize-handle is-se" data-prop-resize-handle="se" onpointerdown="startBoardPropResize(event, ${prop.id}, 'se')" aria-hidden="true"></span>
        <span class="board-prop-scale-badge" aria-hidden="true">${Math.round(scale * 100)}%</span>
      ` : ""}
      ${showHidden ? `<span class="board-hidden-badge" aria-hidden="true">◌</span>` : ""}
      ${showLock ? `<span class="board-lock-badge" aria-hidden="true">🔒</span>` : ""}
      ${!hideMeta ? `<small>${esc(prop.label || "Objeto")}</small>` : ""}
    </div>
  `;
}

function getBoardMarkerTypeLabel(targetType) {
  if (targetType === "scene") return "Transição de cena";
  if (targetType === "poi") return "Ponto de interesse";
  return "Pista / Item";
}

function renderActiveBoardMarkerCard() {
  const activeId = state.boardPinnedMarkerId || state.boardHoveredMarkerId;
  if (!activeId) return "";
  const marker = (state.board_markers || []).find((entry) => entry.id === Number(activeId));
  if (!marker || Number(marker.scene_id) !== Number(state.boardSceneId)) return "";
  const hideMeta = boardIsPlayerOrGameView();
  if (hideMeta && (Number(marker.is_hidden) === 1 || marker.target_type === "poi")) return "";
  const details = getBoardMarkerDetails(marker);
  if (!details) return "";
  const title = marker.label || details.title;
  const isPinned = Number(state.boardPinnedMarkerId) === Number(marker.id);
  return `
    <aside class="board-marker-card marker-${esc(marker.target_type)} ${isPinned ? "is-pinned" : ""}" role="dialog" aria-label="${esc(title)}" onclick="event.stopPropagation()">
      <div class="board-marker-card-head">
        <div>
          <span class="board-marker-card-type">${esc(getBoardMarkerTypeLabel(marker.target_type))}</span>
          <h4>${esc(title)}</h4>
        </div>
        ${isPinned ? `<button type="button" class="board-marker-card-close" onclick="closeBoardMarkerCard()" aria-label="Fechar card do marcador" title="Fechar">×</button>` : ""}
      </div>
      <p class="board-marker-card-body">${esc(details.description || "Sem descrição registrada.")}</p>
    </aside>
  `;
}

function refreshBoardMarkerCardDom() {
  const host = typeof document !== "undefined" ? document.getElementById?.("boardMarkerCardHost") : null;
  if (!host) return;
  host.innerHTML = renderActiveBoardMarkerCard();
}

function hoverBoardMarkerCard(markerId) {
  if (state.boardHoveredMarkerId === markerId) return;
  state.boardHoveredMarkerId = markerId;
  if (!state.boardPinnedMarkerId) refreshBoardMarkerCardDom();
}

function leaveBoardMarkerCard(markerId) {
  if (state.boardHoveredMarkerId === markerId) {
    state.boardHoveredMarkerId = null;
    if (!state.boardPinnedMarkerId) refreshBoardMarkerCardDom();
  }
}

function closeBoardMarkerCard() {
  state.boardPinnedMarkerId = null;
  state.boardHoveredMarkerId = null;
  refreshBoardMarkerCardDom();
}

function renderBoardMarker(marker) {
  const hideMeta = boardIsPlayerOrGameView();
  if (hideMeta && marker.target_type === "poi") return "";
  const details = getBoardMarkerDetails(marker);
  if (!details) return "";
  const selected = !hideMeta && state.boardSelection?.type === "marker" &&
    state.boardSelection.id === marker.id;
  const pinned = Number(state.boardPinnedMarkerId) === Number(marker.id);
  const locked = Number(marker.locked) === 1;
  const hidden = Number(marker.is_hidden) === 1;
  const showLock = !hideMeta && locked;
  const showHidden = !hideMeta && hidden;
  const depthStyle = `z-index:${getBoardElementZIndex("overlay", marker.x, marker.y, selected || pinned, true)};`;
  return `
    <button
      class="board-marker ${selected ? "selected" : ""} ${pinned ? "is-pinned" : ""} ${showLock ? "is-locked" : ""} ${showHidden ? "is-hidden" : ""} marker-${marker.target_type}"
      style="left:${marker.x}%;top:${marker.y}%;${depthStyle}"
      data-board-kind="marker"
      data-board-id="${marker.id}"
      data-board-layer="marker"
      onpointerdown="startBoardElementDrag(event, 'marker', ${marker.id})"
      onpointerenter="hoverBoardMarkerCard(${marker.id})"
      onpointerleave="leaveBoardMarkerCard(${marker.id})"
      onfocus="hoverBoardMarkerCard(${marker.id})"
      onblur="leaveBoardMarkerCard(${marker.id})"
      onclick="selectBoardMarker(event, ${marker.id})"
      oncontextmenu="openBoardContextMenu(event, 'marker', ${marker.id})"
      aria-label="${esc(marker.label || details.title)}"
    >
      <span>${marker.target_type === "scene" ? "↗" : marker.target_type === "poi" ? "⌖" : "✦"}</span>
      ${showHidden ? `<span class="board-hidden-badge" aria-hidden="true">◌</span>` : ""}
      ${showLock ? `<span class="board-lock-badge" aria-hidden="true">🔒</span>` : ""}
      <small>${esc(marker.label || details.title)}</small>
    </button>
  `;
}

function getBoardMarkerDetails(marker) {
  if (marker.target_type === "scene") {
    const scene = state.scenes.find((candidate) => candidate.id === marker.target_id);
    return scene ? { title: scene.title, description: "Cena relacionada" } : null;
  }
  if (marker.target_type === "poi") {
    const poi = state.pois.find((candidate) => candidate.id === marker.target_id);
    return poi ? { title: poi.title, description: poi.info || "Ponto de interesse" } : null;
  }
  const item = state.items.find((candidate) => candidate.id === marker.target_id);
  return item ? { title: item.name, description: item.description || "Pista ou item" } : null;
}

function renderBoardContextMenu() {
  if (boardIsPlayerView()) return "";
  const context = state.boardContextMenu;
  if (!context) return "";
  const table = context.kind === "token"
    ? "board_tokens"
    : context.kind === "prop"
      ? "board_props"
      : "board_markers";
  const record = (state[table] || []).find((entry) => entry.id === context.id);
  if (!record) return "";
  const label = context.kind === "token" ? "token" : context.kind === "prop" ? "objeto" : "marcador";
  const isHidden = Number(record.is_hidden) === 1;
  const currentLayer = context.kind === "prop" ? getBoardLayerInfo(record.layer).key : "character";
  return `
    <button class="board-context-dismiss" type="button" aria-label="Fechar menu" onclick="closeBoardContextMenu()"></button>
    <div class="board-context-menu" role="menu" style="left:${context.x}px;top:${context.y}px" onclick="event.stopPropagation()">
      <button type="button" role="menuitem" onclick="toggleBoardElementLock('${context.kind}', ${context.id})">
        ${Number(record.locked) === 1 ? "Destravar posição" : "Travar posição"}
      </button>
      <button type="button" role="menuitem" onclick="toggleBoardElementHide('${context.kind}', ${context.id})">
        ${isHidden ? "Exibir no mapa" : "Ocultar no mapa"}
      </button>
      ${context.kind === "token" ? `
        <button type="button" role="menuitem" onclick="openTokenLightModal(${context.id})">Lanterna / Luz...</button>
        <button type="button" role="menuitem" onclick="openBoardImageCropperForToken(${record.scene_id}, ${context.id})">✂ Cortar imagem</button>
        <button type="button" role="menuitem" onclick="setTokenImagePosition(${context.id}, 'center')">Enquadrar: Centro</button>
        <button type="button" role="menuitem" onclick="setTokenImagePosition(${context.id}, 'top')">Enquadrar: Topo</button>
        <button type="button" role="menuitem" onclick="setTokenImagePosition(${context.id}, 'bottom')">Enquadrar: Base</button>
      ` : ""}
      ${context.kind === "prop" ? `
        <button type="button" role="menuitem" onclick="openTokenLightModal(${context.id}, 'prop')">Lanterna / Luz...</button>
        <div class="board-context-section-label">Camada</div>
        <div class="board-context-layer-grid" role="group" aria-label="Camada de sobreposição">
          ${getBoardLayersList().map((layer) => `
            <button
              type="button"
              role="menuitemradio"
              aria-checked="${currentLayer === layer.key ? "true" : "false"}"
              class="board-context-layer-btn ${currentLayer === layer.key ? "active" : ""}"
              onclick="updateBoardPropOption(${context.id}, { layer: '${layer.key}' })"
            >
              ${currentLayer === layer.key ? "✓ " : ""}${esc(layer.label)}
            </button>
          `).join("")}
        </div>
        <button type="button" role="menuitem" onclick="openBoardImageCropperForProp(${record.scene_id}, ${context.id})">✂ Recortar / Editar</button>
        <button type="button" role="menuitem" onclick="updateBoardPropOption(${context.id}, { scale: 1 })">Redefinir tamanho (100%)</button>
      ` : ""}
      <button type="button" class="danger" role="menuitem" onclick="deleteBoardRecord('${table}', ${context.id})">
        Remover ${label}
      </button>
    </div>
  `;
}

function openBoardContextMenu(event, kind, id) {
  if (state.boardGameMode || boardIsPlayerView()) {
    event.preventDefault();
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  state.boardSelection = { type: kind, id };
  if (kind === "token" || kind === "prop") {
    state.boardFogLanternKey = `${kind}:${id}`;
  }
  const menuHeight = kind === "prop" ? 415 : kind === "token" ? 300 : 160;
  const clamped = typeof clampBoardContextMenuPosition === "function"
    ? clampBoardContextMenuPosition(
      event.clientX,
      event.clientY,
      window.innerWidth,
      window.innerHeight,
      232,
      menuHeight
    )
    : {
      x: Math.max(8, Math.min(event.clientX, (window.innerWidth || 1280) - 236)),
      y: Math.max(8, Math.min(event.clientY, (window.innerHeight || 720) - menuHeight))
    };
  state.boardContextMenu = {
    kind,
    id,
    x: clamped.x,
    y: clamped.y
  };
  refreshBoardSelectionDom();
  if (!refreshBoardContextMenuDom()) renderBoardWorkspace();
}

function closeBoardContextMenu() {
  if (!state.boardContextMenu) return;
  state.boardContextMenu = null;
  if (!refreshBoardContextMenuDom()) renderBoardWorkspace();
}

async function toggleBoardElementLock(kind, id) {
  if (boardIsPlayerView()) return;
  const table = kind === "token" ? "board_tokens" : kind === "prop" ? "board_props" : "board_markers";
  const record = (state[table] || []).find((entry) => entry.id === id);
  if (!record) return;
  const locked = Number(record.locked) === 1 ? 0 : 1;
  await api(`/api/${table}/${id}`, "PUT", { locked });
  record.locked = locked;
  state.boardContextMenu = null;
  renderBoardWorkspace();
}

function clearBoardSelectionOnBackdrop(event) {
  if (Date.now() - boardLastDragAt < 250) return;
  if (event?.target?.closest?.(".board-token, .board-prop, .board-marker, .board-marker-card, .board-map-controls, .board-owlbear-dock, .board-context-menu")) return;
  let changed = false;
  if (state.boardPinnedMarkerId) {
    state.boardPinnedMarkerId = null;
    refreshBoardMarkerCardDom();
  }
  if (state.boardSelection) {
    state.boardSelection = null;
    changed = true;
  }
  if (changed) refreshBoardSelectionDom();
}

function selectBoardToken(event, tokenId) {
  if (state.boardGameMode || state.boardRulerActive) return;
  if (Date.now() - boardLastDragAt < 220) return;
  event.stopPropagation();
  state.boardSelection = { type: "token", id: tokenId };
  state.boardFogLanternKey = `token:${tokenId}`;
  state.boardFogLanternTokenId = tokenId;
  if (state.boardToolbarTab === "fog") {
    if (typeof refreshBoardWorkspacePreservingFocus === "function") refreshBoardWorkspacePreservingFocus();
    else renderBoardWorkspace();
    return;
  }
  if (!refreshBoardSelectionDom()) renderBoardWorkspace();
}

function selectBoardProp(event, propId) {
  if (state.boardGameMode || state.boardRulerActive) return;
  if (Date.now() - boardLastDragAt < 220) return;
  event.stopPropagation();
  state.boardSelection = { type: "prop", id: propId };
  state.boardFogLanternKey = `prop:${propId}`;
  if (state.boardToolbarTab === "fog") {
    if (typeof refreshBoardWorkspacePreservingFocus === "function") refreshBoardWorkspacePreservingFocus();
    else renderBoardWorkspace();
    return;
  }
  if (!refreshBoardSelectionDom()) renderBoardWorkspace();
}

function selectBoardMarker(event, markerId) {
  if (state.boardRulerActive || state.boardPingActive) return;
  if (Date.now() - boardLastDragAt < 220) return;
  event.stopPropagation();
  state.boardPinnedMarkerId = Number(state.boardPinnedMarkerId) === Number(markerId) ? null : markerId;
  refreshBoardMarkerCardDom();
  if (!state.boardGameMode) {
    state.boardSelection = { type: "marker", id: markerId };
    if (!refreshBoardSelectionDom()) renderBoardWorkspace();
  }
}

function startBoardPropResize(event, propId, corner) {
  if (state.boardGameMode || state.boardRulerActive || boardIsPlayerView() || event.button !== 0) return;
  const prop = (state.board_props || []).find((entry) => entry.id === propId);
  if (!prop || Number(prop.locked) === 1) return;
  event.preventDefault();
  event.stopPropagation();
  const handleEl = event.currentTarget;
  const node = handleEl?.closest?.(".board-prop");
  if (!node) return;
  state.boardSelection = { type: "prop", id: propId };
  refreshBoardSelectionDom();
  const rect = node.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const startScale = Number.isFinite(Number(prop.scale)) && Number(prop.scale) > 0 ? Number(prop.scale) : 1;
  node.classList.add("is-resizing");
  try {
    handleEl?.setPointerCapture?.(event.pointerId);
  } catch {
    // Alguns ambientes sintéticos não suportam setPointerCapture
  }
  boardResizeState = {
    propId,
    corner,
    node,
    handleEl,
    pointerId: event.pointerId,
    centerX,
    centerY,
    startX: event.clientX,
    startY: event.clientY,
    startScale,
    nextScale: startScale,
    moved: false
  };
  document.addEventListener("pointermove", moveBoardPropResize);
  document.addEventListener("pointerup", stopBoardPropResize);
  document.addEventListener("pointercancel", stopBoardPropResize);
}

function moveBoardPropResize(event) {
  const resize = boardResizeState;
  if (!resize) return;
  if (resize.pointerId !== undefined && event.pointerId !== undefined && event.pointerId !== resize.pointerId) {
    return;
  }
  const nextScale = typeof computePropCornerResizeScale === "function"
    ? computePropCornerResizeScale(
        resize.startScale,
        resize.centerX,
        resize.centerY,
        resize.startX,
        resize.startY,
        event.clientX,
        event.clientY,
        0.2,
        8
      )
    : (() => {
        const vx = resize.startX - resize.centerX;
        const vy = resize.startY - resize.centerY;
        const lenSq = Math.max(36, vx * vx + vy * vy);
        const ratio = ((event.clientX - resize.centerX) * vx + (event.clientY - resize.centerY) * vy) / lenSq;
        return Math.round(Math.max(0.2, Math.min(8, resize.startScale * ratio)) * 100) / 100;
      })();
  if (Math.abs(nextScale - resize.nextScale) < 0.001 && !resize.moved) return;
  resize.nextScale = nextScale;
  resize.moved = true;
  resize.node.style.setProperty("--prop-scale", String(nextScale));
  const badge = resize.node.querySelector?.(".board-prop-scale-badge");
  if (badge) badge.textContent = `${Math.round(nextScale * 100)}%`;
}

async function stopBoardPropResize(event) {
  const resize = boardResizeState;
  if (!resize) return;
  if (
    event &&
    resize.pointerId !== undefined &&
    event.pointerId !== undefined &&
    event.pointerId !== resize.pointerId
  ) {
    return;
  }
  document.removeEventListener("pointermove", moveBoardPropResize);
  document.removeEventListener("pointerup", stopBoardPropResize);
  document.removeEventListener("pointercancel", stopBoardPropResize);
  boardResizeState = null;
  try {
    if (resize.handleEl && resize.pointerId !== undefined) {
      resize.handleEl.releasePointerCapture?.(resize.pointerId);
    }
  } catch {
    // Ignorar se a captura já foi liberada
  }
  resize.node.classList.remove("is-resizing");
  boardLastDragAt = Date.now();
  if (!resize.moved) return;
  const prop = (state.board_props || []).find((entry) => entry.id === resize.propId);
  if (!prop) return;
  const prevScale = prop.scale;
  prop.scale = resize.nextScale;
  if (resize.propId < 0) return;
  try {
    await api(`/api/board_props/${resize.propId}`, "PUT", { scale: resize.nextScale });
  } catch (error) {
    prop.scale = prevScale;
    resize.node.style.setProperty("--prop-scale", String(prevScale));
    notifyUser(error.message || "Não foi possível redimensionar o objeto.");
  }
}

function startBoardElementDrag(event, kind, id) {
  if (state.boardGameMode || state.boardRulerActive || event.button !== 0) return;
  if (event.target?.closest?.(".board-prop-resize-handle")) return;
  if ((kind === "marker" || kind === "prop") && boardIsPlayerView()) return;
  const table = kind === "token" ? "board_tokens" : kind === "prop" ? "board_props" : "board_markers";
  const record = (state[table] || []).find((entry) => entry.id === id);
  if (!record || Number(record.locked) === 1) return;
  if (kind === "token" && !boardCanEditToken(record)) return;
  event.preventDefault();
  event.stopPropagation();
  const node = event.currentTarget;
  const stage = $("boardMapStage");
  const rect = stage?.getBoundingClientRect?.() || { width: 0, height: 0 };
  const stageW = Math.max(1, stage?.offsetWidth || stage?.clientWidth || rect.width || 1);
  const stageH = Math.max(1, stage?.offsetHeight || stage?.clientHeight || rect.height || 1);
  const grabStart = typeof resolveBoardStagePercentCoords === "function"
    ? resolveBoardStagePercentCoords(event, stage)
    : null;
  boardDragState = {
    kind,
    id,
    node,
    stage,
    startClientX: event.clientX,
    startClientY: event.clientY,
    grabStart,
    startX: Number(record.x) || 50,
    startY: Number(record.y) || 50,
    stageW,
    stageH,
    nextX: Number(record.x) || 50,
    nextY: Number(record.y) || 50,
    moved: false
  };
  document.addEventListener("pointermove", moveBoardElement);
  document.addEventListener("pointerup", stopBoardElement, { once: true });
  document.addEventListener("pointercancel", stopBoardElement, { once: true });
}

function startBoardMapPan(event) {
  if (
    event.button === 0 &&
    state.boardPingActive &&
    !event.target.closest(".board-map-controls, .board-map-toolbar, .board-owlbear-dock, .board-assets-backdrop, .board-marker-card, input, label, select") &&
    (!event.target.closest("button") || event.target.closest(".board-token, .board-marker"))
  ) {
    if (typeof triggerBoardPingAtEvent === "function" && triggerBoardPingAtEvent(event)) return;
  }
  if (
    event.button === 0 &&
    state.boardRulerActive &&
    !event.target.closest(".board-map-controls, .board-map-toolbar, .board-owlbear-dock, .board-assets-backdrop, input, label, select")
  ) {
    startBoardRuler(event);
    return;
  }
  if (
    event.button !== 0 ||
    event.target.closest(".board-map-controls, .board-owlbear-dock, .board-assets-backdrop, button, input, label, select")
  ) {
    return;
  }
  const scroll = event.currentTarget;
  boardPanState = {
    scroll,
    startX: event.clientX,
    startY: event.clientY,
    scrollLeft: scroll.scrollLeft,
    scrollTop: scroll.scrollTop
  };
  scroll.classList.add("panning");
  document.addEventListener("pointermove", moveBoardMapPan);
  document.addEventListener("pointerup", stopBoardMapPan, { once: true });
  event.preventDefault();
}

function moveBoardMapPan(event) {
  if (!boardPanState) return;
  boardPanState.scroll.scrollLeft =
    boardPanState.scrollLeft - (event.clientX - boardPanState.startX);
  boardPanState.scroll.scrollTop =
    boardPanState.scrollTop - (event.clientY - boardPanState.startY);
}

function stopBoardMapPan() {
  document.removeEventListener("pointermove", moveBoardMapPan);
  boardPanState?.scroll.classList.remove("panning");
  boardPanState = null;
}

function moveBoardElement(event) {
  if (!boardDragState) return;
  const drag = boardDragState;
  if (drag.kind === "scene" || drag.kind === "branch") {
    const stageRect = drag.stage.getBoundingClientRect();
    const x = Math.max(0, Math.round(event.clientX - stageRect.left - drag.offsetX));
    const y = Math.max(0, Math.round(event.clientY - stageRect.top - drag.offsetY));
    drag.node.style.left = `${x}px`;
    drag.node.style.top = `${y}px`;
    drag.nextX = x;
    drag.nextY = y;
    if (Math.abs(event.movementX) + Math.abs(event.movementY) > 1) drag.moved = true;
    if (drag.kind === "scene") {
      const scene = state.scenes.find((entry) => entry.id === drag.id);
      if (scene) {
        if (drag.origX === undefined) {
          drag.origX = scene.flow_x;
          drag.origY = scene.flow_y;
        }
        scene.flow_x = x;
        scene.flow_y = y;
      }
    } else {
      const branch = (state.scene_branches || []).find((entry) => entry.id === drag.id);
      if (branch) {
        if (drag.origX === undefined) {
          drag.origX = branch.flow_x;
          drag.origY = branch.flow_y;
        }
        branch.flow_x = x;
        branch.flow_y = y;
      }
    }
    refreshBoardOverviewLinksSvg();
    return;
  }
  const dxPx = event.clientX - drag.startClientX;
  const dyPx = event.clientY - drag.startClientY;
  if (!drag.moved && Math.hypot(dxPx, dyPx) < 4) return;
  drag.moved = true;

  let x;
  let y;
  const liveStagePt = drag.grabStart && typeof resolveBoardStagePercentCoords === "function"
    ? resolveBoardStagePercentCoords(event, drag.stage)
    : null;
  if (liveStagePt && drag.grabStart) {
    x = Math.max(0, Math.min(100, drag.startX + (liveStagePt.xPct - drag.grabStart.xPct)));
    y = Math.max(0, Math.min(100, drag.startY + (liveStagePt.yPct - drag.grabStart.yPct)));
  } else {
    const delta = typeof computeBoardDeltaPercent === "function"
      ? computeBoardDeltaPercent(
        dxPx,
        dyPx,
        drag.stageW,
        drag.stageH,
        Boolean(state.boardDioramaMode),
        state.boardDioramaYaw || 0,
        state.boardDioramaTilt || 54
      )
      : { dxPct: (dxPx / drag.stageW) * 100, dyPct: (dyPx / drag.stageH) * 100 };
    x = Math.max(0, Math.min(100, drag.startX + delta.dxPct));
    y = Math.max(0, Math.min(100, drag.startY + delta.dyPct));
  }

  const scene = state.scenes.find((entry) => entry.id === state.boardSceneId);
  if (scene?.snap_to_grid && Number(scene.grid_size) > 0) {
    const gridSize = getBoardGridStep(scene);
    const liveStageW = Math.max(1, drag.stage?.offsetWidth || drag.stage?.clientWidth || drag.stageW);
    const liveStageH = Math.max(1, drag.stage?.offsetHeight || drag.stage?.clientHeight || drag.stageH);
    if (typeof snapPercentToBoardGridCell === "function") {
      const snapped = snapPercentToBoardGridCell(
        x,
        y,
        liveStageW,
        liveStageH,
        gridSize,
        Boolean(state.boardDioramaMode),
        state.boardDioramaTilt || 54
      );
      x = snapped.xPct;
      y = snapped.yPct;
    } else {
      const gridLayout = computeBoardGridLayout(liveStageW, liveStageH, gridSize, Boolean(state.boardDioramaMode), state.boardDioramaTilt || 54);
      const col = Math.max(0, Math.floor(((x / 100) * liveStageW) / gridLayout.cellW));
      const row = Math.max(0, Math.floor(((y / 100) * liveStageH) / gridLayout.cellH));
      x = Math.max(0, Math.min(100, (((col + 0.5) * gridLayout.cellW) / liveStageW) * 100));
      y = Math.max(0, Math.min(100, (((row + 0.5) * gridLayout.cellH) / liveStageH) * 100));
    }
  }

  drag.node.style.left = `${x}%`;
  drag.node.style.top = `${y}%`;
  if (state.boardDioramaMode) {
    drag.node.style.zIndex = String(getBoardDioramaZIndex(x, y, true, drag.kind === "marker"));
  }
  drag.nextX = x;
  drag.nextY = y;
  if (drag.kind === "token" || drag.kind === "prop") {
    const recTable = drag.kind === "token" ? "board_tokens" : "board_props";
    const movingRecord = (state[recTable] || []).find((entry) => entry.id === drag.id);
    if (movingRecord) {
      movingRecord.x = x;
      movingRecord.y = y;
    }
    if (typeof renderBoardFogCanvas === "function") {
      renderBoardFogCanvas(scene);
    }
  }
}

async function stopBoardElement() {
  document.removeEventListener("pointermove", moveBoardElement);
  document.removeEventListener("pointerup", stopBoardElement);
  document.removeEventListener("pointercancel", stopBoardElement);
  const drag = boardDragState;
  boardDragState = null;
  if (!drag || !drag.moved) return;
  boardLastDragAt = Date.now();
  if (drag.kind === "scene") {
    const scene = state.scenes.find((entry) => entry.id === drag.id);
    if (!scene) return;
    const previousX = drag.origX !== undefined ? drag.origX : scene.flow_x;
    const previousY = drag.origY !== undefined ? drag.origY : scene.flow_y;
    scene.flow_x = drag.nextX;
    scene.flow_y = drag.nextY;
    try {
      await api(`/api/scenes/${drag.id}`, "PUT", {
        flow_x: drag.nextX,
        flow_y: drag.nextY
      });
    } catch (error) {
      scene.flow_x = previousX;
      scene.flow_y = previousY;
      if (state.viewMode === "board") renderBoardWorkspace();
      throw error;
    }
    if (state.viewMode === "board") renderBoardWorkspace();
    return;
  }
  if (drag.kind === "branch") {
    const branch = (state.scene_branches || []).find((entry) => entry.id === drag.id);
    if (!branch) return;
    const previousX = drag.origX !== undefined ? drag.origX : branch.flow_x;
    const previousY = drag.origY !== undefined ? drag.origY : branch.flow_y;
    branch.flow_x = drag.nextX;
    branch.flow_y = drag.nextY;
    try {
      await api(`/api/scene_branches/${drag.id}`, "PUT", {
        flow_x: drag.nextX,
        flow_y: drag.nextY
      });
    } catch (error) {
      branch.flow_x = previousX;
      branch.flow_y = previousY;
      if (state.viewMode === "board") renderBoardWorkspace();
      throw error;
    }
    if (state.viewMode === "board") renderBoardWorkspace();
    return;
  }
  const table = drag.kind === "token" ? "board_tokens" : drag.kind === "prop" ? "board_props" : "board_markers";
  const record = (state[table] || []).find((entry) => entry.id === drag.id);
  if (!record) return;
  if (drag.id < 0) return;
  try {
    await api(`/api/${table}/${drag.id}`, "PUT", {
      x: drag.nextX,
      y: drag.nextY
    });
    record.x = drag.nextX;
    record.y = drag.nextY;
    if (drag.kind === "token") {
      boardTokenPersistedPositions.set(drag.id, {
        x: drag.nextX,
        y: drag.nextY
      });
    }
  } catch (error) {
    if (state.viewMode === "board") renderBoardWorkspace();
    throw error;
  }
}

async function addBoardToken(sceneId) {
  const value = $("boardEntitySelect").value;
  if (!value) {
    notifyUser("Selecione uma ficha para colocar no mapa.");
    return;
  }
  const [entityType, rawId] = value.split(":");
  const response = await api("/api/board_tokens", "POST", {
    scene_id: sceneId,
    entity_type: entityType,
    entity_id: Number(rawId),
    x: 50,
    y: 50
  });
  state.board_tokens.push({
    id: response.id,
    scene_id: sceneId,
    entity_type: entityType,
    entity_id: Number(rawId),
    x: 50,
    y: 50,
    locked: 0,
    has_custom_image: 0
  });
  state.boardSelection = { type: "token", id: response.id };
  if (state.viewMode === "board") renderBoardWorkspace();
}

async function addBoardMarker(sceneId) {
  const value = $("boardMarkerSelect").value;
  if (!value) {
    notifyUser("Selecione uma cena, ponto de interesse ou pista.");
    return;
  }
  const [targetType, rawId] = value.split(":");
  const targetId = Number(rawId);
  if (targetType === "poi") {
    const poi = (state.pois || []).find((entry) => Number(entry.id) === targetId);
    if (!poi || Number(poi.scene_id) !== Number(sceneId)) {
      notifyUser("Este ponto de interesse não pertence à cena atual.");
      return;
    }
  } else if (targetType === "item") {
    const item = (state.items || []).find((entry) => Number(entry.id) === targetId);
    if (!item || Number(item.scene_id) !== Number(sceneId)) {
      notifyUser("Esta pista não pertence à cena atual.");
      return;
    }
  }
  const response = await api("/api/board_markers", "POST", {
    scene_id: sceneId,
    target_type: targetType,
    target_id: targetId,
    x: 50,
    y: 50
  });
  state.board_markers.push({
    id: response.id,
    scene_id: sceneId,
    target_type: targetType,
    target_id: Number(rawId),
    x: 50,
    y: 50,
    locked: 0,
    label: ""
  });
  state.boardSelection = { type: "marker", id: response.id };
  if (state.viewMode === "board") renderBoardWorkspace();
}

async function deleteBoardRecord(table, id) {
  await api(`/api/${table}/${id}`, "DELETE");
  state[table] = state[table].filter((record) => record.id !== id);
  state.boardSelection = null;
  state.boardContextMenu = null;
  if (state.viewMode === "board") renderBoardWorkspace();
}

function sendBoardPresentation(action, extra = {}, { optionalReceiver = false } = {}) {
  if (!boardSyncChannel) {
    const message = "A janela de jogo não está disponível neste navegador.";
    setBoardPresentationStatus(message);
    if (!optionalReceiver) notifyUser(message);
    return;
  }
  if (action === "scene") {
    for (const [id, request] of boardPresentationRequests) {
      if (request.action === "scene" && request.optionalReceiver) {
        window.clearTimeout(request.timeout);
        boardPresentationRequests.delete(id);
      }
    }
  }
  const requestId = `${Date.now()}-${Math.random()}`;
  setBoardPresentationStatus("Enviando para o modo jogo…");
  const timeout = window.setTimeout(() => {
    boardPresentationRequests.delete(requestId);
    if (action === "video-control") {
      state.boardVideoPlayback = null;
      refreshBoardVideoControls();
    }
    const optionalTimeoutLabel = action === "media"
      ? "Exibindo no Modo jogo (sincronização remota ativa)."
      : action === "stop"
        ? "Transmissão retornou ao mapa."
        : "Cena alterada; nenhuma janela de jogo respondeu.";
    setBoardPresentationStatus(optionalReceiver
      ? optionalTimeoutLabel
      : "Nenhuma janela de jogo respondeu.");
    if (!optionalReceiver) {
      notifyUser("Nenhuma janela de jogo desta campanha respondeu. Abra o modo jogo e tente novamente.");
    }
  }, 4000);
  boardPresentationRequests.set(requestId, { timeout, action, optionalReceiver });
  if (action === "scene" && extra?.sceneId) {
    publishBoardLiveStateRemote({ sceneId: Number(extra.sceneId) }, true);
  }
  boardSyncChannel.postMessage({
    type: "presentation",
    campaignId: state.activeCampaignId,
    requestId,
    action,
    ...extra
  });
}

function sendBoardSilentSync(action, extra = {}) {
  const allowFromGameMode = action === "dice-roll" || action === "dice-clear";
  if (typeof boardSyncChannel === "undefined" || !boardSyncChannel || !state.activeCampaignId) return;
  if (state.boardGameMode && !allowFromGameMode) return;
  boardSyncChannel.postMessage({
    type: "presentation",
    campaignId: state.activeCampaignId,
    silent: true,
    action,
    ...extra
  });
}

function publishBoardLiveStateRemote(patch, immediate = false) {
  if (state.boardGameMode || typeof api !== "function" || !state.activeCampaignId) return;
  const campId = state.activeCampaignId;
  const sendNow = () => {
    boardLiveRemoteTimer = null;
    try {
      Promise.resolve(api(`/api/campaigns/${campId}/live_state`, "POST", patch)).catch(() => {});
    } catch {
      // Ignora em ambientes de teste sem API remota
    }
  };
  if (immediate || typeof window === "undefined" || typeof window.setTimeout !== "function") {
    if (boardLiveRemoteTimer && typeof window !== "undefined") {
      window.clearTimeout?.(boardLiveRemoteTimer);
      boardLiveRemoteTimer = null;
    }
    sendNow();
    return;
  }
  if (boardLiveRemoteTimer) window.clearTimeout?.(boardLiveRemoteTimer);
  boardLiveRemoteTimer = window.setTimeout(sendNow, 110);
}

function publishBoardDioramaSync(immediate = false) {
  if (state.boardGameMode) return;
  const payload = {
    dioramaMode: Boolean(state.boardDioramaMode),
    yaw: typeof normalizeBoardYaw === "function" ? normalizeBoardYaw(state.boardDioramaYaw) : (Number(state.boardDioramaYaw) || 0),
    tilt: typeof clampBoardTilt === "function" ? clampBoardTilt(state.boardDioramaTilt) : (Number(state.boardDioramaTilt) || 54)
  };
  const emit = () => {
    boardDioramaSyncTimer = null;
    sendBoardSilentSync("diorama-sync", payload);
  };
  publishBoardLiveStateRemote({
    sceneId: state.boardSceneId,
    dioramaMode: payload.dioramaMode,
    dioramaYaw: payload.yaw,
    dioramaTilt: payload.tilt
  }, immediate);
  if (immediate || typeof window === "undefined" || typeof window.setTimeout !== "function") {
    if (boardDioramaSyncTimer && typeof window !== "undefined") {
      window.clearTimeout?.(boardDioramaSyncTimer);
      boardDioramaSyncTimer = null;
    }
    emit();
    return;
  }
  if (boardDioramaSyncTimer) return;
  boardDioramaSyncTimer = window.setTimeout(emit, 24);
}

function publishBoardRulerSync(immediate = false) {
  if (state.boardGameMode) return;
  const active = Boolean(state.boardRulerActive && state.boardRulerStart && state.boardRulerCurrent);
  const rulerPayload = {
    sceneId: state.boardSceneId,
    active,
    start: active ? { ...state.boardRulerStart } : null,
    current: active ? { ...state.boardRulerCurrent } : null
  };
  const emit = () => {
    boardRulerSyncTimer = null;
    sendBoardSilentSync("ruler-sync", rulerPayload);
  };
  publishBoardLiveStateRemote({ ruler: active ? rulerPayload : null }, immediate);
  if (immediate || typeof window === "undefined" || typeof window.setTimeout !== "function") {
    if (boardRulerSyncTimer && typeof window !== "undefined") {
      window.clearTimeout?.(boardRulerSyncTimer);
      boardRulerSyncTimer = null;
    }
    emit();
    return;
  }
  if (boardRulerSyncTimer) return;
  boardRulerSyncTimer = window.setTimeout(emit, 24);
}

function publishBoardGridSync(scene = null) {
  if (state.boardGameMode) return;
  const target = scene || state.scenes.find((entry) => entry.id === state.boardSceneId);
  if (!target) return;
  sendBoardSilentSync("grid-sync", {
    sceneId: target.id,
    gridEnabled: Number(target.grid_enabled) === 1 ? 1 : 0,
    gridSize: Math.max(8, Math.min(256, Math.round(Number(target.grid_size) || 48))),
    gridMeters: getBoardGridMeters(target),
    snapToGrid: Number(target.snap_to_grid) === 1 ? 1 : 0
  });
}

function publishBoardLiveState() {
  if (state.boardGameMode || state.viewMode !== "board" || state.boardMode !== "map") return;
  publishBoardDioramaSync(true);
  publishBoardGridSync();
  publishBoardRulerSync(true);
}

function setBoardMediaTransferStatus(kind, message) {
  if (!state.boardMediaTransferStatus || typeof state.boardMediaTransferStatus !== "object") {
    state.boardMediaTransferStatus = { video: "", image: "" };
  }
  state.boardMediaTransferStatus[kind === "video" ? "video" : "image"] = message;
  const targetId = kind === "video" ? "boardVideoPresentationStatus" : "boardImagePresentationStatus";
  const statusEl = $(targetId);
  if (statusEl) statusEl.textContent = message;
}

function setBoardVideoUploadUi(uploading) {
  state.boardVideoUploading = Boolean(uploading);
  const input = $("boardVideoFile");
  if (input && "disabled" in input) input.disabled = state.boardVideoUploading;
  const btn = $("boardVideoSaveBtn");
  if (btn) {
    btn.disabled = state.boardVideoUploading;
    btn.classList?.toggle("is-loading", state.boardVideoUploading);
    btn.innerHTML = state.boardVideoUploading
      ? `<span class="board-btn-spinner" aria-hidden="true"></span><span>Enviando vídeo...</span>`
      : `+ Salvar vídeo`;
  }
}

function setBoardMediaDownloadUi(mediaId, downloading) {
  if (!state.boardDownloadingMediaIds || typeof state.boardDownloadingMediaIds !== "object") {
    state.boardDownloadingMediaIds = {};
  }
  if (downloading) {
    state.boardDownloadingMediaIds[mediaId] = true;
  } else {
    delete state.boardDownloadingMediaIds[mediaId];
  }
  if (typeof document?.querySelectorAll !== "function") return;
  document.querySelectorAll(`[data-media-download-id="${mediaId}"]`).forEach((btn) => {
    btn.disabled = Boolean(downloading);
    btn.classList?.toggle("is-loading", Boolean(downloading));
    btn.innerHTML = downloading
      ? `<span class="board-btn-spinner" aria-hidden="true"></span>`
      : "↓";
    btn.title = downloading ? "Baixando mídia..." : "Baixar mídia";
  });
}

function inferBoardVideoMime(file) {
  const rawType = String(file?.type || "").trim().toLowerCase();
  if (["image/png", "image/jpeg", "image/webp"].includes(rawType)) return "";
  if (rawType === "video/mp4" || rawType === "video/webm") return rawType;
  if (!rawType || rawType === "application/octet-stream" || rawType === "video/x-m4v") {
    const ext = String(file?.name || "").trim().split(".").pop().toLowerCase();
    if (ext === "mp4" || ext === "m4v") return "video/mp4";
    if (ext === "webm") return "video/webm";
  }
  return "";
}

function triggerBoardDownloadLink(href, filename) {
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  if (link.style) link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function setBoardPresentationStatus(message) {
  state.boardPresentationStatus = message;
  const status = $("boardPresentationStatus");
  if (status) status.textContent = message;
  for (const id of ["boardVideoPresentationStatus", "boardImagePresentationStatus", "boardImpactPresentationStatus"]) {
    const mediaStatus = $(id);
    if (mediaStatus) mediaStatus.textContent = message;
  }
}

function acknowledgeBoardPresentation(message) {
  const request = boardPresentationRequests.get(message.requestId);
  if (!request) return;
  window.clearTimeout(request.timeout);
  boardPresentationRequests.delete(message.requestId);
  if (message.error) {
    if (message.errorCode === "autoplay-blocked") {
      setBoardPresentationStatus(message.error);
      return;
    }
    setBoardPresentationStatus("Falha ao enviar para a janela de jogo.");
    notifyUser(`Não foi possível apresentar na janela de jogo: ${message.error}`);
    return;
  }
  if (request.action === "video-control" && state.boardVideoPlayback?.needsUserGesture) return;
  const labels = {
    scene: "Cena exibida no modo jogo.",
    media: "Mídia exibida no modo jogo.",
    stop: "Modo jogo voltou ao mapa.",
    "video-control": "Controle do vídeo atualizado."
  };
  setBoardPresentationStatus(labels[request.action]);
}

async function addSceneMedia(sceneId, kind) {
  if (kind !== "video" && kind !== "image") {
    notifyUser("Tipo de mídia inválido.");
    return;
  }
  const input = $(kind === "video" ? "boardVideoFile" : "boardImageFile");
  const files = Array.from(input?.files || []);
  if (!files.length) {
    const msg = "Selecione uma imagem ou vídeo.";
    setBoardMediaTransferStatus(kind, msg);
    notifyUser(msg);
    return;
  }
  if (kind === "video") {
    const file = files[0];
    const title = file.name.trim();
    if (!title || Array.from(title).length > 200) {
      const msg = "O nome do arquivo deve ter de 1 a 200 caracteres. Renomeie o arquivo e tente novamente.";
      setBoardMediaTransferStatus("video", msg);
      notifyUser(msg);
      return;
    }
    const videoMime = inferBoardVideoMime(file);
    if (!videoMime) {
      const msg = "Selecione um vídeo MP4 ou WebM.";
      setBoardMediaTransferStatus("video", msg);
      notifyUser(msg);
      return;
    }
    const maxSizeMb = 4096;
    const maxBytes = maxSizeMb * 1024 * 1024;
    if (file.size > maxBytes || !file.size) {
      const msg = `O arquivo deve ter no máximo ${maxSizeMb} MB e não pode estar vazio.`;
      setBoardMediaTransferStatus("video", msg);
      notifyUser(msg);
      return;
    }
    setBoardVideoUploadUi(true);
    setBoardMediaTransferStatus("video", "Enviando vídeo...");
    try {
      const params = new URLSearchParams({ scene_id: String(sceneId), title });
      await api(`/api/scene_media/video?${params}`, "POST", file, videoMime);
      try { if (input) input.value = ""; } catch {}
      setBoardMediaTransferStatus("video", "Vídeo salvo na cena.");
      await loadAllData();
    } catch (error) {
      const errMsg = `Não foi possível adicionar a mídia: ${error.message}`;
      setBoardMediaTransferStatus("video", errMsg);
      notifyUser(errMsg);
    } finally {
      setBoardVideoUploadUi(false);
    }
    return;
  }

  const targetLayer = getBoardActiveLayer();
  const targetFolder = state.boardImageFolder && !["__all__", "__none__"].includes(state.boardImageFolder)
    ? state.boardImageFolder
    : "";
  let uploadedAny = false;
  try {
    for (const file of files) {
      const title = file.name.trim();
      if (!title || Array.from(title).length > 200) {
        const msg = "O nome do arquivo deve ter de 1 a 200 caracteres. Renomeie o arquivo e tente novamente.";
        setBoardMediaTransferStatus("image", msg);
        notifyUser(msg);
        return;
      }
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
        const msg = "Selecione uma imagem PNG, JPEG ou WebP.";
        setBoardMediaTransferStatus("image", msg);
        notifyUser(msg);
        return;
      }
      if (file.size > BOARD_MAX_IMAGE_BYTES || !file.size) {
        const msg = `O arquivo deve ter no máximo ${BOARD_MAX_IMAGE_MB} MB e não pode estar vazio.`;
        setBoardMediaTransferStatus("image", msg);
        notifyUser(msg);
        return;
      }
      const dataUrl = await readBoardImage(file);
      const created = await api("/api/scene_media", "POST", {
        scene_id: sceneId, title, kind: "image", folder: targetFolder, layer: targetLayer, data_url: dataUrl
      });
      if (created?.id && Array.isArray(state.scene_media)) {
        state.scene_media.push({
          id: created.id,
          scene_id: sceneId,
          title,
          kind: "image",
          folder: targetFolder,
          layer: targetLayer
        });
        if (!state.boardSceneAssets) state.boardSceneAssets = {};
        const assets = state.boardSceneAssets[sceneId] || { map_image_data: "", token_images: {}, prop_images: {}, media_images: {} };
        assets.media_images = { ...(assets.media_images || {}), [String(created.id)]: dataUrl };
        state.boardSceneAssets[sceneId] = assets;
        uploadedAny = true;
      } else {
        await loadAllData();
        return;
      }
    }
    if (uploadedAny) {
      try { input.value = ""; } catch {}
      setBoardMediaTransferStatus("image", "");
      if (state.viewMode === "board") renderBoardWorkspace();
    }
  } catch (error) {
    const errMsg = `Não foi possível adicionar a mídia: ${error.message}`;
    setBoardMediaTransferStatus("image", errMsg);
    notifyUser(errMsg);
  }
}

async function deleteSceneMedia(mediaId) {
  if (!(await confirmAction("Excluir esta mídia da cena?"))) return;
  try {
    await api(`/api/scene_media/${mediaId}`, "DELETE");
    await loadAllData();
  } catch (error) {
    notifyUser(`Não foi possível excluir a mídia: ${error.message}`);
  }
}

async function downloadSceneMedia(mediaId) {
  const knownMedia = (state.scene_media || []).find((entry) => entry.id === mediaId);
  let transferKind = knownMedia?.kind === "video" ? "video" : "image";
  setBoardMediaDownloadUi(mediaId, true);
  setBoardMediaTransferStatus(transferKind, transferKind === "video" ? "Baixando vídeo..." : "Baixando imagem...");
  try {
    const canBlobFetch = typeof fetch === "function" &&
      typeof URL !== "undefined" &&
      typeof URL.createObjectURL === "function";

    if (canBlobFetch && knownMedia?.kind === "image") {
      const cleanName = String(knownMedia.title || "imagem")
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
        .replace(/[. ]+$/g, "") || "imagem";
      const fileUrl = boardMediaUrl(`/api/scene_media/${mediaId}/file`);
      const urlObj = new URL(fileUrl, window?.location?.href || "http://127.0.0.1");
      urlObj.searchParams.set("download", "1");
      urlObj.searchParams.set("filename", cleanName);
      const headers = { "X-Requested-With": "EscudoDoMestre" };
      if (typeof EscudoAuth !== "undefined" && typeof EscudoAuth.getToken === "function") {
        const token = await EscudoAuth.getToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(urlObj.toString(), { headers, credentials: "same-origin" });
      if (!res.ok) throw new Error(`Não foi possível baixar a imagem (${res.status}).`);
      const contentType = String(res.headers?.get?.("content-type") || "").split(";")[0].trim().toLowerCase();
      const extMap = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
      const ext = extMap[contentType] || "png";
      const hasExt = contentType === "image/jpeg"
        ? /\.jpe?g$/i.test(cleanName)
        : cleanName.toLowerCase().endsWith(`.${ext}`);
      const downloadName = hasExt ? cleanName : `${cleanName}.${ext}`;
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      triggerBoardDownloadLink(blobUrl, downloadName);
      if (typeof URL.revokeObjectURL === "function") {
        (window?.setTimeout || setTimeout)(() => URL.revokeObjectURL(blobUrl), 15000);
      }
      setBoardMediaTransferStatus("image", "Download da imagem concluído.");
      return;
    }

    const media = await api(`/api/scene_media/${mediaId}`);
    const mime = media.video_mime || /^data:([^;,]+);base64,/.exec(media.data_url)?.[1];
    const extensions = {
      "video/mp4": "mp4", "video/webm": "webm",
      "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"
    };
    const extension = extensions[mime];
    const source = media.video_url
      ? boardMediaUrl(media.video_url)
      : (canBlobFetch && media.file_url ? boardMediaUrl(media.file_url) : media.data_url);
    if (!extension || !source) throw new Error("Formato de mídia inválido.");
    transferKind = mime.startsWith("video/") ? "video" : "image";
    setBoardMediaTransferStatus(transferKind, transferKind === "video" ? "Baixando vídeo..." : "Baixando imagem...");
    const name = media.title.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/g, "") || "midia";
    const hasExtension = mime === "image/jpeg"
      ? /\.jpe?g$/i.test(name)
      : name.toLowerCase().endsWith(`.${extension}`);
    const downloadName = hasExtension ? name : `${name}.${extension}`;

    if (canBlobFetch && !source.startsWith("data:")) {
      const urlObj = new URL(source, window?.location?.href || "http://127.0.0.1");
      urlObj.searchParams.set("download", "1");
      urlObj.searchParams.set("filename", downloadName);
      const headers = { "X-Requested-With": "EscudoDoMestre" };
      if (typeof EscudoAuth !== "undefined" && typeof EscudoAuth.getToken === "function") {
        const token = await EscudoAuth.getToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(urlObj.toString(), { headers, credentials: "same-origin" });
      if (!res.ok) {
        let errorMsg = `Não foi possível baixar a mídia (${res.status}).`;
        try {
          const payload = await res.json();
          if (payload?.error) errorMsg = payload.error;
        } catch {}
        throw new Error(errorMsg);
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      triggerBoardDownloadLink(blobUrl, downloadName);
      if (typeof URL.revokeObjectURL === "function") {
        (window?.setTimeout || setTimeout)(() => URL.revokeObjectURL(blobUrl), 15000);
      }
    } else {
      triggerBoardDownloadLink(source, downloadName);
    }
    setBoardMediaTransferStatus(
      transferKind,
      transferKind === "video" ? "Download do vídeo concluído." : "Download da imagem concluído."
    );
  } catch (error) {
    const errMsg = `Não foi possível baixar a mídia: ${error.message}`;
    setBoardMediaTransferStatus(transferKind, errMsg);
    notifyUser(errMsg);
  } finally {
    setBoardMediaDownloadUi(mediaId, false);
  }
}

function presentSceneMedia(mediaId) {
  const fitMode = state.boardImpactFitMode === "cover" ? "cover" : "contain";
  state.boardActivePresentation = { mediaId: Number(mediaId), fitMode };
  sendBoardPresentation("media", { mediaId: Number(mediaId), fitMode }, { optionalReceiver: true });
  publishBoardLiveStateRemote({
    sceneId: state.boardSceneId,
    presentation: { mediaId: Number(mediaId), fitMode }
  }, true);
  if (state.viewMode === "board" && state.boardToolbarTab === "image") {
    if (!refreshBoardImpactImagesPanelDom()) {
      refreshBoardWorkspacePreservingFocus();
    }
  }
}

function stopBoardPresentation() {
  state.boardActivePresentation = null;
  sendBoardPresentation("stop", {}, { optionalReceiver: true });
  publishBoardLiveStateRemote({ presentation: null }, true);
  if (state.viewMode === "board" && state.boardToolbarTab === "image") {
    if (!refreshBoardImpactImagesPanelDom()) {
      refreshBoardWorkspacePreservingFocus();
    }
  }
}

function requestBoardVideoState() {
  boardSyncChannel?.postMessage({
    type: "presentation-video-query", campaignId: state.activeCampaignId
  });
}

function renderBoardVideoControls() {
  const video = state.boardVideoPlayback;
  if (!video || video.campaignId !== state.activeCampaignId) {
    return `<p class="board-muted">Nenhum vídeo ativo no modo jogo.</p>`;
  }
  const title = state.scene_media.find((media) => media.id === video.mediaId)?.title || "Vídeo";
  const volume = Math.round(video.volume * 100);
  return `
    <div class="board-video-controls">
      <strong>Reprodução · ${esc(title)}</strong>
      ${video.needsUserGesture ? `<p class="board-video-notice" role="status">${video.playbackBlocked ? "O navegador bloqueou a reprodução. Clique em “Reproduzir vídeo” na janela de jogo." : "O navegador bloqueou o som. Clique em “Ativar som” na janela de jogo."}</p>` : ""}
      <div class="board-video-buttons">
        <button type="button" onclick="controlBoardVideo('${video.paused ? "play" : "pause"}')">${video.paused ? "Reproduzir" : "Pausar"}</button>
        <button type="button" aria-pressed="${video.loop}" onclick="controlBoardVideo('loop', ${!video.loop})">Loop ${video.loop ? "ativado" : "desativado"}</button>
      </div>
      <label for="boardVideoVolume">Volume · <span id="boardVideoVolumeLabel">${volume}%</span></label>
      <input id="boardVideoVolume" type="range" min="0" max="100" step="1" value="${volume}"
        oninput="$('boardVideoVolumeLabel').textContent = this.value + '%'"
        onchange="controlBoardVideo('volume', Number(this.value) / 100)" />
    </div>`;
}

function refreshBoardVideoControls() {
  const controls = $("boardVideoControls");
  if (controls) controls.innerHTML = renderBoardVideoControls();
}

function updateBoardVideoPlayback(message) {
  if (message.campaignId !== state.activeCampaignId) return;
  const wasBlocked = state.boardVideoPlayback?.needsUserGesture;
  state.boardVideoPlayback = message.video ? { ...message.video, campaignId: message.campaignId } : null;
  refreshBoardVideoControls();
  if (message.video?.needsUserGesture) {
    setBoardPresentationStatus(message.video.playbackBlocked
      ? "O navegador bloqueou a reprodução. Clique em “Reproduzir vídeo” na janela de jogo."
      : "O navegador bloqueou o som. Clique em “Ativar som” na janela de jogo.");
  } else if (wasBlocked && message.video) {
    setBoardPresentationStatus("Reprodução liberada na janela de jogo.");
  }
}

function controlBoardVideo(command, value = null) {
  const video = state.boardVideoPlayback;
  if (!video || video.campaignId !== state.activeCampaignId) return;
  sendBoardPresentation("video-control", { mediaId: video.mediaId, command, value });
}

function publishBoardVideoState() {
  boardSyncChannel?.postMessage({
    type: "presentation-video-state",
    campaignId: state.activeCampaignId,
    video: boardActiveVideo ? {
      mediaId: boardActiveVideoId,
      paused: boardActiveVideo.paused,
      loop: boardActiveVideo.loop,
      volume: boardActiveVideo.volume,
      needsUserGesture: boardVideoNeedsGesture,
      playbackBlocked: boardVideoPlaybackBlocked
    } : null
  });
}

function clearBoardPresentation() {
  boardActiveVideo = null;
  boardActiveVideoId = null;
  boardVideoNeedsGesture = false;
  boardVideoPlaybackBlocked = false;
  document.getElementById("boardPresentation")?.remove();
  publishBoardVideoState();
}

function showBoardVideoUnlock(video, playbackBlocked = false) {
  if (boardActiveVideo !== video) return;
  const overlay = document.getElementById("boardPresentation");
  if (!overlay) return;
  boardVideoNeedsGesture = true;
  boardVideoPlaybackBlocked = playbackBlocked;
  publishBoardVideoState();
  const existing = overlay.querySelector(".board-video-unlock");
  if (existing) {
    existing.textContent = playbackBlocked ? "Reproduzir vídeo" : "Ativar som";
    return;
  }
  const play = document.createElement("button");
  play.type = "button";
  play.className = "board-video-unlock";
  play.textContent = playbackBlocked ? "Reproduzir vídeo" : "Ativar som";
  play.onclick = async () => {
    video.muted = false;
    try {
      await video.play();
      if (boardActiveVideo !== video) return;
      boardVideoNeedsGesture = false;
      boardVideoPlaybackBlocked = false;
      play.remove();
      publishBoardVideoState();
    } catch (error) {
      video.muted = true;
      publishBoardVideoState();
      play.textContent = error.name === "NotAllowedError"
        ? "O navegador ainda bloqueia o som. Clique para tentar novamente."
        : `Não foi possível ativar o som: ${error.message}`;
    }
  };
  overlay.appendChild(play);
}

async function playBoardVideo(video) {
  try {
    await video.play();
  } catch (error) {
    if (error.name !== "NotAllowedError" || boardActiveVideo !== video) throw error;
    video.muted = true;
    try {
      await video.play();
    } catch (mutedError) {
      if (mutedError.name === "NotAllowedError") showBoardVideoUnlock(video, true);
      throw mutedError;
    }
    showBoardVideoUnlock(video);
  }
}

async function handleBoardPresentation(message) {
  if (message.campaignId !== state.activeCampaignId) return;
  const acknowledge = (error = "", errorCode = "") => boardSyncChannel?.postMessage({
    type: "presentation-ack", requestId: message.requestId, error, errorCode
  });
  if (message.action === "video-control") {
    if (!boardActiveVideo || boardActiveVideoId !== message.mediaId) {
      acknowledge("Este vídeo não está mais ativo no modo jogo.");
      return;
    }
    const video = boardActiveVideo;
    try {
      if (message.command === "play") await playBoardVideo(video);
      else if (message.command === "pause") boardActiveVideo.pause();
      else if (message.command === "loop" && typeof message.value === "boolean") {
        boardActiveVideo.loop = message.value;
      } else if (message.command === "volume" && typeof message.value === "number" &&
                 Number.isFinite(message.value) && message.value >= 0 && message.value <= 1) {
        boardActiveVideo.volume = message.value;
      } else {
        throw new Error("Comando de vídeo inválido.");
      }
      publishBoardVideoState();
      acknowledge();
    } catch (error) {
      if (message.command === "play" && error.name === "NotAllowedError" &&
          boardActiveVideo === video) {
        showBoardVideoUnlock(video, true);
        acknowledge("O navegador bloqueou a reprodução. Clique em “Reproduzir vídeo” na janela de jogo.", "autoplay-blocked");
      } else {
        acknowledge(error.message || "Não foi possível controlar o vídeo.");
      }
    }
    return;
  }
  if (message.action === "diorama-sync") {
    const modeChanged = Boolean(state.boardDioramaMode) !== Boolean(message.dioramaMode);
    state.boardDioramaMode = Boolean(message.dioramaMode);
    if (message.yaw !== undefined) {
      state.boardDioramaYaw = typeof normalizeBoardYaw === "function" ? normalizeBoardYaw(message.yaw) : (Number(message.yaw) || 0);
    }
    if (message.tilt !== undefined) {
      state.boardDioramaTilt = typeof clampBoardTilt === "function" ? clampBoardTilt(message.tilt) : (Number(message.tilt) || 54);
    }
    const workspace = typeof document !== "undefined" ? document.querySelector?.(".board-scene-workspace") : null;
    const canvas = typeof document !== "undefined" ? document.getElementById?.("boardMapCanvas") : null;
    const ground = typeof document !== "undefined" ? document.getElementById?.("boardMapGround") : null;
    const stage = typeof document !== "undefined" ? document.getElementById?.("boardMapStage") : null;
    if (workspace && canvas && ground && stage && !modeChanged) {
      applyBoardDioramaVars();
    } else if (state.viewMode === "board" && state.boardMode === "map") {
      renderBoardWorkspace();
    }
    return;
  }
  if (message.action === "grid-sync") {
    const targetSceneId = Number(message.sceneId || state.boardSceneId);
    const targetScene = state.scenes.find((entry) => entry.id === targetSceneId);
    if (!targetScene) return;
    if (message.gridEnabled !== undefined) targetScene.grid_enabled = Number(message.gridEnabled) ? 1 : 0;
    if (message.gridSize !== undefined) {
      const parsedSize = Math.round(Number(message.gridSize));
      targetScene.grid_size = Number.isFinite(parsedSize) ? Math.max(8, Math.min(256, parsedSize)) : 48;
    }
    if (message.gridMeters !== undefined) {
      targetScene.grid_meters = getBoardGridMeters({ grid_meters: message.gridMeters });
    }
    if (message.snapToGrid !== undefined) targetScene.snap_to_grid = Number(message.snapToGrid) ? 1 : 0;
    if (Number(state.boardSceneId) === targetSceneId) {
      syncBoardGridDom(targetScene);
    }
    return;
  }
  if (message.action === "ruler-sync") {
    if (message.sceneId && Number(message.sceneId) !== Number(state.boardSceneId)) return;
    if (message.active && message.start && message.current) {
      state.boardSyncedRuler = {
        sceneId: Number(message.sceneId || state.boardSceneId),
        start: { xPct: Number(message.start.xPct) || 0, yPct: Number(message.start.yPct) || 0 },
        current: { xPct: Number(message.current.xPct) || 0, yPct: Number(message.current.yPct) || 0 }
      };
    } else {
      state.boardSyncedRuler = null;
    }
    refreshBoardRulerOverlay();
    return;
  }
  if (message.action === "dice-roll") {
    if (message.roll && typeof message.roll === "object") {
      if (message.roll.rollId && boardSeenRollIds.has(message.roll.rollId)) return;
      showBoardStageDicePayload(message.roll, false, false);
    }
    return;
  }
  if (message.action === "dice-clear") {
    clearBoardStageDice(false);
    return;
  }
  if (message.action === "ping") {
    if (message.ping && typeof showBoardPing === "function") {
      if (!message.ping.sceneId || Number(message.ping.sceneId) === Number(state.boardSceneId)) {
        showBoardPing(message.ping, { broadcast: false, persistRemote: false });
      }
    }
    return;
  }
  if (message.action === "draw-sync") {
    const targetScene = state.scenes.find((entry) => entry.id === Number(message.sceneId));
    if (targetScene && typeof message.drawings_json === "string") {
      targetScene.drawings_json = message.drawings_json;
      if (Number(state.boardSceneId) === targetScene.id && typeof refreshBoardDrawingsDom === "function") {
        refreshBoardDrawingsDom(targetScene);
      }
    }
    return;
  }
  if (message.action === "fog-sync") {
    const targetScene = state.scenes.find((entry) => entry.id === Number(message.sceneId));
    if (targetScene && typeof message.fog_json === "string") {
      targetScene.fog_json = message.fog_json;
      if (Number(state.boardSceneId) === targetScene.id && typeof renderBoardFogCanvas === "function") {
        renderBoardFogCanvas(targetScene);
      }
    }
    return;
  }
  if (message.action === "light-sync") {
    const isProp = message.itemKind === "prop" || (message.propId && !message.tokenId);
    const targetItem = isProp
      ? (state.board_props || []).find((entry) => entry.id === Number(message.propId || message.tokenId))
      : (state.board_tokens || []).find((entry) => entry.id === Number(message.tokenId));
    if (targetItem && typeof message.light_json === "string") {
      targetItem.light_json = message.light_json;
      if (Number(state.boardSceneId) === Number(message.sceneId) && typeof renderBoardFogCanvas === "function") {
        renderBoardFogCanvas();
      }
    }
    return;
  }
  const sequence = ++boardPresentationSequence;
  if (message.action === "scene") {
    const scene = state.scenes.find((entry) =>
      entry.id === message.sceneId && entry.campaign_id === message.campaignId
    );
    if (!scene) {
      acknowledge("A cena escolhida não foi encontrada na janela de jogo. Atualize as duas janelas.");
      return;
    }
    clearBoardPresentation();
    const url = new URL(window.location.href);
    url.searchParams.set("board_game_scene", String(scene.id));
    window.history.replaceState(null, "", url.toString());
    state.boardSceneId = scene.id;
    state.activeSceneId = scene.id;
    state.boardSelection = null;
    state.boardSyncedRuler = null;
    state.boardZoom = 1;
    renderAll();
    acknowledge();
    return;
  }
  if (message.action === "stop") {
    clearBoardPresentation();
    acknowledge();
    return;
  }
  if (message.action !== "media") return;
  try {
    const media = await api(`/api/scene_media/${message.mediaId}`);
    if (sequence !== boardPresentationSequence) {
      acknowledge("A apresentação foi substituída por outra ação.");
      return;
    }
    if (!state.scenes.some((scene) =>
      scene.id === media.scene_id && scene.campaign_id === message.campaignId
    )) throw new Error("A mídia não pertence à campanha apresentada.");
    clearBoardPresentation();
    const overlay = document.createElement("div");
    overlay.id = "boardPresentation";
    overlay.className = `board-presentation${message.fitMode === "cover" ? " is-cover" : ""}`;
    const element = document.createElement(media.kind === "video" ? "video" : "img");
    element.src = media.video_url ? boardMediaUrl(media.video_url) : media.data_url;
    if (media.kind === "video") {
      boardActiveVideo = element;
      boardActiveVideoId = media.id;
      element.playsInline = true;
      for (const event of ["play", "pause", "volumechange"]) {
        element.addEventListener(event, () => {
          if (boardActiveVideo === element) {
            if (event === "play" && !element.muted) {
              boardVideoNeedsGesture = false;
              boardVideoPlaybackBlocked = false;
              overlay.querySelector(".board-video-unlock")?.remove();
            }
            publishBoardVideoState();
          }
        });
      }
      element.addEventListener("ended", () => {
        if (boardActiveVideo === element && !element.loop) clearBoardPresentation();
      });
      element.addEventListener("error", () => {
        if (boardActiveVideo === element) {
          boardActiveVideo = null;
          boardActiveVideoId = null;
          boardVideoNeedsGesture = false;
          boardVideoPlaybackBlocked = false;
          publishBoardVideoState();
        }
        overlay.textContent = "Não foi possível reproduzir este vídeo.";
      }, { once: true });
    } else {
      element.alt = media.title;
    }
    overlay.appendChild(element);
    document.body.appendChild(overlay);
    if (boardActiveVideo === element) publishBoardVideoState();
    acknowledge();
    if (media.kind === "video") {
      try {
        await playBoardVideo(element);
      } catch (error) {
        if (error.name === "AbortError" || boardActiveVideo !== element) return;
        if (error.name !== "NotAllowedError") {
          boardActiveVideo = null;
          boardActiveVideoId = null;
          boardVideoNeedsGesture = false;
          boardVideoPlaybackBlocked = false;
          publishBoardVideoState();
          overlay.textContent = `Não foi possível reproduzir o vídeo: ${error.message}`;
        }
      }
    }
  } catch (error) {
    acknowledge(error.message);
    notifyUser(`Não foi possível apresentar a mídia: ${error.message}`);
  }
}

function syncBoardGridDom(scene) {
  if (!scene) return;
  const enabled = Number(scene.grid_enabled) === 1;
  const gridEl = typeof document !== "undefined" ? document.getElementById?.("boardStageGrid") : null;
  if (gridEl) gridEl.hidden = !enabled;
  const ground = typeof document !== "undefined" ? document.getElementById?.("boardMapGround") : null;
  if (ground) ground.classList.toggle("has-grid", enabled);
  const stage = typeof document !== "undefined" ? document.getElementById?.("boardMapStage") : null;
  if (stage) stage.classList.toggle("has-grid", enabled);
  const enabledInput = typeof document !== "undefined" ? document.getElementById?.("boardGridEnabledInput") : null;
  if (enabledInput) enabledInput.checked = enabled;
  const sizeInput = typeof document !== "undefined" ? document.getElementById?.("boardGridSizeInput") : null;
  if (sizeInput) sizeInput.value = String(Math.max(8, Math.min(256, Math.round(Number(scene.grid_size) || 48))));
  const metersInput = typeof document !== "undefined" ? document.getElementById?.("boardGridMetersInput") : null;
  if (metersInput) metersInput.value = String(getBoardGridMeters(scene));
  if (typeof fitBoardMapImage === "function" && typeof window !== "undefined" && typeof document !== "undefined" && document.querySelector?.(".board-map-scroll")) {
    fitBoardMapImage();
  }
  refreshBoardRulerOverlay();
}

async function updateBoardSettings(sceneId, field, value) {
  const scene = state.scenes.find((entry) => entry.id === sceneId);
  if (!scene || state.boardGameMode) return;
  const prevGridEnabled = scene.grid_enabled;
  const prevGridSize = scene.grid_size;
  const prevGridMeters = scene.grid_meters;
  const prevSnap = scene.snap_to_grid;
  const payload = {};
  if (field === "grid_size") {
    const parsed = Math.round(Number(value));
    const clamped = Number.isFinite(parsed) ? Math.max(8, Math.min(256, parsed)) : 48;
    payload.grid_size = clamped;
    payload.grid_enabled = 1;
    scene.grid_size = clamped;
    scene.grid_enabled = 1;
  } else if (field === "grid_meters") {
    const normalized = getBoardGridMeters({ grid_meters: value });
    payload.grid_meters = normalized;
    scene.grid_meters = normalized;
  } else {
    const flag = Number(value) ? 1 : 0;
    payload[field] = flag;
    scene[field] = flag;
  }
  syncBoardGridDom(scene);
  publishBoardGridSync(scene);
  try {
    await api(`/api/scenes/${sceneId}`, "PUT", payload);
  } catch (error) {
    scene.grid_enabled = prevGridEnabled;
    scene.grid_size = prevGridSize;
    scene.grid_meters = prevGridMeters;
    scene.snap_to_grid = prevSnap;
    syncBoardGridDom(scene);
    publishBoardGridSync(scene);
    notifyUser(error.message || "Não foi possível atualizar as configurações da grade.");
  }
}

async function setBoardGridToTokenSize(sceneId) {
  const scene = state.scenes.find((entry) => entry.id === sceneId);
  if (!scene || state.boardGameMode) return;
  const prevGridEnabled = scene.grid_enabled;
  const prevGridSize = scene.grid_size;
  const scale = Number(boardMapGridScale) > 0 ? Number(boardMapGridScale) : 1;
  const gridSize = Math.max(
    8,
    Math.min(256, Math.round(boardTokenBaseSize / scale))
  );
  scene.grid_size = gridSize;
  scene.grid_enabled = 1;
  syncBoardGridDom(scene);
  publishBoardGridSync(scene);
  try {
    await api(`/api/scenes/${sceneId}`, "PUT", {
      grid_size: gridSize,
      grid_enabled: 1
    });
  } catch (error) {
    scene.grid_enabled = prevGridEnabled;
    scene.grid_size = prevGridSize;
    syncBoardGridDom(scene);
    publishBoardGridSync(scene);
    notifyUser(error.message || "Não foi possível ajustar a grade ao tamanho do token.");
  }
}

async function uploadBoardMap(event, sceneId) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    notifyUser("Escolha um mapa no formato PNG, JPEG ou WebP.");
    event.target.value = "";
    return;
  }
  if (file.size > BOARD_MAX_IMAGE_BYTES) {
    notifyUser(`O mapa deve ter no máximo ${BOARD_MAX_IMAGE_MB} MB.`);
    event.target.value = "";
    return;
  }
  let dataUrl;
  try {
    dataUrl = await readBoardImage(file);
  } catch (error) {
    notifyUser(error.message);
    return;
  }
  await api(`/api/scenes/${sceneId}`, "PUT", { map_image_data: dataUrl });
  const scene = state.scenes.find((entry) => entry.id === sceneId);
  if (scene) scene.has_map = 1;
  state.boardSceneAssets[sceneId] = {
    ...(state.boardSceneAssets[sceneId] || {}),
    loading: false,
    map_image_data: dataUrl
  };
  if (state.viewMode === "board") renderBoardWorkspace();
}

async function clearBoardMap(sceneId) {
  await api(`/api/scenes/${sceneId}`, "PUT", { map_image_data: "" });
  const scene = state.scenes.find((entry) => entry.id === sceneId);
  if (scene) scene.has_map = 0;
  state.boardSceneAssets[sceneId] = {
    ...(state.boardSceneAssets[sceneId] || {}),
    loading: false,
    map_image_data: ""
  };
  if (state.viewMode === "board") renderBoardWorkspace();
}

async function uploadBoardTokenImage(event, tokenId) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    notifyUser("Escolha uma imagem no formato PNG, JPEG ou WebP.");
    event.target.value = "";
    return;
  }
  if (file.size > BOARD_MAX_IMAGE_BYTES) {
    notifyUser(`A imagem do token deve ter no máximo ${BOARD_MAX_IMAGE_MB} MB.`);
    event.target.value = "";
    return;
  }
  let dataUrl;
  try {
    dataUrl = await readBoardImage(file);
  } catch (error) {
    notifyUser(error.message);
    return;
  }
  await api(`/api/board_tokens/${tokenId}`, "PUT", { image_data: dataUrl });
  const token = state.board_tokens.find((entry) => entry.id === tokenId);
  if (token) {
    token.has_custom_image = 1;
    const assets = state.boardSceneAssets[token.scene_id] || { token_images: {} };
    assets.token_images = { ...(assets.token_images || {}), [tokenId]: dataUrl };
    state.boardSceneAssets[token.scene_id] = assets;
  }
  if (state.viewMode === "board") renderBoardWorkspace();
}

async function clearBoardTokenImage(tokenId) {
  await api(`/api/board_tokens/${tokenId}`, "PUT", { image_data: "" });
  const token = state.board_tokens.find((entry) => entry.id === tokenId);
  if (token) {
    token.has_custom_image = 0;
    const assets = state.boardSceneAssets[token.scene_id] || { token_images: {} };
    if (assets.token_images) delete assets.token_images[String(tokenId)];
    state.boardSceneAssets[token.scene_id] = assets;
  }
  if (state.viewMode === "board") renderBoardWorkspace();
}

function readBoardImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem selecionada."));
    reader.readAsDataURL(file);
  });
}

function fitBoardMapImage() {
  const canvas = $("boardMapCanvas");
  const ground = $("boardMapGround");
  const stage = $("boardMapStage");
  const overlay = $("boardMapOverlay");
  const image = $("boardMapImage");
  const scroll = document.querySelector(".board-map-scroll");
  if (!canvas || !stage || !scroll) return;
  const styles = window.getComputedStyle(scroll);
  const borderWidth =
    parseFloat(styles.borderLeftWidth) + parseFloat(styles.borderRightWidth);
  const borderHeight =
    parseFloat(styles.borderTopWidth) + parseFloat(styles.borderBottomWidth);
  const availableWidth = Math.max(
    280,
    scroll.offsetWidth - borderWidth -
      parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight)
  );
  const availableHeight = Math.max(
    240,
    scroll.offsetHeight - borderHeight -
      parseFloat(styles.paddingTop) - parseFloat(styles.paddingBottom)
  );
  let baseWidth = availableWidth;
  let baseHeight = availableHeight;
  if (!image || !image.naturalWidth || !image.naturalHeight) {
    baseHeight = Math.max(240, Math.min(availableHeight, availableWidth * 9 / 16));
  } else {
    const scale = Math.min(
      availableWidth / image.naturalWidth,
      availableHeight / image.naturalHeight
    );
    baseWidth = image.naturalWidth * scale;
    baseHeight = image.naturalHeight * scale;
  }
  boardMapGridScale = image?.naturalWidth ? baseWidth / image.naturalWidth : 1;
  const zoom = Math.max(0.5, Math.min(3, Math.round((Number(state.boardZoom) || 1) * 100) / 100));
  state.boardZoom = zoom;
  const stageWidth = Math.round(baseWidth * zoom);
  const stageHeight = Math.round(baseHeight * zoom);
  const canvasWidth = Math.max(Math.round(availableWidth * 1.5), stageWidth);
  const canvasHeight = Math.max(Math.round(availableHeight * 1.5), stageHeight);
  const stageLeft = roundToDevicePixel((canvasWidth - stageWidth) / 2);
  const stageTop = roundToDevicePixel((canvasHeight - stageHeight) / 2);
  canvas.style.width = `${canvasWidth}px`;
  canvas.style.height = `${canvasHeight}px`;
  if (ground) {
    ground.style.width = `${stageWidth}px`;
    ground.style.height = `${stageHeight}px`;
    ground.style.left = `${stageLeft}px`;
    ground.style.top = `${stageTop}px`;
  }
  stage.style.width = `${stageWidth}px`;
  stage.style.height = `${stageHeight}px`;
  stage.style.left = `${stageLeft}px`;
  stage.style.top = `${stageTop}px`;
  if (overlay) {
    overlay.style.width = `${stageWidth}px`;
    overlay.style.height = `${stageHeight}px`;
    overlay.style.left = `${stageLeft}px`;
    overlay.style.top = `${stageTop}px`;
  }
  const scene = state.scenes.find((entry) => entry.id === state.boardSceneId);
  const gridSize = getBoardGridStep(scene, zoom);
  canvas.style.setProperty("--board-grid-size", `${gridSize}px`);
  canvas.style.setProperty("--board-grid-origin-x", `${stageLeft}px`);
  canvas.style.setProperty("--board-grid-origin-y", `${stageTop}px`);
  if (ground) {
    ground.style.setProperty("--board-grid-size", `${gridSize}px`);
  }
  stage.style.setProperty("--board-grid-size", `${gridSize}px`);
  stage.style.setProperty("--board-token-size", `${boardTokenBaseSize * zoom}px`);
  stage.style.setProperty("--board-marker-size", `${32 * zoom}px`);
  stage.style.setProperty("--board-label-size", `${10 * zoom}px`);
  stage.style.setProperty("--board-marker-icon-size", `${15 * zoom}px`);
  const zoomLabel = $("boardZoomLabel");
  if (zoomLabel) zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
  refreshBoardStageGridSvg(scene, stageWidth, stageHeight, gridSize);
  refreshBoardRulerOverlay();
  if (typeof renderBoardFogCanvas === "function") renderBoardFogCanvas(scene);
}

function centerBoardMapViewport() {
  const scroll = document.querySelector(".board-map-scroll");
  if (!scroll) return;
  scroll.scrollLeft = Math.max(
    0,
    roundToDevicePixel((scroll.scrollWidth - scroll.clientWidth) / 2)
  );
  scroll.scrollTop = Math.max(
    0,
    roundToDevicePixel((scroll.scrollHeight - scroll.clientHeight) / 2)
  );
}

function zoomBoardMap(change, clientX = null, clientY = null) {
  const stage = $("boardMapStage");
  const scroll = document.querySelector(".board-map-scroll");
  if (!stage || !scroll) return;
  const scrollRect = scroll.getBoundingClientRect();
  const stageRect = stage.getBoundingClientRect();
  const localX = clientX === null ? scroll.clientWidth / 2 : clientX - scrollRect.left;
  const localY = clientY === null ? scroll.clientHeight / 2 : clientY - scrollRect.top;
  const oldLeft = scroll.scrollLeft + stageRect.left - scrollRect.left;
  const oldTop = scroll.scrollTop + stageRect.top - scrollRect.top;
  const anchorX = (scroll.scrollLeft + localX - oldLeft) / stage.offsetWidth;
  const anchorY = (scroll.scrollTop + localY - oldTop) / stage.offsetHeight;

  state.boardZoom = typeof stepBoardZoom === "function"
    ? stepBoardZoom(state.boardZoom, change, 0.5, 3)
    : Math.max(0.5, Math.min(3, Math.round(((Number(state.boardZoom) || 1) + Number(change || 0)) * 100) / 100));
  fitBoardMapImage();
  requestAnimationFrame(() => {
    const newStageRect = stage.getBoundingClientRect();
    const newLeft = scroll.scrollLeft + newStageRect.left - scroll.getBoundingClientRect().left;
    const newTop = scroll.scrollTop + newStageRect.top - scroll.getBoundingClientRect().top;
    scroll.scrollLeft = roundToDevicePixel(
      newLeft + stage.offsetWidth * anchorX - localX
    );
    scroll.scrollTop = roundToDevicePixel(
      newTop + stage.offsetHeight * anchorY - localY
    );
  });
}

function handleBoardMapWheel(event) {
  event.preventDefault();
  zoomBoardMap(event.deltaY < 0 ? 0.1 : -0.1, event.clientX, event.clientY);
}

function resetBoardMapZoom() {
  state.boardZoom = 1;
  fitBoardMapImage();
  centerBoardMapViewport();
}

function copyBoardGameModeLink() {
  const sceneId = state.boardSceneId;
  publishBoardLiveState();
  const gameUrl = typeof buildGameRouteUrl === "function"
    ? buildGameRouteUrl(sceneId, window.location.origin)
    : `${window.location.origin}/jogo/${encodeURIComponent(String(sceneId || ""))}`;
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(gameUrl).then(() => {
      notifyUser?.("Link da transmissão do Modo jogo copiado.", "success");
    }).catch(() => {
      notifyUser?.(`Link do Modo jogo: ${gameUrl}`, "info", 5500);
    });
  } else {
    notifyUser?.(`Link do Modo jogo: ${gameUrl}`, "info", 5500);
  }
}

function toggleBoardGameMode() {
  if (!state.boardGameMode) {
    const sceneId = state.boardSceneId;
    publishBoardLiveState();
    const gameUrl = typeof buildGameRouteUrl === "function"
      ? buildGameRouteUrl(sceneId, window.location.origin)
      : `${window.location.origin}/jogo/${encodeURIComponent(String(sceneId || ""))}`;
    const gameWindow = window.open(
      gameUrl,
      `escudo-mestre-game-${sceneId}`,
      "popup=yes,width=1280,height=900,resizable=yes,scrollbars=no"
    );
    if (!gameWindow) {
      notifyUser?.("Permita a abertura de janelas pop-up para iniciar o modo jogo.", "warning");
      return;
    }
    gameWindow.focus();
    return;
  }

  if (window.opener && !window.opener.closed) {
    window.close();
    if (window.closed) return;
  }

  const gameUrl = new URL(window.location.href);
  gameUrl.searchParams.delete("board_game_scene");
  window.history.replaceState(null, "", gameUrl.toString());
  state.boardGameMode = false;
  state.boardPlayerHudHidden = false;
  state.boardContextMenu = null;
  renderAll();
}

function toggleBoardToolbar() {
  state.boardToolbarCollapsed = !state.boardToolbarCollapsed;
  renderBoardWorkspace();
}

function setBoardToolbarTab(tab) {
  if (!["map", "tools", "video", "image", "draw", "fog", "sound", "grid"].includes(tab)) return;
  const wasCollapsed = Boolean(state.boardToolbarCollapsed);
  state.boardToolbarTab = (!wasCollapsed && state.boardToolbarTab === tab) ? null : tab;
  if (state.boardToolbarTab === "draw" || state.boardToolbarTab === "fog") {
    state.boardRulerActive = false;
    state.boardPingActive = false;
  }
  if (wasCollapsed && state.boardToolbarTab) {
    state.boardToolbarCollapsed = false;
    renderBoardWorkspace();
  }
  const scope = document.querySelector(".board-scene-workspace") || document.querySelector(".board-map-toolbar");
  scope?.querySelectorAll("[data-board-toolbar-tab]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.boardToolbarTab === state.boardToolbarTab));
  });
  scope?.querySelectorAll("[data-board-toolbar-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.boardToolbarPanel !== state.boardToolbarTab;
  });
  const drawLayer = typeof document !== "undefined" ? document.getElementById?.("boardDrawingsLayer") : null;
  if (drawLayer) drawLayer.classList.toggle("is-interactive", state.boardToolbarTab === "draw");
  const fogLayer = typeof document !== "undefined" ? document.getElementById?.("boardFogLayer") : null;
  if (fogLayer) fogLayer.classList.toggle("is-interactive", state.boardToolbarTab === "fog");
  if (state.boardToolbarTab === "video") requestBoardVideoState();
}

function boardCanEditProp(prop) {
  return !boardIsPlayerView() && Boolean(prop) && Number(prop.locked) !== 1;
}

function resolveActiveKeyboardBoardElement(eventTarget = null) {
  const sceneId = Number(state.boardSceneId);
  const selection = state.boardSelection;
  if (selection?.type === "token") {
    const selected = state.board_tokens.find((entry) => entry.id === selection.id && Number(entry.scene_id) === sceneId);
    if (boardCanEditToken(selected)) return { kind: "token", item: selected };
  }
  if (selection?.type === "prop") {
    const selected = (state.board_props || []).find((entry) => entry.id === selection.id && Number(entry.scene_id) === sceneId);
    if (boardCanEditProp(selected)) return { kind: "prop", item: selected };
  }
  const focusedEl = eventTarget?.closest?.('[data-board-kind="token"][data-board-id], [data-board-kind="prop"][data-board-id]');
  if (focusedEl) {
    const focusedKind = focusedEl.dataset.boardKind === "prop" ? "prop" : "token";
    const focusedId = Number(focusedEl.dataset.boardId);
    if (focusedKind === "token") {
      const focused = state.board_tokens.find((entry) => entry.id === focusedId && Number(entry.scene_id) === sceneId);
      if (boardCanEditToken(focused)) {
        state.boardSelection = { type: "token", id: focused.id };
        return { kind: "token", item: focused };
      }
    } else {
      const focused = (state.board_props || []).find((entry) => entry.id === focusedId && Number(entry.scene_id) === sceneId);
      if (boardCanEditProp(focused)) {
        state.boardSelection = { type: "prop", id: focused.id };
        return { kind: "prop", item: focused };
      }
    }
  }
  const editableAgents = state.board_tokens.filter(
    (entry) => Number(entry.scene_id) === sceneId && entry.entity_type === "agent" && boardCanEditToken(entry)
  );
  if (editableAgents.length === 1 || (boardIsPlayerView() && editableAgents.length > 0)) {
    state.boardSelection = { type: "token", id: editableAgents[0].id };
    return { kind: "token", item: editableAgents[0] };
  }
  if (!boardIsPlayerView()) {
    const editableCharProps = (state.board_props || []).filter(
      (entry) => Number(entry.scene_id) === sceneId && entry.layer === "character" && boardCanEditProp(entry)
    );
    if (editableCharProps.length > 0) {
      const lanternMatch = typeof state.boardFogLanternKey === "string" && state.boardFogLanternKey.startsWith("prop:")
        ? editableCharProps.find((entry) => `prop:${entry.id}` === state.boardFogLanternKey)
        : null;
      const chosen = lanternMatch || (editableCharProps.length === 1 ? editableCharProps[0] : null);
      if (chosen) {
        state.boardSelection = { type: "prop", id: chosen.id };
        return { kind: "prop", item: chosen };
      }
    }
  }
  return null;
}

function resolveActiveKeyboardBoardToken(eventTarget = null) {
  const resolved = resolveActiveKeyboardBoardElement(eventTarget);
  return resolved?.kind === "token" ? resolved.item : null;
}

function moveSelectedBoardTokenByGrid(dx, dy, targetRef = null) {
  if (state.boardGameMode) return;
  const target = targetRef && targetRef.item && targetRef.kind
    ? targetRef
    : targetRef
      ? { kind: "token", item: targetRef }
      : resolveActiveKeyboardBoardElement();
  if (!target || !target.item) return;
  const kind = target.kind === "prop" ? "prop" : "token";
  const item = target.item;
  if (kind === "token" ? !boardCanEditToken(item) : !boardCanEditProp(item)) return;
  const stage = $("boardMapStage");
  const scene = state.scenes.find((entry) => entry.id === item?.scene_id);
  const gridSize = getBoardGridStep(scene);
  if (!stage || !gridSize || gridSize <= 0) return;

  const queueKey = `${kind}:${item.id}`;
  const previous = { x: item.x, y: item.y, light_json: item.light_json };
  if (!boardTokenPersistedPositions.has(queueKey)) {
    boardTokenPersistedPositions.set(queueKey, previous);
  }
  const width = Math.max(1, stage.offsetWidth || stage.clientWidth || 1);
  const height = Math.max(1, stage.offsetHeight || stage.clientHeight || 1);
  const stepped = typeof stepPercentByBoardGrid === "function"
    ? stepPercentByBoardGrid(
      item.x,
      item.y,
      dx,
      dy,
      width,
      height,
      gridSize,
      Boolean(state.boardDioramaMode),
      state.boardDioramaTilt || 54,
      Boolean(scene?.snap_to_grid)
    )
    : (() => {
      const gridLayout = computeBoardGridLayout(width, height, gridSize, Boolean(state.boardDioramaMode), state.boardDioramaTilt || 54);
      const pixelX = (item.x / 100) * width + dx * gridLayout.cellW;
      const pixelY = (item.y / 100) * height + dy * gridLayout.cellH;
      return {
        xPct: Math.max(0, Math.min(100, (pixelX / width) * 100)),
        yPct: Math.max(0, Math.min(100, (pixelY / height) * 100))
      };
    })();

  const next = { x: stepped.xPct, y: stepped.yPct };
  const putPayload = { x: next.x, y: next.y };

  // Se o personagem estiver com lanterna em cone ativa, gira o feixe na direção do passo
  if (typeof parseTokenLightConfig === "function") {
    const lightCfg = parseTokenLightConfig(item.light_json);
    if (lightCfg.enabled && lightCfg.mode === "cone" && (dx !== 0 || dy !== 0)) {
      const dirDeg = ((Math.round((Math.atan2(dy, dx) * 180) / Math.PI) % 360) + 360) % 360;
      if (dirDeg !== lightCfg.directionDeg) {
        const nextLightJson = JSON.stringify({ ...lightCfg, directionDeg: dirDeg });
        item.light_json = nextLightJson;
        putPayload.light_json = nextLightJson;
        sendBoardSilentSync?.("light-sync", {
          itemKind: kind,
          tokenId: kind === "token" ? item.id : null,
          propId: kind === "prop" ? item.id : null,
          sceneId: item.scene_id,
          light_json: nextLightJson
        });
      }
    }
  }

  item.x = next.x;
  item.y = next.y;
  const domEl = stage.querySelector(
    `[data-board-kind="${kind}"][data-board-id="${item.id}"]`
  );
  if (domEl) {
    domEl.style.left = `${next.x}%`;
    domEl.style.top = `${next.y}%`;
    if (state.boardDioramaMode) {
      domEl.style.zIndex = String(getBoardDioramaZIndex(next.x, next.y, true, false));
    }
  }
  refreshBoardStandeeFacings(stage);
  if (typeof renderBoardFogCanvas === "function") {
    renderBoardFogCanvas(scene);
  }

  const endpoint = kind === "prop" ? `/api/board_props/${item.id}` : `/api/board_tokens/${item.id}`;
  const previousSave = boardTokenKeyboardQueues.get(queueKey) || Promise.resolve();
  const save = previousSave
    .catch(() => {})
    .then(() => api(endpoint, "PUT", putPayload));
  boardTokenKeyboardQueues.set(queueKey, save);
  save.then(
    () => {
      boardTokenPersistedPositions.set(queueKey, { x: next.x, y: next.y, light_json: item.light_json });
      if (boardTokenKeyboardQueues.get(queueKey) === save) {
        boardTokenKeyboardQueues.delete(queueKey);
      }
      if (typeof boardSyncChannel !== "undefined" && boardSyncChannel && state.activeCampaignId) {
        boardSyncChannel.postMessage({ type: "data-updated", campaignId: state.activeCampaignId });
      }
    },
    (error) => {
      console.error("Falha ao salvar movimento pelo teclado:", error);
      if (item.x === next.x && item.y === next.y) {
        const saved = boardTokenPersistedPositions.get(queueKey) || previous;
        item.x = saved.x;
        item.y = saved.y;
        if (saved.light_json !== undefined) item.light_json = saved.light_json;
        if (domEl?.isConnected) {
          domEl.style.left = `${saved.x}%`;
          domEl.style.top = `${saved.y}%`;
        }
        if (typeof renderBoardFogCanvas === "function") {
          renderBoardFogCanvas(scene);
        }
      }
      if (boardTokenKeyboardQueues.get(queueKey) === save) {
        boardTokenKeyboardQueues.delete(queueKey);
      }
    }
  );
}

function handleBoardTokenArrowKeys(event) {
  if (
    state.boardGameMode ||
    state.viewMode !== "board" ||
    state.boardMode !== "map" ||
    state.boardAssetsModalOpen ||
    state.boardCropModal ||
    state.boardLightModalTokenId ||
    event.altKey || event.ctrlKey || event.metaKey
  ) {
    return;
  }
  const target = event.target;
  if (
    target &&
    (target.matches?.("input, textarea, select, [contenteditable='true']") || target.isContentEditable)
  ) {
    return;
  }
  if (target?.matches?.("button") && !target.closest?.(".board-token, .board-prop")) {
    return;
  }

  const lowerKey = String(event.key || "").toLowerCase();
  const activeTarget = resolveActiveKeyboardBoardElement(target);

  if (lowerKey === "q" || lowerKey === "e") {
    if (activeTarget && typeof applyQuickTokenLight === "function" && typeof parseTokenLightConfig === "function") {
      const cfg = parseTokenLightConfig(activeTarget.item.light_json);
      if (cfg.enabled && cfg.mode === "cone") {
        event.preventDefault();
        const delta = lowerKey === "q" ? -15 : 15;
        applyQuickTokenLight(`${activeTarget.kind}:${activeTarget.item.id}`, { directionDeg: (cfg.directionDeg + delta + 360) % 360 });
        return;
      }
    }
    if (state.boardDioramaMode && typeof rotateBoardDiorama === "function") {
      event.preventDefault();
      rotateBoardDiorama(lowerKey === "q" ? -15 : 15);
      return;
    }
  }

  if (!activeTarget) return;

  const resolved = typeof resolveKeyboardTokenMoveDirection === "function"
    ? resolveKeyboardTokenMoveDirection(event.key, Boolean(state.boardDioramaMode), state.boardDioramaYaw || 0)
    : (() => {
      const map = { ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1], ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0] };
      const pair = map[event.key] || map[lowerKey];
      return pair ? { dx: pair[0], dy: pair[1] } : null;
    })();
  if (!resolved) return;
  event.preventDefault();
  moveSelectedBoardTokenByGrid(resolved.dx, resolved.dy, activeTarget);
}

function openAgentFromBoard(agentId) {
  state.selectedSheetFilter = String(agentId);
  setMainView("sheets");
}

function openNpcFromBoard(npcId, sceneId) {
  const npc = state.npcs.find((entry) => entry.id === npcId);
  if (npc && (npc.scene_id === null || npc.scene_id === undefined)) {
    state.viewMode = "npcs";
    renderAll();
    requestAnimationFrame(() => {
      const card = document.getElementById(`catalog-npc-${npcId}`);
      if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    return;
  }
  state.activeSceneId = sceneId;
  state.sceneSectionFilter = "npcs";
  state.viewMode = "scene";
  renderAll();
  if (npc) {
    requestAnimationFrame(() => {
      const card = document.getElementById(`npc-card-${npcId}`);
      if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }
}

function openBoardMarkerTarget(markerId) {
  const marker = state.board_markers.find((entry) => entry.id === markerId);
  if (!marker) return;
  if (marker.target_type === "scene") {
    openSceneBoard(marker.target_id);
    return;
  }
  const scene = state.scenes.find((entry) => entry.id === marker.scene_id);
  if (!scene) return;
  state.activeSceneId = scene.id;
  state.viewMode = "scene";
  state.sceneSectionFilter = "etapas";
  if (marker.target_type === "poi") {
    const poi = state.pois.find((entry) => entry.id === marker.target_id);
    if (poi?.step_id) {
      openPoiInScene(poi.step_id, poi.id);
      updateTopBreadcrumb();
      updateTopNavButtons();
      return;
    }
  } else {
    const item = state.items.find((entry) => entry.id === marker.target_id);
    const poi = state.pois.find((entry) => entry.id === item?.poi_id);
    if (poi?.step_id) {
      openPoiInScene(poi.step_id, poi.id);
      updateTopBreadcrumb();
      updateTopNavButtons();
      requestAnimationFrame(() => {
        const itemCard = document.querySelector(
          `[data-scene-item-id="${item.id}"]`
        );
        if (itemCard) itemCard.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      return;
    }
  }
  renderAll();
  requestAnimationFrame(() => {
    const target = marker.target_type === "poi"
      ? document.getElementById(`scene-poi-${marker.target_id}`)
      : document.querySelector(`[data-scene-item-id="${marker.target_id}"]`);
    if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
  });
}

function renderBoardRollResult() {
  if (!state.boardRoll) return `<span class="board-roll-hint">O resultado aparecerá aqui.</span>`;
  const result = state.boardRoll;
  const diceChips = Array.isArray(result.rolls)
    ? result.rolls.map((die) => `<span class="board-roll-chip ${die.cancelled ? "cancelled" : ""}">${die.val}</span>`).join("")
    : Array.isArray(result.results)
      ? result.results.map((val) => `<span class="board-roll-chip">${val}</span>`).join("")
      : "";
  const statusLabel = result.dtStatus
    || (result.isCrit ? "Crítico!" : result.isFumble ? "Falha crítica!" : result.title || "Rolagem concluída");
  return `
    <div class="board-roll-total">${result.total}</div>
    <div class="board-roll-dice">${diceChips}</div>
    <strong class="board-roll-status">${esc(statusLabel)}</strong>
  `;
}

function executeBoardRoll() {
  const attrDie = Number($("boardAttrDie")?.value || $("playerDualAttrDie")?.value || state.dualAttrDie || 6);
  const skillDie = Number($("boardSkillDie")?.value || $("playerDualSkillDie")?.value || state.dualSkillDie || 6);
  const bonusDie = Number($("playerDualBonusDie")?.value || state.dualBonusDie || 0);
  const pavorDie = Number($("playerDualPavorDie")?.value || state.dualPavorDie || 0);
  const targetDt = Number($("boardTargetDt")?.value ?? $("playerDualTargetDt")?.value ?? state.boardDice?.target ?? 0) || 0;
  state.dualAttrDie = attrDie;
  state.dualSkillDie = skillDie;
  state.dualBonusDie = bonusDie;
  state.dualPavorDie = pavorDie;
  const result = computeDualRollOutcome(
    attrDie,
    skillDie,
    bonusDie,
    pavorDie,
    targetDt,
    `Rolagem Dupla · d${attrDie} + d${skillDie}${bonusDie ? ` + d${bonusDie}` : ""}`
  );
  state.boardRolling = false;
  state.boardRoll = result;
  state.lastRoll = result;
  state.rollHistory.unshift(result);
  if (state.rollHistory.length > 15) state.rollHistory.pop();
  if (state.viewMode === "board" && state.boardMode === "map") {
    triggerBoardStageDiceRoll(result);
  }
  const resultBox = typeof document !== "undefined" ? document.querySelector?.(".board-dice-card .board-roll-result") : null;
  if (resultBox) {
    resultBox.classList.remove("rolling");
    resultBox.innerHTML = renderBoardRollResult();
  }
  if (typeof renderDicePanel === "function") renderDicePanel();
}

function executeBoardQuickDie(sides) {
  const dieSides = Math.max(2, Math.min(100, Math.round(Number(sides) || 20)));
  const rolled = typeof rollDie === "function" ? rollDie(dieSides) : (Math.floor(Math.random() * dieSides) + 1);
  const result = {
    type: "single",
    title: `1d${dieSides}`,
    total: rolled,
    results: [rolled],
    mod: 0,
    isCrit: dieSides === 20 && rolled === 20,
    isFumble: dieSides === 20 && rolled === 1
  };
  state.boardRolling = false;
  state.boardRoll = result;
  state.lastRoll = result;
  state.rollHistory.unshift(result);
  if (state.rollHistory.length > 15) state.rollHistory.pop();
  if (state.viewMode === "board" && state.boardMode === "map") {
    triggerBoardStageDiceRoll(result);
  }
  const resultBox = typeof document !== "undefined" ? document.querySelector?.(".board-dice-card .board-roll-result") : null;
  if (resultBox) {
    resultBox.classList.remove("rolling");
    resultBox.innerHTML = renderBoardRollResult();
  }
  if (typeof renderDicePanel === "function") renderDicePanel();
}

window.addEventListener("pagehide", () => {
  if (state.boardGameMode && boardActiveVideo) {
    boardActiveVideo = null;
    boardActiveVideoId = null;
    boardVideoNeedsGesture = false;
    boardVideoPlaybackBlocked = false;
    publishBoardVideoState();
  }
});

window.addEventListener("resize", () => {
  if (state.viewMode === "board" && state.boardMode === "map") {
    fitBoardMapImage();
  }
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && state.boardCropModal) {
    closeBoardCropModal();
    return;
  }
  if (event.key === "Escape" && state.viewMode === "board" && state.boardAssetsModalOpen) {
    closeBoardAssetsModal();
    return;
  }
  if (event.key === "Escape" && state.viewMode === "board" && state.boardLightModalTokenId) {
    closeTokenLightModal?.();
    return;
  }
  if (event.key === "Escape" && state.viewMode === "board" && state.boardPinnedMarkerId) {
    closeBoardMarkerCard();
    return;
  }
  if (event.key === "Escape" && state.boardContextMenu) {
    closeBoardContextMenu();
    return;
  }
  if (event.key === "Escape" && state.viewMode === "board" && state.boardRulerActive) {
    if (state.boardRulerStart || state.boardRulerCurrent) {
      state.boardRulerStart = null;
      state.boardRulerCurrent = null;
      refreshBoardRulerOverlay();
      publishBoardRulerSync(true);
    } else {
      toggleBoardRuler();
    }
    return;
  }
  if (
    event.key === "Escape" &&
    state.viewMode === "board" &&
    state.boardMode === "map" &&
    state.boardPlayerHudHidden &&
    boardIsPlayerOrGameView()
  ) {
    toggleBoardPlayerHud(false);
    return;
  }
  const tag = event.target?.tagName?.toUpperCase?.() || "";
  if (
    (event.key === "h" || event.key === "H") &&
    !event.ctrlKey && !event.metaKey && !event.altKey &&
    !["INPUT", "TEXTAREA", "SELECT"].includes(tag) &&
    state.viewMode === "board" &&
    state.boardMode === "map" &&
    boardIsPlayerOrGameView()
  ) {
    event.preventDefault();
    toggleBoardPlayerHud();
    return;
  }
  handleBoardTokenArrowKeys(event);
  if (
    event.key === "Escape" &&
    state.viewMode === "board" &&
    state.boardGameMode
  ) {
    toggleBoardGameMode();
  }
});

window.addEventListener("contextmenu", (event) => {
  if (state.boardGameMode) {
    event.preventDefault();
    return;
  }
  if (state.viewMode === "board" && state.boardMode === "map" && event.target?.closest?.(".board-prop, .board-token, .board-marker")) {
    event.preventDefault();
  }
});

function renderBoardPlayerDrawer(scene) {
  if (!boardIsPlayerView() && !state.boardGameMode) return "";
  const myAgents = getCampaignAgents().filter((a) => a.is_mine);
  const sceneTokens = state.board_tokens.filter((t) => t.scene_id === scene.id);
  const placedAgentIds = new Set(sceneTokens.filter(t => t.entity_type === 'agent').map(t => t.entity_id));

  return `
    <div class="board-player-token-panel">
      <div class="board-player-panel-header">
        <strong>Mesa do Jogador · Meus Tokens</strong>
        <button class="icon-btn" onclick="state.playerDrawerOpen = !state.playerDrawerOpen; renderBoardWorkspace();">
          ${state.playerDrawerOpen ? "▾" : "▴"}
        </button>
      </div>
      ${state.playerDrawerOpen ? `
        <div class="board-player-panel-body">
          ${myAgents.length === 0 ? `<p class="board-muted">Nenhum agente cadastrado para você nesta campanha.</p>` : myAgents.map(agent => {
            const placed = placedAgentIds.has(agent.id);
            return `
              <div class="player-agent-row">
                <span class="agent-name" style="color: ${esc(agent.accent_color)};">${esc(agent.name)}</span>
                ${placed ? `<span class="badge success mono">No mapa</span>` : `<button class="primary icon-btn" onclick="placePlayerAgentToken(${scene.id}, ${agent.id})">+ Colocar no mapa</button>`}
              </div>
            `;
          }).join("")}
          <small class="board-muted" style="display:block; margin-top:6px;">Arraste seu token no mapa para reposicioná-lo.</small>
          <div class="board-player-dice-section" aria-label="Rolagem rápida e dupla do jogador">
            ${typeof renderDiceColorPickerHtml === "function" ? renderDiceColorPickerHtml(true) : ""}
            <div class="board-quick-dice-row" aria-label="Dados rápidos">
              ${[4, 6, 8, 10, 12, 20, 100].map((sides) => `<button type="button" data-board-quick-die="${sides}" onclick="executeBoardQuickDie(${sides})">d${sides}</button>`).join("")}
            </div>
            <div class="jogo-dual-section" style="margin-top:8px;padding-top:8px;">
              <span class="jogo-dual-title">Rolagem dupla</span>
              <div class="jogo-dual-grid">
                <label>Atributo
                  <select id="playerDualAttrDie">${renderBoardDieOptions(state.dualAttrDie || 6)}</select>
                </label>
                <label>Perícia
                  <select id="playerDualSkillDie">${renderBoardDieOptions(state.dualSkillDie || 6)}</select>
                </label>
                <label>Bônus
                  <select id="playerDualBonusDie">
                    <option value="0" ${!state.dualBonusDie ? "selected" : ""}>Nenhum</option>
                    ${[4, 6, 8, 10, 12].map((v) => `<option value="${v}" ${Number(state.dualBonusDie) === v ? "selected" : ""}>+d${v}</option>`).join("")}
                  </select>
                </label>
                <label>Pavor
                  <select id="playerDualPavorDie">
                    <option value="0" ${!state.dualPavorDie ? "selected" : ""}>Nenhum</option>
                    ${[4, 6, 8, 10, 12].map((v) => `<option value="${v}" ${Number(state.dualPavorDie) === v ? "selected" : ""}>d${v}</option>`).join("")}
                  </select>
                </label>
              </div>
              <button type="button" class="primary board-wide-button" onclick="executeBoardRoll()">Rolar teste duplo</button>
            </div>
          </div>
        </div>
      ` : ""}
    </div>
  `;
}

async function placePlayerAgentToken(sceneId, agentId) {
  try {
    await api("/api/board_tokens", "POST", {
      scene_id: sceneId,
      entity_type: "agent",
      entity_id: agentId,
      x: 50,
      y: 50
    });
    await loadAllData();
  } catch (error) {
    notifyUser(error.message || "Não foi possível colocar o token no mapa.");
  }
}

async function setTokenImagePosition(tokenId, pos) {
  try {
    await api(`/api/board_tokens/${tokenId}`, "PUT", { image_position: pos });
    const token = state.board_tokens.find(t => t.id === tokenId);
    if (token) token.image_position = pos;
    state.boardContextMenu = null;
    renderBoardWorkspace();
  } catch (error) {
    notifyUser(error.message || "Não foi possível atualizar o enquadramento.");
  }
}

async function toggleBoardElementHide(kind, id) {
  const table = kind === "token" ? "board_tokens" : kind === "prop" ? "board_props" : "board_markers";
  const record = (state[table] || []).find(entry => entry.id === id);
  if (!record) return;
  const isHidden = Number(record.is_hidden) === 1 ? 0 : 1;
  await api(`/api/${table}/${id}`, "PUT", { is_hidden: isHidden });
  record.is_hidden = isHidden;
  state.boardContextMenu = null;
  renderBoardWorkspace();
}

function computeBoardRulerData(scene, start, current, stageWidth, stageHeight) {
  const s = start || { xPct: 0, yPct: 0 };
  const c = current || { xPct: 0, yPct: 0 };
  const startPx = { x: (s.xPct / 100) * stageWidth, y: (s.yPct / 100) * stageHeight };
  const endPx = { x: (c.xPct / 100) * stageWidth, y: (c.yPct / 100) * stageHeight };
  const gridStep = getBoardGridStep(scene);
  const metersPerSquare = getBoardGridMeters(scene);
  let effStart = startPx;
  let effEnd = endPx;
  let effStep = gridStep;
  if (state.boardDioramaMode && stageWidth > 0 && stageHeight > 0) {
    const gridLayout = computeBoardGridLayout(stageWidth, stageHeight, gridStep, true, state.boardDioramaTilt || 54);
    const dxSq = gridLayout.cellW > 0 ? (endPx.x - startPx.x) / gridLayout.cellW : 0;
    const dySq = gridLayout.cellH > 0 ? (endPx.y - startPx.y) / gridLayout.cellH : 0;
    effStart = { x: 0, y: 0 };
    effEnd = { x: dxSq, y: dySq };
    effStep = 1;
  }
  if (typeof computeBoardRulerMetrics === "function") {
    const metrics = computeBoardRulerMetrics(effStart, effEnd, effStep, metersPerSquare);
    return {
      ...metrics,
      distancePx: Math.hypot(endPx.x - startPx.x, endPx.y - startPx.y),
      midX: (startPx.x + endPx.x) / 2,
      midY: (startPx.y + endPx.y) / 2
    };
  }
  const distancePx = Math.hypot(endPx.x - startPx.x, endPx.y - startPx.y);
  const squares = effStep > 0 ? Math.hypot(effEnd.x - effStart.x, effEnd.y - effStart.y) / effStep : 0;
  const meters = squares * metersPerSquare;
  return {
    distancePx,
    squares,
    meters,
    midX: (startPx.x + endPx.x) / 2,
    midY: (startPx.y + endPx.y) / 2,
    label: `${meters.toFixed(1).replace(".", ",")} m · ${squares.toFixed(1).replace(".", ",")} q`
  };
}

function getActiveBoardRulerPoints() {
  if (state.boardRulerActive && state.boardRulerStart && state.boardRulerCurrent) {
    return {
      start: state.boardRulerStart,
      current: state.boardRulerCurrent,
      synced: false
    };
  }
  if (
    state.boardGameMode &&
    state.boardSyncedRuler &&
    Number(state.boardSyncedRuler.sceneId) === Number(state.boardSceneId) &&
    state.boardSyncedRuler.start &&
    state.boardSyncedRuler.current
  ) {
    return {
      start: state.boardSyncedRuler.start,
      current: state.boardSyncedRuler.current,
      synced: true
    };
  }
  return null;
}

function renderBoardRulerOverlay(scene) {
  const activeRuler = getActiveBoardRulerPoints();
  const hasPoints = Boolean(activeRuler);
  const x1 = hasPoints ? activeRuler.start.xPct : 0;
  const y1 = hasPoints ? activeRuler.start.yPct : 0;
  const x2 = hasPoints ? activeRuler.current.xPct : 0;
  const y2 = hasPoints ? activeRuler.current.yPct : 0;
  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2;
  return `
    <div id="boardRulerLayer" class="board-ruler-layer${activeRuler?.synced ? " is-master-synced" : ""}" ${hasPoints ? "" : "hidden"} aria-hidden="true">
      <svg id="boardRulerSvg" class="board-ruler-svg">
        <line id="boardRulerLine" x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%" />
        <circle id="boardRulerStartDot" cx="${x1}%" cy="${y1}%" r="4" />
        <circle id="boardRulerEndDot" cx="${x2}%" cy="${y2}%" r="4" />
      </svg>
      <div id="boardRulerBadge" class="board-ruler-badge" style="left:${midX}%;top:${midY}%;">0,0 m · 0,0 q</div>
    </div>
  `;
}

function refreshBoardRulerOverlay() {
  const layer = typeof document !== "undefined" ? document.getElementById?.("boardRulerLayer") : null;
  const stage = typeof document !== "undefined" ? document.getElementById?.("boardMapStage") : null;
  if (!layer || !stage) return;
  const activeRuler = getActiveBoardRulerPoints();
  const hasPoints = Boolean(activeRuler);
  layer.hidden = !hasPoints;
  if (layer.classList) layer.classList.toggle("is-master-synced", Boolean(activeRuler?.synced));
  if (!hasPoints) return;

  const x1 = activeRuler.start.xPct;
  const y1 = activeRuler.start.yPct;
  const x2 = activeRuler.current.xPct;
  const y2 = activeRuler.current.yPct;
  const line = document.getElementById?.("boardRulerLine");
  const startDot = document.getElementById?.("boardRulerStartDot");
  const endDot = document.getElementById?.("boardRulerEndDot");
  const badge = document.getElementById?.("boardRulerBadge");
  if (line) {
    line.setAttribute("x1", `${x1}%`);
    line.setAttribute("y1", `${y1}%`);
    line.setAttribute("x2", `${x2}%`);
    line.setAttribute("y2", `${y2}%`);
  }
  if (startDot) {
    startDot.setAttribute("cx", `${x1}%`);
    startDot.setAttribute("cy", `${y1}%`);
  }
  if (endDot) {
    endDot.setAttribute("cx", `${x2}%`);
    endDot.setAttribute("cy", `${y2}%`);
  }
  const scene = state.scenes.find((entry) => entry.id === state.boardSceneId);
  const metrics = computeBoardRulerData(
    scene,
    activeRuler.start,
    activeRuler.current,
    Math.max(1, stage.clientWidth || 1),
    Math.max(1, stage.clientHeight || 1)
  );
  if (badge) {
    badge.style.left = `${(x1 + x2) / 2}%`;
    badge.style.top = `${(y1 + y2) / 2}%`;
    badge.textContent = metrics.label;
  }
}

function getBoardStagePercentPoint(stage, clientX, clientY) {
  if (typeof resolveBoardStagePercentCoords === "function") {
    const resolved = resolveBoardStagePercentCoords({ clientX, clientY }, stage);
    if (resolved) return resolved;
  }
  const rect = stage.getBoundingClientRect?.() || { left: 0, top: 0, width: 0, height: 0 };
  const width = Math.max(1, rect.width > 0 ? rect.width : stage.clientWidth || 1);
  const height = Math.max(1, rect.height > 0 ? rect.height : stage.clientHeight || 1);
  const px = Math.max(0, Math.min(width, clientX - rect.left - (stage.clientLeft || 0)));
  const py = Math.max(0, Math.min(height, clientY - rect.top - (stage.clientTop || 0)));
  return {
    xPct: (px / width) * 100,
    yPct: (py / height) * 100
  };
}

function startBoardRuler(event) {
  const stage = $("boardMapStage");
  if (!stage) return;
  const point = getBoardStagePercentPoint(stage, event.clientX, event.clientY);
  state.boardRulerStart = point;
  state.boardRulerCurrent = point;
  boardRulerDragState = { stage, pointerId: event.pointerId };
  refreshBoardRulerOverlay();
  publishBoardRulerSync(true);
  document.addEventListener("pointermove", moveBoardRuler);
  document.addEventListener("pointerup", stopBoardRuler, { once: true });
  document.addEventListener("pointercancel", stopBoardRuler, { once: true });
  event.preventDefault();
}

function moveBoardRuler(event) {
  if (!boardRulerDragState) return;
  if (event.pointerId !== undefined && boardRulerDragState.pointerId !== undefined && event.pointerId !== boardRulerDragState.pointerId) return;
  state.boardRulerCurrent = getBoardStagePercentPoint(
    boardRulerDragState.stage,
    event.clientX,
    event.clientY
  );
  refreshBoardRulerOverlay();
  publishBoardRulerSync(false);
}

function stopBoardRuler() {
  document.removeEventListener("pointermove", moveBoardRuler);
  document.removeEventListener("pointerup", stopBoardRuler);
  document.removeEventListener("pointercancel", stopBoardRuler);
  boardRulerDragState = null;
  publishBoardRulerSync(true);
}

function toggleBoardRuler() {
  state.boardRulerActive = !state.boardRulerActive;
  if (!state.boardRulerActive) {
    stopBoardRuler();
    state.boardRulerStart = null;
    state.boardRulerCurrent = null;
  }
  publishBoardRulerSync(true);
  renderBoardWorkspace();
}

function toggleBoardDiorama() {
  state.boardDioramaMode = !state.boardDioramaMode;
  publishBoardDioramaSync(true);
  renderBoardWorkspace();
}

function setBoardDioramaInteracting(active) {
  const canvas = typeof document !== "undefined" ? document.getElementById?.("boardMapCanvas") : null;
  if (!canvas) return;
  if (boardDioramaInteractTimer) {
    window.clearTimeout(boardDioramaInteractTimer);
    boardDioramaInteractTimer = null;
  }
  canvas.classList.toggle("is-diorama-interacting", Boolean(active));
}

function applyBoardDioramaVars() {
  const ground = typeof document !== "undefined" ? document.getElementById?.("boardMapGround") : null;
  const stage = typeof document !== "undefined" ? document.getElementById?.("boardMapStage") : null;
  const overlay = typeof document !== "undefined" ? document.getElementById?.("boardMapOverlay") : null;
  const yaw = typeof normalizeBoardYaw === "function" ? normalizeBoardYaw(state.boardDioramaYaw) : (((Math.round(Number(state.boardDioramaYaw) || 0) % 360) + 360) % 360);
  const tilt = typeof clampBoardTilt === "function" ? clampBoardTilt(state.boardDioramaTilt) : Math.max(24, Math.min(72, Math.round(Number(state.boardDioramaTilt) || 54)));
  const pitch = typeof computeDioramaStandeePitch === "function" ? computeDioramaStandeePitch(tilt) : -tilt;
  state.boardDioramaYaw = yaw;
  state.boardDioramaTilt = tilt;
  if (ground) {
    ground.style.setProperty("--board-diorama-yaw", `${yaw}deg`);
    ground.style.setProperty("--board-diorama-tilt", `${tilt}deg`);
  }
  if (overlay) {
    overlay.style.setProperty("--board-diorama-yaw", `${yaw}deg`);
    overlay.style.setProperty("--board-diorama-tilt", `${tilt}deg`);
  }
  if (stage) {
    stage.style.setProperty("--board-diorama-yaw", `${yaw}deg`);
    stage.style.setProperty("--board-diorama-tilt", `${tilt}deg`);
    stage.style.setProperty("--board-standee-pitch", `${pitch}deg`);
    stage.style.setProperty("--board-standee-yaw", `${-yaw}deg`);
    refreshBoardStandeeFacings(stage);
    refreshBoardDioramaDepths(stage);
  }
  const yawLabel = typeof document !== "undefined" ? document.getElementById?.("boardDioramaYawLabel") : null;
  if (yawLabel) yawLabel.textContent = `${yaw}°`;
  const yawSlider = typeof document !== "undefined" ? document.getElementById?.("boardDioramaYawSlider") : null;
  if (yawSlider) yawSlider.value = String(yaw);
  const tiltLabel = typeof document !== "undefined" ? document.getElementById?.("boardDioramaTiltLabel") : null;
  if (tiltLabel) tiltLabel.textContent = `${tilt}°`;
  const tiltSlider = typeof document !== "undefined" ? document.getElementById?.("boardDioramaTiltSlider") : null;
  if (tiltSlider) {
    tiltSlider.value = String(tilt);
    tiltSlider.title = `Inclinação (${tilt}°)`;
  }
  if (stage) {
    const activeScene = state.scenes.find((entry) => entry.id === state.boardSceneId);
    const stageW = stage.clientWidth || parseFloat(stage.style?.width) || 0;
    const stageH = stage.clientHeight || parseFloat(stage.style?.height) || 0;
    if (activeScene && stageW > 0 && stageH > 0) {
      refreshBoardStageGridSvg(activeScene, stageW, stageH, getBoardGridStep(activeScene));
    }
  }
}

function rotateBoardDiorama(deltaDeg) {
  setBoardDioramaInteracting(false);
  state.boardDioramaYaw = (Number(state.boardDioramaYaw) || 0) + Number(deltaDeg || 0);
  applyBoardDioramaVars();
  publishBoardDioramaSync(true);
}

function setBoardDioramaYaw(value) {
  setBoardDioramaInteracting(true);
  state.boardDioramaYaw = Number(value) || 0;
  applyBoardDioramaVars();
  publishBoardDioramaSync(false);
  if (typeof window !== "undefined" && typeof window.setTimeout === "function") {
    boardDioramaInteractTimer = window.setTimeout(() => setBoardDioramaInteracting(false), 180);
  }
}

function setBoardDioramaTilt(value) {
  setBoardDioramaInteracting(true);
  state.boardDioramaTilt = Number(value) || 54;
  applyBoardDioramaVars();
  publishBoardDioramaSync(false);
  if (typeof window !== "undefined" && typeof window.setTimeout === "function") {
    boardDioramaInteractTimer = window.setTimeout(() => setBoardDioramaInteracting(false), 180);
  }
}

function resetBoardDioramaCamera() {
  setBoardDioramaInteracting(false);
  state.boardDioramaYaw = 0;
  state.boardDioramaTilt = 54;
  applyBoardDioramaVars();
  publishBoardDioramaSync(true);
}

function clearBoardDiceRollTimers() {
  if (typeof window !== "undefined") {
    boardDiceRollTimers.forEach((id) => {
      window.clearTimeout?.(id);
      window.clearInterval?.(id);
    });
  }
  boardDiceRollTimers = [];
}

function getBoardDiceColorStyle(hex) {
  if (!hex) return "";
  if (typeof buildDiceColorPalette === "function") {
    const p = buildDiceColorPalette(hex);
    return `--die-face-bg:${p.faceBg};--die-face-side:${p.faceSide};--die-face-border:${p.border};--die-face-text:${p.text};--die-glow:${p.glow};`;
  }
  return `--die-face-bg:${hex};`;
}

function startBoardDiceTumbleNumbers(layerEl, roll, immediate = false) {
  clearBoardDiceRollTimers();
  if (!layerEl || !roll || !Array.isArray(roll.dice)) return;
  const canvas = layerEl.querySelector?.("#boardDice3dCanvas")
    || (typeof document !== "undefined" ? document.getElementById?.("boardDice3dCanvas") : null);
  const engine = typeof BoardDice3D !== "undefined"
    ? BoardDice3D
    : (typeof window !== "undefined" ? window.BoardDice3D : null);
  if (canvas && engine?.animateRoll) {
    engine.animateRoll(canvas, roll, { immediate });
  }
}

function renderBoardStageDiceLayer() {
  const roll = state.boardActiveDiceRoll;
  if (!roll || !Array.isArray(roll.dice) || !roll.dice.length) {
    return `<div id="boardStageDiceLayer" class="board-stage-dice-layer" hidden aria-hidden="true"></div>`;
  }
  const animate = boardRenderedDiceRollId !== roll.rollId;
  boardRenderedDiceRollId = roll.rollId;
  const rollerColor = roll.color && /^#[0-9a-f]{6}$/i.test(roll.color) ? roll.color.toLowerCase() : "";
  const badgeTone = roll.isCrit ? "is-crit" : roll.isFumble ? "is-fumble" : "";
  const rollerBadge = roll.rollerName
    ? `<span class="board-stage-dice-roller"><span class="board-stage-dice-dot" style="background:${esc(rollerColor || "#38bdf8")};"></span>${esc(roll.rollerName)}</span>`
    : "";
  const diceChips = roll.dice.map((die) => {
    const cls = die.role === "pavor" ? "is-pavor" : die.cancelled ? "is-cancelled" : "";
    const tag = die.role === "pavor" ? `Pavor d${die.sides}` : `d${die.sides}`;
    return `<span class="board-stage-dice-chip ${cls}">${esc(tag)}: ${esc(String(die.value))}</span>`;
  }).join("");
  return `
    <div id="boardStageDiceLayer" class="board-stage-dice-layer" data-roll-id="${esc(roll.rollId)}" aria-live="polite">
      <canvas id="boardDice3dCanvas" class="board-dice3d-canvas" aria-hidden="true"></canvas>
      <div class="board-stage-dice-summary ${badgeTone} ${animate ? "is-appearing" : ""}" onpointerdown="event.stopPropagation()">
        <strong class="board-stage-dice-total">${esc(String(roll.total))}</strong>
        ${rollerBadge}
        ${diceChips ? `<span class="board-stage-dice-chips">${diceChips}</span>` : ""}
        <span class="board-stage-dice-meta">${esc(roll.dtStatus || roll.title)}</span>
        <button type="button" class="board-stage-dice-close" onclick="clearBoardStageDice()" aria-label="Limpar dados do tabuleiro" title="Limpar dados">×</button>
      </div>
    </div>
  `;
}

function rememberBoardRollId(rollId) {
  if (!rollId) return;
  boardSeenRollIds.add(rollId);
  if (boardSeenRollIds.size > 60) {
    const first = boardSeenRollIds.values().next().value;
    if (first) boardSeenRollIds.delete(first);
  }
}

function showBoardStageDicePayload(payload, broadcast = true, persistRemote = false) {
  if (!payload || !Array.isArray(payload.dice) || !payload.dice.length) return;
  if (boardStageDiceTimer && typeof window !== "undefined") {
    window.clearTimeout?.(boardStageDiceTimer);
    boardStageDiceTimer = null;
  }
  rememberBoardRollId(payload.rollId);
  state.boardActiveDiceRoll = payload;
  boardRenderedDiceRollId = null;
  const layer = typeof document !== "undefined" ? document.getElementById?.("boardStageDiceLayer") : null;
  if (layer) {
    const temp = document.createElement?.("div");
    if (temp) {
      temp.innerHTML = renderBoardStageDiceLayer();
      const nextLayer = temp.firstElementChild;
      if (nextLayer && layer.replaceWith) {
        layer.replaceWith(nextLayer);
        startBoardDiceTumbleNumbers(nextLayer, payload, false);
      }
    }
  }
  if (broadcast) {
    sendBoardSilentSync("dice-roll", { roll: payload });
  }
  if (persistRemote && state.activeCampaignId && state.authUser && typeof api === "function") {
    api(`/api/campaigns/${state.activeCampaignId}/rolls`, "POST", {
      ...payload,
      scene_id: state.boardSceneId || null
    }).then((res) => {
      if (res?.id && state.boardRollCursorByCampaign) {
        const prev = Number(state.boardRollCursorByCampaign[state.activeCampaignId] || 0);
        if (res.id > prev) state.boardRollCursorByCampaign[state.activeCampaignId] = res.id;
      }
    }).catch(() => {
      // Silencioso para não interromper a animação local
    });
  }
  if (typeof window !== "undefined" && typeof window.setTimeout === "function") {
    boardStageDiceTimer = window.setTimeout(() => {
      if (state.boardActiveDiceRoll?.rollId === payload.rollId) {
        clearBoardStageDice(false);
      }
    }, 12000);
  }
}

function triggerBoardStageDiceRoll(rollResult) {
  if (typeof buildBoardDiceRollPayload !== "function") return;
  const rollerName = state.authUser?.displayName || state.authUser?.username || "";
  const rollerRole = typeof isActiveCampaignOwner === "function" && isActiveCampaignOwner() ? "mestre" : "player";
  const color = typeof getCurrentDiceColor === "function" ? getCurrentDiceColor() : (state.diceColor || "#38bdf8");
  const payload = buildBoardDiceRollPayload(rollResult, "", {
    color,
    rollerName,
    rollerRole,
    userId: state.authUser?.id || null
  });
  if (!payload) return;
  showBoardStageDicePayload(payload, true, true);
}

function clearBoardStageDice(broadcast = true) {
  clearBoardDiceRollTimers();
  if (boardStageDiceTimer && typeof window !== "undefined") {
    window.clearTimeout?.(boardStageDiceTimer);
    boardStageDiceTimer = null;
  }
  state.boardActiveDiceRoll = null;
  boardRenderedDiceRollId = null;
  const canvas = typeof document !== "undefined" ? document.getElementById?.("boardDice3dCanvas") : null;
  const engine = typeof BoardDice3D !== "undefined"
    ? BoardDice3D
    : (typeof window !== "undefined" ? window.BoardDice3D : null);
  if (canvas && engine?.stopAnimation) engine.stopAnimation(canvas);
  const layer = typeof document !== "undefined" ? document.getElementById?.("boardStageDiceLayer") : null;
  if (layer) {
    layer.hidden = true;
    layer.innerHTML = "";
  }
  if (broadcast) {
    sendBoardSilentSync("dice-clear", {});
  }
}

async function pollCampaignBoardRolls() {
  if (boardRollPollInFlight) return;
  if (state.viewMode !== "board" || state.boardMode !== "map" || !state.activeCampaignId || !state.authUser) return;
  if (typeof document !== "undefined" && document.hidden) return;
  if (typeof api !== "function") return;
  const campaignId = state.activeCampaignId;
  const cursorMap = state.boardRollCursorByCampaign || (state.boardRollCursorByCampaign = {});
  const hasCursor = cursorMap[campaignId] !== undefined;
  boardRollPollInFlight = true;
  try {
    const query = hasCursor ? `?since=${encodeURIComponent(cursorMap[campaignId])}` : "";
    const res = await api(`/api/campaigns/${campaignId}/rolls${query}`);
    if (state.activeCampaignId !== campaignId) return;
    if (typeof res?.latestId === "number") {
      cursorMap[campaignId] = Math.max(Number(cursorMap[campaignId] || 0), res.latestId);
    }
    if (hasCursor && Array.isArray(res?.rolls) && res.rolls.length > 0) {
      const latest = res.rolls[res.rolls.length - 1];
      if (latest && latest.rollId && !boardSeenRollIds.has(latest.rollId)) {
        showBoardStageDicePayload(latest, false, false);
      }
    }
  } catch {
    // Falha transitória de rede ignorada
  } finally {
    boardRollPollInFlight = false;
  }
}

if (typeof window !== "undefined" && typeof window.setInterval === "function" && !boardRollPollTimer) {
  boardRollPollTimer = window.setInterval(() => {
    void pollCampaignBoardRolls();
  }, 1500);
}

function refreshBoardDioramaDepths(stage) {
  if (!stage) return;
  const sceneId = state.boardSceneId;
  stage.querySelectorAll("[data-board-kind][data-board-id]").forEach((node) => {
    const kind = node.dataset.boardKind;
    const id = Number(node.dataset.boardId);
    const table = kind === "token" ? "board_tokens" : kind === "prop" ? "board_props" : "board_markers";
    const record = (state[table] || []).find((entry) => entry.id === id && entry.scene_id === sceneId);
    if (!record) return;
    const selected = state.boardSelection?.type === kind && state.boardSelection.id === id;
    const layer = kind === "token" ? "character" : kind === "prop" ? getBoardLayerInfo(record.layer).key : "overlay";
    node.style.zIndex = String(getBoardElementZIndex(layer, record.x, record.y, selected, kind === "marker"));
  });
  stage.querySelectorAll(".board-fog-mist-billow[data-board-x][data-board-y]").forEach((billow) => {
    const bx = Number(billow.dataset.boardX);
    const by = Number(billow.dataset.boardY);
    if (Number.isFinite(bx) && Number.isFinite(by)) {
      billow.style.zIndex = String(getBoardElementZIndex("overlay", bx, by, false, false) + 25);
    }
  });
}

function refreshBoardStandeeFacings() {
  // Orientação automática removida: objetos mantêm sua orientação original e são ajustados livremente.
}

// =========================================================================
// CAMADAS DE SOBREPOSIÇÃO, PASTAS E ARRASTE DIRETO PARA O MAPA
// =========================================================================
function setBoardImageLayer(layerKey) {
  const safeLayer = getBoardLayerInfo(layerKey).key;
  if (state.boardImageLayer !== safeLayer) {
    state.boardImageLayer = safeLayer;
    state.boardImageFolder = "__all__";
  }
  if (state.viewMode === "board") {
    const updatedDock = refreshBoardDockDom();
    const updatedModal = refreshBoardAssetsModalDom();
    if (!updatedDock && !updatedModal) renderBoardWorkspace();
  }
}

function selectBoardDockLayer(layerKey) {
  const safeLayer = getBoardLayerInfo(layerKey).key;
  if (state.boardImageLayer === safeLayer) {
    state.boardDockExpanded = !state.boardDockExpanded;
  } else {
    state.boardImageLayer = safeLayer;
    state.boardImageFolder = "__all__";
    state.boardDockExpanded = true;
  }
  if (state.viewMode === "board") {
    if (!refreshBoardDockDom()) renderBoardWorkspace();
    refreshBoardAssetsModalDom();
  }
}

function setBoardImageFolder(folderName) {
  state.boardImageFolder = (!folderName || folderName === "__none__") ? "__all__" : folderName;
  if (state.viewMode === "board") {
    const updatedDock = refreshBoardDockDom();
    const updatedModal = refreshBoardAssetsModalDom();
    if (!updatedDock && !updatedModal) renderBoardWorkspace();
  }
}

function selectBoardDockFolder(folderName) {
  const nextFolder = (!folderName || folderName === "__none__") ? "__all__" : folderName;
  if (state.boardImageFolder === nextFolder) {
    state.boardDockExpanded = !state.boardDockExpanded;
  } else {
    state.boardImageFolder = nextFolder;
    state.boardDockExpanded = true;
  }
  if (state.viewMode === "board") {
    if (!refreshBoardDockDom()) renderBoardWorkspace();
    refreshBoardAssetsModalDom();
  }
}

function toggleBoardDockExpanded() {
  state.boardDockExpanded = !state.boardDockExpanded;
  if (state.viewMode === "board") {
    if (!refreshBoardDockDom()) renderBoardWorkspace();
  }
}

function toggleBoardDockSearch() {
  state.boardDockSearchOpen = !state.boardDockSearchOpen;
  if (state.boardDockSearchOpen) state.boardDockExpanded = true;
  if (state.viewMode === "board") {
    if (!refreshBoardDockDom()) renderBoardWorkspace();
    if (state.boardDockSearchOpen) {
      window.setTimeout(() => $("boardDockSearchInput")?.focus(), 0);
    }
  }
}

function openBoardAssetsModal() {
  state.boardAssetsModalOpen = true;
  if (!refreshBoardAssetsModalDom()) {
    const modal = typeof document !== "undefined" ? document.querySelector?.("[data-board-assets-modal]") : null;
    if (modal) modal.hidden = false;
  }
}

function closeBoardAssetsModal() {
  state.boardAssetsModalOpen = false;
  const modal = typeof document !== "undefined" ? document.querySelector?.("[data-board-assets-modal]") : null;
  if (modal) modal.hidden = true;
  else refreshBoardAssetsModalDom();
}

function focusBoardNewFolderInput() {
  const input = $("boardNewFolderName");
  if (input) {
    input.focus();
    input.select?.();
  }
}

function setBoardImageSearch(query, source) {
  state.boardImageSearch = String(query || "");
  const sceneId = state.boardSceneId;
  if (!sceneId) return;
  const sceneMedia = (state.scene_media || []).filter((media) => media.scene_id === sceneId);
  const ctx = getBoardImageFolderContext(sceneId, sceneMedia);
  const grid = $("boardAssetsGrid");
  if (grid) {
    grid.innerHTML = renderBoardAssetsGridHtml(sceneId, ctx);
  }
  const subtitle = $("boardAssetsSubtitle");
  if (subtitle) {
    subtitle.textContent = ctx.activeFolder === "__all__" && !ctx.searchQuery
      ? `${ctx.folderNames.length} ${ctx.folderNames.length === 1 ? "pasta" : "pastas"} · ${ctx.counts.total} ${ctx.counts.total === 1 ? "imagem" : "imagens"}`
      : `${ctx.visibleImages.length} ${ctx.visibleImages.length === 1 ? "imagem" : "imagens"}`;
  }
  const thumbs = $("boardDockThumbs");
  if (thumbs) {
    thumbs.innerHTML = renderBoardDockThumbsHtml(sceneId, ctx);
  }
  const dockTitle = document.querySelector(".board-dock-shelf-title");
  if (dockTitle) {
    const shelfCount = ctx.activeFolder === "__all__" && !ctx.searchQuery ? ctx.counts.total : ctx.visibleImages.length;
    const shelfLabel = ctx.activeFolder === "__all__" ? `Camada: ${ctx.layerMeta.label}` : `${ctx.layerMeta.label} › ${ctx.activeFolder}`;
    dockTitle.innerHTML = `${esc(shelfLabel)} · ${shelfCount} <small class="board-dock-hint">Arraste para o mapa</small>`;
  }
  const modalInput = $("boardAssetsSearchInput");
  if (source !== "modal" && modalInput) modalInput.value = state.boardImageSearch;
  const dockInput = $("boardDockSearchInput");
  if (source !== "dock" && dockInput) dockInput.value = state.boardImageSearch;
}

function handleBoardAssetThumbClick(event, sceneId, mediaId) {
  if (Date.now() - boardLastDragAt < 260) {
    event?.preventDefault?.();
    return;
  }
  const media = (state.scene_media || []).find((entry) => entry.id === mediaId);
  const replaceMap = typeof shouldReplaceMapOnDrop === "function"
    ? shouldReplaceMapOnDrop(media?.layer, getBoardActiveLayer())
    : (media?.layer === "map" || getBoardActiveLayer() === "map");
  if (replaceMap) {
    setSceneMapFromMedia(sceneId, mediaId);
    return;
  }
  placeMediaAsBoardProp(sceneId, mediaId, 50, 50);
}

function startBoardAssetDrag(event, sceneId, mediaId, fromModal = false) {
  if (boardIsPlayerView() || state.boardGameMode || event.button !== 0) return;
  if (event.target?.closest?.("button, select, input, label")) {
    if (!event.currentTarget?.classList?.contains("board-dock-thumb")) return;
  }
  const media = (state.scene_media || []).find((entry) => entry.id === mediaId);
  const activeLayer = getBoardActiveLayer();
  const isMapLayer = typeof shouldReplaceMapOnDrop === "function"
    ? shouldReplaceMapOnDrop(media?.layer, activeLayer)
    : (media?.layer === "map" || activeLayer === "map");
  const thumb = boardImgUrl(state.boardSceneAssets?.[sceneId]?.media_images?.[String(mediaId)] || "");
  boardAssetDragState = {
    sceneId,
    mediaId,
    layer: activeLayer,
    isMapLayer,
    fromModal: Boolean(fromModal),
    thumb,
    startX: event.clientX,
    startY: event.clientY,
    active: false,
    ghost: null
  };
  document.addEventListener("pointermove", moveBoardAssetDrag);
  document.addEventListener("pointerup", stopBoardAssetDrag, { once: true });
  document.addEventListener("pointercancel", stopBoardAssetDrag, { once: true });
}

function moveBoardAssetDrag(event) {
  const drag = boardAssetDragState;
  if (!drag) return;
  const dist = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
  if (!drag.active) {
    if (dist < 6) return;
    drag.active = true;
    const ghost = document.createElement("div");
    ghost.className = `board-asset-drag-ghost ${drag.isMapLayer ? "is-map-drag" : ""}`;
    ghost.innerHTML = drag.thumb
      ? `<img src="${esc(drag.thumb)}" alt="" draggable="false" />${drag.isMapLayer ? `<span class="board-asset-drag-badge">Substituir mapa</span>` : ""}`
      : `<span>${drag.isMapLayer ? "MAPA" : "IMG"}</span>`;
    document.body.appendChild(ghost);
    drag.ghost = ghost;
    const stage = $("boardMapStage");
    if (stage) stage.classList.add("is-drop-target");
    if (drag.isMapLayer) {
      const ground = $("boardMapGround");
      if (ground) ground.classList.add("is-map-drop-target");
    }
    if (drag.fromModal) {
      const backdrop = document.querySelector(".board-assets-backdrop");
      if (backdrop) backdrop.classList.add("is-drag-pass-through");
    }
  }
  if (drag.ghost) {
    drag.ghost.style.left = `${event.clientX}px`;
    drag.ghost.style.top = `${event.clientY}px`;
  }
}

function stopBoardAssetDrag(event) {
  document.removeEventListener("pointermove", moveBoardAssetDrag);
  document.removeEventListener("pointerup", stopBoardAssetDrag);
  document.removeEventListener("pointercancel", stopBoardAssetDrag);
  const drag = boardAssetDragState;
  boardAssetDragState = null;
  if (!drag) return;
  if (drag.ghost) drag.ghost.remove();
  const stage = $("boardMapStage");
  if (stage) stage.classList.remove("is-drop-target");
  const ground = $("boardMapGround");
  if (ground) ground.classList.remove("is-map-drop-target");
  const backdrop = document.querySelector(".board-assets-backdrop");
  if (backdrop) backdrop.classList.remove("is-drag-pass-through");
  if (!drag.active) return;

  boardLastDragAt = Date.now();
  const targetAtPoint = typeof document.elementFromPoint === "function"
    ? document.elementFromPoint(event.clientX, event.clientY)
    : null;
  const folderDrop = targetAtPoint?.closest?.("[data-drop-folder]");
  if (folderDrop && drag.fromModal) {
    const targetFolder = folderDrop.dataset.dropFolder;
    if (targetFolder) {
      moveSceneMediaToFolder(drag.mediaId, targetFolder);
      return;
    }
  }
  const scrollEl = document.querySelector(".board-map-scroll");
  if (!stage || !scrollEl) return;
  const scrollRect = scrollEl.getBoundingClientRect();
  const insideBoard =
    event.clientX >= scrollRect.left &&
    event.clientX <= scrollRect.right &&
    event.clientY >= scrollRect.top &&
    event.clientY <= scrollRect.bottom;
  if (!insideBoard) return;
  if (drag.isMapLayer) {
    setSceneMapFromMedia(drag.sceneId, drag.mediaId);
    return;
  }
  const pt = getBoardStagePercentPoint(stage, event.clientX, event.clientY);
  const x = Math.max(2, Math.min(98, Math.round(pt.xPct * 10) / 10));
  const y = Math.max(2, Math.min(98, Math.round(pt.yPct * 10) / 10));
  if (drag.fromModal && state.boardAssetsModalOpen) {
    closeBoardAssetsModal();
  }
  placeMediaAsBoardProp(drag.sceneId, drag.mediaId, x, y);
}

async function renameSceneMediaTitle(mediaId) {
  const item = (state.scene_media || []).find((entry) => entry.id === mediaId);
  if (!item) return;
  const currentBase = String(item.title || "").replace(/\.[^.]+$/, "");
  const extMatch = String(item.title || "").match(/(\.[^.]+)$/);
  const ext = extMatch ? extMatch[1] : "";
  const nextName = await askText("Novo nome da imagem:", currentBase);
  if (!nextName || !nextName.trim()) return;
  const nextTitle = `${nextName.trim()}${ext}`.slice(0, 200);
  if (nextTitle === item.title) return;
  try {
    await api(`/api/scene_media/${mediaId}`, "PUT", { title: nextTitle });
    item.title = nextTitle;
    if (state.viewMode === "board") {
      refreshBoardAssetsModalDom();
      refreshBoardDockDom();
    }
  } catch (error) {
    notifyUser(error.message || "Não foi possível renomear a imagem.");
  }
}

async function createBoardMediaFolder(sceneId) {
  const input = $("boardNewFolderName");
  const name = String(input?.value || "").trim();
  if (!name) {
    notifyUser("Digite o nome da pasta.");
    return;
  }
  const layer = getBoardActiveLayer();
  try {
    const created = await api("/api/media_folders", "POST", { scene_id: sceneId, name, layer });
    state.media_folders = [...(state.media_folders || []), { ...created, layer: created.layer || layer }];
    state.boardImageFolder = created.name;
    if (state.viewMode === "board") {
      refreshBoardAssetsModalDom();
      refreshBoardDockDom();
    }
  } catch (error) {
    notifyUser(error.message || "Não foi possível criar a pasta.");
  }
}

async function renameBoardMediaFolder(folderId) {
  const folder = (state.media_folders || []).find((entry) => entry.id === folderId);
  if (!folder) return;
  const nextName = await askText("Novo nome da pasta:", folder.name);
  if (!nextName || nextName.trim() === folder.name) return;
  const folderLayer = getBoardLayerInfo(folder.layer).key;
  try {
    const res = await api(`/api/media_folders/${folderId}`, "PUT", { name: nextName.trim() });
    const oldName = folder.name;
    folder.name = res.name;
    for (const item of state.scene_media || []) {
      if (item.scene_id === folder.scene_id && getBoardLayerInfo(item.layer).key === folderLayer && item.folder === oldName) {
        item.folder = res.name;
      }
    }
    if (state.boardImageFolder === oldName) state.boardImageFolder = res.name;
    if (state.viewMode === "board") {
      refreshBoardAssetsModalDom();
      refreshBoardDockDom();
    }
  } catch (error) {
    notifyUser(error.message || "Não foi possível renomear a pasta.");
  }
}

async function deleteBoardMediaFolder(folderId) {
  const folder = (state.media_folders || []).find((entry) => entry.id === folderId);
  if (!folder) return;
  if (!(await confirmAction(`Excluir a pasta “${folder.name}”? As imagens voltarão para a raiz da camada.`))) return;
  const folderLayer = getBoardLayerInfo(folder.layer).key;
  try {
    await api(`/api/media_folders/${folderId}`, "DELETE");
    state.media_folders = (state.media_folders || []).filter((entry) => entry.id !== folderId);
    for (const item of state.scene_media || []) {
      if (item.scene_id === folder.scene_id && getBoardLayerInfo(item.layer).key === folderLayer && item.folder === folder.name) {
        item.folder = "";
      }
    }
    if (state.boardImageFolder === folder.name) state.boardImageFolder = "__all__";
    if (state.viewMode === "board") {
      refreshBoardAssetsModalDom();
      refreshBoardDockDom();
    }
  } catch (error) {
    notifyUser(error.message || "Não foi possível excluir a pasta.");
  }
}

async function moveSceneMediaToFolder(mediaId, folderName) {
  try {
    const res = await api(`/api/scene_media/${mediaId}`, "PUT", { folder: folderName || "" });
    const item = (state.scene_media || []).find((entry) => entry.id === mediaId);
    if (item) item.folder = res.folder || "";
    if (state.viewMode === "board") {
      refreshBoardAssetsModalDom();
      refreshBoardDockDom();
    }
  } catch (error) {
    notifyUser(error.message || "Não foi possível mover a imagem.");
  }
}

async function moveSceneMediaToLayer(mediaId, nextLayerKey) {
  const safeLayer = getBoardLayerInfo(nextLayerKey).key;
  try {
    const res = await api(`/api/scene_media/${mediaId}`, "PUT", { layer: safeLayer, folder: "" });
    const item = (state.scene_media || []).find((entry) => entry.id === mediaId);
    if (item) {
      item.layer = res.layer || safeLayer;
      item.folder = res.folder || "";
    }
    if (state.viewMode === "board") {
      refreshBoardAssetsModalDom();
      refreshBoardDockDom();
    }
  } catch (error) {
    notifyUser(error.message || "Não foi possível mover a imagem de camada.");
  }
}

async function setSceneMapFromMedia(sceneId, mediaId) {
  try {
    setBoardMediaTransferStatus("image", "Aplicando imagem como mapa...");
    const res = await api(`/api/scenes/${sceneId}`, "PUT", { map_media_id: mediaId });
    const scene = state.scenes.find((entry) => entry.id === sceneId);
    if (scene) scene.has_map = 1;
    const nextMapUrl = res?.map_image_url || state.boardSceneAssets?.[sceneId]?.media_images?.[String(mediaId)] || `/api/scenes/${sceneId}/map?v=${Date.now()}`;
    state.boardSceneAssets[sceneId] = {
      ...(state.boardSceneAssets[sceneId] || { token_images: {}, prop_images: {}, media_images: {} }),
      loading: false,
      map_image_data: nextMapUrl
    };
    setBoardMediaTransferStatus("image", "");
    if (state.boardAssetsModalOpen) state.boardAssetsModalOpen = false;
    if (state.viewMode === "board") renderBoardWorkspace();
  } catch (error) {
    setBoardMediaTransferStatus("image", "");
    notifyUser(error.message || "Não foi possível definir a imagem como mapa.");
  }
}

async function placeMediaAsBoardProp(sceneId, mediaId, x = 50, y = 50) {
  const media = (state.scene_media || []).find((entry) => entry.id === mediaId);
  const label = media ? media.title.replace(/\.[^.]+$/, "") : "Objeto";
  const propLayer = getBoardLayerInfo(media?.layer || getBoardActiveLayer()).key;
  const cachedImage = state.boardSceneAssets?.[sceneId]?.media_images?.[String(mediaId)] || `/api/scene_media/${mediaId}/file`;
  const tempId = boardTempPropSeq--;
  const optimisticProp = {
    id: tempId,
    scene_id: sceneId,
    media_id: mediaId,
    label,
    x,
    y,
    has_image: 1,
    scale: 1,
    facing_mode: "right",
    layer: propLayer,
    locked: 0,
    is_hidden: 0
  };
  state.board_props = [...(state.board_props || []), optimisticProp];
  const assets = state.boardSceneAssets[sceneId] || { map_image_data: "", token_images: {}, prop_images: {}, media_images: {} };
  assets.prop_images = { ...(assets.prop_images || {}), [String(tempId)]: cachedImage };
  state.boardSceneAssets[sceneId] = assets;
  state.boardSelection = { type: "prop", id: tempId };

  if (state.boardAssetsModalOpen) {
    closeBoardAssetsModal();
  }

  const stage = typeof document !== "undefined" ? document.getElementById?.("boardMapStage") : null;
  let insertedNode = null;
  if (stage && state.boardSceneId === sceneId && typeof document.createElement === "function") {
    const tmpWrap = document.createElement("div");
    tmpWrap.innerHTML = renderBoardProp(optimisticProp);
    insertedNode = tmpWrap.firstElementChild;
    if (insertedNode) {
      stage.appendChild(insertedNode);
      refreshBoardSelectionDom();
    }
  } else if (state.viewMode === "board") {
    renderBoardWorkspace();
  }

  try {
    const created = await api("/api/board_props", "POST", {
      scene_id: sceneId,
      media_id: mediaId,
      label,
      x,
      y,
      scale: 1,
      facing_mode: "right",
      layer: propLayer
    });
    const idx = (state.board_props || []).findIndex((entry) => entry.id === tempId);
    const liveX = idx >= 0 ? state.board_props[idx].x : x;
    const liveY = idx >= 0 ? state.board_props[idx].y : y;
    const liveScale = idx >= 0 ? state.board_props[idx].scale : 1;
    const liveLayer = idx >= 0 ? (state.board_props[idx].layer || propLayer) : propLayer;
    const finalProp = { ...created, x: liveX, y: liveY, scale: liveScale, layer: created.layer || liveLayer };
    if (idx >= 0) state.board_props[idx] = finalProp;
    else state.board_props.push(finalProp);

    delete assets.prop_images[String(tempId)];
    assets.prop_images[String(created.id)] = created.image_url || cachedImage;
    if (state.boardSelection?.type === "prop" && state.boardSelection.id === tempId) {
      state.boardSelection = { type: "prop", id: created.id };
    }
    if (insertedNode && insertedNode.isConnected) {
      const replWrap = document.createElement("div");
      replWrap.innerHTML = renderBoardProp(finalProp);
      const nextNode = replWrap.firstElementChild;
      if (nextNode) insertedNode.replaceWith(nextNode);
      refreshBoardSelectionDom();
    } else if (state.viewMode === "board") {
      renderBoardWorkspace();
    }
    if (liveX !== x || liveY !== y || liveScale !== 1) {
      void api(`/api/board_props/${created.id}`, "PUT", { x: liveX, y: liveY, scale: liveScale }).catch(() => {});
    }
  } catch (error) {
    state.board_props = (state.board_props || []).filter((entry) => entry.id !== tempId);
    delete assets.prop_images[String(tempId)];
    if (insertedNode && insertedNode.isConnected) insertedNode.remove();
    if (state.boardSelection?.type === "prop" && state.boardSelection.id === tempId) {
      state.boardSelection = null;
    }
    notifyUser(error.message || "Não foi possível colocar a imagem no tabuleiro.");
  }
}

async function updateBoardPropOption(propId, updates) {
  try {
    await api(`/api/board_props/${propId}`, "PUT", updates);
    const prop = (state.board_props || []).find((entry) => entry.id === propId);
    if (prop) Object.assign(prop, updates);
    state.boardContextMenu = null;
    const node = typeof document !== "undefined"
      ? document.querySelector?.(`[data-board-kind="prop"][data-board-id="${propId}"]`)
      : null;
    if (node && (updates.scale !== undefined || updates.layer !== undefined)) {
      if (updates.scale !== undefined) {
        node.style.setProperty("--prop-scale", String(updates.scale));
        const badge = node.querySelector?.(".board-prop-scale-badge");
        if (badge) badge.textContent = `${Math.round(Number(updates.scale) * 100)}%`;
      }
      if (updates.layer !== undefined) {
        const nextLayer = getBoardLayerInfo(updates.layer).key;
        node.dataset.boardLayer = nextLayer;
        refreshBoardDioramaDepths($("boardMapStage"));
      }
      refreshBoardContextMenuDom();
    } else if (state.viewMode === "board") {
      renderBoardWorkspace();
    }
  } catch (error) {
    notifyUser(error.message || "Não foi possível atualizar o objeto.");
  }
}

// =========================================================================
// EDITOR DE CORTE E STANDEE EM PÉ (CANVAS)
// =========================================================================
function getCropPresetSize(preset) {
  if (preset === "portrait") return { w: 320, h: 320 };
  if (preset === "wide") return { w: 420, h: 300 };
  return { w: 280, h: 420 };
}

async function importAndCropBoardImage(sceneId) {
  const input = $("boardCropFile") || $("boardImageFile");
  const file = input?.files?.[0];
  if (!file) {
    if (input) {
      input.onchange = () => {
        input.onchange = null;
        if (input.files?.[0]) {
          importAndCropBoardImage(sceneId);
        }
      };
      input.click();
    }
    return;
  }
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    setBoardMediaTransferStatus("image", "Selecione uma imagem PNG, JPEG ou WebP.");
    return;
  }
  if (!file.size || file.size > BOARD_MAX_IMAGE_BYTES) {
    setBoardMediaTransferStatus("image", `A imagem deve ter no máximo ${BOARD_MAX_IMAGE_MB} MB.`);
    return;
  }
  const dataUrl = await readBoardImage(file);
  try { input.value = ""; } catch {}
  openBoardImageCropper({
    sceneId,
    sourceDataUrl: dataUrl,
    title: file.name.replace(/\.[^.]+$/, "") || "Recorte",
    mediaId: null,
    tokenId: null,
    propId: null
  });
}

async function openBoardImageCropperForMedia(sceneId, mediaId) {
  let dataUrl = state.boardSceneAssets?.[sceneId]?.media_images?.[String(mediaId)] || "";
  if (!dataUrl) {
    const fetched = await api(`/api/scene_media/${mediaId}`);
    dataUrl = fetched.data_url || "";
  }
  const media = (state.scene_media || []).find((entry) => entry.id === mediaId);
  if (!dataUrl) {
    notifyUser("Não foi possível carregar esta imagem para corte.");
    return;
  }
  openBoardImageCropper({
    sceneId,
    sourceDataUrl: dataUrl,
    title: (media?.title || "Recorte").replace(/\.[^.]+$/, ""),
    mediaId,
    tokenId: null,
    propId: null
  });
}

function openBoardImageCropperForProp(sceneId, propId) {
  const prop = (state.board_props || []).find((entry) => entry.id === propId);
  const dataUrl = state.boardSceneAssets?.[sceneId]?.prop_images?.[String(propId)] || "";
  if (!prop || !dataUrl) {
    notifyUser("Imagem do objeto indisponível para edição.");
    return;
  }
  state.boardContextMenu = null;
  openBoardImageCropper({
    sceneId,
    sourceDataUrl: dataUrl,
    title: prop.label || "Objeto",
    mediaId: prop.media_id || null,
    tokenId: null,
    propId
  });
}

function openBoardImageCropperForToken(sceneId, tokenId) {
  const token = (state.board_tokens || []).find((entry) => entry.id === tokenId);
  if (!token) return;
  const entity = token.entity_type === "agent"
    ? state.agents.find((agent) => agent.id === token.entity_id)
    : state.npcs.find((npc) => npc.id === token.entity_id);
  const dataUrl = boardImgUrl(
    state.boardSceneAssets?.[sceneId]?.token_images?.[tokenId] ||
    entity?.portrait_data ||
    entity?.image_url ||
    ""
  );
  if (!dataUrl) {
    notifyUser("Este personagem ainda não possui imagem. Importe uma imagem pela aba Imagens.");
    return;
  }
  state.boardContextMenu = null;
  openBoardImageCropper({
    sceneId,
    sourceDataUrl: dataUrl,
    title: entity?.name || "Personagem",
    mediaId: null,
    tokenId,
    propId: null
  });
}

function openBoardImageCropper({ sceneId, sourceDataUrl, title, mediaId = null, tokenId = null, propId = null }) {
  state.boardCropModal = {
    sceneId,
    sourceDataUrl,
    title: title || "Recorte",
    mediaId,
    tokenId,
    propId,
    preset: "standee",
    zoom: 1,
    panX: 0,
    panY: 0,
    flipX: false,
    propScale: 1,
    bgRemoveMode: "light",
    bgThreshold: 0,
    targetEntityKey: ""
  };
  boardCropSourceImage = null;
  if (state.viewMode === "board") renderBoardWorkspace();
  const img = new Image();
  img.onload = () => {
    boardCropSourceImage = img;
    drawBoardCropCanvas();
  };
  img.src = boardImgUrl(sourceDataUrl);
}

function closeBoardCropModal() {
  state.boardCropModal = null;
  boardCropSourceImage = null;
  boardCropDragState = null;
  if (state.viewMode === "board") renderBoardWorkspace();
}

function updateBoardCropOption(field, value) {
  const modal = state.boardCropModal;
  if (!modal) return;
  modal[field] = value;
  if (field === "preset") {
    modal.panX = 0;
    modal.panY = 0;
    const canvas = $("boardCropCanvas");
    if (canvas) {
      const size = getCropPresetSize(value);
      canvas.width = size.w;
      canvas.height = size.h;
    }
    document.querySelectorAll("[data-crop-preset]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.cropPreset === value);
    });
  }
  if (field === "zoom") {
    const label = $("boardCropZoomLabel");
    if (label) label.textContent = `${Number(value).toFixed(2).replace(".", ",")}×`;
  }
  if (field === "propScale") {
    const label = $("boardCropScaleLabel");
    if (label) label.textContent = `${Number(value).toFixed(2).replace(".", ",")}×`;
  }
  if (field === "bgThreshold") {
    const label = $("boardCropBgLabel");
    if (label) label.textContent = Number(value) > 0 ? `${Math.round(Number(value))}` : "Off";
  }
  drawBoardCropCanvas();
}

function startBoardCropDrag(event) {
  if (!state.boardCropModal || event.button !== 0) return;
  event.preventDefault();
  boardCropDragState = {
    startX: event.clientX,
    startY: event.clientY,
    panX: state.boardCropModal.panX,
    panY: state.boardCropModal.panY
  };
  document.addEventListener("pointermove", moveBoardCropDrag);
  document.addEventListener("pointerup", stopBoardCropDrag, { once: true });
}

function moveBoardCropDrag(event) {
  if (!boardCropDragState || !state.boardCropModal) return;
  const canvas = $("boardCropCanvas");
  const rect = canvas?.getBoundingClientRect?.();
  const scaleX = rect && rect.width > 0 ? canvas.width / rect.width : 1;
  const scaleY = rect && rect.height > 0 ? canvas.height / rect.height : 1;
  state.boardCropModal.panX = boardCropDragState.panX + (event.clientX - boardCropDragState.startX) * scaleX;
  state.boardCropModal.panY = boardCropDragState.panY + (event.clientY - boardCropDragState.startY) * scaleY;
  drawBoardCropCanvas();
}

function stopBoardCropDrag() {
  document.removeEventListener("pointermove", moveBoardCropDrag);
  boardCropDragState = null;
}

function applyCropBackgroundRemoval(ctx, width, height, mode, threshold) {
  const limit = Number(threshold) || 0;
  if (limit <= 0) return;
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const cutoff = limit * 2.2;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const isMatch = mode === "dark" ? luma <= cutoff : luma >= 255 - cutoff;
    if (isMatch) data[i + 3] = 0;
  }
  ctx.putImageData(imageData, 0, 0);
}

function drawBoardCropCanvas() {
  const modal = state.boardCropModal;
  const canvas = typeof document !== "undefined" ? document.getElementById?.("boardCropCanvas") : null;
  if (!modal || !canvas || !boardCropSourceImage) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  if (modal.flipX) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  const rect = typeof computeCropDrawRect === "function"
    ? computeCropDrawRect(
      boardCropSourceImage.naturalWidth || boardCropSourceImage.width,
      boardCropSourceImage.naturalHeight || boardCropSourceImage.height,
      w,
      h,
      modal.zoom,
      modal.panX,
      modal.panY
    )
    : { x: 0, y: 0, w, h };
  ctx.drawImage(boardCropSourceImage, rect.x, rect.y, rect.w, rect.h);
  ctx.restore();
  applyCropBackgroundRemoval(ctx, w, h, modal.bgRemoveMode, modal.bgThreshold);

  const previewImg = typeof document !== "undefined" ? document.getElementById?.("boardCropStandeePreviewImg") : null;
  if (previewImg) {
    previewImg.src = canvas.toDataURL("image/png");
  }
}

function getCroppedPngDataUrl() {
  const canvas = $("boardCropCanvas");
  if (!canvas) throw new Error("Área de corte não encontrada.");
  drawBoardCropCanvas();
  return canvas.toDataURL("image/png");
}

async function saveBoardCropAsMedia() {
  const modal = state.boardCropModal;
  if (!modal) return;
  try {
    const dataUrl = getCroppedPngDataUrl();
    const title = (modal.title || "Recorte").trim().slice(0, 190);
    if (modal.mediaId) {
      await api(`/api/scene_media/${modal.mediaId}`, "PUT", { title: `${title}.png`, data_url: dataUrl });
      const media = (state.scene_media || []).find((entry) => entry.id === modal.mediaId);
      if (media) media.title = `${title}.png`;
      const assets = state.boardSceneAssets[modal.sceneId] || { map_image_data: "", token_images: {}, prop_images: {}, media_images: {} };
      assets.media_images = { ...(assets.media_images || {}), [String(modal.mediaId)]: dataUrl };
      state.boardSceneAssets[modal.sceneId] = assets;
    } else {
      const folder = state.boardImageFolder && !["__all__", "__none__"].includes(state.boardImageFolder)
        ? state.boardImageFolder
        : "";
      const layer = getBoardActiveLayer();
      const created = await api("/api/scene_media", "POST", {
        scene_id: modal.sceneId,
        title: `${title}.png`,
        kind: "image",
        folder,
        layer,
        data_url: dataUrl
      });
      state.scene_media.push({ id: created.id, scene_id: modal.sceneId, title: `${title}.png`, kind: "image", folder, layer });
      const assets = state.boardSceneAssets[modal.sceneId] || { map_image_data: "", token_images: {}, prop_images: {}, media_images: {} };
      assets.media_images = { ...(assets.media_images || {}), [String(created.id)]: dataUrl };
      state.boardSceneAssets[modal.sceneId] = assets;
    }
    closeBoardCropModal();
  } catch (error) {
    notifyUser(error.message || "Não foi possível salvar a imagem recortada.");
  }
}

async function saveBoardCropToMap() {
  const modal = state.boardCropModal;
  if (!modal) return;
  try {
    const dataUrl = getCroppedPngDataUrl();
    if (modal.tokenId) {
      await api(`/api/board_tokens/${modal.tokenId}`, "PUT", { image_data: dataUrl });
      const token = (state.board_tokens || []).find((entry) => entry.id === modal.tokenId);
      if (token) {
        token.has_custom_image = 1;
        const assets = state.boardSceneAssets[modal.sceneId] || { map_image_data: "", token_images: {}, prop_images: {}, media_images: {} };
        assets.token_images = { ...(assets.token_images || {}), [modal.tokenId]: dataUrl };
        state.boardSceneAssets[modal.sceneId] = assets;
      }
      closeBoardCropModal();
      return;
    }
    if (modal.propId) {
      await api(`/api/board_props/${modal.propId}`, "PUT", {
        label: modal.title || "Objeto",
        image_data: dataUrl,
        scale: Number(modal.propScale) || 1
      });
      const prop = (state.board_props || []).find((entry) => entry.id === modal.propId);
      if (prop) {
        prop.label = modal.title || "Objeto";
        prop.scale = Number(modal.propScale) || 1;
      }
      const assets = state.boardSceneAssets[modal.sceneId] || { map_image_data: "", token_images: {}, prop_images: {}, media_images: {} };
      assets.prop_images = { ...(assets.prop_images || {}), [String(modal.propId)]: dataUrl };
      state.boardSceneAssets[modal.sceneId] = assets;
      closeBoardCropModal();
      return;
    }
    if (modal.targetEntityKey) {
      const [entityType, rawId] = modal.targetEntityKey.split(":");
      const entityId = Number(rawId);
      const existing = (state.board_tokens || []).find(
        (token) => token.scene_id === modal.sceneId && token.entity_type === entityType && token.entity_id === entityId
      );
      if (existing) {
        await api(`/api/board_tokens/${existing.id}`, "PUT", { image_data: dataUrl });
        existing.has_custom_image = 1;
        const assets = state.boardSceneAssets[modal.sceneId] || { map_image_data: "", token_images: {}, prop_images: {}, media_images: {} };
        assets.token_images = { ...(assets.token_images || {}), [existing.id]: dataUrl };
        state.boardSceneAssets[modal.sceneId] = assets;
        state.boardSelection = { type: "token", id: existing.id };
      } else {
        const res = await api("/api/board_tokens", "POST", {
          scene_id: modal.sceneId,
          entity_type: entityType,
          entity_id: entityId,
          x: 50,
          y: 50,
          image_data: dataUrl
        });
        state.board_tokens.push({
          id: res.id,
          scene_id: modal.sceneId,
          entity_type: entityType,
          entity_id: entityId,
          x: 50,
          y: 50,
          locked: 0,
          is_hidden: 0,
          has_custom_image: 1,
          image_position: "center"
        });
        const assets = state.boardSceneAssets[modal.sceneId] || { map_image_data: "", token_images: {}, prop_images: {}, media_images: {} };
        assets.token_images = { ...(assets.token_images || {}), [res.id]: dataUrl };
        state.boardSceneAssets[modal.sceneId] = assets;
        state.boardSelection = { type: "token", id: res.id };
      }
      closeBoardCropModal();
      return;
    }
    const targetLayer = getBoardActiveLayer();
    const created = await api("/api/board_props", "POST", {
      scene_id: modal.sceneId,
      media_id: modal.mediaId || null,
      label: (modal.title || "Objeto").trim().slice(0, 120),
      x: 50,
      y: 50,
      scale: Number(modal.propScale) || 1,
      facing_mode: "auto",
      layer: targetLayer,
      image_data: dataUrl
    });
    state.board_props = [...(state.board_props || []), { ...created, layer: created.layer || targetLayer }];
    const assets = state.boardSceneAssets[modal.sceneId] || { map_image_data: "", token_images: {}, prop_images: {}, media_images: {} };
    assets.prop_images = { ...(assets.prop_images || {}), [String(created.id)]: dataUrl };
    state.boardSceneAssets[modal.sceneId] = assets;
    state.boardSelection = { type: "prop", id: created.id };
    closeBoardCropModal();
  } catch (error) {
    notifyUser(error.message || "Não foi possível colocar o recorte no tabuleiro.");
  }
}

function renderBoardCropModal(sceneId) {
  const modal = state.boardCropModal;
  if (!modal || modal.sceneId !== sceneId) return "";
  const size = getCropPresetSize(modal.preset);
  const activeSceneObj = (state.scenes || []).find((s) => s.id === sceneId);
  const sceneNpcs = (state.npcs || []).filter(
    (npc) => npc.scene_id === sceneId || (npc.scene_id == null && activeSceneObj && npc.campaign_id === activeSceneObj.campaign_id)
  );
  const campaignAgents = getCampaignAgents();
  return `
    <div class="board-crop-backdrop" onclick="if(event.target===this) closeBoardCropModal()">
      <section class="board-crop-modal" role="dialog" aria-modal="true" aria-label="Cortar imagem para o tabuleiro">
        <header class="board-crop-head">
          <div>
            <h3>Cortar imagem em pé</h3>
            <p>Arraste para enquadrar o personagem ou objeto que ficará perpendicular ao tabuleiro.</p>
          </div>
          <button type="button" class="icon-btn" onclick="closeBoardCropModal()" aria-label="Fechar editor">×</button>
        </header>

        <div class="board-crop-body">
          <div class="board-crop-stage-wrap">
            <div class="board-crop-presets" role="group" aria-label="Formato de corte">
              <button type="button" data-crop-preset="standee" class="${modal.preset === "standee" ? "active" : ""}" onclick="updateBoardCropOption('preset', 'standee')">Em pé (2:3)</button>
              <button type="button" data-crop-preset="portrait" class="${modal.preset === "portrait" ? "active" : ""}" onclick="updateBoardCropOption('preset', 'portrait')">Retrato (1:1)</button>
              <button type="button" data-crop-preset="wide" class="${modal.preset === "wide" ? "active" : ""}" onclick="updateBoardCropOption('preset', 'wide')">Largo (4:3)</button>
            </div>
            <div class="board-crop-canvas-shell">
              <canvas id="boardCropCanvas" width="${size.w}" height="${size.h}" onpointerdown="startBoardCropDrag(event)"></canvas>
            </div>
            <small class="board-muted">Arraste dentro do quadro para reposicionar a imagem.</small>
          </div>

          <div class="board-crop-controls">
            <label>Nome
              <input type="text" maxlength="120" value="${esc(modal.title)}" oninput="state.boardCropModal.title = this.value" />
            </label>

            <label>
              <span class="board-crop-label-line"><span>Zoom</span><span id="boardCropZoomLabel">${Number(modal.zoom).toFixed(2).replace(".", ",")}×</span></span>
              <input type="range" min="0.5" max="3.5" step="0.05" value="${modal.zoom}" oninput="updateBoardCropOption('zoom', Number(this.value))" />
            </label>

            ${!modal.tokenId ? `
              <label>
                <span class="board-crop-label-line"><span>Tamanho no mapa</span><span id="boardCropScaleLabel">${Number(modal.propScale).toFixed(2).replace(".", ",")}×</span></span>
                <input type="range" min="0.5" max="2.5" step="0.05" value="${modal.propScale}" oninput="updateBoardCropOption('propScale', Number(this.value))" />
              </label>
            ` : ""}

            <div class="board-crop-row">
              <label>
                <span>Fundo</span>
                <select onchange="updateBoardCropOption('bgRemoveMode', this.value)">
                  <option value="light" ${modal.bgRemoveMode === "light" ? "selected" : ""}>Remover claro</option>
                  <option value="dark" ${modal.bgRemoveMode === "dark" ? "selected" : ""}>Remover escuro</option>
                </select>
              </label>
              <label>
                <span class="board-crop-label-line"><span>Corte</span><span id="boardCropBgLabel">${modal.bgThreshold > 0 ? Math.round(modal.bgThreshold) : "Off"}</span></span>
                <input type="range" min="0" max="80" step="2" value="${modal.bgThreshold}" oninput="updateBoardCropOption('bgThreshold', Number(this.value))" />
              </label>
            </div>

            <button type="button" onclick="updateBoardCropOption('flipX', !state.boardCropModal.flipX)">⇄ Espelhar horizontal</button>

            ${!modal.tokenId && !modal.propId ? `
              <label>Vincular a personagem (opcional)
                <select onchange="state.boardCropModal.targetEntityKey = this.value">
                  <option value="">Colocar como objeto em pé</option>
                  ${campaignAgents.map((agent) => `<option value="agent:${agent.id}">Agente · ${esc(agent.name)}</option>`).join("")}
                  ${sceneNpcs.map((npc) => `<option value="npc:${npc.id}">NPC · ${esc(npc.name)}</option>`).join("")}
                </select>
              </label>
            ` : ""}

            <div class="board-crop-standee-preview" aria-hidden="true">
              <span>Prévia na Maquete</span>
              <div class="board-crop-mini-floor">
                <div class="board-crop-mini-standee">
                  <img id="boardCropStandeePreviewImg" src="${esc(modal.sourceDataUrl)}" alt="" />
                </div>
              </div>
            </div>
          </div>
        </div>

        <footer class="board-crop-actions">
          <button type="button" onclick="closeBoardCropModal()">Cancelar</button>
          ${!modal.tokenId ? `<button type="button" onclick="saveBoardCropAsMedia()">Salvar na pasta</button>` : ""}
          <button type="button" class="primary" onclick="saveBoardCropToMap()">
            ${modal.tokenId ? "Aplicar ao personagem" : modal.propId ? "Atualizar no mapa" : "Colocar em pé no mapa"}
          </button>
        </footer>
      </section>
    </div>
  `;
}


