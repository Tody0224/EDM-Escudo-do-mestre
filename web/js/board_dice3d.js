// =========================================================================
// MOTOR DE DADOS POLIÉDRICOS 3D (CANVAS 2D PROJETADO EM 3D REAL)
// Suporta d4, d6, d8, d10, d12, d20 e d100 (par de d10 dezena/unidade).
// Compatível com navegador (window.BoardDice3D) e Node (module.exports).
// =========================================================================
(function (rootScope) {
  "use strict";

  const PHI = (1 + Math.sqrt(5)) / 2;
  const SPEC_CACHE = new Map();
  const ACTIVE_ANIMATIONS = new WeakMap();

  function vecAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function vecSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function vecScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function vecDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function vecCross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }
  function vecLen(a) { return Math.hypot(a[0], a[1], a[2]); }
  function vecNorm(a) {
    const l = vecLen(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  }

  function orderFaceOutward(vertices, idxList) {
    let center = [0, 0, 0];
    for (const i of idxList) center = vecAdd(center, vertices[i]);
    center = vecScale(center, 1 / idxList.length);
    const radialOut = vecNorm(center);

    // Garante ordem angular cíclica no plano da face ao redor de radialOut
    const refA = vecNorm(vecSub(vertices[idxList[0]], center));
    const refB = vecNorm(vecCross(radialOut, refA));
    const sorted = [...idxList].sort((ia, ib) => {
      const da = vecSub(vertices[ia], center);
      const db = vecSub(vertices[ib], center);
      const angA = Math.atan2(vecDot(da, refB), vecDot(da, refA));
      const angB = Math.atan2(vecDot(db, refB), vecDot(db, refA));
      return angA - angB;
    });

    // Normal geométrica exata do polígono da face, apontando para fora
    const e1 = vecSub(vertices[sorted[1]], vertices[sorted[0]]);
    const e2 = vecSub(vertices[sorted[2]], vertices[sorted[0]]);
    let planeNormal = vecNorm(vecCross(e1, e2));
    if (vecDot(planeNormal, radialOut) < 0) {
      planeNormal = vecScale(planeNormal, -1);
      sorted.reverse();
    }

    return {
      indices: sorted,
      center,
      normal: planeNormal
    };
  }

  function buildTetrahedron() {
    const raw = [
      [1, 1, 1],
      [1, -1, -1],
      [-1, 1, -1],
      [-1, -1, 1]
    ].map(vecNorm);
    const quads = [
      [0, 1, 2],
      [0, 2, 3],
      [0, 3, 1],
      [1, 3, 2]
    ];
    return {
      sides: 4,
      kind: "tetrahedron",
      vertices: raw,
      faces: quads.map((f, idx) => ({ ...orderFaceOutward(raw, f), label: String(idx + 1) }))
    };
  }

  function buildCube() {
    const raw = [];
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        for (const z of [-1, 1]) {
          raw.push(vecNorm([x, y, z]));
        }
      }
    }
    // Índices: 0:(-,-,-) 1:(-,-,+) 2:(-,+,-) 3:(-,+,+) 4:(+,-,-) 5:(+,-,+) 6:(+,+,-) 7:(+,+,+)
    const quads = [
      { idx: [1, 5, 7, 3], label: "1" }, // +Z
      { idx: [0, 2, 6, 4], label: "6" }, // -Z
      { idx: [4, 5, 7, 6], label: "2" }, // +X
      { idx: [0, 1, 3, 2], label: "5" }, // -X
      { idx: [2, 3, 7, 6], label: "3" }, // +Y
      { idx: [0, 4, 5, 1], label: "4" }  // -Y
    ];
    return {
      sides: 6,
      kind: "cube",
      vertices: raw,
      faces: quads.map((q) => ({ ...orderFaceOutward(raw, q.idx), label: q.label }))
    };
  }

  function buildOctahedron() {
    const raw = [
      [1, 0, 0], [-1, 0, 0],
      [0, 1, 0], [0, -1, 0],
      [0, 0, 1], [0, 0, -1]
    ];
    const tris = [
      [0, 2, 4], [1, 2, 4], [1, 3, 4], [0, 3, 4],
      [0, 2, 5], [1, 2, 5], [1, 3, 5], [0, 3, 5]
    ];
    const labels = ["1", "8", "2", "7", "3", "6", "4", "5"];
    return {
      sides: 8,
      kind: "octahedron",
      vertices: raw,
      faces: tris.map((f, idx) => ({ ...orderFaceOutward(raw, f), label: labels[idx] }))
    };
  }

  function buildPentagonalTrapezohedron(customLabels) {
    // Coplanaridade exata do trapezoedro pentagonal inscrito na esfera unitária:
    // H / R_total = (1 - cos(36°)) / (1 + cos(36°)), com ringR^2 + ringH^2 = 1
    const cos36 = Math.cos(Math.PI / 5);
    const ringH = (1 - cos36) / (1 + cos36);
    const ringR = Math.sqrt(1 - ringH * ringH);
    const vertices = [
      [0, 1, 0],  // 0: topo
      [0, -1, 0]  // 1: base
    ];
    // 2..6: anel superior (+ringH)
    for (let k = 0; k < 5; k += 1) {
      const a = (k * 2 * Math.PI) / 5;
      vertices.push([ringR * Math.cos(a), ringH, ringR * Math.sin(a)]);
    }
    // 7..11: anel inferior (-ringH), defasado 36°
    for (let k = 0; k < 5; k += 1) {
      const a = ((k + 0.5) * 2 * Math.PI) / 5;
      vertices.push([ringR * Math.cos(a), -ringH, ringR * Math.sin(a)]);
    }
    const faces = [];
    for (let k = 0; k < 5; k += 1) {
      const u0 = 2 + k;
      const u1 = 2 + ((k + 1) % 5);
      const l0 = 7 + k;
      const lPrev = 7 + ((k + 4) % 5);
      faces.push(orderFaceOutward(vertices, [0, u0, l0, u1]));
      faces.push(orderFaceOutward(vertices, [1, l0, u0, lPrev]));
    }
    const defaultLabels = ["1", "10", "3", "8", "5", "6", "7", "4", "9", "2"];
    const labels = Array.isArray(customLabels) && customLabels.length === 10 ? customLabels : defaultLabels;
    return {
      sides: 10,
      kind: "trapezohedron",
      vertices,
      faces: faces.map((f, idx) => ({ ...f, label: String(labels[idx]) }))
    };
  }

  function buildIcosahedron() {
    const raw = [
      [0, 1, PHI], [0, -1, PHI], [0, 1, -PHI], [0, -1, -PHI],
      [1, PHI, 0], [-1, PHI, 0], [1, -PHI, 0], [-1, -PHI, 0],
      [PHI, 0, 1], [-PHI, 0, 1], [PHI, 0, -1], [-PHI, 0, -1]
    ].map(vecNorm);
    const edgeLen = vecLen(vecSub(raw[0], raw[1]));
    const tris = [];
    for (let i = 0; i < raw.length; i += 1) {
      for (let j = i + 1; j < raw.length; j += 1) {
        if (Math.abs(vecLen(vecSub(raw[i], raw[j])) - edgeLen) > 0.15) continue;
        for (let k = j + 1; k < raw.length; k += 1) {
          if (
            Math.abs(vecLen(vecSub(raw[i], raw[k])) - edgeLen) < 0.15 &&
            Math.abs(vecLen(vecSub(raw[j], raw[k])) - edgeLen) < 0.15
          ) {
            tris.push([i, j, k]);
          }
        }
      }
    }
    const orderMap = [1, 20, 12, 9, 4, 17, 15, 6, 8, 13, 19, 2, 11, 10, 5, 16, 14, 7, 3, 18];
    return {
      sides: 20,
      kind: "icosahedron",
      vertices: raw,
      faces: tris.map((f, idx) => ({ ...orderFaceOutward(raw, f), label: String(orderMap[idx] || idx + 1) }))
    };
  }

  function buildDodecahedron() {
    const invPhi = 1 / PHI;
    const raw = [];
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        for (const z of [-1, 1]) {
          raw.push(vecNorm([x, y, z]));
        }
      }
    }
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) {
        raw.push(vecNorm([0, a * invPhi, b * PHI]));
        raw.push(vecNorm([a * invPhi, b * PHI, 0]));
        raw.push(vecNorm([a * PHI, 0, b * invPhi]));
      }
    }
    // Normais reais das 12 faces pentagonais para estes vértices: (0, ±1, ±1/φ), (±1/φ, 0, ±1), (±1, ±1/φ, 0)
    const faceCenters = [];
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) {
        faceCenters.push(vecNorm([0, a, b * invPhi]));
        faceCenters.push(vecNorm([b * invPhi, 0, a]));
        faceCenters.push(vecNorm([a, b * invPhi, 0]));
      }
    }
    const faceOrder = [1, 12, 2, 11, 3, 10, 4, 9, 5, 8, 6, 7];
    const faces = faceCenters.map((centerDir, idx) => {
      const nearest = raw
        .map((v, vIdx) => ({ vIdx, dot: vecDot(v, centerDir) }))
        .sort((a, b) => b.dot - a.dot)
        .slice(0, 5)
        .map((item) => item.vIdx);
      return {
        ...orderFaceOutward(raw, nearest),
        label: String(faceOrder[idx])
      };
    });
    return {
      sides: 12,
      kind: "dodecahedron",
      vertices: raw,
      faces
    };
  }

  function normalizeSides(sides) {
    const n = Math.round(Number(sides) || 20);
    if (n === 4 || n === 6 || n === 8 || n === 10 || n === 12 || n === 20 || n === 100) return n;
    if (n <= 4) return 4;
    if (n <= 6) return 6;
    if (n <= 8) return 8;
    if (n <= 10) return 10;
    if (n <= 12) return 12;
    if (n <= 20) return 20;
    return 100;
  }

  function getPolyhedronSpec(sides) {
    const norm = normalizeSides(sides);
    if (SPEC_CACHE.has(norm)) return SPEC_CACHE.get(norm);
    let spec;
    if (norm === 4) spec = buildTetrahedron();
    else if (norm === 6) spec = buildCube();
    else if (norm === 8) spec = buildOctahedron();
    else if (norm === 10) spec = buildPentagonalTrapezohedron();
    else if (norm === 12) spec = buildDodecahedron();
    else if (norm === 20) spec = buildIcosahedron();
    else {
      spec = buildPentagonalTrapezohedron(["00", "90", "20", "70", "40", "50", "60", "30", "80", "10"]);
      spec.sides = 100;
      spec.kind = "percentile";
    }
    SPEC_CACHE.set(norm, spec);
    return spec;
  }

  // Matrizes de rotação 3x3 para animação limpa e sem gimbal lock no pouso
  function matFromAxisAngle(axis, angle) {
    const [x, y, z] = vecNorm(axis);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const t = 1 - c;
    return [
      t * x * x + c, t * x * y - s * z, t * x * z + s * y,
      t * x * y + s * z, t * y * y + c, t * y * z - s * x,
      t * x * z - s * y, t * y * z + s * x, t * z * z + c
    ];
  }

  function matFromEuler(rx, ry, rz) {
    const cx = Math.cos(rx), sx = Math.sin(rx);
    const cy = Math.cos(ry), sy = Math.sin(ry);
    const cz = Math.cos(rz), sz = Math.sin(rz);
    return [
      cy * cz, sx * sy * cz - cx * sz, cx * sy * cz + sx * sz,
      cy * sz, sx * sy * sz + cx * cz, cx * sy * sz - sx * cz,
      -sy, sx * cy, cx * cy
    ];
  }

  function matMul(a, b) {
    const out = new Array(9);
    for (let r = 0; r < 3; r += 1) {
      for (let c = 0; c < 3; c += 1) {
        out[r * 3 + c] =
          a[r * 3] * b[c] +
          a[r * 3 + 1] * b[3 + c] +
          a[r * 3 + 2] * b[6 + c];
      }
    }
    return out;
  }

  function matApply(m, v) {
    return [
      m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
      m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
      m[6] * v[0] + m[7] * v[1] + m[8] * v[2]
    ];
  }

  function matAlignToView(faceNormal, twistRad = 0) {
    const from = vecNorm(faceNormal);
    // Aponta ligeiramente inclinado para baixo-frente para exibir as arestas 3D laterais ao assentar
    const target = vecNorm([0, -0.18, 0.983]);
    const dot = Math.max(-1, Math.min(1, vecDot(from, target)));
    let align;
    if (dot > 0.9999) {
      align = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    } else if (dot < -0.9999) {
      const ortho = Math.abs(from[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
      align = matFromAxisAngle(vecCross(from, ortho), Math.PI);
    } else {
      const axis = vecCross(from, target);
      const angle = Math.acos(dot);
      align = matFromAxisAngle(axis, angle);
    }
    const spinZ = matFromAxisAngle(target, twistRad);
    return matMul(spinZ, align);
  }

  function parseHexRgb(hex) {
    const clean = String(hex || "").trim();
    if (!/^#[0-9a-f]{6}$/i.test(clean)) return [56, 189, 248];
    return [
      parseInt(clean.slice(1, 3), 16),
      parseInt(clean.slice(3, 5), 16),
      parseInt(clean.slice(5, 7), 16)
    ];
  }

  function shadeColor(rgb, lightFactor, tintRgb = null, tintMix = 0) {
    let r = rgb[0];
    let g = rgb[1];
    let b = rgb[2];
    if (tintRgb && tintMix > 0) {
      r = r * (1 - tintMix) + tintRgb[0] * tintMix;
      g = g * (1 - tintMix) + tintRgb[1] * tintMix;
      b = b * (1 - tintMix) + tintRgb[2] * tintMix;
    }
    const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
    const specBoost = lightFactor > 0.85 ? (lightFactor - 0.85) * 190 : 0;
    return `rgb(${clamp(r * lightFactor + specBoost)}, ${clamp(g * lightFactor + specBoost)}, ${clamp(b * lightFactor + specBoost)})`;
  }

  function getDiePalette(die, rollColor) {
    let baseHex = /^#[0-9a-f]{6}$/i.test(rollColor || "") ? rollColor : "#38bdf8";
    let roleAccent = null;
    if (die.role === "pavor") {
      baseHex = "#9d174d";
      roleAccent = "#f472b6";
    } else if (die.role === "attr") {
      roleAccent = "#38bdf8";
    } else if (die.role === "skill") {
      roleAccent = "#fbbf24";
    } else if (die.role === "bonus") {
      roleAccent = "#34d399";
    }
    const rgb = parseHexRgb(baseHex);
    const lum = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
    const textColor = lum > 0.58 ? "#0f172a" : "#f8fafc";
    return {
      rgb,
      roleAccent,
      textColor,
      strokeColor: die.cancelled ? "rgba(148, 163, 184, 0.4)" : "rgba(248, 250, 252, 0.34)"
    };
  }

  function findTargetFaceIndex(spec, targetLabel) {
    const str = String(targetLabel);
    const exact = spec.faces.findIndex((f) => String(f.label) === str);
    if (exact >= 0) return exact;
    const num = Math.abs(Math.round(Number(targetLabel) || 1));
    return num % spec.faces.length;
  }

  function expandRenderDice(roll) {
    const list = Array.isArray(roll?.dice) && roll.dice.length ? roll.dice : [{ sides: 20, value: roll?.total || 1, role: "single" }];
    const expanded = [];
    list.forEach((die) => {
      const sides = normalizeSides(die.sides);
      const val = Math.max(1, Math.round(Number(die.value) || 1));
      if (sides === 100) {
        const clamped = Math.max(1, Math.min(100, val));
        const tensNum = clamped === 100 ? 0 : Math.floor(clamped / 10) * 10;
        const unitNum = clamped % 10;
        const tensLabel = tensNum === 0 ? "00" : String(tensNum);
        const unitLabel = unitNum === 0 ? "10" : String(unitNum);
        expanded.push({
          ...die,
          sides: 100,
          displayLabel: tensLabel,
          kindTag: "d%",
          scale: 0.96,
          isD100Tens: true
        });
        expanded.push({
          ...die,
          sides: 10,
          displayLabel: unitNum === 0 ? "0" : unitLabel,
          targetFaceMatch: unitLabel,
          kindTag: "d10",
          scale: 0.84,
          isD100Unit: true
        });
      } else {
        expanded.push({
          ...die,
          sides,
          displayLabel: String(val),
          targetFaceMatch: String(val),
          kindTag: `d${sides}`,
          scale: sides === 20 || sides === 12 ? 1.06 : sides === 4 ? 0.98 : 1
        });
      }
    });
    return expanded;
  }

  function computeStageSlots(count, width, height) {
    const cols = count <= 3 ? count : Math.min(4, count);
    const rows = Math.ceil(count / cols);
    const usableW = Math.min(width * 0.72, cols * 124);
    const usableH = Math.min(height * 0.42, rows * 114);
    const centerY = height * 0.44;
    const slots = [];
    for (let i = 0; i < count; i += 1) {
      const r = Math.floor(i / cols);
      const rowCols = r === rows - 1 ? count - r * cols : cols;
      const c = i % cols;
      const stepX = rowCols > 1 ? usableW / rowCols : 0;
      const offsetX = (c - (rowCols - 1) / 2) * stepX;
      const stepY = rows > 1 ? usableH / rows : 0;
      const offsetY = (r - (rows - 1) / 2) * stepY;
      slots.push({
        x: width / 2 + offsetX,
        y: centerY + offsetY
      });
    }
    return slots;
  }

  function drawPolyhedronDie(ctx, spec, rotMat, opts) {
    const {
      cx,
      cy,
      radius,
      palette,
      isCrit,
      isFumble,
      cancelled,
      targetFaceIdx,
      overrideLabel,
      kindTag,
      settled,
      progress,
      alpha
    } = opts;

    const lightDir = vecNorm([-0.42, -0.58, 0.7]);
    const transformedVerts = spec.vertices.map((v) => matApply(rotMat, v));
    const cameraDist = 4.6;

    const projected = transformedVerts.map((v) => {
      const persp = cameraDist / (cameraDist - v[2]);
      return {
        x: cx + v[0] * radius * persp,
        y: cy + v[1] * radius * persp,
        z: v[2],
        persp
      };
    });

    const visibleFaces = [];
    spec.faces.forEach((face, idx) => {
      const n = matApply(rotMat, face.normal);
      const c3 = matApply(rotMat, face.center);
      // Culling estrito de faces traseiras usando vetor da câmera em (0, 0, cameraDist)
      const toCam = vecNorm([0 - c3[0], 0 - c3[1], cameraDist - c3[2]]);
      const viewDot = vecDot(n, toCam);
      if (viewDot <= 0.001) return;
      const avgZ = face.indices.reduce((sum, vi) => sum + transformedVerts[vi][2], 0) / face.indices.length;
      const diffuse = Math.max(0, vecDot(n, lightDir));
      const lit = 0.36 + diffuse * 0.72;
      visibleFaces.push({
        idx,
        face,
        normal: n,
        viewDot,
        center3d: c3,
        avgZ,
        lit
      });
    });

    visibleFaces.sort((a, b) => a.avgZ - b.avgZ);

    const rollT = Number.isFinite(Number(progress)) ? Number(progress) : (settled ? 1 : 0);
    // Ao pousar, apenas a face sorteada exibe número; as laterais apagam suavemente para evitar poluição
    const sideNumberFade = settled ? 0 : Math.max(0, Math.min(1, 1 - (rollT - 0.55) / 0.35));

    ctx.save();
    ctx.globalAlpha = cancelled ? alpha * 0.48 : alpha;

    for (const item of visibleFaces) {
      const pts = item.face.indices.map((vi) => projected[vi]);
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i += 1) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.closePath();

      const isWinningFace = item.idx === targetFaceIdx;
      const tintRgb = isFumble ? [220, 38, 38] : isCrit && isWinningFace ? [250, 204, 21] : null;
      const tintMix = isFumble ? 0.32 : isCrit && isWinningFace ? 0.24 : 0;
      ctx.fillStyle = shadeColor(palette.rgb, item.lit, tintRgb, tintMix);
      ctx.fill();

      ctx.lineWidth = isWinningFace && settled ? 1.45 : 1.05;
      ctx.lineJoin = "round";
      ctx.strokeStyle = isCrit && isWinningFace
        ? "#fde047"
        : isFumble
          ? "#f87171"
          : isWinningFace && settled
            ? palette.strokeColor
            : "rgba(15, 23, 42, 0.38)";
      ctx.stroke();

      // Mostra somente a face resultante ao assentar, e no máximo faces bem frontais durante o giro
      const showNumber = isWinningFace
        ? item.viewDot > 0.45
        : (!settled && sideNumberFade > 0.05 && item.viewDot > 0.68);
      if (showNumber) {
        const fc = {
          x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
          y: pts.reduce((s, p) => s + p.y, 0) / pts.length
        };
        const label = isWinningFace && overrideLabel ? overrideLabel : item.face.label;
        const faceAlpha = isWinningFace
          ? Math.min(1, Math.max(0.45, (item.viewDot - 0.35) / 0.45))
          : sideNumberFade * 0.55 * Math.min(1, (item.viewDot - 0.62) / 0.3);
        const fontScale = spec.sides === 20 ? 0.44 : spec.sides === 12 ? 0.50 : spec.sides === 4 ? 0.46 : spec.sides >= 10 ? 0.44 : 0.56;
        const fontSize = Math.round(radius * fontScale);

        ctx.save();
        ctx.translate(fc.x, fc.y);
        ctx.globalAlpha = (cancelled ? 0.5 : 1) * alpha * faceAlpha;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `800 ${Math.max(11, fontSize)}px "JetBrains Mono", ui-monospace, monospace`;

        ctx.lineWidth = 2.6;
        ctx.strokeStyle = palette.textColor === "#0f172a" ? "rgba(255,255,255,0.45)" : "rgba(6,10,18,0.68)";
        ctx.strokeText(label, 0, 0);
        ctx.fillStyle = isCrit && isWinningFace ? "#fef08a" : palette.textColor;
        ctx.fillText(label, 0, 0);

        if (cancelled && isWinningFace) {
          ctx.beginPath();
          ctx.moveTo(-fontSize * 0.55, 0);
          ctx.lineTo(fontSize * 0.55, 0);
          ctx.lineWidth = 2;
          ctx.strokeStyle = "#f87171";
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    if (settled && kindTag) {
      ctx.save();
      ctx.globalAlpha = alpha * 0.88;
      ctx.font = `700 10px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = palette.roleAccent === "#f472b6" ? "#f472b6" : "#cbd5e1";
      ctx.strokeStyle = "rgba(6, 10, 18, 0.82)";
      ctx.lineWidth = 2.8;
      const tagY = cy + radius * 1.1;
      ctx.strokeText(kindTag, cx, tagY);
      ctx.fillText(kindTag, cx, tagY);
      ctx.restore();
    }

    ctx.restore();
  }

  function renderRollFrame(canvas, roll, stateObj, nowMs) {
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return false;

    const dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
    const cssW = Math.max(240, canvas.clientWidth || canvas.parentElement?.clientWidth || 720);
    const cssH = Math.max(180, canvas.clientHeight || canvas.parentElement?.clientHeight || 420);
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const slots = computeStageSlots(stateObj.dice.length, cssW, cssH);
    const baseRadius = Math.max(24, Math.min(42, Math.min(cssW, cssH) * 0.082));
    let anyActive = false;

    stateObj.dice.forEach((die, idx) => {
      const slot = slots[idx] || { x: cssW / 2, y: cssH / 2 };
      const elapsed = nowMs - stateObj.startAt - die.delayMs;
      if (elapsed < 0) {
        anyActive = true;
        return;
      }

      const rawT = Math.min(1, elapsed / die.durationMs);
      if (rawT < 1) anyActive = true;

      // Trajetória parabólica com 2 quiques realistas no tabuleiro
      const throwX = die.startX * Math.pow(1 - rawT, 1.85);
      const throwY = die.startY * Math.pow(1 - rawT, 1.85);
      let heightZ = 0;
      if (rawT < 0.48) {
        const u = rawT / 0.48;
        heightZ = (1 - u * u) * 145;
      } else if (rawT < 0.76) {
        const u = (rawT - 0.48) / 0.28;
        heightZ = Math.sin(u * Math.PI) * 52;
      } else if (rawT < 0.94) {
        const u = (rawT - 0.76) / 0.18;
        heightZ = Math.sin(u * Math.PI) * 16;
      }

      const cx = slot.x + throwX;
      const cy = slot.y + throwY - heightZ * 0.68;
      const scalePop = 1 + heightZ * 0.0028;
      const radius = baseRadius * (die.scale || 1) * scalePop;
      const alpha = Math.min(1, rawT / 0.1);

      // Sombra projetada no tabuleiro
      ctx.save();
      ctx.globalAlpha = alpha * Math.max(0.18, 0.56 - heightZ * 0.0024);
      ctx.fillStyle = "rgba(2, 6, 14, 0.78)";
      ctx.beginPath();
      const shadowScale = 1 + heightZ * 0.0035;
      ctx.ellipse(
        cx,
        slot.y + throwY + radius * 0.62,
        radius * 0.95 * shadowScale,
        radius * 0.46 * shadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();

      const spec = getPolyhedronSpec(die.sides);
      const faceIdx = findTargetFaceIndex(spec, die.targetFaceMatch || die.displayLabel);
      const targetMat = matAlignToView(spec.faces[faceIdx].normal, die.finalTwist);

      // Enquanto rola, interpola o giro livre para a matriz exata da face sorteada
      const spinDecay = Math.pow(1 - rawT, 2.2);
      const tumbleMat = matFromEuler(
        die.spinX * spinDecay,
        die.spinY * spinDecay,
        die.spinZ * spinDecay
      );
      const rotMat = matMul(tumbleMat, targetMat);

      drawPolyhedronDie(ctx, spec, rotMat, {
        cx,
        cy,
        radius,
        palette: getDiePalette(die, roll.color),
        isCrit: Boolean(roll.isCrit),
        isFumble: Boolean(roll.isFumble),
        cancelled: Boolean(die.cancelled),
        targetFaceIdx: faceIdx,
        overrideLabel: die.displayLabel,
        kindTag: die.kindTag,
        settled: rawT >= 1,
        progress: rawT,
        alpha
      });
    });

    return anyActive;
  }

  function animateRoll(canvas, roll, options = {}) {
    if (!canvas || !roll) return null;
    stopAnimation(canvas);

    const expanded = expandRenderDice(roll);
    const seedBase = Math.abs(Number(roll.seed) || Date.now());
    const rand = (n) => {
      const x = Math.sin((seedBase + n * 137) * 12.9898) * 43758.5453;
      return x - Math.floor(x);
    };

    const preparedDice = expanded.map((die, idx) => {
      const side = rand(idx * 10 + 1) > 0.5 ? 1 : -1;
      return {
        ...die,
        delayMs: options.immediate ? 0 : idx * 75,
        durationMs: options.immediate ? 1 : 980 + Math.round(rand(idx * 10 + 2) * 260),
        startX: side * (120 + rand(idx * 10 + 3) * 110),
        startY: -(75 + rand(idx * 10 + 4) * 85),
        spinX: (6 + rand(idx * 10 + 5) * 5) * side,
        spinY: (5 + rand(idx * 10 + 6) * 5) * -side,
        spinZ: (4 + rand(idx * 10 + 7) * 4) * side,
        finalTwist: (rand(idx * 10 + 8) - 0.5) * 0.28
      };
    });

    const stateObj = {
      dice: preparedDice,
      startAt: typeof performance !== "undefined" ? performance.now() : Date.now(),
      rafId: 0
    };
    ACTIVE_ANIMATIONS.set(canvas, stateObj);

    const step = (ts) => {
      if (ACTIVE_ANIMATIONS.get(canvas) !== stateObj) return;
      const stillRunning = renderRollFrame(canvas, roll, stateObj, ts || Date.now());
      if (stillRunning && typeof requestAnimationFrame === "function") {
        stateObj.rafId = requestAnimationFrame(step);
      } else {
        stateObj.rafId = 0;
        if (typeof options.onSettled === "function") {
          options.onSettled(roll);
        }
      }
    };

    if (typeof requestAnimationFrame === "function" && !options.immediate) {
      stateObj.rafId = requestAnimationFrame(step);
    } else {
      renderRollFrame(canvas, roll, stateObj, stateObj.startAt + 9999);
      if (typeof options.onSettled === "function") options.onSettled(roll);
    }

    return stateObj;
  }

  function stopAnimation(canvas) {
    if (!canvas) return;
    const cur = ACTIVE_ANIMATIONS.get(canvas);
    if (cur && cur.rafId && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(cur.rafId);
    }
    ACTIVE_ANIMATIONS.delete(canvas);
  }

  const apiObj = {
    getPolyhedronSpec,
    expandRenderDice,
    animateRoll,
    stopAnimation
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = apiObj;
  }
  if (rootScope) {
    rootScope.BoardDice3D = apiObj;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this);
