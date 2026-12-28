// Camadas interativas do tabuleiro: Desenhos livres/formas, Névoa (Fog of War), Lanterna dinâmica e Pings efêmeros.

let boardDrawDraft = null;
let boardFogDraft = null;
let boardPingPollTimer = null;
let boardPingPollInFlight = false;
const boardSeenPingIds = new Set();
const boardDrawUndoByScene = new Map();
const boardFogUndoByScene = new Map();

function cloneLayerJson(val) {
  try {
    return JSON.parse(JSON.stringify(val));
  } catch {
    return val;
  }
}

function pushBoardDrawUndo(sceneId, drawingsList) {
  const key = Number(sceneId);
  if (!key) return;
  const stack = boardDrawUndoByScene.get(key) || [];
  stack.push(cloneLayerJson(Array.isArray(drawingsList) ? drawingsList : []));
  if (stack.length > 40) stack.shift();
  boardDrawUndoByScene.set(key, stack);
}

function pushBoardFogUndo(sceneId, fogState) {
  const key = Number(sceneId);
  if (!key) return;
  const stack = boardFogUndoByScene.get(key) || [];
  stack.push(cloneLayerJson(fogState || { enabled: false, baseMode: "clear", ops: [] }));
  if (stack.length > 40) stack.shift();
  boardFogUndoByScene.set(key, stack);
}

function getActiveBoardSceneObj(sceneId = state.boardSceneId) {
  return (state.scenes || []).find((s) => s.id === Number(sceneId)) || null;
}

function getSceneDrawingsList(scene) {
  if (!scene) return [];
  if (typeof parseBoardDrawings === "function") return parseBoardDrawings(scene.drawings_json);
  try {
    const parsed = JSON.parse(scene.drawings_json || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getSceneFogState(scene) {
  if (!scene) return { enabled: false, baseMode: "clear", baseType: "lighting", ops: [] };
  if (typeof parseBoardFogState === "function") return parseBoardFogState(scene.fog_json);
  try {
    const parsed = JSON.parse(scene.fog_json || "{}");
    return {
      enabled: Boolean(parsed?.enabled),
      baseMode: parsed?.baseMode === "covered" ? "covered" : "clear",
      baseType: parsed?.baseType === "mist" ? "mist" : "lighting",
      ops: Array.isArray(parsed?.ops) ? parsed.ops : []
    };
  } catch {
    return { enabled: false, baseMode: "clear", baseType: "lighting", ops: [] };
  }
}

function getTokenLightConfigObj(token) {
  if (!token) {
    return { enabled: false, mode: "radius", rangeMeters: 9, angleDeg: 60, directionDeg: 0, color: "#fef08a", softness: 0.7 };
  }
  if (typeof parseTokenLightConfig === "function") return parseTokenLightConfig(token.light_json);
  return { enabled: false, mode: "radius", rangeMeters: 9, angleDeg: 60, directionDeg: 0, color: "#fef08a", softness: 0.7 };
}

function renderBoardDrawingShapeSvg(shape) {
  if (!shape || !Array.isArray(shape.points) || !shape.points.length) return "";
  const stroke = esc(shape.color || "#f59e0b");
  const width = Math.max(1, Math.min(24, Number(shape.width) || 4)) * 0.14;
  const opacity = Math.max(0.1, Math.min(1, Number(shape.opacity) || 1));
  const pts = shape.points;
  const p0 = pts[0];
  const pLast = pts[pts.length - 1];
  const common = `stroke="${stroke}" stroke-width="${width.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}" fill="none"`;

  if (shape.kind === "line") {
    return `<line x1="${p0[0]}" y1="${p0[1]}" x2="${pLast[0]}" y2="${pLast[1]}" ${common} />`;
  }
  if (shape.kind === "arrow") {
    const dx = pLast[0] - p0[0];
    const dy = pLast[1] - p0[1];
    const angle = Math.atan2(dy, dx);
    const headLen = Math.max(2.2, width * 3.4);
    const ax1 = pLast[0] - headLen * Math.cos(angle - Math.PI / 6);
    const ay1 = pLast[1] - headLen * Math.sin(angle - Math.PI / 6);
    const ax2 = pLast[0] - headLen * Math.cos(angle + Math.PI / 6);
    const ay2 = pLast[1] - headLen * Math.sin(angle + Math.PI / 6);
    return `<g opacity="${opacity}"><line x1="${p0[0]}" y1="${p0[1]}" x2="${pLast[0]}" y2="${pLast[1]}" stroke="${stroke}" stroke-width="${width.toFixed(2)}" stroke-linecap="round" /><polyline points="${ax1},${ay1} ${pLast[0]},${pLast[1]} ${ax2},${ay2}" fill="none" stroke="${stroke}" stroke-width="${width.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" /></g>`;
  }
  if (shape.kind === "rect") {
    const x = Math.min(p0[0], pLast[0]);
    const y = Math.min(p0[1], pLast[1]);
    const w = Math.abs(pLast[0] - p0[0]);
    const h = Math.abs(pLast[1] - p0[1]);
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${common} />`;
  }
  if (shape.kind === "circle") {
    const cx = (p0[0] + pLast[0]) / 2;
    const cy = (p0[1] + pLast[1]) / 2;
    const rx = Math.abs(pLast[0] - p0[0]) / 2;
    const ry = Math.abs(pLast[1] - p0[1]) / 2;
    return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" ${common} />`;
  }
  const d = pts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt[0]},${pt[1]}`).join(" ");
  return `<path d="${d}" ${common} />`;
}

function renderBoardDrawingsLayer(scene) {
  const shapes = getSceneDrawingsList(scene);
  const draftHtml = boardDrawDraft ? renderBoardDrawingShapeSvg(boardDrawDraft) : "";
  const active = !boardIsPlayerOrGameView() && state.boardToolbarTab === "draw";
  return `
    <div id="boardDrawingsLayer" class="board-drawings-layer ${active ? "is-interactive" : ""}" aria-hidden="${active ? "false" : "true"}" ${active ? `onpointerdown="startBoardDrawInteraction(event, ${scene.id})"` : ""}>
      <svg class="board-drawings-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
        ${shapes.map((shape) => renderBoardDrawingShapeSvg(shape)).join("")}
        ${draftHtml}
      </svg>
    </div>
  `;
}

function renderBoardFogMistLayer(scene) {
  const playerView = boardIsPlayerOrGameView();
  return `<div id="boardFogMistLayer" class="board-fog-mist-layer ${playerView ? "is-player-view" : ""}" data-fog-scene-id="${scene?.id || ""}" aria-hidden="true"></div>`;
}

function renderBoardFogLayer(scene) {
  const fog = getSceneFogState(scene);
  const active = !boardIsPlayerOrGameView() && state.boardToolbarTab === "fog";
  const hasVisibleFog = fog.enabled;
  return `
    <canvas id="boardLightGlowCanvas" class="board-light-glow-canvas" hidden aria-hidden="true"></canvas>
    <div id="boardFogLayer" class="board-fog-layer ${active ? "is-interactive" : ""} ${hasVisibleFog ? "is-enabled" : ""}" data-fog-scene-id="${scene.id}" ${active ? `onpointerdown="startBoardFogInteraction(event, ${scene.id})"` : ""}>
      <canvas id="boardFogCanvas" class="board-fog-canvas" ${hasVisibleFog ? "" : "hidden"}></canvas>
    </div>
  `;
}

function renderBoardPingsLayer() {
  const now = Date.now();
  const activePings = (state.boardActivePings || []).filter((p) => (p.expiresAt || 0) > now);
  state.boardActivePings = activePings;
  return `
    <div id="boardPingsLayer" class="board-pings-layer" aria-hidden="true">
      ${activePings.map((ping) => `
        <div class="board-ping-pulse" style="left:${ping.x}%;top:${ping.y}%;--ping-color:${esc(ping.color || "#38bdf8")};" data-ping-id="${esc(String(ping.id))}">
          <span class="board-ping-ring"></span>
          <span class="board-ping-ring is-delay"></span>
          <span class="board-ping-dot"></span>
          ${ping.senderName ? `<span class="board-ping-label">${esc(ping.senderName)}</span>` : ""}
        </div>
      `).join("")}
    </div>
  `;
}

function refreshBoardDrawingsDom(scene = getActiveBoardSceneObj()) {
  const layer = document.getElementById("boardDrawingsLayer");
  if (!layer || !scene) return;
  const svg = layer.querySelector(".board-drawings-svg");
  if (!svg) return;
  const shapes = getSceneDrawingsList(scene);
  const draftHtml = boardDrawDraft ? renderBoardDrawingShapeSvg(boardDrawDraft) : "";
  svg.innerHTML = shapes.map((s) => renderBoardDrawingShapeSvg(s)).join("") + draftHtml;
}

function getBoardEffectiveGridStepPx(scene, width, height) {
  const rawStep = typeof getBoardGridStep === "function" ? getBoardGridStep(scene) : (Number(scene?.grid_size) || 48);
  if (typeof computeBoardGridLayout === "function" && width > 0 && height > 0) {
    const layout = computeBoardGridLayout(width, height, rawStep, Boolean(state.boardDioramaMode), state.boardDioramaTilt || 54);
    if (layout && layout.cellW > 0) return layout.cellW;
  }
  return Math.max(8, Number(rawStep) || 48);
}

function drawFogOpOnCanvas(ctx, width, height, op, isDiorama = false) {
  if (!op || !Array.isArray(op.points) || !op.points.length) return;
  ctx.save();
  if (op.action === "reveal") {
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "rgba(0,0,0,1)";
    ctx.strokeStyle = "rgba(0,0,0,1)";
  } else if (op.fogType === "mist") {
    ctx.globalCompositeOperation = "source-over";
    if (isDiorama) {
      ctx.filter = "blur(10px)";
      ctx.fillStyle = "rgba(154, 174, 194, 0.28)";
      ctx.strokeStyle = "rgba(154, 174, 194, 0.28)";
    } else {
      ctx.fillStyle = "rgba(156, 174, 192, 0.92)";
      ctx.strokeStyle = "rgba(156, 174, 192, 0.92)";
    }
  } else {
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "rgba(6, 9, 14, 1)";
    ctx.strokeStyle = "rgba(6, 9, 14, 1)";
  }

  const pts = op.points.map(([x, y]) => [(x / 100) * width, (y / 100) * height]);
  if (op.shape === "rect" && pts.length >= 2) {
    const p0 = pts[0];
    const p1 = pts[pts.length - 1];
    ctx.fillRect(Math.min(p0[0], p1[0]), Math.min(p0[1], p1[1]), Math.abs(p1[0] - p0[0]), Math.abs(p1[1] - p0[1]));
  } else if (op.shape === "circle" && pts.length >= 2) {
    const p0 = pts[0];
    const p1 = pts[pts.length - 1];
    ctx.beginPath();
    ctx.ellipse((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, Math.abs(p1[0] - p0[0]) / 2, Math.abs(p1[1] - p0[1]) / 2, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (op.shape === "line" && pts.length >= 2) {
    const p0 = pts[0];
    const p1 = pts[pts.length - 1];
    const radiusPx = Math.max(8, (Number(op.size) || 10) * 0.01 * Math.min(width, height));
    ctx.lineWidth = radiusPx * 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.stroke();
  } else {
    const radiusPx = Math.max(8, (Number(op.size) || 10) * 0.01 * Math.min(width, height));
    ctx.lineWidth = radiusPx * 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    if (pts.length === 1) {
      ctx.arc(pts[0][0], pts[0][1], radiusPx, 0, Math.PI * 2);
      ctx.fill();
    } else {
      pts.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
  }
  ctx.restore();
}

function hexToRgbaString(hex, alpha) {
  const clean = String(hex || "#fef08a").replace("#", "");
  if (clean.length !== 6) return `rgba(254, 240, 138, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return `rgba(254, 240, 138, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function parseBoardLightTargetRef(ref, fallbackKind = "token") {
  if (ref && typeof ref === "object") {
    const kind = ref.kind === "prop" ? "prop" : "token";
    const id = Number(ref.id);
    return Number.isFinite(id) && id > 0 ? { kind, id, key: `${kind}:${id}` } : null;
  }
  if (typeof ref === "string" && ref.includes(":")) {
    const [rawKind, rawId] = ref.split(":");
    const kind = rawKind === "prop" ? "prop" : "token";
    const id = Number(rawId);
    return Number.isFinite(id) && id > 0 ? { kind, id, key: `${kind}:${id}` } : null;
  }
  const id = Number(ref);
  if (!Number.isFinite(id) || id <= 0) return null;
  const kind = fallbackKind === "prop" ? "prop" : "token";
  return { kind, id, key: `${kind}:${id}` };
}

function getBoardPropDisplayLabel(prop) {
  const raw = String(prop?.label || prop?.name || "").trim();
  if (raw) return raw;
  return prop?.layer === "character" ? `Personagem #${prop.id}` : `Objeto #${prop.id}`;
}

function findBoardLightTarget(ref, fallbackKind = "token") {
  const parsed = parseBoardLightTargetRef(ref, fallbackKind);
  if (!parsed) return null;
  if (parsed.kind === "prop") {
    const prop = (state.board_props || []).find((p) => Number(p.id) === parsed.id);
    if (!prop) return null;
    const layerLabel = typeof getBoardLayerInfo === "function"
      ? getBoardLayerInfo(prop.layer).label
      : (prop.layer === "character" ? "Personagens" : "Objetos");
    return {
      kind: "prop",
      id: prop.id,
      key: `prop:${prop.id}`,
      item: prop,
      label: getBoardPropDisplayLabel(prop),
      roleTag: prop.layer === "character" ? "Personagem" : layerLabel,
      apiPath: `/api/board_props/${prop.id}`
    };
  }
  const token = (state.board_tokens || []).find((t) => Number(t.id) === parsed.id);
  if (!token) return null;
  return {
    kind: "token",
    id: token.id,
    key: `token:${token.id}`,
    item: token,
    label: typeof getBoardTokenLabel === "function" ? getBoardTokenLabel(token) : `Token #${token.id}`,
    roleTag: token.entity_type === "agent" ? "Jogador" : "NPC",
    apiPath: `/api/board_tokens/${token.id}`
  };
}

function getAllSceneLightRawItems(sceneId) {
  const sid = Number(sceneId);
  const tokens = (state.board_tokens || []).filter((t) => Number(t.scene_id) === sid);
  const props = (state.board_props || []).filter((p) => Number(p.scene_id) === sid);
  return [...tokens, ...props];
}

function getSceneLightEmitters(sceneId) {
  const sid = Number(sceneId);
  const emitters = [];
  for (const tok of (state.board_tokens || [])) {
    if (Number(tok.scene_id) !== sid) continue;
    emitters.push({
      kind: "token",
      id: tok.id,
      key: `token:${tok.id}`,
      item: tok,
      label: typeof getBoardTokenLabel === "function" ? getBoardTokenLabel(tok) : `Token #${tok.id}`,
      roleTag: tok.entity_type === "agent" ? "Jogador" : "NPC",
      priority: tok.entity_type === "agent" ? 0 : 2
    });
  }
  for (const prop of (state.board_props || [])) {
    if (Number(prop.scene_id) !== sid) continue;
    const isChar = prop.layer === "character";
    const layerLabel = typeof getBoardLayerInfo === "function"
      ? getBoardLayerInfo(prop.layer).label
      : (isChar ? "Personagens" : "Objetos");
    emitters.push({
      kind: "prop",
      id: prop.id,
      key: `prop:${prop.id}`,
      item: prop,
      label: getBoardPropDisplayLabel(prop),
      roleTag: isChar ? "Personagem" : layerLabel,
      priority: isChar ? 1 : 3
    });
  }
  emitters.sort((a, b) => (a.priority - b.priority) || a.label.localeCompare(b.label, "pt-BR"));
  return emitters;
}

function drawTokenLanternCutouts(ctx, width, height, scene, effectiveGridStepPx) {
  const emitters = getAllSceneLightRawItems(scene.id);
  const gridStepPx = Math.max(8, Number(effectiveGridStepPx) || getBoardEffectiveGridStepPx(scene, width, height));
  const gridMeters = Number(scene.grid_meters) > 0 ? Number(scene.grid_meters) : 1;

  for (const emitter of emitters) {
    if (boardIsPlayerOrGameView() && Number(emitter.is_hidden) === 1) continue;
    const cfg = getTokenLightConfigObj(emitter);
    if (!cfg.enabled) continue;
    const cx = (Number(emitter.x) / 100) * width;
    const cy = (Number(emitter.y) / 100) * height;
    const radiusPx = typeof computeTokenLightRadiusPx === "function"
      ? computeTokenLightRadiusPx(cfg, gridStepPx, gridMeters)
      : Math.max(36, (cfg.rangeMeters / gridMeters) * gridStepPx);

    ctx.save();
    ctx.globalCompositeOperation = "destination-out";

    if (cfg.mode === "cone") {
      const dirRad = (cfg.directionDeg * Math.PI) / 180;
      const halfAngleRad = ((cfg.angleDeg / 2) * Math.PI) / 180;
      const grad = ctx.createRadialGradient(cx, cy, radiusPx * 0.08, cx, cy, radiusPx);
      grad.addColorStop(0, "rgba(0,0,0,1)");
      grad.addColorStop(Math.max(0.25, 1 - cfg.softness * 0.65), "rgba(0,0,0,0.92)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radiusPx, dirRad - halfAngleRad, dirRad + halfAngleRad);
      ctx.closePath();
      ctx.fill();
      const selfGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(26, radiusPx * 0.22));
      selfGrad.addColorStop(0, "rgba(0,0,0,0.9)");
      selfGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = selfGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(26, radiusPx * 0.22), 0, Math.PI * 2);
      ctx.fill();
    } else {
      const grad = ctx.createRadialGradient(cx, cy, radiusPx * 0.12, cx, cy, radiusPx);
      grad.addColorStop(0, "rgba(0,0,0,1)");
      grad.addColorStop(Math.max(0.2, 1 - cfg.softness * 0.7), "rgba(0,0,0,0.94)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function renderBoardLightGlowCanvas(scene, width, height, effectiveGridStepPx) {
  const glowCanvas = document.getElementById("boardLightGlowCanvas");
  if (!glowCanvas || !scene) return;
  const emitters = getAllSceneLightRawItems(scene.id);
  const activeEmitters = emitters.filter((item) => {
    if (boardIsPlayerOrGameView() && Number(item.is_hidden) === 1) return false;
    return getTokenLightConfigObj(item).enabled;
  });
  if (!activeEmitters.length) {
    glowCanvas.hidden = true;
    return;
  }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  glowCanvas.width = Math.round(width * dpr);
  glowCanvas.height = Math.round(height * dpr);
  glowCanvas.hidden = false;
  const ctx = glowCanvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const gridStepPx = Math.max(8, Number(effectiveGridStepPx) || getBoardEffectiveGridStepPx(scene, width, height));
  const gridMeters = Number(scene.grid_meters) > 0 ? Number(scene.grid_meters) : 1;

  for (const emitter of activeEmitters) {
    const cfg = getTokenLightConfigObj(emitter);
    const cx = (Number(emitter.x) / 100) * width;
    const cy = (Number(emitter.y) / 100) * height;
    const radiusPx = typeof computeTokenLightRadiusPx === "function"
      ? computeTokenLightRadiusPx(cfg, gridStepPx, gridMeters)
      : Math.max(36, (cfg.rangeMeters / gridMeters) * gridStepPx);

    ctx.save();
    if (cfg.mode === "cone") {
      const dirRad = (cfg.directionDeg * Math.PI) / 180;
      const halfAngleRad = ((cfg.angleDeg / 2) * Math.PI) / 180;
      const grad = ctx.createRadialGradient(cx, cy, radiusPx * 0.04, cx, cy, radiusPx);
      grad.addColorStop(0, hexToRgbaString(cfg.color, 0.34));
      grad.addColorStop(0.55, hexToRgbaString(cfg.color, 0.16));
      grad.addColorStop(1, hexToRgbaString(cfg.color, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radiusPx, dirRad - halfAngleRad, dirRad + halfAngleRad);
      ctx.closePath();
      ctx.fill();
    } else {
      const grad = ctx.createRadialGradient(cx, cy, radiusPx * 0.05, cx, cy, radiusPx);
      grad.addColorStop(0, hexToRgbaString(cfg.color, 0.3));
      grad.addColorStop(0.6, hexToRgbaString(cfg.color, 0.14));
      grad.addColorStop(1, hexToRgbaString(cfg.color, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function renderBoardFogMistBillows(scene, effectiveFog, width = 960, height = 540, effectiveGridStepPx = null) {
  const mistLayer = typeof document !== "undefined" ? document.getElementById?.("boardFogMistLayer") : null;
  if (!mistLayer || !scene) return;
  const playerView = boardIsPlayerOrGameView();
  mistLayer.classList.toggle("is-player-view", playerView);
  if (!effectiveFog?.enabled || typeof computePerpendicularMistBillows !== "function") {
    mistLayer.classList.remove("has-mist");
    mistLayer.innerHTML = "";
    return;
  }
  const emitters = getAllSceneLightRawItems(scene.id);
  const yaw = Number(state.boardDioramaYaw) || 0;
  const billows = computePerpendicularMistBillows(effectiveFog, scene, emitters, width, height, yaw, effectiveGridStepPx);
  if (!billows.length) {
    mistLayer.classList.remove("has-mist");
    mistLayer.innerHTML = "";
    return;
  }
  mistLayer.classList.add("has-mist");
  mistLayer.innerHTML = billows.map((b) => `
    <div
      class="board-fog-mist-billow is-v${b.variant}"
      data-mist-id="${esc(b.id)}"
      data-board-x="${b.x}"
      data-board-y="${b.y}"
      style="left:${b.x}%;top:${b.y}%;width:${b.widthPct}%;height:${b.heightPct}%;z-index:${b.zIndex};"
    ></div>
  `).join("");
}

function syncBoardFogObjectVisibility(scene, fogState, width = 960, height = 540, effectiveGridStepPx = null) {
  const stage = typeof document !== "undefined" ? document.getElementById?.("boardMapStage") : null;
  if (!stage || !scene) return;
  const playerView = boardIsPlayerOrGameView();
  const effectiveFog = boardFogDraft && fogState?.enabled
    ? { ...fogState, ops: [...(fogState.ops || []), boardFogDraft] }
    : boardFogDraft
      ? { enabled: true, baseMode: "clear", baseType: state.boardFogType || "lighting", ops: [boardFogDraft] }
      : fogState;
  const emitters = getAllSceneLightRawItems(scene.id);
  const elements = stage.querySelectorAll?.('[data-board-kind="prop"], [data-board-kind="marker"], [data-board-kind="token"]') || [];

  for (const el of elements) {
    if (!effectiveFog || !effectiveFog.enabled) {
      el.classList?.remove("is-fog-hidden", "is-fog-dimmed");
      continue;
    }
    const kind = el.dataset?.boardKind;
    const entityType = el.dataset?.entityType;
    const isMine = el.classList?.contains("is-mine");
    if (kind === "token" && entityType === "agent" && isMine) {
      el.classList?.remove("is-fog-hidden", "is-fog-dimmed");
      continue;
    }
    if (kind === "token" || kind === "prop") {
      const target = findBoardLightTarget({ kind, id: Number(el.dataset?.boardId) });
      if (target && getTokenLightConfigObj(target.item).enabled) {
        el.classList?.remove("is-fog-hidden", "is-fog-dimmed");
        continue;
      }
    }
    const xPct = Number.parseFloat(el.style?.left);
    const yPct = Number.parseFloat(el.style?.top);
    if (!Number.isFinite(xPct) || !Number.isFinite(yPct)) {
      el.classList?.remove("is-fog-hidden", "is-fog-dimmed");
      continue;
    }
    const covered = typeof isPointCoveredBySceneFog === "function"
      ? isPointCoveredBySceneFog(xPct, yPct, effectiveFog, scene, emitters, width, height, effectiveGridStepPx)
      : false;
    el.classList?.toggle("is-fog-hidden", Boolean(playerView && covered));
    el.classList?.toggle("is-fog-dimmed", Boolean(!playerView && covered));
  }
}

function renderBoardFogCanvas(scene = getActiveBoardSceneObj()) {
  const canvas = document.getElementById("boardFogCanvas");
  const layer = document.getElementById("boardFogLayer");
  if (!canvas || !layer || !scene) return;
  const fog = getSceneFogState(scene);
  const hasDraft = Boolean(boardFogDraft);
  const stage = document.getElementById("boardMapStage");
  const width = Math.max(120, Math.round(stage?.offsetWidth || layer.offsetWidth || 960));
  const height = Math.max(120, Math.round(stage?.offsetHeight || layer.offsetHeight || 540));
  const effectiveGridStepPx = getBoardEffectiveGridStepPx(scene, width, height);

  renderBoardLightGlowCanvas(scene, width, height, effectiveGridStepPx);

  const effectiveFog = boardFogDraft && fog.enabled
    ? { ...fog, ops: [...(fog.ops || []), boardFogDraft] }
    : boardFogDraft
      ? { enabled: true, baseMode: "clear", baseType: state.boardFogType || "lighting", ops: [boardFogDraft] }
      : fog;

  if (!fog.enabled && !hasDraft) {
    canvas.hidden = true;
    layer.classList.remove("is-enabled");
    renderBoardFogMistBillows(scene, effectiveFog, width, height, effectiveGridStepPx);
    syncBoardFogObjectVisibility(scene, fog, width, height, effectiveGridStepPx);
    return;
  }

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.hidden = false;
  layer.classList.add("is-enabled");

  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const isDiorama = Boolean(state.boardDioramaMode);
  if (fog.enabled && fog.baseMode === "covered") {
    ctx.fillStyle = fog.baseType === "mist"
      ? (isDiorama ? "rgba(154, 174, 194, 0.28)" : "rgba(156, 174, 192, 0.92)")
      : "rgba(6, 9, 14, 1)";
    ctx.fillRect(0, 0, width, height);
  }
  if (fog.enabled) {
    for (const op of fog.ops) {
      drawFogOpOnCanvas(ctx, width, height, op, isDiorama);
    }
  }
  if (boardFogDraft) {
    drawFogOpOnCanvas(ctx, width, height, boardFogDraft, isDiorama);
  }
  // Lanterna / Lampião recorta a névoa em tempo real a partir dos personagens
  drawTokenLanternCutouts(ctx, width, height, scene, effectiveGridStepPx);

  canvas.style.opacity = boardIsPlayerOrGameView() ? "0.99" : "0.52";
  renderBoardFogMistBillows(scene, effectiveFog, width, height, effectiveGridStepPx);
  syncBoardFogObjectVisibility(scene, fog, width, height, effectiveGridStepPx);
}

function getStagePercentCoordsFromEvent(event, refEl) {
  if (!refEl || typeof refEl.getBoundingClientRect !== "function") return null;
  const stage = document.getElementById("boardMapStage") || refEl;
  if (typeof resolveBoardStagePercentCoords === "function") {
    const resolved = resolveBoardStagePercentCoords(event, stage);
    if (resolved) return [resolved.xPct, resolved.yPct];
  }
  const rect = stage.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const x = ((event.clientX - rect.left) / rect.width) * 100;
  const y = ((event.clientY - rect.top) / rect.height) * 100;
  return [
    Math.round(Math.max(0, Math.min(100, x)) * 100) / 100,
    Math.round(Math.max(0, Math.min(100, y)) * 100) / 100
  ];
}

function renderBoardDrawPanel(scene) {
  const active = state.boardToolbarTab === "draw";
  const tool = state.boardDrawTool || "freehand";
  const color = state.boardDrawColor || "#f59e0b";
  const width = Number(state.boardDrawWidth) || 4;
  const opacity = Number(state.boardDrawOpacity) || 1;
  const count = getSceneDrawingsList(scene).length;
  const colors = typeof BOARD_DRAW_COLORS !== "undefined" ? BOARD_DRAW_COLORS : [
    { hex: "#f59e0b", name: "Âmbar" },
    { hex: "#ef4444", name: "Vermelho" },
    { hex: "#38bdf8", name: "Ciano" },
    { hex: "#10b981", name: "Esmeralda" },
    { hex: "#a855f7", name: "Violeta" },
    { hex: "#f8fafc", name: "Branco" }
  ];
  const tools = [
    { id: "freehand", label: "Lápis", icon: "✎" },
    { id: "line", label: "Linha", icon: "╱" },
    { id: "arrow", label: "Seta", icon: "↗" },
    { id: "rect", label: "Retâng.", icon: "▭" },
    { id: "circle", label: "Círculo", icon: "◯" },
    { id: "eraser", label: "Apagar", icon: "⌫" }
  ];
  return `
    <section class="board-floating-card board-toolbar-popover board-draw-card" data-board-toolbar-panel="draw" ${active ? "" : "hidden"}>
      <section class="board-tool-section">
        <h3>Desenhar no mapa</h3>
        <div class="board-tool-chip-grid" role="group" aria-label="Ferramentas de desenho">
          ${tools.map((t) => `<button type="button" class="board-tool-chip ${tool === t.id ? "active" : ""}" onclick="setBoardDrawTool('${t.id}')" title="${esc(t.label)}"><span>${t.icon}</span><small>${esc(t.label)}</small></button>`).join("")}
        </div>
        <div class="board-draw-colors" role="group" aria-label="Cores de desenho">
          ${colors.map((c) => `<button type="button" class="dice-color-swatch ${color.toLowerCase() === c.hex ? "is-active" : ""}" style="--swatch-color:${c.hex};" onclick="setBoardDrawColor('${c.hex}')" title="${esc(c.name)}" aria-label="${esc(c.name)}"></button>`).join("")}
          <label class="dice-color-custom" title="Cor personalizada">
            <input type="color" value="${esc(color)}" oninput="setBoardDrawColor(this.value)" onchange="setBoardDrawColor(this.value)" aria-label="Cor personalizada de desenho" />
          </label>
        </div>
        <div class="board-draw-sliders">
          <label>Espessura <span id="boardDrawWidthLabel">${width}px</span>
            <input type="range" min="1" max="20" step="1" value="${width}" oninput="setBoardDrawWidth(this.value)" />
          </label>
          <label>Opacidade <span id="boardDrawOpacityLabel">${Math.round(opacity * 100)}%</span>
            <input type="range" min="0.2" max="1" step="0.05" value="${opacity}" oninput="setBoardDrawOpacity(this.value)" />
          </label>
        </div>
        <div class="board-tool-action-row">
          <button type="button" class="icon-btn" onclick="undoBoardDrawing(${scene.id})" ${count || (boardDrawUndoByScene.get(scene.id)?.length || 0) ? "" : "disabled"} title="Ctrl+Z">↶ Desfazer</button>
          <button type="button" class="icon-btn danger" onclick="clearBoardDrawings(${scene.id})" ${count ? "" : "disabled"}>Limpar (${count})</button>
        </div>
        <p class="board-muted" style="margin-top:6px;">Use <strong>Apagar</strong> em linhas, setas ou formas e <strong>Ctrl+Z</strong> para desfazer.</p>
      </section>
    </section>
  `;
}

function renderBoardFogPanel(scene) {
  const active = state.boardToolbarTab === "fog";
  const fog = getSceneFogState(scene);
  const tool = state.boardFogTool || "brush";
  const action = state.boardFogAction || "cover";
  const fogType = state.boardFogType === "mist" ? "mist" : "lighting";
  const size = Number(state.boardFogSize) || 10;
  const canUndo = fog.ops.length > 0 || (boardFogUndoByScene.get(scene.id)?.length || 0) > 0;
  const hasFog = Boolean(fog.enabled && (fog.baseMode === "covered" || fog.ops.length > 0));
  const fogShapes = [
    { id: "brush", label: "Pincel", icon: "●" },
    { id: "line", label: "Linha", icon: "╱" },
    { id: "rect", label: "Retâng.", icon: "▭" },
    { id: "circle", label: "Círculo", icon: "◯" }
  ];
  const sceneEmitters = getSceneLightEmitters(scene.id);
  const selectedFromBoard = state.boardSelection && (state.boardSelection.type === "token" || state.boardSelection.type === "prop")
    ? `${state.boardSelection.type}:${state.boardSelection.id}`
    : "";
  const selectedEmitter = sceneEmitters.find((e) => e.key === state.boardFogLanternKey)
    || (selectedFromBoard ? sceneEmitters.find((e) => e.key === selectedFromBoard) : null)
    || (state.boardFogLanternTokenId ? sceneEmitters.find((e) => e.key === `token:${state.boardFogLanternTokenId}`) : null)
    || sceneEmitters[0]
    || null;
  if (selectedEmitter) {
    state.boardFogLanternKey = selectedEmitter.key;
  }
  const lanternCfg = selectedEmitter ? getTokenLightConfigObj(selectedEmitter.item) : null;
  const emitterKeyLiteral = selectedEmitter ? `'${selectedEmitter.key}'` : "''";

  return `
    <section class="board-floating-card board-toolbar-popover board-fog-card" data-board-toolbar-panel="fog" ${active ? "" : "hidden"}>
      <section class="board-tool-section">
        <h3>Névoa & Iluminação</h3>
        <div class="board-fog-paint-swatches" role="group" aria-label="Tipo de névoa">
          <button type="button" class="board-fog-swatch ${fogType === "lighting" ? "is-active" : ""}" onclick="setBoardFogType('lighting')" title="Escuridão / sombra quebrada por lanternas e lampiões">
            <span class="board-fog-swatch-dot is-cover" aria-hidden="true"></span>
            <span>Iluminação</span>
          </button>
          <button type="button" class="board-fog-swatch ${fogType === "mist" ? "is-active" : ""}" onclick="setBoardFogType('mist')" title="Bruma volumétrica perpendicular ao plano na Maquete">
            <span class="board-fog-swatch-dot is-mist" aria-hidden="true"></span>
            <span>Névoa 2.5D</span>
          </button>
        </div>
        <div class="board-fog-paint-swatches" role="group" aria-label="Ação do pincel de névoa">
          <button type="button" class="board-fog-swatch ${action === "cover" ? "is-active" : ""}" onclick="setBoardFogAction('cover')">
            <span class="board-fog-swatch-dot ${fogType === "mist" ? "is-mist" : "is-cover"}" aria-hidden="true"></span>
            <span>${fogType === "mist" ? "Pintar névoa" : "Pintar escuro"}</span>
          </button>
          <button type="button" class="board-fog-swatch ${action === "reveal" ? "is-active" : ""}" onclick="setBoardFogAction('reveal')">
            <span class="board-fog-swatch-dot is-reveal" aria-hidden="true"></span>
            <span>Revelar área</span>
          </button>
        </div>
        <div class="board-tool-chip-grid four" role="group" aria-label="Formas do pincel de névoa">
          ${fogShapes.map((s) => `<button type="button" class="board-tool-chip ${tool === s.id ? "active" : ""}" onclick="setBoardFogTool('${s.id}')" title="${esc(s.label)}"><span>${s.icon}</span><small>${esc(s.label)}</small></button>`).join("")}
        </div>
        <label class="board-fog-size-label">Espessura (pincel / linha) <span id="boardFogSizeLabel">${size}%</span>
          <input type="range" min="3" max="30" step="1" value="${size}" oninput="setBoardFogSize(this.value)" />
        </label>
        <div class="board-tool-action-row">
          <button type="button" class="icon-btn" onclick="undoBoardFog(${scene.id})" ${canUndo ? "" : "disabled"} title="Ctrl+Z">↶ Desfazer</button>
          <button type="button" class="icon-btn" onclick="fillBoardFog(${scene.id}, 'covered')">Cobrir tudo</button>
          <button type="button" class="icon-btn danger" onclick="disableBoardFog(${scene.id})" ${hasFog ? "" : "disabled"}>Limpar</button>
        </div>

        <div class="board-fog-lantern-box">
          <h4>Lanterna / Lampião do Personagem</h4>
          ${selectedEmitter ? `
            <select id="boardFogLanternTokenSelect" class="board-fog-lantern-select" aria-label="Personagem com fonte de luz" onchange="selectBoardFogLanternToken(this.value)">
              ${sceneEmitters.map((em) => `
                <option value="${esc(em.key)}" ${em.key === selectedEmitter.key ? "selected" : ""}>${esc(em.label)} (${esc(em.roleTag)})</option>
              `).join("")}
            </select>
            <div class="board-fog-lantern-modes" role="group" aria-label="Modo de luz do personagem">
              <button type="button" class="board-tool-chip ${!lanternCfg.enabled ? "active" : ""}" onclick="applyQuickTokenLight(${emitterKeyLiteral}, { enabled: false })">
                <small>Desligada</small>
              </button>
              <button type="button" class="board-tool-chip ${lanternCfg.enabled && lanternCfg.mode === "radius" ? "active" : ""}" onclick="applyQuickTokenLight(${emitterKeyLiteral}, { enabled: true, mode: 'radius' })" title="Esfera 360° ao redor do personagem">
                <small>Lampião</small>
              </button>
              <button type="button" class="board-tool-chip ${lanternCfg.enabled && lanternCfg.mode === "cone" ? "active" : ""}" onclick="applyQuickTokenLight(${emitterKeyLiteral}, { enabled: true, mode: 'cone' })" title="Cone direcional a partir do personagem">
                <small>Lanterna</small>
              </button>
            </div>
            ${lanternCfg.enabled ? `
              <div class="board-fog-lantern-row">
                <label>Alcance (m)
                  <input type="number" min="1" max="60" step="0.5" value="${lanternCfg.rangeMeters}" onchange="applyQuickTokenLight(${emitterKeyLiteral}, { rangeMeters: Number(this.value) || 9 })" />
                </label>
                ${lanternCfg.mode === "cone" ? `
                  <label>Abertura (°)
                    <input type="number" min="15" max="180" step="5" value="${lanternCfg.angleDeg}" onchange="applyQuickTokenLight(${emitterKeyLiteral}, { angleDeg: Number(this.value) || 60 })" />
                  </label>
                ` : `
                  <label>Cor da luz
                    <input type="color" value="${esc(lanternCfg.color)}" onchange="applyQuickTokenLight(${emitterKeyLiteral}, { color: this.value })" />
                  </label>
                `}
              </div>
              ${lanternCfg.mode === "cone" ? `
                <label style="display:grid;gap:4px;font-size:11.5px;color:#cbd5e1;">Direção do cone (<span id="boardFogLanternDirLabel">${lanternCfg.directionDeg}°</span>)
                  <div class="board-fog-lantern-dir-row">
                    <button type="button" class="icon-btn" onclick="applyQuickTokenLight(${emitterKeyLiteral}, { directionDeg: (${lanternCfg.directionDeg} + 315) % 360 })" title="Girar 45° esquerda">↺</button>
                    <input type="range" min="0" max="355" step="5" value="${lanternCfg.directionDeg}" oninput="previewQuickTokenLightDir(${emitterKeyLiteral}, this.value)" onchange="applyQuickTokenLight(${emitterKeyLiteral}, { directionDeg: Number(this.value) || 0 })" />
                    <button type="button" class="icon-btn" onclick="applyQuickTokenLight(${emitterKeyLiteral}, { directionDeg: (${lanternCfg.directionDeg} + 45) % 360 })" title="Girar 45° direita">↻</button>
                  </div>
                </label>
              ` : ""}
              <button type="button" class="icon-btn" onclick="openTokenLightModal(${emitterKeyLiteral})">Ajustes avançados...</button>
            ` : ""}
          ` : `<p class="board-muted">Coloque um personagem no mapa para ativar <strong>Lanterna (cone)</strong> ou <strong>Lampião (esfera)</strong>.</p>`}
        </div>
      </section>
    </section>
  `;
}

function setBoardDrawTool(tool) {
  state.boardDrawTool = tool;
  if (typeof refreshBoardWorkspacePreservingFocus === "function") refreshBoardWorkspacePreservingFocus();
  else renderBoardWorkspace();
}

function setBoardDrawColor(hex) {
  state.boardDrawColor = typeof normalizeHexDiceColor === "function" ? normalizeHexDiceColor(hex, "#f59e0b") : hex;
  if (typeof refreshBoardWorkspacePreservingFocus === "function") refreshBoardWorkspacePreservingFocus();
  else renderBoardWorkspace();
}

function setBoardDrawWidth(val) {
  state.boardDrawWidth = Math.max(1, Math.min(24, Math.round(Number(val) || 4)));
  const el = document.getElementById("boardDrawWidthLabel");
  if (el) el.textContent = `${state.boardDrawWidth}px`;
}

function setBoardDrawOpacity(val) {
  state.boardDrawOpacity = Math.max(0.1, Math.min(1, Number(val) || 1));
  const el = document.getElementById("boardDrawOpacityLabel");
  if (el) el.textContent = `${Math.round(state.boardDrawOpacity * 100)}%`;
}

async function persistSceneDrawings(sceneId, drawings) {
  const scene = getActiveBoardSceneObj(sceneId);
  const serialized = JSON.stringify(drawings);
  if (scene) scene.drawings_json = serialized;
  refreshBoardDrawingsDom(scene);
  sendBoardSilentSync?.("draw-sync", { sceneId, drawings_json: serialized });
  try {
    await api(`/api/scenes/${sceneId}`, "PUT", { drawings_json: serialized });
  } catch (error) {
    notifyUser?.(error.message || "Não foi possível salvar os desenhos.", "error");
  }
}

async function undoBoardDrawing(sceneId) {
  const scene = getActiveBoardSceneObj(sceneId);
  if (!scene) return;
  const stack = boardDrawUndoByScene.get(Number(sceneId)) || [];
  let nextList = null;
  if (stack.length) {
    nextList = stack.pop();
  } else {
    const list = getSceneDrawingsList(scene);
    if (!list.length) return;
    list.pop();
    nextList = list;
  }
  await persistSceneDrawings(sceneId, nextList);
  renderBoardWorkspace();
}

async function clearBoardDrawings(sceneId) {
  const scene = getActiveBoardSceneObj(sceneId);
  const current = getSceneDrawingsList(scene);
  if (current.length) pushBoardDrawUndo(sceneId, current);
  await persistSceneDrawings(sceneId, []);
  renderBoardWorkspace();
  notifyUser?.("Desenhos da cena limpos.", "info");
}

function eraseDrawingNearPoint(drawings, pt) {
  if (typeof eraseDrawingsAtPoint === "function") {
    return eraseDrawingsAtPoint(drawings, pt, 3.4);
  }
  const threshold = 4.2;
  return drawings.filter((shape) => {
    const pts = shape.points || [];
    return !pts.some(([px, py]) => Math.hypot(px - pt[0], py - pt[1]) <= threshold);
  });
}

function startBoardDrawInteraction(event, sceneId) {
  if (event.button !== 0 || boardIsPlayerOrGameView()) return;
  const scene = getActiveBoardSceneObj(sceneId);
  if (!scene) return;
  const layer = document.getElementById("boardDrawingsLayer");
  const startPt = getStagePercentCoordsFromEvent(event, layer);
  if (!startPt) return;
  event.preventDefault();
  event.stopPropagation();

  const tool = state.boardDrawTool || "freehand";
  if (tool === "eraser") {
    const beforeSnapshot = getSceneDrawingsList(scene);
    let working = beforeSnapshot;
    let erasedAny = false;
    const applyEraseAt = (pt) => {
      const next = eraseDrawingNearPoint(working, pt);
      if (next.length !== working.length) {
        working = next;
        erasedAny = true;
        scene.drawings_json = JSON.stringify(working);
        refreshBoardDrawingsDom(scene);
      }
    };
    applyEraseAt(startPt);
    const onMoveErase = (moveEvent) => {
      const pt = getStagePercentCoordsFromEvent(moveEvent, layer);
      if (pt) applyEraseAt(pt);
    };
    const onUpErase = () => {
      window.removeEventListener("pointermove", onMoveErase);
      window.removeEventListener("pointerup", onUpErase);
      window.removeEventListener("pointercancel", onUpErase);
      if (erasedAny) {
        pushBoardDrawUndo(sceneId, beforeSnapshot);
        persistSceneDrawings(sceneId, working).then(() => {
          if (state.viewMode === "board") renderBoardWorkspace();
        });
      }
    };
    window.addEventListener("pointermove", onMoveErase);
    window.addEventListener("pointerup", onUpErase);
    window.addEventListener("pointercancel", onUpErase);
    return;
  }

  const beforeSnapshot = getSceneDrawingsList(scene);
  boardDrawDraft = {
    id: `d_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
    kind: tool,
    color: state.boardDrawColor || "#f59e0b",
    width: Number(state.boardDrawWidth) || 4,
    opacity: Number(state.boardDrawOpacity) || 1,
    points: [startPt]
  };
  refreshBoardDrawingsDom(scene);

  const onMove = (moveEvent) => {
    if (!boardDrawDraft) return;
    const pt = getStagePercentCoordsFromEvent(moveEvent, layer);
    if (!pt) return;
    if (boardDrawDraft.kind === "freehand") {
      const last = boardDrawDraft.points[boardDrawDraft.points.length - 1];
      if (!last || Math.hypot(pt[0] - last[0], pt[1] - last[1]) >= 0.45) {
        boardDrawDraft.points.push(pt);
        refreshBoardDrawingsDom(scene);
      }
    } else {
      boardDrawDraft.points = [startPt, pt];
      refreshBoardDrawingsDom(scene);
    }
  };
  const onUp = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    if (!boardDrawDraft) return;
    const finished = boardDrawDraft;
    boardDrawDraft = null;
    if (finished.points.length >= 2 || finished.kind === "freehand") {
      pushBoardDrawUndo(sceneId, beforeSnapshot);
      const next = [...beforeSnapshot, finished];
      persistSceneDrawings(sceneId, next).then(() => {
        if (state.viewMode === "board") renderBoardWorkspace();
      });
    } else {
      refreshBoardDrawingsDom(scene);
    }
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
}

function setBoardFogTool(tool) {
  state.boardFogTool = tool;
  if (typeof refreshBoardWorkspacePreservingFocus === "function") refreshBoardWorkspacePreservingFocus();
  else renderBoardWorkspace();
}

function setBoardFogType(fogType) {
  state.boardFogType = fogType === "mist" ? "mist" : "lighting";
  state.boardFogAction = "cover";
  if (typeof refreshBoardWorkspacePreservingFocus === "function") refreshBoardWorkspacePreservingFocus();
  else renderBoardWorkspace();
}

function setBoardFogAction(action) {
  state.boardFogAction = action;
  if (typeof refreshBoardWorkspacePreservingFocus === "function") refreshBoardWorkspacePreservingFocus();
  else renderBoardWorkspace();
}

function setBoardFogSize(val) {
  state.boardFogSize = Math.max(3, Math.min(30, Math.round(Number(val) || 10)));
  const el = document.getElementById("boardFogSizeLabel");
  if (el) el.textContent = `${state.boardFogSize}%`;
}

function selectBoardFogLanternToken(targetRef) {
  const parsed = parseBoardLightTargetRef(targetRef);
  state.boardFogLanternKey = parsed ? parsed.key : null;
  state.boardFogLanternTokenId = parsed?.kind === "token" ? parsed.id : null;
  if (parsed) {
    state.boardSelection = { type: parsed.kind, id: parsed.id };
  }
  if (typeof refreshBoardWorkspacePreservingFocus === "function") refreshBoardWorkspacePreservingFocus();
  else renderBoardWorkspace();
}

function previewQuickTokenLightDir(targetRef, dirVal) {
  const target = findBoardLightTarget(targetRef);
  if (!target) return;
  const dir = ((Math.round(Number(dirVal) || 0) % 360) + 360) % 360;
  const label = document.getElementById("boardFogLanternDirLabel");
  if (label) label.textContent = `${dir}°`;
  const cfg = getTokenLightConfigObj(target.item);
  target.item.light_json = JSON.stringify({ ...cfg, directionDeg: dir });
  renderBoardFogCanvas(getActiveBoardSceneObj(target.item.scene_id));
}

async function applyQuickTokenLight(targetRef, patch) {
  const target = findBoardLightTarget(targetRef);
  if (!target) return;
  const prev = target.item.light_json;
  const current = getTokenLightConfigObj(target.item);
  const nextCfg = {
    ...current,
    ...(patch || {})
  };
  nextCfg.mode = nextCfg.mode === "cone" ? "cone" : "radius";
  nextCfg.rangeMeters = Math.max(1, Math.min(60, Number(nextCfg.rangeMeters) || 9));
  nextCfg.angleDeg = Math.max(15, Math.min(180, Math.round(Number(nextCfg.angleDeg) || 60)));
  nextCfg.directionDeg = ((Math.round(Number(nextCfg.directionDeg) || 0) % 360) + 360) % 360;
  const serialized = JSON.stringify(nextCfg);
  target.item.light_json = serialized;
  state.boardFogLanternKey = target.key;
  state.boardFogLanternTokenId = target.kind === "token" ? target.id : null;
  renderBoardFogCanvas(getActiveBoardSceneObj(target.item.scene_id));
  if (typeof refreshBoardWorkspacePreservingFocus === "function") refreshBoardWorkspacePreservingFocus();
  else renderBoardWorkspace();
  sendBoardSilentSync?.("light-sync", {
    itemKind: target.kind,
    tokenId: target.kind === "token" ? target.id : null,
    propId: target.kind === "prop" ? target.id : null,
    sceneId: target.item.scene_id,
    light_json: serialized
  });
  try {
    await api(target.apiPath, "PUT", { light_json: serialized });
  } catch (error) {
    target.item.light_json = prev;
    renderBoardFogCanvas(getActiveBoardSceneObj(target.item.scene_id));
    notifyUser?.(error.message || "Não foi possível salvar a luz do personagem.", "error");
  }
}

async function persistSceneFog(sceneId, fogState) {
  const scene = getActiveBoardSceneObj(sceneId);
  const serialized = JSON.stringify(fogState);
  if (scene) scene.fog_json = serialized;
  renderBoardFogCanvas(scene);
  sendBoardSilentSync?.("fog-sync", { sceneId, fog_json: serialized });
  try {
    await api(`/api/scenes/${sceneId}`, "PUT", { fog_json: serialized });
  } catch (error) {
    notifyUser?.(error.message || "Não foi possível salvar a névoa.", "error");
  }
}

async function enableBoardFog(sceneId, baseMode = "covered") {
  const scene = getActiveBoardSceneObj(sceneId);
  pushBoardFogUndo(sceneId, getSceneFogState(scene));
  state.boardFogAction = baseMode === "covered" ? "reveal" : "cover";
  const baseType = state.boardFogType === "mist" ? "mist" : "lighting";
  await persistSceneFog(sceneId, { enabled: true, baseMode: baseMode === "covered" ? "covered" : "clear", baseType, ops: [] });
  renderBoardWorkspace();
}

async function disableBoardFog(sceneId) {
  const scene = getActiveBoardSceneObj(sceneId);
  pushBoardFogUndo(sceneId, getSceneFogState(scene));
  state.boardFogAction = "cover";
  await persistSceneFog(sceneId, { enabled: false, baseMode: "clear", baseType: state.boardFogType === "mist" ? "mist" : "lighting", ops: [] });
  renderBoardWorkspace();
}

async function fillBoardFog(sceneId, baseMode) {
  const scene = getActiveBoardSceneObj(sceneId);
  pushBoardFogUndo(sceneId, getSceneFogState(scene));
  state.boardFogAction = baseMode === "covered" ? "reveal" : "cover";
  const baseType = state.boardFogType === "mist" ? "mist" : "lighting";
  await persistSceneFog(sceneId, { enabled: true, baseMode: baseMode === "covered" ? "covered" : "clear", baseType, ops: [] });
  renderBoardWorkspace();
}

async function undoBoardFog(sceneId) {
  const scene = getActiveBoardSceneObj(sceneId);
  if (!scene) return;
  const stack = boardFogUndoByScene.get(Number(sceneId)) || [];
  let nextFog = null;
  if (stack.length) {
    nextFog = stack.pop();
  } else {
    const fog = getSceneFogState(scene);
    if (!fog.ops.length) return;
    fog.ops.pop();
    nextFog = fog;
  }
  await persistSceneFog(sceneId, nextFog);
  renderBoardWorkspace();
}

function startBoardFogInteraction(event, sceneId) {
  if (event.button !== 0 || boardIsPlayerOrGameView()) return;
  const scene = getActiveBoardSceneObj(sceneId);
  if (!scene) return;
  const currentFog = getSceneFogState(scene);
  const activeType = state.boardFogType === "mist" ? "mist" : "lighting";
  const baseFog = currentFog.enabled ? currentFog : { enabled: true, baseMode: "clear", baseType: activeType, ops: [] };
  const layer = document.getElementById("boardFogLayer");
  const startPt = getStagePercentCoordsFromEvent(event, layer);
  if (!startPt) return;
  event.preventDefault();
  event.stopPropagation();

  boardFogDraft = {
    id: `f_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
    action: state.boardFogAction || "cover",
    shape: state.boardFogTool || "brush",
    fogType: activeType,
    size: Number(state.boardFogSize) || 10,
    points: [startPt]
  };
  renderBoardFogCanvas(scene);

  const onMove = (moveEvent) => {
    if (!boardFogDraft) return;
    const pt = getStagePercentCoordsFromEvent(moveEvent, layer);
    if (!pt) return;
    if (boardFogDraft.shape === "brush") {
      const last = boardFogDraft.points[boardFogDraft.points.length - 1];
      if (!last || Math.hypot(pt[0] - last[0], pt[1] - last[1]) >= 0.8) {
        boardFogDraft.points.push(pt);
        renderBoardFogCanvas(scene);
      }
    } else {
      boardFogDraft.points = [startPt, pt];
      renderBoardFogCanvas(scene);
    }
  };
  const onUp = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    if (!boardFogDraft) return;
    const op = boardFogDraft;
    boardFogDraft = null;
    pushBoardFogUndo(sceneId, currentFog);
    const nextFog = { ...baseFog, enabled: true, ops: [...baseFog.ops, op] };
    persistSceneFog(sceneId, nextFog).then(() => {
      if (state.viewMode === "board") renderBoardWorkspace();
    });
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
}

// =========================================================================
// PING / PONTEIRO TEMPORÁRIO (Mestre e Jogador)
// =========================================================================
function toggleBoardPingTool(force) {
  const next = typeof force === "boolean" ? force : !state.boardPingActive;
  state.boardPingActive = next;
  if (next && state.boardRulerActive) state.boardRulerActive = false;
  renderBoardWorkspace();
}

function showBoardPing(ping, options = {}) {
  if (!ping || !Number.isFinite(Number(ping.x)) || !Number.isFinite(Number(ping.y))) return;
  const id = String(ping.id || `p_${Date.now()}_${Math.floor(Math.random() * 9999)}`);
  if (boardSeenPingIds.has(id)) return;
  boardSeenPingIds.add(id);
  if (boardSeenPingIds.size > 60) {
    const first = boardSeenPingIds.values().next().value;
    if (first) boardSeenPingIds.delete(first);
  }
  const entry = {
    id,
    sceneId: ping.sceneId ?? state.boardSceneId,
    x: Number(ping.x),
    y: Number(ping.y),
    color: ping.color || "#38bdf8",
    senderName: String(ping.senderName || "").slice(0, 40),
    expiresAt: Date.now() + 3600
  };
  state.boardActivePings = [...(state.boardActivePings || []), entry];
  const layer = document.getElementById("boardPingsLayer");
  if (layer) {
    layer.outerHTML = renderBoardPingsLayer();
  }
  window.setTimeout(() => {
    state.boardActivePings = (state.boardActivePings || []).filter((p) => p.id !== id);
    const currentLayer = document.getElementById("boardPingsLayer");
    if (currentLayer) currentLayer.outerHTML = renderBoardPingsLayer();
  }, 3700);

  if (options.broadcast !== false) {
    sendBoardSilentSync?.("ping", { ping: entry });
  }
  if (options.persistRemote && state.activeCampaignId) {
    api(`/api/campaigns/${state.activeCampaignId}/pings`, "POST", {
      scene_id: entry.sceneId,
      x: entry.x,
      y: entry.y,
      color: entry.color
    }).catch(() => {});
  }
}

function triggerBoardPingAtEvent(event) {
  if (!state.boardPingActive || event.button !== 0) return false;
  const stage = document.getElementById("boardMapStage");
  if (!stage) return false;
  const pt = getStagePercentCoordsFromEvent(event, stage);
  if (!pt) return false;
  event.preventDefault();
  event.stopPropagation();
  const userName = state.currentUser?.displayName || state.currentUser?.username || (boardIsPlayerOrGameView() ? "Jogador" : "Mestre");
  showBoardPing({
    id: `local_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
    sceneId: state.boardSceneId,
    x: pt[0],
    y: pt[1],
    color: state.diceColor || "#38bdf8",
    senderName: userName
  }, { broadcast: true, persistRemote: true });
  return true;
}

async function pollCampaignBoardPings() {
  if (boardPingPollInFlight) return;
  if (typeof document !== "undefined" && document.hidden) return;
  if (state.viewMode !== "board" || state.boardMode !== "map") return;
  const campId = state.activeCampaignId;
  if (!campId || !state.currentUser) return;
  boardPingPollInFlight = true;
  try {
    const cursor = state.boardPingCursorByCampaign[campId];
    const query = cursor === undefined ? "" : `?since=${encodeURIComponent(String(cursor))}`;
    const res = await api(`/api/campaigns/${campId}/pings${query}`, "GET");
    if (res && typeof res.latestId === "number") {
      state.boardPingCursorByCampaign[campId] = res.latestId;
    }
    if (Array.isArray(res?.pings)) {
      for (const p of res.pings) {
        if (p.userId === state.currentUser?.id) continue;
        if (p.sceneId && p.sceneId !== state.boardSceneId) continue;
        showBoardPing(p, { broadcast: false, persistRemote: false });
      }
    }
  } catch {
    // Polling silencioso de pings
  } finally {
    boardPingPollInFlight = false;
  }
}

function startBoardPingPolling() {
  if (boardPingPollTimer || typeof window === "undefined") return;
  boardPingPollTimer = window.setInterval(pollCampaignBoardPings, 1600);
}

// =========================================================================
// LANTERNA / LUZ DINÂMICA POR PERSONAGEM
// =========================================================================
function openTokenLightModal(targetRef, fallbackKind = "token") {
  const target = findBoardLightTarget(targetRef, fallbackKind);
  if (!target) return;
  state.boardContextMenu = null;
  state.boardFogLanternKey = target.key;
  state.boardLightModalTokenId = target.key;
  renderBoardWorkspace();
}

function closeTokenLightModal() {
  state.boardLightModalTokenId = null;
  renderBoardWorkspace();
}

function renderTokenLightModal() {
  const modalRef = state.boardLightModalTokenId;
  if (!modalRef || boardIsPlayerOrGameView()) return "";
  const target = findBoardLightTarget(modalRef);
  if (!target) return "";
  const cfg = getTokenLightConfigObj(target.item);
  const name = target.label || "Personagem";
  return `
    <div class="board-assets-backdrop" onclick="if(event.target===this) closeTokenLightModal()">
      <section class="board-floating-card board-light-modal" role="dialog" aria-modal="true" aria-label="Lanterna de ${esc(name)}">
        <div class="board-light-modal-head">
          <h3>Lanterna · ${esc(name)}</h3>
          <button type="button" class="board-assets-close-btn" onclick="closeTokenLightModal()" aria-label="Fechar">×</button>
        </div>
        <label class="board-grid-toggle" style="margin-bottom:10px;">
          <input id="tokenLightEnabled" type="checkbox" ${cfg.enabled ? "checked" : ""} />
          Ativar luz interagindo com a névoa
        </label>
        <div class="board-light-fields">
          <label>Modo
            <select id="tokenLightMode">
              <option value="radius" ${cfg.mode === "radius" ? "selected" : ""}>Esfera (lampião / tocha)</option>
              <option value="cone" ${cfg.mode === "cone" ? "selected" : ""}>Cone direcional (lanterna)</option>
            </select>
          </label>
          <label>Alcance (metros)
            <input id="tokenLightRange" type="number" min="1" max="60" step="0.5" value="${cfg.rangeMeters}" />
          </label>
          <label>Abertura do cone (°)
            <input id="tokenLightAngle" type="number" min="15" max="180" step="5" value="${cfg.angleDeg}" />
          </label>
          <label>Direção do cone (°)
            <input id="tokenLightDirection" type="number" min="0" max="355" step="5" value="${cfg.directionDeg}" />
          </label>
          <label>Suavidade da borda
            <input id="tokenLightSoftness" type="range" min="0.1" max="1" step="0.05" value="${cfg.softness}" />
          </label>
          <label>Cor da luz
            <input id="tokenLightColor" type="color" value="${esc(cfg.color)}" />
          </label>
        </div>
        <div class="board-tool-action-row" style="margin-top:12px;">
          <button type="button" class="icon-btn" onclick="closeTokenLightModal()">Cancelar</button>
          <button type="button" class="primary icon-btn" onclick="saveTokenLightModal('${esc(target.key)}')">Salvar lanterna</button>
        </div>
      </section>
    </div>
  `;
}

async function saveTokenLightModal(targetRef) {
  const target = findBoardLightTarget(targetRef);
  if (!target) return;
  const payload = {
    enabled: Boolean(document.getElementById("tokenLightEnabled")?.checked),
    mode: document.getElementById("tokenLightMode")?.value === "cone" ? "cone" : "radius",
    rangeMeters: Number(document.getElementById("tokenLightRange")?.value) || 9,
    angleDeg: Number(document.getElementById("tokenLightAngle")?.value) || 60,
    directionDeg: Number(document.getElementById("tokenLightDirection")?.value) || 0,
    softness: Number(document.getElementById("tokenLightSoftness")?.value) || 0.7,
    color: document.getElementById("tokenLightColor")?.value || "#fef08a"
  };
  const serialized = JSON.stringify(payload);
  try {
    await api(target.apiPath, "PUT", { light_json: serialized });
    target.item.light_json = serialized;
    state.boardFogLanternKey = target.key;
    state.boardLightModalTokenId = null;
    sendBoardSilentSync?.("light-sync", {
      itemKind: target.kind,
      tokenId: target.kind === "token" ? target.id : null,
      propId: target.kind === "prop" ? target.id : null,
      sceneId: target.item.scene_id,
      light_json: serialized
    });
    renderBoardFogCanvas(getActiveBoardSceneObj(target.item.scene_id));
    renderBoardWorkspace();
    notifyUser?.("Configuração da lanterna salva.", "success");
  } catch (error) {
    notifyUser?.(error.message || "Não foi possível salvar a lanterna.", "error");
  }
}

if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
  document.addEventListener("keydown", (event) => {
    if (boardIsPlayerOrGameView()) return;
    if (state.viewMode !== "board" || state.boardMode !== "map") return;
    const isUndo = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && String(event.key || "").toLowerCase() === "z";
    if (!isUndo) return;
    const target = event.target;
    if (target && (target.matches?.("input, textarea, select, [contenteditable='true']") || target.isContentEditable)) return;
    const sceneId = state.boardSceneId;
    if (!sceneId) return;
    if (state.boardToolbarTab === "fog") {
      event.preventDefault();
      undoBoardFog(sceneId);
    } else if (state.boardToolbarTab === "draw" || (boardDrawUndoByScene.get(Number(sceneId))?.length || 0) > 0) {
      event.preventDefault();
      undoBoardDrawing(sceneId);
    }
  });
}

startBoardPingPolling();

