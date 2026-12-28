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
  if (!scene) return { enabled: false, baseMode: "clear", ops: [] };
  if (typeof parseBoardFogState === "function") return parseBoardFogState(scene.fog_json);
  try {
    const parsed = JSON.parse(scene.fog_json || "{}");
    return {
      enabled: Boolean(parsed?.enabled),
      baseMode: parsed?.baseMode === "covered" ? "covered" : "clear",
      ops: Array.isArray(parsed?.ops) ? parsed.ops : []
    };
  } catch {
    return { enabled: false, baseMode: "clear", ops: [] };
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

function renderBoardFogLayer(scene) {
  const fog = getSceneFogState(scene);
  const active = !boardIsPlayerOrGameView() && state.boardToolbarTab === "fog";
  const hasVisibleFog = fog.enabled;
  return `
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

function drawFogOpOnCanvas(ctx, width, height, op) {
  if (!op || !Array.isArray(op.points) || !op.points.length) return;
  ctx.save();
  if (op.action === "reveal") {
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "rgba(0,0,0,1)";
    ctx.strokeStyle = "rgba(0,0,0,1)";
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

function drawTokenLanternCutouts(ctx, width, height, scene) {
  const tokens = (state.board_tokens || []).filter((t) => t.scene_id === scene.id);
  const gridStepPx = Math.max(12, Number(scene.grid_size) || 48);
  const gridMeters = Number(scene.grid_meters) > 0 ? Number(scene.grid_meters) : 1;

  for (const token of tokens) {
    if (boardIsPlayerOrGameView() && Number(token.is_hidden) === 1) continue;
    const cfg = getTokenLightConfigObj(token);
    if (!cfg.enabled) continue;
    const cx = (Number(token.x) / 100) * width;
    const cy = (Number(token.y) / 100) * height;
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
      // Pequeno halo suave ao redor do próprio token para não ficar no breu absoluto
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

function syncBoardFogObjectVisibility(scene, fogState, width = 960, height = 540) {
  const stage = typeof document !== "undefined" ? document.getElementById?.("boardMapStage") : null;
  if (!stage || !scene) return;
  const playerView = boardIsPlayerOrGameView();
  const effectiveFog = boardFogDraft && fogState?.enabled
    ? { ...fogState, ops: [...(fogState.ops || []), boardFogDraft] }
    : boardFogDraft
      ? { enabled: true, baseMode: "clear", ops: [boardFogDraft] }
      : fogState;
  const tokens = (state.board_tokens || []).filter((t) => t.scene_id === scene.id);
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
    const xPct = Number.parseFloat(el.style?.left);
    const yPct = Number.parseFloat(el.style?.top);
    if (!Number.isFinite(xPct) || !Number.isFinite(yPct)) {
      el.classList?.remove("is-fog-hidden", "is-fog-dimmed");
      continue;
    }
    const covered = typeof isPointCoveredBySceneFog === "function"
      ? isPointCoveredBySceneFog(xPct, yPct, effectiveFog, scene, tokens, width, height)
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
  if (!fog.enabled && !hasDraft) {
    canvas.hidden = true;
    layer.classList.remove("is-enabled");
    syncBoardFogObjectVisibility(scene, fog, 960, 540);
    return;
  }
  const rect = layer.getBoundingClientRect?.() || { width: 960, height: 540 };
  const width = Math.max(120, Math.round(rect.width || layer.offsetWidth || 960));
  const height = Math.max(120, Math.round(rect.height || layer.offsetHeight || 540));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.hidden = false;
  layer.classList.add("is-enabled");

  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  if (fog.enabled && fog.baseMode === "covered") {
    ctx.fillStyle = "rgba(6, 9, 14, 1)";
    ctx.fillRect(0, 0, width, height);
  }
  if (fog.enabled) {
    for (const op of fog.ops) {
      drawFogOpOnCanvas(ctx, width, height, op);
    }
  }
  if (boardFogDraft) {
    drawFogOpOnCanvas(ctx, width, height, boardFogDraft);
  }
  // Lanterna dinâmica recorta a névoa em tempo real a partir dos personagens
  drawTokenLanternCutouts(ctx, width, height, scene);

  // Opacidade visual: translúcida para Mestre, opaca para Jogador / Modo jogo
  canvas.style.opacity = boardIsPlayerOrGameView() ? "0.99" : "0.52";
  syncBoardFogObjectVisibility(scene, fog, width, height);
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
  const size = Number(state.boardFogSize) || 10;
  const canUndo = fog.ops.length > 0 || (boardFogUndoByScene.get(scene.id)?.length || 0) > 0;
  const hasFog = Boolean(fog.enabled && (fog.baseMode === "covered" || fog.ops.length > 0));
  const fogShapes = [
    { id: "brush", label: "Pincel", icon: "●" },
    { id: "line", label: "Linha", icon: "╱" },
    { id: "rect", label: "Retâng.", icon: "▭" },
    { id: "circle", label: "Círculo", icon: "◯" }
  ];
  return `
    <section class="board-floating-card board-toolbar-popover board-fog-card" data-board-toolbar-panel="fog" ${active ? "" : "hidden"}>
      <section class="board-tool-section">
        <h3>Névoa de guerra</h3>
        <div class="board-fog-paint-swatches" role="group" aria-label="Pincéis de névoa">
          <button type="button" class="board-fog-swatch ${action === "cover" ? "is-active" : ""}" onclick="setBoardFogAction('cover')">
            <span class="board-fog-swatch-dot is-cover" aria-hidden="true"></span>
            <span>Pintar névoa</span>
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
        <p class="board-muted" style="margin-top:6px;">Objetos e marcadores sob a névoa ficam ocultos aos jogadores, exceto sob a <strong>Lanterna</strong> dos personagens.</p>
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
  await persistSceneFog(sceneId, { enabled: true, baseMode: baseMode === "covered" ? "covered" : "clear", ops: [] });
  renderBoardWorkspace();
}

async function disableBoardFog(sceneId) {
  const scene = getActiveBoardSceneObj(sceneId);
  pushBoardFogUndo(sceneId, getSceneFogState(scene));
  state.boardFogAction = "cover";
  await persistSceneFog(sceneId, { enabled: false, baseMode: "clear", ops: [] });
  renderBoardWorkspace();
}

async function fillBoardFog(sceneId, baseMode) {
  const scene = getActiveBoardSceneObj(sceneId);
  pushBoardFogUndo(sceneId, getSceneFogState(scene));
  state.boardFogAction = baseMode === "covered" ? "reveal" : "cover";
  await persistSceneFog(sceneId, { enabled: true, baseMode: baseMode === "covered" ? "covered" : "clear", ops: [] });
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
  const baseFog = currentFog.enabled ? currentFog : { enabled: true, baseMode: "clear", ops: [] };
  const layer = document.getElementById("boardFogLayer");
  const startPt = getStagePercentCoordsFromEvent(event, layer);
  if (!startPt) return;
  event.preventDefault();
  event.stopPropagation();

  boardFogDraft = {
    id: `f_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
    action: state.boardFogAction || "cover",
    shape: state.boardFogTool || "brush",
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
function openTokenLightModal(tokenId) {
  const token = (state.board_tokens || []).find((t) => t.id === Number(tokenId));
  if (!token) return;
  state.boardContextMenu = null;
  state.boardLightModalTokenId = token.id;
  renderBoardWorkspace();
}

function closeTokenLightModal() {
  state.boardLightModalTokenId = null;
  renderBoardWorkspace();
}

function renderTokenLightModal() {
  const tokenId = state.boardLightModalTokenId;
  if (!tokenId || boardIsPlayerOrGameView()) return "";
  const token = (state.board_tokens || []).find((t) => t.id === Number(tokenId));
  if (!token) return "";
  const cfg = getTokenLightConfigObj(token);
  const name = typeof getBoardTokenLabel === "function" ? getBoardTokenLabel(token) : "Personagem";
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
              <option value="radius" ${cfg.mode === "radius" ? "selected" : ""}>Raio circular (tocha / lâmpada)</option>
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
          <button type="button" class="primary icon-btn" onclick="saveTokenLightModal(${token.id})">Salvar lanterna</button>
        </div>
      </section>
    </div>
  `;
}

async function saveTokenLightModal(tokenId) {
  const token = (state.board_tokens || []).find((t) => t.id === Number(tokenId));
  if (!token) return;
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
    await api(`/api/board_tokens/${tokenId}`, "PUT", { light_json: serialized });
    token.light_json = serialized;
    state.boardLightModalTokenId = null;
    sendBoardSilentSync?.("light-sync", { tokenId, sceneId: token.scene_id, light_json: serialized });
    renderBoardFogCanvas(getActiveBoardSceneObj(token.scene_id));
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

