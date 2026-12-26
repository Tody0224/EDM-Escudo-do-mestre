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

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    computeBoardRulerMetrics,
    formatTestMetaText,
    formatNpcMetaText,
    formatPoiStatusParts,
    computeDioramaTokenDepth,
    isMobileDrawerViewport,
    clampBoardContextMenuPosition
  };
}
