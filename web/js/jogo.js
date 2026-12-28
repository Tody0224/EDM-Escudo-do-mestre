// Rota isolada de transmissão (/jogo e /jogo/:sceneId) — carrega somente o tabuleiro da cena.
(function () {
  "use strict";

  const root = document.getElementById("jogoRoot");
  const urlMatch = window.location.pathname.match(/^\/jogo\/(\d+)/);
  const queryScene = new URLSearchParams(window.location.search).get("scene");
  let sceneId = urlMatch ? Number(urlMatch[1]) : (queryScene ? Number(queryScene) : null);

  const game = {
    user: null,
    isOwner: false,
    campaign: null,
    scene: null,
    scenes: [],
    board_tokens: [],
    board_props: [],
    board_markers: [],
    agents: [],
    npcs: [],
    pois: [],
    items: [],
    scene_media: [],
    campaign_sounds: [],
    zoom: 1,
    diorama: false,
    dioramaYaw: 0,
    dioramaTilt: 54,
    gridStepPx: 48,
    selectedTokenId: null,
    activeLanternTokenId: null,
    selectedActorKey: null,
    activeLanternActorKey: null,
    rulerActive: false,
    rulerStart: null,
    rulerCurrent: null,
    syncedRuler: null,
    pingActive: false,
    activePings: [],
    seenPingIds: new Set(),
    seenRollIds: new Set(),
    pingCursor: undefined,
    rollCursor: undefined,
    hoveredMarkerId: null,
    pinnedMarkerId: null,
    drawerOpen: false,
    sheetDrawerOpen: false,
    activeSheetAgentId: null,
    activeOrdemAttr: "",
    dualAttrDie: 6,
    dualSkillDie: 6,
    dualBonusDie: 0,
    dualPavorDie: 0,
    dualTargetDt: 0,
    hudHidden: false,
    diceColor: "#38bdf8",
    activeDiceRoll: null,
    activeVideo: null,
    activeVideoId: null,
    activePresentationKey: "",
    activePresentationMediaId: null,
    pendingPresentationKey: "",
    videoNeedsGesture: false,
    videoPlaybackBlocked: false,
    soundPlayers: new Map(),
    drag: null,
    pan: null,
    rulerDrag: false,
    lastDragAt: 0,
    needsCenter: true,
  };

  let jogoLightSaveTimer = null;
  let jogoMoveSaveTimer = null;

  const syncChannel = typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("escudo-mestre-board-sync")
    : null;
  let presentationSeq = 0;
  let diceTimer = null;
  let rollPollTimer = null;
  let pollInFlight = false;
  let refreshTimer = null;

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(message, tone = "info", durationMs = 3400) {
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

  function authMediaUrl(url) {
    if (!url || typeof url !== "string" || url.startsWith("data:")) return url;
    const token = window.EscudoAuth?.getCachedToken?.() || "";
    if (!token) return url;
    const sep = url.includes("?") ? "&" : "?";
    return `${url}${sep}token=${encodeURIComponent(token)}`;
  }

  async function api(url, method = "GET", body) {
    const headers = {
      "X-Requested-With": "EscudoDoMestre",
    };
    const token = window.EscudoAuth?.getCachedToken?.()
      || (typeof window.EscudoAuth?.getToken === "function" ? await window.EscudoAuth.getToken() : "");
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const opts = { method, headers, credentials: "same-origin" };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(url, opts);
    if (res.status === 401) {
      renderLoginGate("Sua sessão expirou. Entre novamente para ver a transmissão.");
      throw new Error("Não autenticado.");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
    return data;
  }

  function sendSync(action, extra = {}) {
    if (!syncChannel || !game.campaign) return;
    syncChannel.postMessage({
      type: "presentation",
      campaignId: game.campaign.id,
      action,
      ...extra,
    });
  }

  function renderLoginGate(message = "") {
    root.innerHTML = `
      <div class="jogo-gate">
        <section class="jogo-gate-card">
          <h1>Transmissão da Mesa</h1>
          <p>Entre com sua conta para acessar o tabuleiro desta cena.</p>
          <form class="jogo-gate-form" id="jogoLoginForm">
            <label>Usuário
              <input id="jogoUserInput" type="text" autocomplete="username" required />
            </label>
            <label>Senha
              <input id="jogoPassInput" type="password" autocomplete="current-password" required />
            </label>
            <div class="jogo-error" id="jogoLoginError">${esc(message)}</div>
            <button type="submit">Entrar na transmissão</button>
          </form>
        </section>
      </div>
    `;
    document.getElementById("jogoLoginForm").onsubmit = async (ev) => {
      ev.preventDefault();
      const errEl = document.getElementById("jogoLoginError");
      const username = document.getElementById("jogoUserInput").value.trim();
      const password = document.getElementById("jogoPassInput").value;
      errEl.textContent = "";
      try {
        await window.EscudoAuth.loginWithPassword({ username, password, remember: true });
        await loadSceneData();
      } catch (err) {
        errEl.textContent = err.message || "Falha ao entrar.";
      }
    };
  }

  function renderMissingScene(msg) {
    root.innerHTML = `
      <div class="jogo-gate">
        <section class="jogo-gate-card">
          <h1>Cena indisponível</h1>
          <p>${esc(msg || "Abra o Modo jogo pelo tabuleiro do mestre para iniciar a transmissão.")}</p>
        </section>
      </div>
    `;
  }

  function getMarkerDetails(marker) {
    if (marker.target_type === "scene") {
      const sc = game.scenes.find((s) => s.id === marker.target_id);
      return sc ? { title: sc.title, description: "Cena relacionada", typeLabel: "Transição de cena" } : null;
    }
    if (marker.target_type === "poi") {
      const poi = game.pois.find((p) => p.id === marker.target_id);
      return poi ? { title: poi.title, description: poi.info || "Ponto de interesse", typeLabel: "Ponto de interesse" } : null;
    }
    const item = game.items.find((i) => i.id === marker.target_id);
    return item ? { title: item.name, description: item.description || "Pista ou item", typeLabel: "Pista / Item" } : null;
  }

  function getTokenImage(token) {
    if (token.has_custom_image) return authMediaUrl(`/api/board_tokens/${token.id}/image`);
    if (token.entity_type === "agent") {
      const a = game.agents.find((x) => x.id === token.entity_id);
      return a?.portrait_data || "";
    }
    const n = game.npcs.find((x) => x.id === token.entity_id);
    return n?.has_image ? authMediaUrl(`/api/npcs/${n.id}/image`) : "";
  }

  function getTokenEntity(token) {
    return token.entity_type === "agent"
      ? game.agents.find((x) => x.id === token.entity_id)
      : game.npcs.find((x) => x.id === token.entity_id);
  }

  function canDragToken(token) {
    if (!token || Number(token.locked) === 1) return false;
    if (token.entity_type !== "agent") return false;
    const entity = getTokenEntity(token);
    return Boolean(entity?.is_mine || game.isOwner);
  }

  function getGridMeters() {
    const n = Number(game.scene?.grid_meters);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }

  function getDrawings() {
    if (typeof parseBoardDrawings === "function") return parseBoardDrawings(game.scene?.drawings_json);
    try { return JSON.parse(game.scene?.drawings_json || "[]"); } catch { return []; }
  }

  function getFogState() {
    if (typeof parseBoardFogState === "function") return parseBoardFogState(game.scene?.fog_json);
    return { enabled: false, baseMode: "clear", baseType: "lighting", ops: [] };
  }

  function getTokenLight(token) {
    if (typeof parseTokenLightConfig === "function") return parseTokenLightConfig(token.light_json);
    return { enabled: false, mode: "radius", rangeMeters: 9, angleDeg: 60, directionDeg: 0, color: "#fef08a", softness: 0.7 };
  }

  function getEffectiveGridStepPx(stageWidth, stageHeight) {
    const baseStep = Math.max(8, Number(game.gridStepPx) || Number(game.scene?.grid_size) || 48);
    if (typeof computeAdaptiveBoardGridMetrics === "function" && stageWidth > 0 && stageHeight > 0) {
      const m = computeAdaptiveBoardGridMetrics(stageWidth, stageHeight, baseStep, Boolean(game.diorama), game.dioramaTilt);
      if (m && Number.isFinite(m.cellW) && m.cellW > 0) return m.cellW;
    }
    return baseStep;
  }

  function hexToRgba(hex, alpha) {
    const clean = String(hex || "#fef08a").trim().replace(/^#/, "");
    const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
    if (!/^[0-9a-f]{6}$/i.test(full)) return `rgba(254, 240, 138, ${alpha})`;
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function renderDrawingSvg(shape) {
    if (!shape || !Array.isArray(shape.points) || !shape.points.length) return "";
    const stroke = esc(shape.color || "#f59e0b");
    const width = Math.max(1, Math.min(24, Number(shape.width) || 4)) * 0.14;
    const opacity = Math.max(0.1, Math.min(1, Number(shape.opacity) || 1));
    const p0 = shape.points[0];
    const pLast = shape.points[shape.points.length - 1];
    const common = `stroke="${stroke}" stroke-width="${width.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}" fill="none"`;
    if (shape.kind === "line") return `<line x1="${p0[0]}" y1="${p0[1]}" x2="${pLast[0]}" y2="${pLast[1]}" ${common} />`;
    if (shape.kind === "arrow") {
      const a = Math.atan2(pLast[1] - p0[1], pLast[0] - p0[0]);
      const h = Math.max(2.2, width * 3.4);
      return `<g opacity="${opacity}"><line x1="${p0[0]}" y1="${p0[1]}" x2="${pLast[0]}" y2="${pLast[1]}" stroke="${stroke}" stroke-width="${width.toFixed(2)}" stroke-linecap="round" /><polyline points="${pLast[0] - h * Math.cos(a - Math.PI / 6)},${pLast[1] - h * Math.sin(a - Math.PI / 6)} ${pLast[0]},${pLast[1]} ${pLast[0] - h * Math.cos(a + Math.PI / 6)},${pLast[1] - h * Math.sin(a + Math.PI / 6)}" fill="none" stroke="${stroke}" stroke-width="${width.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" /></g>`;
    }
    if (shape.kind === "rect") {
      return `<rect x="${Math.min(p0[0], pLast[0])}" y="${Math.min(p0[1], pLast[1])}" width="${Math.abs(pLast[0] - p0[0])}" height="${Math.abs(pLast[1] - p0[1])}" ${common} />`;
    }
    if (shape.kind === "circle") {
      return `<ellipse cx="${(p0[0] + pLast[0]) / 2}" cy="${(p0[1] + pLast[1]) / 2}" rx="${Math.abs(pLast[0] - p0[0]) / 2}" ry="${Math.abs(pLast[1] - p0[1]) / 2}" ${common} />`;
    }
    return `<path d="${shape.points.map((pt, i) => `${i === 0 ? "M" : "L"}${pt[0]},${pt[1]}`).join(" ")}" ${common} />`;
  }

  function renderDrawingsDom() {
    const svg = document.getElementById("jogoDrawingsSvg");
    if (!svg) return;
    svg.innerHTML = getDrawings().map(renderDrawingSvg).join("");
  }

  function drawFogOp(ctx, w, h, op, isDiorama = false) {
    if (!op || !Array.isArray(op.points) || !op.points.length) return;
    ctx.save();
    ctx.globalCompositeOperation = op.action === "reveal" ? "destination-out" : "source-over";
    let fill = "rgba(6, 9, 14, 1)";
    if (op.action !== "reveal" && op.fogType === "mist") {
      if (isDiorama) {
        ctx.filter = "blur(10px)";
        fill = "rgba(154, 174, 194, 0.3)";
      } else {
        fill = "rgba(156, 174, 192, 0.92)";
      }
    }
    ctx.fillStyle = fill;
    ctx.strokeStyle = fill;
    const pts = op.points.map(([x, y]) => [(x / 100) * w, (y / 100) * h]);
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
      const r = Math.max(8, (Number(op.size) || 10) * 0.01 * Math.min(w, h));
      ctx.lineWidth = r * 2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.stroke();
    } else {
      const r = Math.max(8, (Number(op.size) || 10) * 0.01 * Math.min(w, h));
      ctx.lineWidth = r * 2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      if (pts.length === 1) { ctx.arc(pts[0][0], pts[0][1], r, 0, Math.PI * 2); ctx.fill(); }
      else { pts.forEach(([px, py], i) => i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)); ctx.stroke(); }
    }
    ctx.restore();
  }

  function getAllJogoLightItems() {
    return [...(game.board_tokens || []), ...(game.board_props || [])];
  }

  function syncJogoFogObjectVisibility(fogState, width = 960, height = 540, effectiveGridStepPx = null) {
    const stage = document.getElementById("boardMapStage");
    if (!stage || !game.scene) return;
    const elements = stage.querySelectorAll('[data-board-kind="prop"], [data-board-kind="marker"], [data-board-kind="token"]');
    if (!fogState?.enabled || typeof isPointCoveredBySceneFog !== "function") {
      elements.forEach((el) => el.classList.remove("is-fog-hidden"));
      return;
    }
    const emitters = getAllJogoLightItems();
    const stepPx = effectiveGridStepPx || getEffectiveGridStepPx(width, height);
    for (const el of elements) {
      const kind = el.getAttribute("data-board-kind");
      if (kind === "token" && el.classList.contains("is-mine")) {
        el.classList.remove("is-fog-hidden");
        continue;
      }
      if (kind === "token") {
        const tid = Number(el.getAttribute("data-token-id"));
        const tok = game.board_tokens.find((t) => t.id === tid);
        if (tok && getTokenLight(tok).enabled) {
          el.classList.remove("is-fog-hidden");
          continue;
        }
      } else if (kind === "prop") {
        const pid = Number(el.getAttribute("data-prop-id"));
        const prop = game.board_props.find((p) => p.id === pid);
        if (prop && getTokenLight(prop).enabled) {
          el.classList.remove("is-fog-hidden");
          continue;
        }
      }
      const x = parseFloat(el.style.left);
      const y = parseFloat(el.style.top);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const covered = isPointCoveredBySceneFog(x, y, fogState, game.scene, emitters, width, height, stepPx);
      el.classList.toggle("is-fog-hidden", covered);
    }
  }

  function renderJogoLightGlowCanvas(w, h, effectiveGridStepPx) {
    const glowCanvas = document.getElementById("boardLightGlowCanvas");
    if (!glowCanvas || !game.scene) return;
    const activeLights = getAllJogoLightItems()
      .filter((item) => Number(item.is_hidden) !== 1)
      .map((item) => ({ item, cfg: getTokenLight(item) }))
      .filter((entry) => entry.cfg.enabled);
    if (!activeLights.length) {
      glowCanvas.hidden = true;
      return;
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    glowCanvas.width = Math.round(w * dpr);
    glowCanvas.height = Math.round(h * dpr);
    glowCanvas.hidden = false;
    const ctx = glowCanvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const gridMeters = getGridMeters();
    for (const { item, cfg } of activeLights) {
      const cx = (Number(item.x) / 100) * w;
      const cy = (Number(item.y) / 100) * h;
      const radiusPx = typeof computeTokenLightRadiusPx === "function"
        ? computeTokenLightRadiusPx(cfg, effectiveGridStepPx, gridMeters)
        : Math.max(36, (cfg.rangeMeters / gridMeters) * effectiveGridStepPx);
      ctx.save();
      if (cfg.mode === "cone") {
        const dirRad = (cfg.directionDeg * Math.PI) / 180;
        const halfRad = ((cfg.angleDeg / 2) * Math.PI) / 180;
        const grad = ctx.createRadialGradient(cx, cy, Math.max(4, radiusPx * 0.06), cx, cy, radiusPx);
        grad.addColorStop(0, hexToRgba(cfg.color, 0.36));
        grad.addColorStop(0.55, hexToRgba(cfg.color, 0.16));
        grad.addColorStop(1, hexToRgba(cfg.color, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radiusPx, dirRad - halfRad, dirRad + halfRad);
        ctx.closePath();
        ctx.fill();

        const haloR = Math.max(24, radiusPx * 0.24);
        const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, haloR);
        halo.addColorStop(0, hexToRgba(cfg.color, 0.28));
        halo.addColorStop(1, hexToRgba(cfg.color, 0));
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const grad = ctx.createRadialGradient(cx, cy, Math.max(4, radiusPx * 0.08), cx, cy, radiusPx);
        grad.addColorStop(0, hexToRgba(cfg.color, 0.34));
        grad.addColorStop(0.5, hexToRgba(cfg.color, 0.15));
        grad.addColorStop(1, hexToRgba(cfg.color, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function renderJogoMistBillows(fog, w, h, effectiveGridStepPx) {
    const mistLayer = document.getElementById("boardFogMistLayer");
    if (!mistLayer) return;
    if (!fog?.enabled || !game.diorama || typeof computePerpendicularMistBillows !== "function") {
      mistLayer.classList.remove("has-mist");
      if (mistLayer.childElementCount) mistLayer.innerHTML = "";
      return;
    }
    const billows = computePerpendicularMistBillows(
      fog,
      game.scene,
      getAllJogoLightItems(),
      w,
      h,
      game.dioramaYaw,
      effectiveGridStepPx
    );
    if (!billows.length) {
      mistLayer.classList.remove("has-mist");
      if (mistLayer.childElementCount) mistLayer.innerHTML = "";
      return;
    }
    mistLayer.classList.add("has-mist");
    mistLayer.innerHTML = billows.map((b) =>
      `<div class="board-fog-mist-billow is-v${b.variant}" data-board-x="${b.x}" data-board-y="${b.y}" style="left:${b.x}%;top:${b.y}%;width:${b.widthPct}%;height:${b.heightPct}%;z-index:${b.zIndex};"></div>`
    ).join("");
  }

  function renderFogCanvas() {
    const canvas = document.getElementById("boardFogCanvas");
    const layer = document.getElementById("boardFogLayer");
    const stage = document.getElementById("boardMapStage");
    if (!canvas || !layer || !game.scene) return;
    const w = Math.max(120, Math.round(stage?.offsetWidth || layer.offsetWidth || 960));
    const h = Math.max(120, Math.round(stage?.offsetHeight || layer.offsetHeight || 540));
    const effectiveGridStepPx = getEffectiveGridStepPx(w, h);
    renderJogoLightGlowCanvas(w, h, effectiveGridStepPx);

    const fog = getFogState();
    if (!fog.enabled) {
      canvas.hidden = true;
      renderJogoMistBillows(fog, w, h, effectiveGridStepPx);
      syncJogoFogObjectVisibility(fog, w, h, effectiveGridStepPx);
      return;
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.hidden = false;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const isDiorama = Boolean(game.diorama);
    if (fog.baseMode === "covered") {
      ctx.fillStyle = fog.baseType === "mist"
        ? (isDiorama ? "rgba(154, 174, 194, 0.3)" : "rgba(156, 174, 192, 0.92)")
        : "rgba(6, 9, 14, 1)";
      ctx.fillRect(0, 0, w, h);
    }
    for (const op of fog.ops) drawFogOp(ctx, w, h, op, isDiorama);

    const gridMeters = getGridMeters();
    for (const emitter of getAllJogoLightItems()) {
      if (Number(emitter.is_hidden) === 1) continue;
      const cfg = getTokenLight(emitter);
      if (!cfg.enabled) continue;
      const cx = (Number(emitter.x) / 100) * w;
      const cy = (Number(emitter.y) / 100) * h;
      const radiusPx = typeof computeTokenLightRadiusPx === "function"
        ? computeTokenLightRadiusPx(cfg, effectiveGridStepPx, gridMeters)
        : Math.max(36, (cfg.rangeMeters / gridMeters) * effectiveGridStepPx);
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      if (cfg.mode === "cone") {
        const dirRad = (cfg.directionDeg * Math.PI) / 180;
        const halfRad = ((cfg.angleDeg / 2) * Math.PI) / 180;
        const g = ctx.createRadialGradient(cx, cy, radiusPx * 0.08, cx, cy, radiusPx);
        g.addColorStop(0, "rgba(0,0,0,1)");
        g.addColorStop(Math.max(0.25, 1 - cfg.softness * 0.65), "rgba(0,0,0,0.92)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radiusPx, dirRad - halfRad, dirRad + halfRad);
        ctx.closePath();
        ctx.fill();
        const sg = ctx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(26, radiusPx * 0.22));
        sg.addColorStop(0, "rgba(0,0,0,0.9)");
        sg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(26, radiusPx * 0.22), 0, Math.PI * 2);
        ctx.fill();
      } else {
        const g = ctx.createRadialGradient(cx, cy, radiusPx * 0.12, cx, cy, radiusPx);
        g.addColorStop(0, "rgba(0,0,0,1)");
        g.addColorStop(Math.max(0.2, 1 - cfg.softness * 0.7), "rgba(0,0,0,0.94)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    canvas.style.opacity = "0.99";
    renderJogoMistBillows(fog, w, h, effectiveGridStepPx);
    syncJogoFogObjectVisibility(fog, w, h, effectiveGridStepPx);
  }

  function renderPingsHtml() {
    const now = Date.now();
    game.activePings = game.activePings.filter((p) => p.expiresAt > now);
    return game.activePings.map((p) => `
      <div class="board-ping-pulse" style="left:${p.x}%;top:${p.y}%;--ping-color:${esc(p.color || "#38bdf8")};">
        <span class="board-ping-ring"></span>
        <span class="board-ping-ring is-delay"></span>
        <span class="board-ping-dot"></span>
        ${p.senderName ? `<span class="board-ping-label">${esc(p.senderName)}</span>` : ""}
      </div>
    `).join("");
  }

  function showPing(ping, options = {}) {
    if (!ping || !Number.isFinite(Number(ping.x)) || !Number.isFinite(Number(ping.y))) return;
    const id = String(ping.id || `p_${Date.now()}_${Math.floor(Math.random() * 9999)}`);
    if (game.seenPingIds.has(id)) return;
    game.seenPingIds.add(id);
    const entry = {
      id,
      sceneId: ping.sceneId ?? game.scene?.id,
      x: Number(ping.x),
      y: Number(ping.y),
      color: ping.color || "#38bdf8",
      senderName: String(ping.senderName || "").slice(0, 40),
      expiresAt: Date.now() + 3600,
    };
    game.activePings.push(entry);
    const layer = document.getElementById("boardPingsLayer");
    if (layer) layer.innerHTML = renderPingsHtml();
    window.setTimeout(() => {
      game.activePings = game.activePings.filter((p) => p.id !== id);
      const cur = document.getElementById("boardPingsLayer");
      if (cur) cur.innerHTML = renderPingsHtml();
    }, 3700);
    if (options.broadcast) sendSync("ping", { ping: entry });
    if (options.persist && game.campaign) {
      api(`/api/campaigns/${game.campaign.id}/pings`, "POST", {
        scene_id: game.scene?.id,
        x: entry.x,
        y: entry.y,
        color: entry.color,
      }).catch(() => {});
    }
  }

  function renderMarkerCardHtml() {
    const activeId = game.pinnedMarkerId || game.hoveredMarkerId;
    if (!activeId) return "";
    const marker = game.board_markers.find((m) => m.id === Number(activeId));
    if (!marker) return "";
    const details = getMarkerDetails(marker);
    if (!details) return "";
    const title = marker.label || details.title;
    return `
      <aside class="board-marker-card marker-${esc(marker.target_type)} ${game.pinnedMarkerId === marker.id ? "is-pinned" : ""}">
        <div class="board-marker-card-head">
          <div>
            <span class="board-marker-card-type">${esc(details.typeLabel)}</span>
            <h4>${esc(title)}</h4>
          </div>
          ${game.pinnedMarkerId === marker.id ? `<button type="button" class="board-marker-card-close" id="jogoCloseMarkerCard" aria-label="Fechar">×</button>` : ""}
        </div>
        <p class="board-marker-card-body">${esc(details.description)}</p>
      </aside>
    `;
  }

  function refreshMarkerCard() {
    const host = document.getElementById("boardMarkerCardHost");
    if (!host) return;
    host.innerHTML = renderMarkerCardHtml();
    document.getElementById("jogoCloseMarkerCard")?.addEventListener("click", () => {
      game.pinnedMarkerId = null;
      game.hoveredMarkerId = null;
      refreshMarkerCard();
    });
  }

  function parseAgentDataJson(agent) {
    if (!agent || !agent.data_json) return {};
    try {
      const parsed = typeof agent.data_json === "string" ? JSON.parse(agent.data_json) : agent.data_json;
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function dieStrToSides(dieStr, fallback = 4) {
    if (typeof ordemDieMaxValue === "function" && typeof dieStr === "string") {
      return ordemDieMaxValue(dieStr);
    }
    const m = String(dieStr || "").match(/d?(\d+)/i);
    return m ? Math.max(4, Math.min(20, Number(m[1]) || fallback)) : fallback;
  }

  function getJogoSheetAgents() {
    const mine = game.agents.filter((a) => a.is_mine);
    return mine.length ? mine : (game.isOwner ? game.agents : []);
  }

  function renderJogoCompendiumHtml(data, sys) {
    const items = typeof getSheetEquipmentItems === "function" ? getSheetEquipmentItems(data, sys) : [];
    const spells = typeof getSheetRitualsOrSpells === "function" ? getSheetRitualsOrSpells(data, sys) : [];
    const spellHeading = sys === "ordem_v2" ? "Rituais & Magias" : "Magias";
    const invHeading = sys === "ordem_v2" ? "Inventário" : "Equipamentos";
    const parts = [];
    if (spells.length) {
      parts.push(`
        <div class="jogo-sheet-subblock">
          <div class="jogo-sheet-skills-head"><span>${esc(spellHeading)} (${spells.length})</span><small>Clique para ler</small></div>
          <div class="jogo-sheet-comp-list">
            ${spells.map((sp) => {
              const sub = sys === "ordem_v2"
                ? `${sp.circle || 1}º C. · ${sp.element || "Medo"}${sp.cost ? ` · ${sp.cost}` : ""}`
                : `${Number(sp.level) === 0 ? "Truque" : `${sp.level || 1}º`}${sp.school ? ` · ${sp.school}` : ""}`;
              const extra = sys === "ordem_v2"
                ? [sp.exec, sp.range, sp.duration].filter(Boolean).join(" · ")
                : [sp.time, sp.range, sp.duration].filter(Boolean).join(" · ");
              return `
                <details class="jogo-sheet-comp-item">
                  <summary><span>${esc(sp.name)}</span><small>${esc(sub)}</small></summary>
                  <div class="jogo-sheet-comp-body">
                    ${extra ? `<div class="jogo-sheet-comp-meta">${esc(extra)}</div>` : ""}
                    <p>${esc(sp.summary || "Sem descrição cadastrada.")}</p>
                  </div>
                </details>
              `;
            }).join("")}
          </div>
        </div>
      `);
    }
    if (items.length) {
      parts.push(`
        <div class="jogo-sheet-subblock">
          <div class="jogo-sheet-skills-head"><span>${esc(invHeading)} (${items.length})</span><small>Clique para ler</small></div>
          <div class="jogo-sheet-comp-list">
            ${items.map((it) => {
              const qtyLabel = it.qty > 1 ? `${it.qty}x` : (it.category || "");
              const extra = [it.meta, it.cost, it.weight].filter(Boolean).join(" · ");
              return `
                <details class="jogo-sheet-comp-item">
                  <summary><span>${esc(it.name)}</span>${qtyLabel ? `<small>${esc(qtyLabel)}</small>` : ""}</summary>
                  <div class="jogo-sheet-comp-body">
                    ${extra ? `<div class="jogo-sheet-comp-meta">${esc(extra)}</div>` : ""}
                    <p>${esc(it.summary || "Sem descrição cadastrada.")}</p>
                  </div>
                </details>
              `;
            }).join("")}
          </div>
        </div>
      `);
    }
    return parts.join("");
  }

  function renderSheetDrawerHtml() {
    if (!game.sheetDrawerOpen) return "";
    const candidates = getJogoSheetAgents();
    if (!candidates.length) {
      return `
        <aside class="jogo-sheet-drawer" aria-label="Ficha do Personagem">
          <div class="jogo-sheet-head">
            <strong>Ficha do Personagem</strong>
            <button type="button" id="jogoCloseSheetBtn" aria-label="Fechar ficha">×</button>
          </div>
          <div class="jogo-sheet-scroll">
            <p style="margin:0;color:#94a3b8;font-size:12.5px;line-height:1.5;">
              Nenhum personagem vinculado à sua conta nesta campanha. Solicite ao Mestre o vínculo do seu agente.
            </p>
          </div>
        </aside>
      `;
    }
    const activeAgent = candidates.find((a) => a.id === game.activeSheetAgentId) || candidates[0];
    game.activeSheetAgentId = activeAgent.id;
    const data = parseAgentDataJson(activeAgent);
    const isDnd = data.system === "dnd_2024" || game.campaign?.system === "dnd_2024";

    let bodyHtml = "";
    if (isDnd) {
      const attrs = typeof DND_ABILITIES !== "undefined"
        ? DND_ABILITIES
        : [
            { key: "FOR", label: "Força" },
            { key: "DES", label: "Destreza" },
            { key: "CON", label: "Constituição" },
            { key: "INT", label: "Inteligência" },
            { key: "SAB", label: "Sabedoria" },
            { key: "CAR", label: "Carisma" }
          ];
      const dndSkills = typeof DND_SKILLS !== "undefined" ? DND_SKILLS : [];
      const derived = typeof computeDndSheetDerived === "function"
        ? computeDndSheetDerived(data, {
            classes: typeof DND_CLASSES !== "undefined" ? DND_CLASSES : [],
            skills: dndSkills
          })
        : null;
      const mods = derived?.mods || { FOR: 0, DES: 0, CON: 0, INT: 0, SAB: 0, CAR: 0 };
      const profBonus = derived?.profBonus || 2;
      const skillBonuses = derived?.skillBonuses || {};
      const fmtMod = (m) => (m >= 0 ? `+${m}` : String(m));
      const hpCur = data.hpCurrent ?? derived?.suggestedMaxHp ?? "—";
      const hpMax = data.hpMax ?? derived?.suggestedMaxHp ?? "—";
      const ac = data.ac ?? derived?.suggestedAc ?? 10;

      bodyHtml = `
        <div class="jogo-sheet-vitals">
          <div class="jogo-sheet-vital-box"><span>PV</span><strong>${esc(String(hpCur))}/${esc(String(hpMax))}</strong></div>
          <div class="jogo-sheet-vital-box"><span>CA</span><strong>${esc(String(ac))}</strong></div>
          <div class="jogo-sheet-vital-box"><span>Proficiência</span><strong>+${esc(String(profBonus))}</strong></div>
        </div>
        <div>
          <div class="jogo-sheet-skills-head"><span>Atributos (clique para rolar 1d20)</span></div>
          <div class="jogo-sheet-attr-bar" style="margin-top:6px;">
            ${attrs.map((at) => {
              const m = Number(mods[at.key]) || 0;
              return `
                <button type="button" class="jogo-sheet-attr-btn" data-roll-dnd-mod="${m}" data-roll-dnd-label="${esc(`${activeAgent.name} · ${at.label}`)}" title="Rolar ${esc(at.label)} (1d20${fmtMod(m)})">
                  <small>${esc(at.key)}</small>
                  <strong>${esc(fmtMod(m))}</strong>
                </button>`;
            }).join("")}
          </div>
        </div>
        <div>
          <div class="jogo-sheet-skills-head"><span>Perícias (clique para rolar)</span></div>
          <div class="jogo-sheet-skills-list" style="margin-top:6px;">
            ${dndSkills.map((sk) => {
              const mod = Number(skillBonuses[sk.key] ?? mods[sk.attr]) || 0;
              return `
                <button type="button" class="jogo-sheet-skill-btn" data-roll-dnd-mod="${mod}" data-roll-dnd-label="${esc(`${activeAgent.name} · ${sk.key}`)}" title="${esc(`${sk.key} (${sk.attr}) · 1d20${fmtMod(mod)}`)}">
                  <span>${esc(sk.key)}</span>
                  <strong>${esc(fmtMod(mod))}</strong>
                </button>`;
            }).join("")}
          </div>
        </div>
        ${renderJogoCompendiumHtml(data, "dnd_2024")}
      `;
    } else {
      const attrMap = {
        "Físico": dieStrToSides(data.attrFisico, 4),
        "Mente": dieStrToSides(data.attrMente, 4),
        "Emoção": dieStrToSides(data.attrEmocao, 4)
      };
      const attrKeys = Object.keys(attrMap);
      const skillMap = data.skills || {};
      const skillsCatalog = typeof ORDEM_SKILLS_META !== "undefined"
        ? ORDEM_SKILLS_META
        : (typeof SHEET_SKILLS_LIST !== "undefined" ? SHEET_SKILLS_LIST.map((key) => ({ key, attr: "Mente" })) : []);
      const derived = typeof computeOrdemSheetDerived === "function" ? computeOrdemSheetDerived(data) : null;
      const pvCur = data.pvAtual ?? derived?.suggestedPvMax ?? "—";
      const pvMax = data.pvMax ?? derived?.suggestedPvMax ?? "—";
      const pdCur = data.pdAtual ?? derived?.suggestedPdMax ?? "—";
      const pdMax = data.pdMax ?? derived?.suggestedPdMax ?? "—";
      const nexLabel = data.nivelNex || "1 / 5%";
      const overrideAttr = attrKeys.includes(game.activeOrdemAttr) ? game.activeOrdemAttr : "";

      bodyHtml = `
        <div class="jogo-sheet-vitals">
          <div class="jogo-sheet-vital-box"><span>PV</span><strong>${esc(String(pvCur))}/${esc(String(pvMax))}</strong></div>
          <div class="jogo-sheet-vital-box"><span>PD</span><strong>${esc(String(pdCur))}/${esc(String(pdMax))}</strong></div>
          <div class="jogo-sheet-vital-box"><span>Nív./NEX</span><strong>${esc(String(nexLabel))}</strong></div>
        </div>
        <div>
          <div class="jogo-sheet-skills-head">
            <span>Atributos</span>
            <small>${overrideAttr ? `Forçando ${esc(overrideAttr)} (d${attrMap[overrideAttr]})` : "Atributo padrão da perícia"}</small>
          </div>
          <div class="jogo-sheet-attr-bar" style="margin-top:6px;">
            ${attrKeys.map((key) => {
              const die = attrMap[key];
              const isSelected = overrideAttr === key;
              return `
                <button type="button" class="jogo-sheet-attr-btn ${isSelected ? "active" : ""}" data-sheet-attr="${esc(key)}" title="Usar ${esc(key)} (d${die}) para as perícias abaixo">
                  <small>${esc(key)}</small>
                  <strong>d${die}</strong>
                </button>`;
            }).join("")}
          </div>
        </div>
        <div>
          <div class="jogo-sheet-skills-head"><span>Perícias (clique para rolar no mapa)</span></div>
          <div class="jogo-sheet-skills-list" style="margin-top:6px;">
            ${skillsCatalog.map((sk) => {
              const effectiveAttr = overrideAttr || sk.attr || "Mente";
              const aDie = attrMap[effectiveAttr] || 4;
              const sDie = dieStrToSides(skillMap[sk.key], 4);
              return `
                <button type="button" class="jogo-sheet-skill-btn" data-roll-ordem-attr="${aDie}" data-roll-ordem-skill="${sDie}" data-roll-ordem-label="${esc(`${activeAgent.name} · ${sk.key} (${effectiveAttr})`)}" title="Rolar ${esc(sk.key)}: d${aDie} (${esc(effectiveAttr)}) + d${sDie}">
                  <span>${esc(sk.key)}</span>
                  <strong>d${aDie}+d${sDie}</strong>
                </button>`;
            }).join("")}
          </div>
        </div>
        ${renderJogoCompendiumHtml(data, "ordem_v2")}
      `;
    }

    return `
      <aside class="jogo-sheet-drawer" aria-label="Ficha do Personagem">
        <div class="jogo-sheet-head">
          <strong>${esc(activeAgent.name)}</strong>
          <button type="button" id="jogoCloseSheetBtn" aria-label="Fechar ficha">×</button>
        </div>
        ${candidates.length > 1 ? `
          <div class="jogo-sheet-agent-tabs" role="tablist">
            ${candidates.map((ag) => `
              <button type="button" class="jogo-sheet-agent-tab ${ag.id === activeAgent.id ? "active" : ""}" data-sheet-agent="${ag.id}">${esc(ag.name)}</button>
            `).join("")}
          </div>
        ` : ""}
        <div class="jogo-sheet-scroll" id="jogoSheetScroll">
          ${bodyHtml}
        </div>
      </aside>
    `;
  }

  function renderDiceLayerHtml() {
    const roll = game.activeDiceRoll;
    if (!roll) return `<div id="boardStageDiceLayer" class="board-stage-dice-layer" hidden aria-hidden="true"></div>`;
    const colorHex = roll.color && /^#[0-9a-f]{6}$/i.test(roll.color) ? roll.color : "#38bdf8";
    const dice = Array.isArray(roll.dice) && roll.dice.length
      ? roll.dice
      : [{ sides: 20, value: roll.total || 1, role: "single" }];
    const badgeTone = roll.isCrit ? "is-crit" : roll.isFumble ? "is-fumble" : "";
    const diceChips = dice.map((d) => {
      const cls = d.role === "pavor" ? "is-pavor" : d.cancelled ? "is-cancelled" : "";
      const tag = d.role === "pavor" ? `Pavor d${d.sides}` : `d${d.sides}`;
      return `<span class="board-stage-dice-chip ${cls}">${esc(tag)}: ${esc(String(d.value))}</span>`;
    }).join("");
    return `
      <div id="boardStageDiceLayer" class="board-stage-dice-layer is-visible" data-roll-id="${esc(roll.rollId || "")}">
        <canvas id="boardDice3dCanvas" class="board-dice3d-canvas" aria-hidden="true"></canvas>
        <div class="board-stage-dice-summary ${badgeTone}" onpointerdown="event.stopPropagation()">
          <strong class="board-stage-dice-total">${esc(String(roll.total))}</strong>
          <span class="board-stage-dice-roller"><span class="board-stage-dice-dot" style="background:${esc(colorHex)};"></span>${esc(roll.rollerName || "Mesa")}</span>
          <span class="board-stage-dice-chips">${diceChips}</span>
          <span class="board-stage-dice-meta">${esc(roll.dtStatus || roll.title || roll.label || `${dice.map((d) => `d${d.sides}`).join("+")}`)}</span>
          <button type="button" class="board-stage-dice-close" id="jogoCloseDiceBtn" aria-label="Limpar dados" title="Limpar dados">×</button>
        </div>
      </div>
    `;
  }

  function mountDiceCanvasAnimation(immediate = false) {
    const roll = game.activeDiceRoll;
    const canvas = document.getElementById("boardDice3dCanvas");
    if (roll && canvas && window.BoardDice3D?.animateRoll) {
      window.BoardDice3D.animateRoll(canvas, roll, { immediate });
    }
    document.getElementById("jogoCloseDiceBtn")?.addEventListener("click", () => {
      window.clearTimeout(diceTimer);
      if (canvas && window.BoardDice3D?.stopAnimation) window.BoardDice3D.stopAnimation(canvas);
      game.activeDiceRoll = null;
      const host = document.getElementById("jogoDiceHost");
      if (host) host.innerHTML = renderDiceLayerHtml();
      sendSync("dice-clear", {});
    });
  }

  function showDiceRoll(payload, broadcast = false) {
    if (!payload) return;
    const rollId = payload.rollId || `r_${Date.now()}_${Math.floor(Math.random() * 9999)}`;
    if (game.seenRollIds.has(rollId)) return;
    game.seenRollIds.add(rollId);
    window.clearTimeout(diceTimer);

    const dice = Array.isArray(payload.dice) && payload.dice.length
      ? payload.dice.map((d) => ({
          sides: Number(d.sides) || 20,
          value: Number(d.value) || 1,
          role: d.role || "single",
          cancelled: Boolean(d.cancelled)
        }))
      : [{ sides: 20, value: Number(payload.total) || 1, role: "single", cancelled: false }];
    game.activeDiceRoll = {
      ...payload,
      rollId,
      dice,
      seed: Number.isFinite(Number(payload.seed)) ? Number(payload.seed) : Math.floor(Math.random() * 999999)
    };
    const host = document.getElementById("jogoDiceHost");
    if (host) {
      host.innerHTML = renderDiceLayerHtml();
      mountDiceCanvasAnimation(false);
    }

    diceTimer = window.setTimeout(() => {
      if (game.activeDiceRoll?.rollId !== rollId) return;
      const c = document.getElementById("boardDice3dCanvas");
      if (c && window.BoardDice3D?.stopAnimation) window.BoardDice3D.stopAnimation(c);
      game.activeDiceRoll = null;
      if (host) host.innerHTML = renderDiceLayerHtml();
    }, 8500);

    if (broadcast) sendSync("dice-roll", { roll: game.activeDiceRoll });
  }

  async function publishRollPayload(payload) {
    showDiceRoll(payload, true);
    if (game.campaign) {
      try {
        const res = await api(`/api/campaigns/${game.campaign.id}/rolls`, "POST", {
          ...payload,
          scene_id: game.scene?.id,
        });
        if (typeof res?.id === "number") {
          game.rollCursor = Math.max(Number(game.rollCursor || 0), res.id);
        }
      } catch {}
    }
  }

  async function rollQuickDie(sides, mod = 0, customLabel = "") {
    const safeSides = Math.max(2, Math.min(100, Number(sides) || 20));
    const safeMod = Math.round(Number(mod) || 0);
    const value = 1 + Math.floor(Math.random() * safeSides);
    const total = value + safeMod;
    const modStr = safeMod > 0 ? `+${safeMod}` : safeMod < 0 ? String(safeMod) : "";
    const rollerName = game.user?.displayName || game.user?.username || "Jogador";
    const payload = {
      rollId: `local_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
      rollerName,
      color: game.diceColor,
      title: customLabel || `1d${safeSides}${modStr}`,
      label: customLabel || `1d${safeSides}${modStr}`,
      dice: [{ sides: safeSides, value, role: "single", cancelled: false }],
      total,
      isCrit: safeSides === 20 && value === 20,
      isFumble: safeSides === 20 && value === 1,
      sceneId: game.scene?.id,
    };
    await publishRollPayload(payload);
  }

  async function rollDualTest(attrDie, skillDie, bonusDie = 0, pavorDie = 0, targetDt = 0, customTitle = "") {
    const rollOne = (s) => 1 + Math.floor(Math.random() * Math.max(2, Number(s) || 6));
    const aSides = Math.max(2, Number(attrDie) || 6);
    const sSides = Math.max(2, Number(skillDie) || 6);
    const bSides = Math.max(0, Number(bonusDie) || 0);
    const pSides = Math.max(0, Number(pavorDie) || 0);
    const dt = Math.max(0, Number(targetDt) || 0);

    const diceEntries = [
      { sides: aSides, value: rollOne(aSides), role: "attr" },
      { sides: sSides, value: rollOne(sSides), role: "skill" },
    ];
    if (bSides > 0) diceEntries.push({ sides: bSides, value: rollOne(bSides), role: "bonus" });

    const pavorVal = pSides > 0 ? rollOne(pSides) : null;
    const rawValues = diceEntries.map((d) => d.value);
    const activeDice = diceEntries.map((d) => ({
      ...d,
      cancelled: pavorVal !== null && d.value < pavorVal,
    }));
    const validVals = activeDice.filter((d) => !d.cancelled).map((d) => d.value);
    const total = validVals.reduce((acc, v) => acc + v, 0);

    const counts = {};
    rawValues.forEach((v) => { if (v >= 6) counts[v] = (counts[v] || 0) + 1; });
    const isCrit = Object.values(counts).some((c) => c >= 2);
    const isFumble = rawValues.every((v) => v === 1) || (pavorVal !== null && validVals.length === 0);

    if (pavorVal !== null) {
      activeDice.push({ sides: pSides, value: pavorVal, role: "pavor", cancelled: false });
    }

    let dtStatus = "";
    if (dt > 0) {
      if (isCrit) dtStatus = `PASSOU (CRÍTICO vs DT ${dt})`;
      else if (isFumble) dtStatus = `FALHOU (CRÍTICA vs DT ${dt})`;
      else dtStatus = total >= dt ? `PASSOU (DT ${dt})` : `FALHOU (DT ${dt})`;
    }

    const rollerName = game.user?.displayName || game.user?.username || "Jogador";
    const title = customTitle || `Rolagem Dupla · d${aSides} + d${sSides}${bSides ? ` + d${bSides}` : ""}`;
    await publishRollPayload({
      rollId: `dual_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
      rollerName,
      color: game.diceColor,
      title,
      label: title,
      dtStatus,
      isCrit,
      isFumble,
      dice: activeDice,
      total,
      sceneId: game.scene?.id,
    });
  }

  function renderRulerOverlay() {
    const svg = document.getElementById("jogoRulerSvg");
    const label = document.getElementById("jogoRulerLabel");
    if (!svg || !label) return;
    const active = (game.rulerStart && game.rulerCurrent)
      ? { start: game.rulerStart, current: game.rulerCurrent }
      : game.syncedRuler;
    if (!active) {
      svg.innerHTML = "";
      label.hidden = true;
      return;
    }
    const s = active.start;
    const c = active.current;
    svg.innerHTML = `<line x1="${s.xPct}" y1="${s.yPct}" x2="${c.xPct}" y2="${c.yPct}" stroke="#38bdf8" stroke-width="0.6" stroke-dasharray="1.4 0.9" /><circle cx="${s.xPct}" cy="${s.yPct}" r="0.9" fill="#38bdf8" /><circle cx="${c.xPct}" cy="${c.yPct}" r="0.9" fill="#38bdf8" />`;
    const stage = document.getElementById("boardMapStage");
    if (!stage) return;
    const dxPx = ((c.xPct - s.xPct) / 100) * stage.offsetWidth;
    const dyPx = ((c.yPct - s.yPct) / 100) * stage.offsetHeight;
    const pxDist = Math.hypot(dxPx, dyPx);
    const gridPx = getEffectiveGridStepPx(stage.offsetWidth, stage.offsetHeight);
    const meters = (pxDist / gridPx) * getGridMeters();
    label.hidden = false;
    label.style.left = `${(s.xPct + c.xPct) / 2}%`;
    label.style.top = `${(s.yPct + c.yPct) / 2}%`;
    label.textContent = `${meters.toFixed(1).replace(".", ",")} m`;
  }

  function fitStage(forceCenter = false) {
    const canvas = document.getElementById("boardMapCanvas");
    const ground = document.getElementById("boardMapGround");
    const stage = document.getElementById("boardMapStage");
    const overlay = document.getElementById("boardMapOverlay");
    const img = document.getElementById("boardMapImage");
    const scroll = document.getElementById("jogoScroll");
    if (!canvas || !stage || !scroll) return;
    const aw = Math.max(280, scroll.clientWidth);
    const ah = Math.max(240, scroll.clientHeight);
    let bw = aw;
    let bh = ah;
    if (img && img.naturalWidth && img.naturalHeight) {
      const s = Math.min(aw / img.naturalWidth, ah / img.naturalHeight);
      bw = img.naturalWidth * s;
      bh = img.naturalHeight * s;
    } else {
      bh = Math.max(240, Math.min(ah, (aw * 9) / 16));
    }
    const z = Math.max(0.5, Math.min(3, game.zoom));
    const sw = Math.round(bw * z);
    const sh = Math.round(bh * z);
    const cw = Math.max(Math.round(aw * 1.4), sw);
    const ch = Math.max(Math.round(ah * 1.4), sh);
    const left = Math.round((cw - sw) / 2);
    const top = Math.round((ch - sh) / 2);
    canvas.style.width = `${cw}px`;
    canvas.style.height = `${ch}px`;
    if (ground) {
      ground.style.width = `${sw}px`;
      ground.style.height = `${sh}px`;
      ground.style.left = `${left}px`;
      ground.style.top = `${top}px`;
    }
    stage.style.width = `${sw}px`;
    stage.style.height = `${sh}px`;
    stage.style.left = `${left}px`;
    stage.style.top = `${top}px`;
    if (overlay) {
      overlay.style.width = `${sw}px`;
      overlay.style.height = `${sh}px`;
      overlay.style.left = `${left}px`;
      overlay.style.top = `${top}px`;
    }
    const gridPx = Math.max(8, Number(game.scene?.grid_size) || 48) * (img?.naturalWidth ? bw / img.naturalWidth : 1) * z;
    game.gridStepPx = gridPx;
    stage.style.setProperty("--board-grid-size", `${gridPx}px`);
    stage.style.setProperty("--board-token-size", `${46 * z}px`);
    stage.style.setProperty("--board-marker-size", `${32 * z}px`);
    if (ground) ground.style.setProperty("--board-grid-size", `${gridPx}px`);
    const gridEl = document.getElementById("boardStageGrid");
    if (gridEl && Number(game.scene?.grid_enabled) === 1) {
      if (typeof computeAdaptiveBoardGridMetrics === "function") {
        const m = computeAdaptiveBoardGridMetrics(sw, sh, gridPx, Boolean(game.diorama), game.dioramaTilt);
        const verticals = m.verticalLines.map((line) =>
          `<line x1="${line.x}" y1="0" x2="${line.x}" y2="${m.height}" stroke-width="${line.major ? m.majorStrokeWidth : m.strokeWidth}"${line.major ? ' class="is-major"' : ""} />`
        ).join("");
        const horizontals = m.horizontalLines.map((line) =>
          `<line x1="0" y1="${line.y}" x2="${m.width}" y2="${line.y}" stroke-width="${line.major ? m.majorStrokeWidth : m.strokeWidth}"${line.major ? ' class="is-major"' : ""} />`
        ).join("");
        gridEl.innerHTML = `<svg id="boardStageGridSvg" class="board-stage-grid-svg" viewBox="0 0 ${m.width} ${m.height}" preserveAspectRatio="none" aria-hidden="true">${verticals}${horizontals}</svg>`;
      } else {
        const cols = Math.ceil(sw / gridPx);
        const rows = Math.ceil(sh / gridPx);
        const paths = [];
        for (let i = 0; i <= cols; i++) paths.push(`M${(i * gridPx).toFixed(1)},0V${sh}`);
        for (let j = 0; j <= rows; j++) paths.push(`M0,${(j * gridPx).toFixed(1)}H${sw}`);
        gridEl.innerHTML = `<svg class="board-stage-grid-svg" viewBox="0 0 ${sw} ${sh}" preserveAspectRatio="none"><path d="${paths.join("")}" stroke="rgba(255,255,255,0.22)" stroke-width="1" fill="none"/></svg>`;
      }
      gridEl.hidden = false;
    } else if (gridEl) {
      gridEl.hidden = true;
    }
    const zl = document.getElementById("jogoZoomLabel");
    if (zl) zl.textContent = `${Math.round(z * 100)}%`;
    if (forceCenter || game.needsCenter) {
      scroll.scrollLeft = Math.max(0, Math.round((cw - aw) / 2));
      scroll.scrollTop = Math.max(0, Math.round((ch - ah) / 2));
      game.needsCenter = false;
    }
    renderFogCanvas();
    renderRulerOverlay();
  }

  function clearPresentation() {
    game.activeVideo = null;
    game.activeVideoId = null;
    game.activePresentationKey = "";
    game.activePresentationMediaId = null;
    game.videoNeedsGesture = false;
    game.videoPlaybackBlocked = false;
    document.getElementById("boardPresentation")?.remove();
    publishVideoState();
  }

  function publishVideoState() {
    if (!syncChannel || !game.campaign) return;
    syncChannel.postMessage({
      type: "presentation-video-state",
      campaignId: game.campaign.id,
      video: game.activeVideo ? {
        mediaId: game.activeVideoId,
        paused: game.activeVideo.paused,
        loop: game.activeVideo.loop,
        volume: game.activeVideo.volume,
        muted: game.activeVideo.muted,
        needsUserGesture: game.videoNeedsGesture,
        playbackBlocked: game.videoPlaybackBlocked,
      } : null,
    });
  }

  function showVideoUnlock(video, blocked = false) {
    const overlay = document.getElementById("boardPresentation");
    if (!overlay) return;
    game.videoNeedsGesture = true;
    game.videoPlaybackBlocked = blocked;
    publishVideoState();
    let btn = overlay.querySelector(".board-video-unlock");
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = "board-video-unlock";
      btn.onclick = async () => {
        video.muted = false;
        try {
          await video.play();
          game.videoNeedsGesture = false;
          game.videoPlaybackBlocked = false;
          btn.remove();
          publishVideoState();
        } catch {
          video.muted = true;
          publishVideoState();
        }
      };
      overlay.appendChild(btn);
    }
    btn.textContent = blocked ? "Reproduzir vídeo" : "Ativar som";
  }

  function applyRemoteSounds(soundsList) {
    if (!Array.isArray(soundsList)) return;
    const incomingIds = new Set();
    for (const item of soundsList) {
      const id = Number(item?.id);
      if (!Number.isSafeInteger(id) || id <= 0) continue;
      incomingIds.add(id);
      const wantPlaying = Boolean(item.playing);
      const wantLoop = item.loop !== undefined ? Boolean(item.loop) : true;
      const rawVol = Number(item.volume);
      const wantVol = Number.isFinite(rawVol) ? Math.max(0, Math.min(1, rawVol)) : 0.85;
      let entry = game.soundPlayers.get(id);
      if (!entry) {
        if (!wantPlaying) continue;
        const audio = new Audio(authMediaUrl(`/api/campaign_sounds/${id}/audio`));
        audio.preload = "auto";
        entry = { id, audio, playing: false, loop: wantLoop, volume: wantVol, pendingPlay: false };
        audio.addEventListener("ended", () => {
          if (!audio.loop) entry.playing = false;
        });
        game.soundPlayers.set(id, entry);
      }
      entry.loop = wantLoop;
      entry.volume = wantVol;
      entry.audio.loop = wantLoop;
      entry.audio.volume = wantVol;
      if (wantPlaying) {
        entry.playing = true;
        if (entry.audio.paused) {
          const promise = entry.audio.play();
          if (promise && typeof promise.catch === "function") {
            promise.catch(() => {
              entry.pendingPlay = true;
            });
          }
        } else {
          entry.pendingPlay = false;
        }
      } else {
        entry.playing = false;
        entry.pendingPlay = false;
        if (!entry.audio.paused) entry.audio.pause();
      }
    }
    for (const [id, entry] of game.soundPlayers.entries()) {
      if (incomingIds.has(id)) continue;
      try {
        entry.audio.pause();
        entry.audio.src = "";
      } catch {}
      game.soundPlayers.delete(id);
    }
  }

  function retryPendingSoundPlayers() {
    for (const entry of game.soundPlayers.values()) {
      if (entry.playing && entry.pendingPlay && entry.audio.paused) {
        entry.pendingPlay = false;
        const promise = entry.audio.play();
        if (promise && typeof promise.catch === "function") {
          promise.catch(() => {
            entry.pendingPlay = true;
          });
        }
      }
    }
  }

  document.addEventListener("pointerdown", retryPendingSoundPlayers, { passive: true });
  document.addEventListener("keydown", retryPendingSoundPlayers, { passive: true });

  function applyBoardDioramaVisuals(dioramaMode, yaw, tilt) {
    const nextMode = Boolean(dioramaMode);
    const nextYaw = yaw !== undefined ? (((Math.round(Number(yaw) || 0) % 360) + 360) % 360) : game.dioramaYaw;
    const nextTilt = tilt !== undefined ? Math.max(24, Math.min(72, Math.round(Number(tilt) || 54))) : game.dioramaTilt;
    const modeChanged = game.diorama !== nextMode;
    const changed = modeChanged || game.dioramaYaw !== nextYaw || game.dioramaTilt !== nextTilt;
    game.diorama = nextMode;
    game.dioramaYaw = nextYaw;
    game.dioramaTilt = nextTilt;
    if (!changed) return;
    if (modeChanged || !document.getElementById("boardMapStage")) {
      game.needsCenter = true;
      renderBoard();
      return;
    }
    const ground = document.getElementById("boardMapGround");
    const stage = document.getElementById("boardMapStage");
    const overlay = document.getElementById("boardMapOverlay");
    if (ground) {
      ground.style.setProperty("--board-diorama-tilt", `${nextTilt}deg`);
      ground.style.setProperty("--board-diorama-yaw", `${nextYaw}deg`);
    }
    if (overlay) {
      overlay.style.setProperty("--board-diorama-tilt", `${nextTilt}deg`);
      overlay.style.setProperty("--board-diorama-yaw", `${nextYaw}deg`);
    }
    if (stage) {
      stage.style.setProperty("--board-diorama-tilt", `${nextTilt}deg`);
      stage.style.setProperty("--board-diorama-yaw", `${nextYaw}deg`);
      stage.style.setProperty("--board-standee-pitch", `${-nextTilt}deg`);
      stage.style.setProperty("--board-standee-yaw", `${-nextYaw}deg`);
      if (typeof computeBoardElementZIndex === "function") {
        stage.querySelectorAll("[data-token-id]").forEach((el) => {
          const tid = Number(el.getAttribute("data-token-id"));
          const t = game.board_tokens.find((tok) => tok.id === tid);
          if (t) el.style.zIndex = String(computeBoardElementZIndex("character", nextMode, t.x, t.y, nextYaw, false, false));
        });
        stage.querySelectorAll("[data-marker-id]").forEach((el) => {
          const mid = Number(el.getAttribute("data-marker-id"));
          const m = game.board_markers.find((mk) => mk.id === mid);
          if (m) el.style.zIndex = String(computeBoardElementZIndex("character", nextMode, m.x, m.y, nextYaw, false, true));
        });
        stage.querySelectorAll("[data-prop-id]").forEach((el) => {
          const pid = Number(el.getAttribute("data-prop-id"));
          const p = game.board_props.find((pr) => pr.id === pid);
          if (p) el.style.zIndex = String(computeBoardElementZIndex(p.layer || "prop", nextMode, p.x, p.y, nextYaw, false, false));
        });
        stage.querySelectorAll(".board-fog-mist-billow[data-board-x][data-board-y]").forEach((el) => {
          const bx = Number(el.getAttribute("data-board-x"));
          const by = Number(el.getAttribute("data-board-y"));
          if (Number.isFinite(bx) && Number.isFinite(by)) {
            el.style.zIndex = String(computeBoardElementZIndex("overlay", nextMode, bx, by, nextYaw, false, false));
          }
        });
      }
    }
    fitStage();
  }

  async function presentRemoteMedia(mediaId, fitMode = "contain", onAck = null) {
    const id = Number(mediaId);
    if (!Number.isSafeInteger(id) || id <= 0) return;
    const normFit = fitMode === "cover" ? "cover" : "contain";
    const key = `${id}:${normFit}`;
    const existingOverlay = document.getElementById("boardPresentation");
    if (existingOverlay && game.activePresentationMediaId === id) {
      existingOverlay.className = `board-presentation${normFit === "cover" ? " is-cover" : ""}`;
      game.activePresentationKey = key;
      if (typeof onAck === "function") onAck();
      return;
    }
    if (existingOverlay && game.activePresentationKey === key) {
      if (typeof onAck === "function") onAck();
      return;
    }
    if (game.pendingPresentationKey === key) {
      return;
    }

    const mountOverlayElement = (media) => {
      clearPresentation();
      const overlay = document.createElement("div");
      overlay.id = "boardPresentation";
      overlay.className = `board-presentation${normFit === "cover" ? " is-cover" : ""}`;
      const el = document.createElement(media.kind === "video" ? "video" : "img");
      el.src = authMediaUrl(media.video_url || media.file_url || media.data_url || `/api/scene_media/${id}/file`);
      game.activePresentationKey = key;
      game.activePresentationMediaId = id;
      if (media.kind === "video") {
        game.activeVideo = el;
        game.activeVideoId = id;
        el.playsInline = true;
        el.addEventListener("ended", () => { if (!el.loop) clearPresentation(); });
        el.addEventListener("play", publishVideoState);
        el.addEventListener("pause", publishVideoState);
        el.addEventListener("volumechange", publishVideoState);
      } else {
        el.alt = media.title || "Imagem de impacto";
      }
      overlay.appendChild(el);
      document.body.appendChild(overlay);
      if (typeof onAck === "function") onAck();
      return el;
    };

    const known = Array.isArray(game.scene_media)
      ? game.scene_media.find((item) => Number(item.id) === id)
      : null;
    if (known && known.kind === "image") {
      mountOverlayElement({
        id,
        kind: "image",
        title: known.title || "Imagem de impacto",
        file_url: `/api/scene_media/${id}/file`
      });
      return;
    }

    const seq = ++presentationSeq;
    game.pendingPresentationKey = key;
    try {
      const media = await api(`/api/scene_media/${id}`);
      if (seq !== presentationSeq) return;
      if (Array.isArray(game.scene_media) && !game.scene_media.some((item) => Number(item.id) === id)) {
        game.scene_media.push({ id: media.id || id, scene_id: media.scene_id, title: media.title, kind: media.kind, folder: media.folder || "" });
      }
      const el = mountOverlayElement(media);
      if (media.kind === "video") {
        publishVideoState();
        try { await el.play(); }
        catch (err) {
          if (err.name === "AbortError" || el !== game.activeVideo) return;
          if (err.name === "NotAllowedError") {
            el.muted = true;
            try { await el.play(); showVideoUnlock(el, false); }
            catch { showVideoUnlock(el, true); }
          }
        }
      }
    } catch (err) {
      if (typeof onAck === "function") onAck(err.message || "Não foi possível exibir a mídia.");
      else showToast(err.message || "Não foi possível exibir a mídia.", "error");
    } finally {
      if (game.pendingPresentationKey === key) {
        game.pendingPresentationKey = "";
      }
    }
  }

  function applyLiveState(live) {
    if (!live || typeof live !== "object") return;
    if (live.sceneId && game.scene && Number(live.sceneId) !== Number(game.scene.id)) {
      sceneId = Number(live.sceneId);
      window.history.replaceState(null, "", `/jogo/${sceneId}`);
      clearPresentation();
      loadSceneData().catch(() => {});
      return;
    }
    applyBoardDioramaVisuals(live.dioramaMode, live.dioramaYaw, live.dioramaTilt);
    const nextRuler = live.ruler && live.ruler.active && live.ruler.start && live.ruler.current
      && (!live.ruler.sceneId || !game.scene || Number(live.ruler.sceneId) === game.scene.id)
      ? { start: live.ruler.start, current: live.ruler.current }
      : null;
    if (JSON.stringify(game.syncedRuler) !== JSON.stringify(nextRuler)) {
      game.syncedRuler = nextRuler;
      renderRulerOverlay();
    }
    if (live.presentation && live.presentation.mediaId) {
      presentRemoteMedia(live.presentation.mediaId, live.presentation.fitMode || "contain");
    } else if (game.activePresentationKey || document.getElementById("boardPresentation")) {
      clearPresentation();
    }
    if (Array.isArray(live.sounds)) {
      applyRemoteSounds(live.sounds);
    }
  }

  async function handlePresentationMessage(msg) {
    if (!game.campaign || msg.campaignId !== game.campaign.id) return;
    const ack = (error = "", errorCode = "") => syncChannel?.postMessage({
      type: "presentation-ack", requestId: msg.requestId, error, errorCode,
    });
    if (msg.action === "diorama-sync") {
      applyBoardDioramaVisuals(msg.dioramaMode, msg.yaw, msg.tilt);
      return;
    }
    if (msg.action === "sound-sync") {
      applyRemoteSounds(msg.sounds || []);
      return;
    }
    if (msg.action === "grid-sync") {
      if (game.scene && (!msg.sceneId || Number(msg.sceneId) === game.scene.id)) {
        if (msg.gridEnabled !== undefined) game.scene.grid_enabled = Number(msg.gridEnabled) ? 1 : 0;
        if (msg.gridSize !== undefined) game.scene.grid_size = Number(msg.gridSize) || 48;
        if (msg.gridMeters !== undefined) game.scene.grid_meters = Number(msg.gridMeters) || 1;
        if (msg.snapToGrid !== undefined) game.scene.snap_to_grid = Number(msg.snapToGrid) ? 1 : 0;
        fitStage();
      }
      return;
    }
    if (msg.action === "ruler-sync") {
      if (msg.sceneId && game.scene && Number(msg.sceneId) !== game.scene.id) return;
      game.syncedRuler = (msg.active && msg.start && msg.current)
        ? { start: msg.start, current: msg.current }
        : null;
      renderRulerOverlay();
      return;
    }
    if (msg.action === "dice-roll" && msg.roll) {
      showDiceRoll(msg.roll, false);
      return;
    }
    if (msg.action === "dice-clear") {
      game.activeDiceRoll = null;
      const host = document.getElementById("jogoDiceHost");
      if (host) host.innerHTML = renderDiceLayerHtml();
      return;
    }
    if (msg.action === "ping" && msg.ping) {
      if (!msg.ping.sceneId || !game.scene || Number(msg.ping.sceneId) === game.scene.id) {
        showPing(msg.ping, { broadcast: false, persist: false });
      }
      return;
    }
    if (msg.action === "draw-sync" && game.scene && Number(msg.sceneId) === game.scene.id) {
      game.scene.drawings_json = msg.drawings_json;
      renderDrawingsDom();
      return;
    }
    if (msg.action === "fog-sync" && game.scene && Number(msg.sceneId) === game.scene.id) {
      game.scene.fog_json = msg.fog_json;
      renderFogCanvas();
      return;
    }
    if (msg.action === "light-sync" && game.scene && Number(msg.sceneId) === game.scene.id) {
      const isProp = msg.itemKind === "prop" || (msg.propId && !msg.tokenId);
      const target = isProp
        ? game.board_props.find((p) => p.id === Number(msg.propId || msg.tokenId))
        : game.board_tokens.find((t) => t.id === Number(msg.tokenId));
      if (target) target.light_json = msg.light_json;
      renderFogCanvas();
      return;
    }
    if (msg.action === "scene") {
      sceneId = Number(msg.sceneId);
      window.history.replaceState(null, "", `/jogo/${sceneId}`);
      clearPresentation();
      await loadSceneData();
      ack();
      return;
    }
    if (msg.action === "stop") {
      clearPresentation();
      ack();
      return;
    }
    if (msg.action === "video-control") {
      if (!game.activeVideo || game.activeVideoId !== msg.mediaId) {
        ack("Este vídeo não está ativo na transmissão.");
        return;
      }
      try {
        if (msg.command === "play") await game.activeVideo.play();
        else if (msg.command === "pause") game.activeVideo.pause();
        else if (msg.command === "loop") game.activeVideo.loop = Boolean(msg.value);
        else if (msg.command === "volume") game.activeVideo.volume = Math.max(0, Math.min(1, Number(msg.value)));
        publishVideoState();
        ack();
      } catch (err) {
        ack(err.message || "Falha ao controlar vídeo.");
      }
      return;
    }
    if (msg.action === "media") {
      await presentRemoteMedia(msg.mediaId, msg.fitMode || "contain", ack);
    }
  }

  function canDragProp(prop) {
    return Boolean(game.isOwner && prop && Number(prop.locked) !== 1);
  }

  function getControllableJogoActors() {
    const actors = [];
    for (const t of game.board_tokens) {
      if (!canDragToken(t)) continue;
      const ent = getTokenEntity(t);
      actors.push({
        kind: "token",
        id: t.id,
        key: `token:${t.id}`,
        item: t,
        label: ent?.name || "Personagem",
        apiPath: `/api/board_tokens/${t.id}`
      });
    }
    if (game.isOwner) {
      const charProps = game.board_props
        .filter((p) => canDragProp(p) && (p.layer === "character" || getTokenLight(p).enabled))
        .sort((a, b) => (a.layer === "character" ? 0 : 1) - (b.layer === "character" ? 0 : 1));
      for (const p of charProps) {
        actors.push({
          kind: "prop",
          id: p.id,
          key: `prop:${p.id}`,
          item: p,
          label: String(p.label || p.name || "").trim() || "Personagem",
          apiPath: `/api/board_props/${p.id}`
        });
      }
    }
    return actors;
  }

  function resolveActiveJogoActor() {
    const controllable = getControllableJogoActors();
    if (!controllable.length) return null;
    if (game.selectedActorKey) {
      const selected = controllable.find((a) => a.key === game.selectedActorKey);
      if (selected) return selected;
    }
    if (game.activeLanternActorKey) {
      const active = controllable.find((a) => a.key === game.activeLanternActorKey);
      if (active) return active;
    }
    if (game.selectedTokenId) {
      const selected = controllable.find((a) => a.kind === "token" && a.id === game.selectedTokenId);
      if (selected) return selected;
    }
    if (game.activeLanternTokenId) {
      const active = controllable.find((a) => a.kind === "token" && a.id === game.activeLanternTokenId);
      if (active) return active;
    }
    return controllable[0];
  }

  function persistJogoActorLight(actor, lightJson, immediate = false) {
    if (!actor || !actor.item) return;
    actor.item.light_json = lightJson;
    renderFogCanvas();
    sendSync("light-sync", {
      sceneId: game.scene?.id,
      itemKind: actor.kind,
      tokenId: actor.kind === "token" ? actor.id : null,
      propId: actor.kind === "prop" ? actor.id : null,
      light_json: lightJson,
    });
    const save = async () => {
      try {
        await api(actor.apiPath, "PUT", { light_json: lightJson });
        syncChannel?.postMessage({ type: "data-updated", campaignId: game.campaign?.id });
      } catch (err) {
        showToast(err.message || "Não foi possível salvar a iluminação do personagem.", "error");
      }
    };
    window.clearTimeout(jogoLightSaveTimer);
    if (immediate) {
      save();
    } else {
      jogoLightSaveTimer = window.setTimeout(save, 180);
    }
  }

  function renderJogoLanternControlsHtml() {
    const controllable = getControllableJogoActors();
    if (!controllable.length) return "";
    const activeActor = controllable.find((a) => a.key === game.activeLanternActorKey)
      || controllable.find((a) => a.key === game.selectedActorKey)
      || controllable[0];
    game.activeLanternActorKey = activeActor.key;
    if (activeActor.kind === "token") game.activeLanternTokenId = activeActor.id;
    const cfg = getTokenLight(activeActor.item);
    const activeMode = !cfg.enabled ? "off" : (cfg.mode === "cone" ? "cone" : "radius");
    return `
      <div class="jogo-lantern-panel">
        <div class="jogo-lantern-head">
          <span>Iluminação do personagem</span>
          <small>WASD / Setas · Q/E giram cone</small>
        </div>
        ${controllable.length > 1 ? `
          <select id="jogoLanternTokenSelect" class="board-fog-lantern-select" aria-label="Personagem da lanterna">
            ${controllable.map((a) => `<option value="${esc(a.key)}" ${a.key === activeActor.key ? "selected" : ""}>${esc(a.label)}</option>`).join("")}
          </select>
        ` : `<div style="font-size:12px;color:#cbd5e1;font-weight:600;">${esc(activeActor.label)}</div>`}
        <div class="jogo-lantern-modes" role="group" aria-label="Modo de luz do personagem">
          <button type="button" class="${activeMode === "off" ? "active" : ""}" data-jogo-light-mode="off">Desligada</button>
          <button type="button" class="${activeMode === "radius" ? "active" : ""}" data-jogo-light-mode="radius">Lampião</button>
          <button type="button" class="${activeMode === "cone" ? "active" : ""}" data-jogo-light-mode="cone">Lanterna</button>
        </div>
        ${cfg.enabled ? `
          <div class="jogo-lantern-controls-row">
            <label>Alcance (m)
              <input id="jogoLanternRangeInput" type="number" min="1" max="60" step="0.5" value="${cfg.rangeMeters}" />
            </label>
            ${cfg.mode === "cone" ? `
              <label>Abertura (°)
                <input id="jogoLanternAngleInput" type="number" min="20" max="170" step="5" value="${cfg.angleDeg}" />
              </label>
            ` : ""}
          </div>
          ${cfg.mode === "cone" ? `
            <div class="board-fog-lantern-dir-row">
              <button type="button" id="jogoLanternRotLeft" title="Girar -30°">↺</button>
              <input id="jogoLanternDirInput" type="range" min="0" max="355" step="5" value="${cfg.directionDeg}" aria-label="Direção da lanterna" />
              <button type="button" id="jogoLanternRotRight" title="Girar +30°">↻</button>
              <span id="jogoLanternDirLabel">${cfg.directionDeg}°</span>
            </div>
          ` : ""}
        ` : ""}
      </div>
    `;
  }

  function renderBoard() {
    if (!game.scene) return;
    const myAgents = game.agents.filter((a) => a.is_mine);
    const placedIds = new Set(game.board_tokens.filter((t) => t.entity_type === "agent").map((t) => t.entity_id));
    const tilt = Math.max(24, Math.min(72, Number(game.dioramaTilt) || 54));
    const yaw = Number(game.dioramaYaw) || 0;
    const pitch = -tilt;
    const presets = typeof BOARD_DICE_COLOR_PRESETS !== "undefined" ? BOARD_DICE_COLOR_PRESETS : [
      { hex: "#38bdf8", name: "Ciano" },
      { hex: "#ef4444", name: "Vermelho" },
      { hex: "#f59e0b", name: "Âmbar" },
      { hex: "#10b981", name: "Esmeralda" },
      { hex: "#a855f7", name: "Violeta" },
    ];

    const prevSheetScroll = document.getElementById("jogoSheetScroll")?.scrollTop || 0;
    root.className = `jogo-shell ${game.hudHidden ? "jogo-hud-hidden" : ""}`;
    root.innerHTML = `
      <div class="jogo-scene-pill">
        <span>${esc(game.campaign?.name || "Mesa")}</span>
        <span style="opacity:0.45;">·</span>
        <strong>${esc(game.scene.title)}</strong>
      </div>

      <div id="jogoScroll" class="board-map-scroll ${game.rulerActive ? "ruler-active" : ""}" style="flex:1;width:100%;height:100%;border:0;">
        <div id="boardMapCanvas" class="board-map-canvas ${game.diorama ? "is-diorama" : ""}">
          <div id="boardMapGround" class="board-map-ground ${game.diorama ? "is-diorama" : ""}" style="--board-diorama-tilt:${tilt}deg;--board-diorama-yaw:${yaw}deg;">
            ${game.scene.has_map ? `<img id="boardMapImage" class="board-map-image" src="${esc(authMediaUrl(game.scene.map_image_url))}" alt="Mapa" />` : `<div class="board-map-placeholder"><strong>Sem mapa configurado nesta cena.</strong></div>`}
            <div id="boardStageGrid" class="board-stage-grid" hidden aria-hidden="true"></div>
          </div>
          <div id="boardMapStage" class="board-map-stage ${game.diorama ? "is-diorama" : ""}" style="--board-diorama-tilt:${tilt}deg;--board-diorama-yaw:${yaw}deg;--board-standee-pitch:${pitch}deg;--board-standee-yaw:${-yaw}deg;">
            ${game.board_tokens.map((t) => {
              const entity = getTokenEntity(t);
              if (!entity) return "";
              const img = getTokenImage(t);
              const mine = canDragToken(t);
              const initials = String(entity.name || "?").split(/\s+/).slice(0, 2).map((p) => p[0] || "").join("").toUpperCase();
              const zIndex = typeof computeBoardElementZIndex === "function"
                ? computeBoardElementZIndex("character", game.diorama, t.x, t.y, yaw, false, false)
                : (t.entity_type === "agent" ? 420 : 410);
              return `
                <button type="button" class="board-token ${mine ? "is-mine" : ""} ${t.entity_type === "npc" ? "is-npc" : "is-agent"}" data-board-kind="token" data-entity-type="${esc(t.entity_type)}" data-token-id="${t.id}" style="left:${t.x}%;top:${t.y}%;z-index:${zIndex};">
                  <div class="board-standee-visual">${img ? `<img src="${esc(img)}" alt="" draggable="false" style="object-position:${esc(t.image_position || "center")};" />` : `<span>${esc(initials)}</span>`}</div>
                  <small>${esc(entity.name)}</small>
                </button>`;
            }).join("")}
            ${game.board_props.map((p) => {
              const zIndex = typeof computeBoardElementZIndex === "function"
                ? computeBoardElementZIndex(p.layer || "prop", game.diorama, p.x, p.y, yaw, false, false)
                : 260;
              return `
              <div class="board-prop" data-board-kind="prop" data-prop-id="${p.id}" style="left:${p.x}%;top:${p.y}%;--prop-scale:${Number(p.scale) || 1};z-index:${zIndex};">
                <div class="board-standee-visual"><img src="${esc(authMediaUrl(`/api/board_props/${p.id}/image`))}" alt="" draggable="false" /></div>
              </div>`;
            }).join("")}
            ${game.board_markers.map((m) => {
              const d = getMarkerDetails(m);
              if (!d) return "";
              const title = m.label || d.title;
              const zIndex = typeof computeBoardElementZIndex === "function"
                ? computeBoardElementZIndex("character", game.diorama, m.x, m.y, yaw, false, true)
                : 650;
              return `
                <button type="button" class="board-marker marker-${esc(m.target_type)}" data-board-kind="marker" data-marker-id="${m.id}" style="left:${m.x}%;top:${m.y}%;z-index:${zIndex};" aria-label="${esc(title)}">
                  <span>${m.target_type === "scene" ? "↗" : m.target_type === "poi" ? "⌖" : "✦"}</span>
                  <small>${esc(title)}</small>
                </button>`;
            }).join("")}
            <div id="boardFogMistLayer" class="board-fog-mist-layer is-player-view" aria-hidden="true"></div>
          </div>
          <div id="boardMapOverlay" class="board-map-overlay ${game.diorama ? "is-diorama" : ""}" style="--board-diorama-tilt:${tilt}deg;--board-diorama-yaw:${yaw}deg;">
            <div id="boardDrawingsLayer" class="board-drawings-layer" aria-hidden="true">
              <svg id="jogoDrawingsSvg" class="board-drawings-svg" viewBox="0 0 100 100" preserveAspectRatio="none">${getDrawings().map(renderDrawingSvg).join("")}</svg>
            </div>
            <canvas id="boardLightGlowCanvas" class="board-light-glow-canvas" hidden aria-hidden="true"></canvas>
            <div id="boardFogLayer" class="board-fog-layer"><canvas id="boardFogCanvas" class="board-fog-canvas" hidden></canvas></div>
            <div id="boardPingsLayer" class="board-pings-layer" aria-hidden="true">${renderPingsHtml()}</div>
            <svg id="jogoRulerSvg" class="board-ruler-svg" viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1250;"></svg>
            <div id="jogoRulerLabel" class="board-ruler-label" hidden style="position:absolute;transform:translate(-50%,-130%);z-index:1260;pointer-events:none;background:rgba(8,12,20,.92);color:#38bdf8;border:1px solid #38bdf8;border-radius:999px;padding:2px 8px;font-size:12px;font-weight:700;"></div>
          </div>
        </div>
      </div>

      <div id="jogoDiceHost">${renderDiceLayerHtml()}</div>
      <div id="boardMarkerCardHost">${renderMarkerCardHtml()}</div>
      ${renderSheetDrawerHtml()}

      <div class="jogo-controls">
        ${game.drawerOpen ? `
          <div class="jogo-drawer">
            <div class="jogo-drawer-head">
              <strong>Mesa do Jogador</strong>
              <button type="button" id="jogoCloseDrawerBtn" aria-label="Fechar">×</button>
            </div>
            ${myAgents.length === 0
              ? `<small style="color:#94a3b8;">Nenhum personagem vinculado a você nesta campanha.</small>`
              : myAgents.map((a) => `
                <div class="jogo-agent-row">
                  <span style="color:${esc(a.accent_color || "#f8fafc")};font-weight:600;">${esc(a.name)}</span>
                  ${placedIds.has(a.id)
                    ? `<small style="color:#34d399;">No mapa</small>`
                    : `<button type="button" data-place-agent="${a.id}">+ Colocar</button>`}
                </div>`).join("")}
            ${renderJogoLanternControlsHtml()}
            <div class="dice-color-row" style="margin-top:10px;">
              ${presets.map((c) => `<button type="button" class="dice-color-swatch ${game.diceColor.toLowerCase() === c.hex ? "is-active" : ""}" style="--swatch-color:${c.hex};" data-dice-color="${c.hex}" title="${esc(c.name)}"></button>`).join("")}
              <label class="dice-color-custom" title="Cor personalizada">
                <input type="color" id="jogoCustomDiceColor" value="${esc(game.diceColor)}" />
              </label>
            </div>
            <div class="board-quick-dice-row" style="margin-top:8px;">
              ${[4, 6, 8, 10, 12, 20, 100].map((s) => `<button type="button" data-roll-die="${s}">d${s}</button>`).join("")}
            </div>
            <div class="jogo-dual-section">
              <span class="jogo-dual-title">Rolagem dupla</span>
              <div class="jogo-dual-grid">
                <label>Atributo
                  <select id="jogoDualAttrDie">
                    ${[4, 6, 8, 10, 12, 20].map((v) => `<option value="${v}" ${game.dualAttrDie === v ? "selected" : ""}>d${v}</option>`).join("")}
                  </select>
                </label>
                <label>Perícia
                  <select id="jogoDualSkillDie">
                    ${[4, 6, 8, 10, 12, 20].map((v) => `<option value="${v}" ${game.dualSkillDie === v ? "selected" : ""}>d${v}</option>`).join("")}
                  </select>
                </label>
                <label>Bônus
                  <select id="jogoDualBonusDie">
                    <option value="0" ${game.dualBonusDie === 0 ? "selected" : ""}>Nenhum</option>
                    ${[4, 6, 8, 10, 12].map((v) => `<option value="${v}" ${game.dualBonusDie === v ? "selected" : ""}>+d${v}</option>`).join("")}
                  </select>
                </label>
                <label>Pavor
                  <select id="jogoDualPavorDie">
                    <option value="0" ${game.dualPavorDie === 0 ? "selected" : ""}>Nenhum</option>
                    ${[4, 6, 8, 10, 12].map((v) => `<option value="${v}" ${game.dualPavorDie === v ? "selected" : ""}>d${v}</option>`).join("")}
                  </select>
                </label>
              </div>
              <button type="button" id="jogoDualRollBtn" class="jogo-dual-roll-btn">Rolar teste duplo</button>
            </div>
          </div>` : ""}

        <div class="jogo-bar">
          <button type="button" id="jogoZoomOutBtn" title="Diminuir zoom">−</button>
          <span id="jogoZoomLabel" style="font-size:11.5px;min-width:38px;text-align:center;">${Math.round(game.zoom * 100)}%</span>
          <button type="button" id="jogoZoomInBtn" title="Aumentar zoom">+</button>
          <button type="button" id="jogoFitBtn">Ajustar</button>
          <button type="button" id="jogoRulerBtn" class="${game.rulerActive ? "active" : ""}">Régua</button>
          <button type="button" id="jogoPingBtn" class="${game.pingActive ? "active" : ""}">Ping</button>
          <button type="button" id="jogoSheetBtn" class="${game.sheetDrawerOpen ? "active" : ""}">Ficha</button>
          <button type="button" id="jogoDrawerBtn" class="${game.drawerOpen ? "active" : ""}">Personagem & Dados</button>
          <button type="button" id="jogoHideHudBtn" title="Atalho H">Ocultar</button>
        </div>
      </div>

      ${game.hudHidden ? `<button type="button" class="jogo-restore-hud" id="jogoShowHudBtn">Mostrar interface</button>` : ""}
    `;

    bindBoardEvents();
    const sheetScrollEl = document.getElementById("jogoSheetScroll");
    if (sheetScrollEl && prevSheetScroll > 0) sheetScrollEl.scrollTop = prevSheetScroll;
    if (game.activeDiceRoll) mountDiceCanvasAnimation(true);
    const img = document.getElementById("boardMapImage");
    if (img) img.onload = () => fitStage(true);
    fitStage();
  }

  function getStagePct(ev) {
    const stage = document.getElementById("boardMapStage");
    if (!stage) return null;
    if (typeof resolveBoardStagePercentCoords === "function") {
      const resolved = resolveBoardStagePercentCoords(ev, stage);
      if (resolved) return resolved;
    }
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      xPct: Math.max(0, Math.min(100, ((ev.clientX - rect.left) / rect.width) * 100)),
      yPct: Math.max(0, Math.min(100, ((ev.clientY - rect.top) / rect.height) * 100)),
    };
  }

  function bindBoardEvents() {
    document.getElementById("jogoZoomOutBtn")?.addEventListener("click", () => { game.zoom = Math.max(0.5, +(game.zoom - 0.1).toFixed(2)); fitStage(); });
    document.getElementById("jogoZoomInBtn")?.addEventListener("click", () => { game.zoom = Math.min(3, +(game.zoom + 0.1).toFixed(2)); fitStage(); });
    document.getElementById("jogoFitBtn")?.addEventListener("click", () => { game.zoom = 1; fitStage(true); });
    document.getElementById("jogoRulerBtn")?.addEventListener("click", () => {
      game.rulerActive = !game.rulerActive;
      if (game.rulerActive) game.pingActive = false;
      else { game.rulerStart = null; game.rulerCurrent = null; }
      renderBoard();
    });
    document.getElementById("jogoPingBtn")?.addEventListener("click", () => {
      game.pingActive = !game.pingActive;
      if (game.pingActive) game.rulerActive = false;
      renderBoard();
    });
    document.getElementById("jogoSheetBtn")?.addEventListener("click", () => {
      game.sheetDrawerOpen = !game.sheetDrawerOpen;
      renderBoard();
    });
    document.getElementById("jogoCloseSheetBtn")?.addEventListener("click", () => {
      game.sheetDrawerOpen = false;
      renderBoard();
    });
    document.getElementById("jogoDrawerBtn")?.addEventListener("click", () => {
      game.drawerOpen = !game.drawerOpen;
      renderBoard();
    });
    document.getElementById("jogoCloseDrawerBtn")?.addEventListener("click", () => { game.drawerOpen = false; renderBoard(); });
    document.getElementById("jogoHideHudBtn")?.addEventListener("click", () => { game.hudHidden = true; renderBoard(); });
    document.getElementById("jogoShowHudBtn")?.addEventListener("click", () => { game.hudHidden = false; renderBoard(); });

    document.querySelectorAll("[data-sheet-agent]").forEach((btn) => {
      btn.addEventListener("click", () => {
        game.activeSheetAgentId = Number(btn.dataset.sheetAgent);
        renderBoard();
      });
    });

    document.querySelectorAll("[data-sheet-attr]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const attrKey = String(btn.dataset.sheetAttr || "");
        game.activeOrdemAttr = game.activeOrdemAttr === attrKey ? "" : attrKey;
        renderBoard();
      });
    });

    document.querySelectorAll("[data-roll-ordem-skill]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const aDie = Number(btn.dataset.rollOrdemAttr) || 6;
        const sDie = Number(btn.dataset.rollOrdemSkill) || 4;
        const label = String(btn.dataset.rollOrdemLabel || "Perícia");
        rollDualTest(aDie, sDie, game.dualBonusDie, game.dualPavorDie, game.dualTargetDt, label);
      });
    });

    document.querySelectorAll("[data-roll-dnd-mod]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mod = Number(btn.dataset.rollDndMod) || 0;
        const label = String(btn.dataset.rollDndLabel || "Teste 1d20");
        rollQuickDie(20, mod, label);
      });
    });

    document.getElementById("jogoDualAttrDie")?.addEventListener("change", (e) => { game.dualAttrDie = Number(e.target.value) || 6; });
    document.getElementById("jogoDualSkillDie")?.addEventListener("change", (e) => { game.dualSkillDie = Number(e.target.value) || 6; });
    document.getElementById("jogoDualBonusDie")?.addEventListener("change", (e) => { game.dualBonusDie = Number(e.target.value) || 0; });
    document.getElementById("jogoDualPavorDie")?.addEventListener("change", (e) => { game.dualPavorDie = Number(e.target.value) || 0; });
    document.getElementById("jogoDualRollBtn")?.addEventListener("click", () => {
      rollDualTest(game.dualAttrDie, game.dualSkillDie, game.dualBonusDie, game.dualPavorDie, game.dualTargetDt);
    });

    document.querySelectorAll("[data-place-agent]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const agentId = Number(btn.dataset.placeAgent);
        try {
          await api("/api/board_tokens", "POST", { scene_id: game.scene.id, entity_type: "agent", entity_id: agentId, x: 50, y: 50 });
          await loadSceneData();
          showToast("Seu personagem foi colocado no mapa.", "success");
        } catch (err) {
          showToast(err.message || "Não foi possível colocar o personagem.", "error");
        }
      });
    });

    document.querySelectorAll("[data-roll-die]").forEach((btn) => {
      btn.addEventListener("click", () => rollQuickDie(Number(btn.dataset.rollDie)));
    });

    document.querySelectorAll("[data-dice-color]").forEach((btn) => {
      btn.addEventListener("click", () => setDiceColor(btn.dataset.diceColor));
    });
    document.getElementById("jogoCustomDiceColor")?.addEventListener("change", (e) => setDiceColor(e.target.value));

    document.querySelectorAll("[data-marker-id]").forEach((btn) => {
      const mid = Number(btn.dataset.markerId);
      btn.addEventListener("pointerenter", () => { game.hoveredMarkerId = mid; if (!game.pinnedMarkerId) refreshMarkerCard(); });
      btn.addEventListener("pointerleave", () => { if (game.hoveredMarkerId === mid) { game.hoveredMarkerId = null; if (!game.pinnedMarkerId) refreshMarkerCard(); } });
      btn.addEventListener("click", (ev) => {
        if (game.rulerActive || game.pingActive) return;
        ev.stopPropagation();
        game.pinnedMarkerId = game.pinnedMarkerId === mid ? null : mid;
        refreshMarkerCard();
      });
    });

    const findActiveLanternActor = () => {
      const actors = getControllableJogoActors();
      return actors.find((a) => a.key === game.activeLanternActorKey) || resolveActiveJogoActor();
    };

    document.getElementById("jogoLanternTokenSelect")?.addEventListener("change", (e) => {
      const key = String(e.target.value || "");
      game.activeLanternActorKey = key || null;
      game.selectedActorKey = key || null;
      if (key.startsWith("token:")) {
        const id = Number(key.slice(6)) || null;
        game.activeLanternTokenId = id;
        game.selectedTokenId = id;
      }
      renderBoard();
    });

    document.querySelectorAll("[data-jogo-light-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const actor = findActiveLanternActor();
        if (!actor) return;
        const mode = btn.dataset.jogoLightMode;
        const current = getTokenLight(actor.item);
        const next = mode === "off"
          ? { ...current, enabled: false }
          : { ...current, enabled: true, mode: mode === "cone" ? "cone" : "radius" };
        persistJogoActorLight(actor, JSON.stringify(next), true);
        renderBoard();
      });
    });

    document.getElementById("jogoLanternRangeInput")?.addEventListener("change", (e) => {
      const actor = findActiveLanternActor();
      if (!actor) return;
      const current = getTokenLight(actor.item);
      const rangeMeters = Math.max(1, Math.min(60, Number(e.target.value) || 9));
      persistJogoActorLight(actor, JSON.stringify({ ...current, enabled: true, rangeMeters }), true);
    });

    document.getElementById("jogoLanternAngleInput")?.addEventListener("change", (e) => {
      const actor = findActiveLanternActor();
      if (!actor) return;
      const current = getTokenLight(actor.item);
      const angleDeg = Math.max(20, Math.min(170, Number(e.target.value) || 60));
      persistJogoActorLight(actor, JSON.stringify({ ...current, enabled: true, mode: "cone", angleDeg }), true);
    });

    const applyJogoLanternDir = (deg, immediate = false) => {
      const actor = findActiveLanternActor();
      if (!actor) return;
      const current = getTokenLight(actor.item);
      const norm = ((Math.round(Number(deg) || 0) % 360) + 360) % 360;
      const dirInput = document.getElementById("jogoLanternDirInput");
      const dirLabel = document.getElementById("jogoLanternDirLabel");
      if (dirInput) dirInput.value = String(norm);
      if (dirLabel) dirLabel.textContent = `${norm}°`;
      persistJogoActorLight(actor, JSON.stringify({ ...current, enabled: true, mode: "cone", directionDeg: norm }), immediate);
    };

    document.getElementById("jogoLanternDirInput")?.addEventListener("input", (e) => applyJogoLanternDir(e.target.value, false));
    document.getElementById("jogoLanternDirInput")?.addEventListener("change", (e) => applyJogoLanternDir(e.target.value, true));
    document.getElementById("jogoLanternRotLeft")?.addEventListener("click", () => {
      const actor = findActiveLanternActor();
      if (!actor) return;
      applyJogoLanternDir(getTokenLight(actor.item).directionDeg - 30, true);
    });
    document.getElementById("jogoLanternRotRight")?.addEventListener("click", () => {
      const actor = findActiveLanternActor();
      if (!actor) return;
      applyJogoLanternDir(getTokenLight(actor.item).directionDeg + 30, true);
    });

    document.querySelectorAll("[data-token-id]").forEach((btn) => {
      const tid = Number(btn.dataset.tokenId);
      const token = game.board_tokens.find((t) => t.id === tid);
      if (!canDragToken(token)) return;
      btn.addEventListener("pointerdown", (ev) => {
        if (ev.button !== 0 || game.rulerActive || game.pingActive) return;
        ev.preventDefault();
        ev.stopPropagation();
        game.selectedTokenId = token.id;
        game.activeLanternTokenId = token.id;
        game.selectedActorKey = `token:${token.id}`;
        game.activeLanternActorKey = `token:${token.id}`;
        const start = getStagePct(ev);
        if (!start) return;
        game.drag = {
          kind: "token",
          apiPath: `/api/board_tokens/${token.id}`,
          token,
          node: btn,
          startClientX: ev.clientX,
          startClientY: ev.clientY,
          startX: token.x,
          startY: token.y,
          grabOffsetX: token.x - start.xPct,
          grabOffsetY: token.y - start.yPct,
          nextX: token.x,
          nextY: token.y,
          moved: false
        };
      });
    });

    if (game.isOwner) {
      document.querySelectorAll("[data-prop-id]").forEach((el) => {
        const pid = Number(el.dataset.propId);
        const prop = game.board_props.find((p) => p.id === pid);
        if (!canDragProp(prop) || (prop.layer !== "character" && !getTokenLight(prop).enabled)) return;
        el.addEventListener("pointerdown", (ev) => {
          if (ev.button !== 0 || game.rulerActive || game.pingActive) return;
          ev.preventDefault();
          ev.stopPropagation();
          game.selectedActorKey = `prop:${prop.id}`;
          game.activeLanternActorKey = `prop:${prop.id}`;
          const start = getStagePct(ev);
          if (!start) return;
          game.drag = {
            kind: "prop",
            apiPath: `/api/board_props/${prop.id}`,
            token: prop,
            node: el,
            startClientX: ev.clientX,
            startClientY: ev.clientY,
            startX: prop.x,
            startY: prop.y,
            grabOffsetX: prop.x - start.xPct,
            grabOffsetY: prop.y - start.yPct,
            nextX: prop.x,
            nextY: prop.y,
            moved: false
          };
        });
      });
    }

    const scroll = document.getElementById("jogoScroll");
    scroll?.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      game.zoom = Math.max(0.5, Math.min(3, +(game.zoom + (ev.deltaY < 0 ? 0.1 : -0.1)).toFixed(2)));
      fitStage();
    }, { passive: false });

    scroll?.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      if (
        ev.target.closest(".jogo-controls, .board-marker-card, input, label") ||
        (ev.target.closest("button") && !ev.target.closest(".board-token, .board-marker"))
      ) return;
      if (game.pingActive) {
        const pt = getStagePct(ev);
        if (!pt) return;
        ev.preventDefault();
        showPing({
          id: `local_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
          sceneId: game.scene.id,
          x: pt.xPct,
          y: pt.yPct,
          color: game.diceColor,
          senderName: game.user?.displayName || game.user?.username || "Jogador",
        }, { broadcast: true, persist: true });
        return;
      }
      if (game.rulerActive) {
        const pt = getStagePct(ev);
        if (!pt) return;
        ev.preventDefault();
        game.rulerStart = pt;
        game.rulerCurrent = pt;
        game.rulerDrag = true;
        renderRulerOverlay();
        return;
      }
      if (game.pinnedMarkerId) {
        game.pinnedMarkerId = null;
        refreshMarkerCard();
      }
      game.pan = { sx: ev.clientX, sy: ev.clientY, sl: scroll.scrollLeft, st: scroll.scrollTop };
    });
  }

  async function setDiceColor(hex) {
    game.diceColor = typeof normalizeHexDiceColor === "function" ? normalizeHexDiceColor(hex, "#38bdf8") : hex;
    renderBoard();
    try {
      await api("/api/auth/dice_color", "POST", { diceColor: game.diceColor });
    } catch {}
  }

  window.addEventListener("pointermove", (ev) => {
    if (game.drag) {
      const stage = document.getElementById("boardMapStage");
      if (!stage) return;
      const dx = ev.clientX - game.drag.startClientX;
      const dy = ev.clientY - game.drag.startClientY;
      if (!game.drag.moved && Math.hypot(dx, dy) < 4) return;
      game.drag.moved = true;
      const pt = getStagePct(ev);
      let nx = pt
        ? Math.max(0, Math.min(100, pt.xPct + game.drag.grabOffsetX))
        : Math.max(0, Math.min(100, game.drag.startX + (dx / Math.max(1, stage.offsetWidth)) * 100));
      let ny = pt
        ? Math.max(0, Math.min(100, pt.yPct + game.drag.grabOffsetY))
        : Math.max(0, Math.min(100, game.drag.startY + (dy / Math.max(1, stage.offsetHeight)) * 100));
      if (Number(game.scene?.snap_to_grid) === 1 && typeof snapPercentToBoardGridCell === "function") {
        const snapped = snapPercentToBoardGridCell(
          nx,
          ny,
          stage.offsetWidth,
          stage.offsetHeight,
          game.gridStepPx || Number(game.scene?.grid_size) || 48,
          Boolean(game.diorama),
          game.dioramaTilt
        );
        nx = snapped.xPct;
        ny = snapped.yPct;
      }
      game.drag.nextX = nx;
      game.drag.nextY = ny;
      game.drag.token.x = nx;
      game.drag.token.y = ny;
      game.drag.node.style.left = `${nx}%`;
      game.drag.node.style.top = `${ny}%`;
      if (typeof computeBoardElementZIndex === "function") {
        game.drag.node.style.zIndex = String(
          computeBoardElementZIndex("character", Boolean(game.diorama), nx, ny, game.dioramaYaw, false, false)
        );
      }
      renderFogCanvas();
      return;
    }
    if (game.rulerDrag) {
      const pt = getStagePct(ev);
      if (pt) { game.rulerCurrent = pt; renderRulerOverlay(); }
      return;
    }
    if (game.pan) {
      const scroll = document.getElementById("jogoScroll");
      if (scroll) {
        scroll.scrollLeft = game.pan.sl - (ev.clientX - game.pan.sx);
        scroll.scrollTop = game.pan.st - (ev.clientY - game.pan.sy);
      }
    }
  });

  window.addEventListener("pointerup", async () => {
    if (game.drag) {
      const drag = game.drag;
      game.drag = null;
      if (drag.moved) {
        game.lastDragAt = Date.now();
        try {
          await api(drag.apiPath || `/api/board_tokens/${drag.token.id}`, "PUT", { x: drag.nextX, y: drag.nextY });
          syncChannel?.postMessage({ type: "data-updated", campaignId: game.campaign?.id });
        } catch (err) {
          drag.token.x = drag.startX;
          drag.token.y = drag.startY;
          drag.node.style.left = `${drag.startX}%`;
          drag.node.style.top = `${drag.startY}%`;
          renderFogCanvas();
          showToast(err.message || "Não foi possível mover o personagem.", "error");
        }
      }
    }
    game.rulerDrag = false;
    game.pan = null;
  });

  function moveActiveJogoTokenByKey(dx, dy) {
    const actor = resolveActiveJogoActor();
    const stage = document.getElementById("boardMapStage");
    if (!actor || !actor.item || !stage || !game.scene) return false;
    const item = actor.item;
    const step = typeof stepPercentByBoardGrid === "function"
      ? stepPercentByBoardGrid(
          item.x,
          item.y,
          dx,
          dy,
          stage.offsetWidth,
          stage.offsetHeight,
          game.gridStepPx || Number(game.scene.grid_size) || 48,
          Boolean(game.diorama),
          game.dioramaTilt,
          Number(game.scene.snap_to_grid) === 1
        )
      : {
          xPct: Math.max(0, Math.min(100, Number(item.x) + dx * 4)),
          yPct: Math.max(0, Math.min(100, Number(item.y) + dy * 4)),
        };

    item.x = step.xPct;
    item.y = step.yPct;

    let nextLightJson = null;
    const cfg = getTokenLight(item);
    if (cfg.enabled && cfg.mode === "cone") {
      const nextDir = ((Math.round((Math.atan2(dy, dx) * 180) / Math.PI) % 360) + 360) % 360;
      if (nextDir !== cfg.directionDeg) {
        nextLightJson = JSON.stringify({ ...cfg, directionDeg: nextDir });
        item.light_json = nextLightJson;
        const dirInput = document.getElementById("jogoLanternDirInput");
        const dirLabel = document.getElementById("jogoLanternDirLabel");
        if (dirInput) dirInput.value = String(nextDir);
        if (dirLabel) dirLabel.textContent = `${nextDir}°`;
        sendSync("light-sync", {
          sceneId: game.scene.id,
          itemKind: actor.kind,
          tokenId: actor.kind === "token" ? actor.id : null,
          propId: actor.kind === "prop" ? actor.id : null,
          light_json: nextLightJson,
        });
      }
    }

    const node = actor.kind === "prop"
      ? stage.querySelector(`[data-prop-id="${actor.id}"]`)
      : stage.querySelector(`[data-token-id="${actor.id}"]`);
    if (node) {
      node.style.left = `${step.xPct}%`;
      node.style.top = `${step.yPct}%`;
      if (typeof computeBoardElementZIndex === "function") {
        node.style.zIndex = String(
          computeBoardElementZIndex(item.layer || "character", Boolean(game.diorama), step.xPct, step.yPct, game.dioramaYaw, false, false)
        );
      }
    }
    renderFogCanvas();

    window.clearTimeout(jogoMoveSaveTimer);
    jogoMoveSaveTimer = window.setTimeout(async () => {
      try {
        const body = { x: item.x, y: item.y };
        const latestCfg = getTokenLight(item);
        if (latestCfg.enabled && latestCfg.mode === "cone" && item.light_json) {
          body.light_json = item.light_json;
        }
        await api(actor.apiPath, "PUT", body);
        syncChannel?.postMessage({ type: "data-updated", campaignId: game.campaign?.id });
      } catch (err) {
        showToast(err.message || "Não foi possível mover o personagem.", "error");
      }
    }, 120);
    return true;
  }

  window.addEventListener("keydown", (ev) => {
    const target = ev.target;
    const tag = target?.tagName?.toUpperCase?.() || "";
    const isTyping = ["INPUT", "TEXTAREA", "SELECT"].includes(tag) || Boolean(target?.isContentEditable);
    if (isTyping) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;

    if (ev.key === "h" || ev.key === "H") {
      game.hudHidden = !game.hudHidden;
      renderBoard();
      return;
    }
    if (ev.key === "Escape") {
      if (game.pinnedMarkerId) { game.pinnedMarkerId = null; refreshMarkerCard(); }
      else if (game.rulerActive) { game.rulerActive = false; game.rulerStart = null; game.rulerCurrent = null; renderBoard(); }
      else if (game.pingActive) { game.pingActive = false; renderBoard(); }
      return;
    }

    if (ev.key === "q" || ev.key === "Q" || ev.key === "e" || ev.key === "E") {
      const actor = resolveActiveJogoActor();
      if (actor && actor.item) {
        const cfg = getTokenLight(actor.item);
        if (cfg.enabled && cfg.mode === "cone") {
          ev.preventDefault();
          const delta = (ev.key === "q" || ev.key === "Q") ? -15 : 15;
          const nextDir = ((Math.round(cfg.directionDeg + delta) % 360) + 360) % 360;
          const dirInput = document.getElementById("jogoLanternDirInput");
          const dirLabel = document.getElementById("jogoLanternDirLabel");
          if (dirInput) dirInput.value = String(nextDir);
          if (dirLabel) dirLabel.textContent = `${nextDir}°`;
          persistJogoActorLight(actor, JSON.stringify({ ...cfg, directionDeg: nextDir }), false);
          return;
        }
      }
    }

    if (typeof resolveKeyboardTokenMoveDirection === "function") {
      const dir = resolveKeyboardTokenMoveDirection(ev.key, Boolean(game.diorama), game.dioramaYaw);
      if (dir && moveActiveJogoTokenByKey(dir.dx, dir.dy)) {
        ev.preventDefault();
      }
    }
  });

  window.addEventListener("resize", () => fitStage());

  async function pollRemoteUpdates() {
    if (pollInFlight || document.hidden || !game.campaign) return;
    pollInFlight = true;
    try {
      const rQuery = game.rollCursor === undefined ? "" : `?since=${encodeURIComponent(String(game.rollCursor))}`;
      const pQuery = game.pingCursor === undefined ? "" : `?since=${encodeURIComponent(String(game.pingCursor))}`;
      const [rRes, pRes, liveRes] = await Promise.all([
        api(`/api/campaigns/${game.campaign.id}/rolls${rQuery}`),
        api(`/api/campaigns/${game.campaign.id}/pings${pQuery}`),
        api(`/api/campaigns/${game.campaign.id}/live_state`),
      ]);
      if (typeof rRes?.latestId === "number") game.rollCursor = rRes.latestId;
      if (Array.isArray(rRes?.rolls)) {
        for (const r of rRes.rolls) {
          if (r.userId === game.user?.id) continue;
          showDiceRoll({ ...r, rollId: `srv_${r.id}` }, false);
        }
      }
      if (typeof pRes?.latestId === "number") game.pingCursor = pRes.latestId;
      if (Array.isArray(pRes?.pings)) {
        for (const p of pRes.pings) {
          if (p.userId === game.user?.id) continue;
          if (p.sceneId && game.scene && Number(p.sceneId) !== game.scene.id) continue;
          showPing({ ...p, id: `srvp_${p.id}` }, { broadcast: false, persist: false });
        }
      }
      if (liveRes) {
        applyLiveState(liveRes);
      }
    } catch {}
    finally { pollInFlight = false; }
  }

  async function loadSceneData() {
    if (!sceneId) {
      renderMissingScene("Nenhuma cena foi informada no link de transmissão.");
      return;
    }
    const payload = await api(`/api/game/scene/${sceneId}`);
    game.user = payload.user;
    game.isOwner = Boolean(payload.isOwner);
    game.campaign = payload.campaign;
    game.scene = payload.scene;
    game.scenes = payload.scenes || [];
    game.board_tokens = payload.board_tokens || [];
    game.board_props = payload.board_props || [];
    game.board_markers = payload.board_markers || [];
    game.agents = payload.agents || [];
    game.npcs = payload.npcs || [];
    game.pois = payload.pois || [];
    game.items = payload.items || [];
    game.scene_media = payload.scene_media || [];
    game.campaign_sounds = payload.campaign_sounds || [];
    game.diceColor = payload.user?.diceColor || game.diceColor;
    game.needsCenter = true;
    document.title = `${game.scene.title} · Transmissão`;
    renderBoard();
    if (payload.live_state) applyLiveState(payload.live_state);
    if (!rollPollTimer) rollPollTimer = window.setInterval(pollRemoteUpdates, 1500);
    syncChannel?.postMessage({ type: "presentation-state-query", campaignId: game.campaign.id });
    if (game.activeVideo) publishVideoState();
  }

  if (syncChannel) {
    syncChannel.addEventListener("message", (ev) => {
      const data = ev.data || {};
      if (data.type === "presentation") {
        handlePresentationMessage(data);
        return;
      }
      if (data.type === "presentation-video-query" && game.campaign && data.campaignId === game.campaign.id && game.activeVideo) {
        publishVideoState();
        return;
      }
      if (data.type === "data-updated" && game.campaign && (!data.campaignId || data.campaignId === game.campaign.id)) {
        window.clearTimeout(refreshTimer);
        refreshTimer = window.setTimeout(() => loadSceneData().catch(() => {}), 100);
      }
    });
  }

  async function boot() {
    if (!sceneId) {
      renderMissingScene("Abra o Modo jogo pelo tabuleiro do mestre (ex.: /jogo/1).");
      return;
    }
    try {
      if (!window.EscudoAuth?.getCachedToken?.() && typeof window.EscudoAuth?.restoreSession === "function") {
        await window.EscudoAuth.restoreSession();
      }
      await loadSceneData();
    } catch (err) {
      if (err.message !== "Não autenticado.") {
        renderMissingScene(err.message || "Não foi possível carregar esta cena.");
      }
    }
  }

  boot();
})();
