const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

function loadWorkspaceHelpers() {
  const context = vm.createContext({ Math, Number, String, Array, Boolean, Object });
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, "..", "web", "js", "workspace_helpers.js"), "utf8"),
    context
  );
  return context;
}

const {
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
} = loadWorkspaceHelpers();

test("computeBoardRulerMetrics calculates grid squares, meters, midpoint, and pt-BR label", () => {
  const result = computeBoardRulerMetrics({ x: 100, y: 100 }, { x: 244, y: 292 }, 48, 1.5);
  assert.equal(Math.round(result.distancePx), 240);
  assert.equal(result.squares, 5);
  assert.equal(result.meters, 7.5);
  assert.equal(result.midX, 172);
  assert.equal(result.midY, 196);
  assert.equal(result.label, "7,5 m · 5,0 q");
});

test("computeBoardRulerMetrics guards zero/invalid inputs cleanly", () => {
  const empty = computeBoardRulerMetrics(null, { x: 10, y: 10 }, 48);
  assert.equal(empty.distancePx, 0);
  assert.equal(empty.label, "0,0 m · 0,0 q");

  const fallbackStep = computeBoardRulerMetrics({ x: 0, y: 0 }, { x: 48, y: 0 }, 0);
  assert.equal(fallbackStep.squares, 1);
  assert.equal(fallbackStep.meters, 1.5);
  assert.equal(fallbackStep.label, "1,5 m · 1,0 q");
});

test("formatTestMetaText builds clean separated attribute/skill and non-default mechanic metadata", () => {
  assert.equal(
    formatTestMetaText({
      attribute: "Físico",
      skill: "Furtividade",
      mechanic_key: "esconder",
      mechanic_name: "Esconder-se (Furtividade)"
    }),
    "Físico + Furtividade · Esconder-se (Furtividade)"
  );

  assert.equal(
    formatTestMetaText({
      attribute: "Mente",
      skill: "Investigação",
      mechanic_key: "padrao",
      mechanic_name: "Teste Padrão"
    }),
    "Mente + Investigação"
  );
});

test("formatNpcMetaText and formatPoiStatusParts avoid pill clutter", () => {
  assert.equal(
    formatNpcMetaText({ role: "Inimigo", element: "Sangue", rd: 5, location: "Descampado" }, false),
    "Inimigo · Sangue · RD 5 · Descampado"
  );
  assert.equal(
    formatNpcMetaText({ role: "Neutro", element: "Nenhum", rd: 2, location: "Van Preta" }, true),
    "Neutro · Van Preta"
  );
  assert.deepEqual(
    Array.from(formatPoiStatusParts({ poi_type: "Local", discovered: 1, is_hidden: 1 })),
    ["Local", "Inspecionado", "Oculto"]
  );
});

test("board renders hidden token/marker flags and toggles interactive ruler overlay state", () => {
  const main = {
    innerHTML: "",
    querySelector: () => ({
      dataset: {},
      style: { setProperty() {} },
      offsetWidth: 800,
      offsetHeight: 600,
      scrollLeft: 0,
      scrollTop: 0
    })
  };
  const stageStub = {
    style: { setProperty() {} },
    offsetWidth: 800,
    offsetHeight: 600,
    clientWidth: 800,
    clientHeight: 600
  };
  const state = {
    activeCampaignId: 1,
    boardMode: "map",
    boardSceneId: 1,
    boardZoom: 1,
    boardRulerActive: false,
    boardRulerStart: { xPct: 10, yPct: 10 },
    boardRulerCurrent: { xPct: 50, yPct: 10 },
    boardOverviewOffsets: {},
    boardSceneAssets: { 1: { map_image_data: "" } },
    boardSceneHistory: [],
    boardDice: { attribute: 6, skill: 6, target: 0 },
    campaigns: [{ id: 1, name: "Teste" }],
    scenes: [{ id: 1, campaign_id: 1, position: 0, title: "Estrada", grid_size: 48, grid_enabled: 1 }],
    scene_links: [],
    scene_media: [],
    campaign_sounds: [],
    npcs: [{ id: 7, scene_id: 1, name: "Agente Oculto" }],
    agents: [],
    pois: [{ id: 9, scene_id: 1, title: "Ponto Secreto" }],
    items: [],
    board_tokens: [{ id: 11, scene_id: 1, entity_type: "npc", entity_id: 7, x: 30, y: 40, locked: 0, is_hidden: 1 }],
    board_markers: [{ id: 12, scene_id: 1, target_type: "poi", target_id: 9, x: 60, y: 50, locked: 0, is_hidden: 1 }],
    viewMode: "board"
  };
  const context = vm.createContext({
    state,
    URL,
    URLSearchParams,
    Math,
    Number,
    String,
    Date,
    Set,
    Map,
    document: {
      addEventListener() {},
      removeEventListener() {},
      querySelector: () => main.querySelector(),
      body: { classList: { toggle() {} } }
    },
    window: { addEventListener() {}, devicePixelRatio: 1, getComputedStyle: () => ({ borderLeftWidth: "0", borderRightWidth: "0", borderTopWidth: "0", borderBottomWidth: "0", paddingLeft: "0", paddingRight: "0", paddingTop: "0", paddingBottom: "0" }) },
    getCampaignAgents: () => [],
    $: (id) => (id === "mainWorkspace" ? main : stageStub),
    esc: (v) => String(v),
    api: async () => ({})
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "web", "js", "workspace_helpers.js"), "utf8"), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "web", "js", "board.js"), "utf8"), context);

  context.renderSceneBoard(state.scenes[0]);
  assert.match(main.innerHTML, /class="board-token\s+is-hidden\s+is-npc\s*"/);
  assert.match(main.innerHTML, /class="board-marker\s+is-hidden marker-poi"/);
  assert.match(main.innerHTML, /board-hidden-badge/);
  assert.match(main.innerHTML, /id="boardRulerLayer" class="board-ruler-layer" hidden/);

  context.toggleBoardRuler();
  assert.equal(state.boardRulerActive, true);
  state.boardRulerStart = { xPct: 10, yPct: 10 };
  state.boardRulerCurrent = { xPct: 40, yPct: 10 };
  context.renderSceneBoard(state.scenes[0]);
  assert.match(main.innerHTML, /class="board-map-scroll ruler-active"/);
  assert.match(main.innerHTML, /aria-pressed="true"/);

  context.toggleBoardRuler();
  assert.equal(state.boardRulerActive, false);
  assert.equal(state.boardRulerStart, null);
  assert.equal(state.boardRulerCurrent, null);

  context.toggleBoardDiorama();
  assert.equal(state.boardDioramaMode, true);
  assert.match(main.innerHTML, /class="board-map-stage is-diorama has-grid"/);
  assert.match(main.innerHTML, /--board-standee-pitch:-90deg/);
  assert.match(main.innerHTML, /z-index:140;/);
  assert.match(main.innerHTML, /z-index:161;/);
  assert.match(main.innerHTML, /id="boardDioramaYawSlider"/);
  assert.match(main.innerHTML, /class="active-diorama"\s+aria-pressed="true"/);

  context.toggleBoardDiorama();
  assert.equal(state.boardDioramaMode, false);
});

test("computeDioramaTokenDepth orders standees back-to-front by Y position and elevates selection", () => {
  assert.equal(computeDioramaTokenDepth(0), 10);
  assert.equal(computeDioramaTokenDepth(50), 110);
  assert.equal(computeDioramaTokenDepth(100), 210);
  assert.ok(computeDioramaTokenDepth(70) > computeDioramaTokenDepth(25));
  assert.equal(computeDioramaTokenDepth(50, false, true), 111);
  assert.ok(computeDioramaTokenDepth(10, true, false) > computeDioramaTokenDepth(95, false, true));
});

test("isMobileDrawerViewport and clampBoardContextMenuPosition keep mobile drawers and menus inside bounds", () => {
  assert.equal(isMobileDrawerViewport(390), true);
  assert.equal(isMobileDrawerViewport(900), true);
  assert.equal(isMobileDrawerViewport(1440), false);
  assert.equal(isMobileDrawerViewport(0), false);

  const clamped = clampBoardContextMenuPosition(360, 780, 390, 844, 204, 320);
  assert.equal(clamped.x, 178);
  assert.equal(clamped.y, 516);

  const topLeft = clampBoardContextMenuPosition(-10, -20, 390, 844);
  assert.equal(topLeft.x, 8);
  assert.equal(topLeft.y, 8);
});

test("diorama yaw, tilt, perpendicular pitch, and rotated depth sorting behave like Don't Starve", () => {
  assert.equal(normalizeBoardYaw(-45), 315);
  assert.equal(normalizeBoardYaw(360), 0);
  assert.equal(normalizeBoardYaw(405), 45);
  assert.equal(clampBoardTilt(10), 24);
  assert.equal(clampBoardTilt(90), 72);
  assert.equal(computeDioramaStandeePitch(54), -90);
  assert.equal(computeDioramaStandeePitch(30), -90);

  // At 0 deg yaw, higher Y is closer to camera
  assert.ok(computeBoardDioramaDepth(50, 80, 0) > computeBoardDioramaDepth(50, 20, 0));
  // At 180 deg yaw, lower Y is closer to camera
  assert.ok(computeBoardDioramaDepth(50, 20, 180) > computeBoardDioramaDepth(50, 80, 180));
  // At 90 deg yaw, higher X is closer to camera
  assert.ok(computeBoardDioramaDepth(80, 50, 90) > computeBoardDioramaDepth(20, 50, 90));
  // Selected always rises above unselected
  assert.ok(computeBoardDioramaDepth(50, 10, 0, true) > computeBoardDioramaDepth(50, 95, 0, false));
});

test("computeStandeeFacingTowardAgents flips objects toward the nearest character in camera space", () => {
  const prop = { id: 1, x: 50, y: 50, facing_mode: "auto" };
  const agentLeft = { id: 10, entity_type: "agent", x: 30, y: 50 };
  const agentRightFar = { id: 11, entity_type: "agent", x: 90, y: 50 };

  assert.equal(computeStandeeFacingTowardAgents(prop, [agentLeft, agentRightFar], 0).flipX, true);
  assert.equal(computeStandeeFacingTowardAgents(prop, [agentRightFar], 0).flipX, false);
  // After rotating board 180 deg, world-left appears screen-right
  assert.equal(computeStandeeFacingTowardAgents(prop, [agentLeft], 180).flipX, false);
  // Manual overrides always win
  assert.equal(computeStandeeFacingTowardAgents({ ...prop, facing_mode: "left" }, [agentRightFar], 0).flipX, true);
  assert.equal(computeStandeeFacingTowardAgents({ ...prop, facing_mode: "right" }, [agentLeft], 0).flipX, false);
});

test("collectMediaFolderNames and computeCropDrawRect handle folders and image framing cleanly", () => {
  const names = Array.from(
    collectMediaFolderNames(
      [{ name: "Personagens" }, { name: "Árvores" }],
      [
        { kind: "image", folder: "Objetos" },
        { kind: "image", folder: "Árvores" },
        { kind: "video", folder: "Ignorar" }
      ]
    )
  );
  assert.deepEqual(names, ["Árvores", "Objetos", "Personagens"]);

  const rect = computeCropDrawRect(1000, 1000, 280, 420, 1, 10, -20);
  assert.equal(Math.round(rect.w), 420);
  assert.equal(Math.round(rect.h), 420);
  assert.equal(Math.round(rect.x), -60);
  assert.equal(Math.round(rect.y), -20);
});

test("filterSceneImageMedia and getMediaFolderCounts filter by folder, search query, and count items accurately", () => {
  const mediaItems = [
    { id: 1, kind: "image", title: "Árvore Retorcida", folder: "Cenário" },
    { id: 2, kind: "image", title: "Mesa de Madeira", folder: "Objetos" },
    { id: 3, kind: "image", title: "Pista Oculta", folder: "" },
    { id: 4, kind: "video", title: "Abertura.mp4", folder: "Cenário" }
  ];
  assert.deepEqual(
    Array.from(filterSceneImageMedia(mediaItems, "__all__", ""), (item) => item.id),
    [1, 2, 3]
  );
  assert.deepEqual(
    Array.from(filterSceneImageMedia(mediaItems, "__none__", ""), (item) => item.id),
    [3]
  );
  assert.deepEqual(
    Array.from(filterSceneImageMedia(mediaItems, "Cenário", ""), (item) => item.id),
    [1]
  );
  assert.deepEqual(
    Array.from(filterSceneImageMedia(mediaItems, "__all__", "arvore"), (item) => item.id),
    [1]
  );
  const counts = getMediaFolderCounts(["Cenário", "Objetos", "Vazia"], mediaItems);
  assert.equal(counts.total, 3);
  assert.equal(counts.unassigned, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(counts.byFolder)), {
    Cenário: 1,
    Objetos: 1,
    Vazia: 0
  });
});

test("campaign system helpers normalize and label Ordem II and D&D 2024", () => {
  assert.equal(normalizeClientCampaignSystem("dnd_2024"), "dnd_2024");
  assert.equal(normalizeClientCampaignSystem("ordem_v2"), "ordem_v2");
  assert.equal(normalizeClientCampaignSystem("unknown"), "ordem_v2");
  assert.equal(getCampaignSystemLabel("dnd_2024"), "D&D 2024");
  assert.equal(getCampaignSystemLabel("ordem_v2"), "Ordem Paranormal II");
});

test("D&D 2024 ability modifiers, proficiency, point buy, and derived stats compute accurately", () => {
  assert.equal(dndAbilityModifier(8), -1);
  assert.equal(dndAbilityModifier(10), 0);
  assert.equal(dndAbilityModifier(15), 2);
  assert.equal(dndAbilityModifier(18), 4);
  assert.equal(formatSignedMod(3), "+3");
  assert.equal(formatSignedMod(0), "+0");
  assert.equal(formatSignedMod(-2), "-2");
  assert.equal(dndProficiencyBonus(1), 2);
  assert.equal(dndProficiencyBonus(5), 3);
  assert.equal(dndProficiencyBonus(17), 6);

  assert.equal(dndPointBuyCost({ FOR: 15, DES: 14, CON: 13, INT: 12, SAB: 10, CAR: 8 }), 27);
  assert.ok(Number.isNaN(dndPointBuyCost({ FOR: 16, DES: 10, CON: 10, INT: 10, SAB: 10, CAR: 8 })));

  const derived = computeDndSheetDerived(
    {
      level: 1,
      classId: "barbaro",
      originFeatId: "robusto",
      abilityScores: { FOR: 15, DES: 14, CON: 14, INT: 8, SAB: 10, CAR: 10 },
      abilityBonuses: { FOR: 2, DES: 0, CON: 1, INT: 0, SAB: 0, CAR: 0 },
      skillProfs: ["Atletismo"]
    },
    {
      classes: [{ id: "barbaro", hitDie: 12, saves: ["FOR", "CON"], spellcaster: null }],
      skills: [{ key: "Atletismo", attr: "FOR" }, { key: "Furtividade", attr: "DES" }]
    }
  );
  assert.equal(derived.finalScores.FOR, 17);
  assert.equal(derived.mods.FOR, 3);
  assert.equal(derived.mods.CON, 2);
  assert.equal(derived.suggestedMaxHp, 16); // 12 + 2 CON + 2 Robusto
  assert.equal(derived.suggestedAc, 14); // 10 + 2 DES + 2 CON
  assert.equal(derived.skillBonuses.Atletismo, 5); // 3 FOR + 2 Prof
  assert.equal(derived.skillBonuses.Furtividade, 2); // 2 DES
  assert.equal(derived.spellSaveDc, null);

  const caster = computeDndSheetDerived(
    {
      level: 1,
      classId: "mago",
      originFeatId: "alerta",
      abilityScores: { FOR: 8, DES: 14, CON: 12, INT: 15, SAB: 10, CAR: 10 },
      abilityBonuses: { FOR: 0, DES: 0, CON: 1, INT: 2, SAB: 0, CAR: 0 }
    },
    { classes: [{ id: "mago", hitDie: 6, saves: ["INT", "SAB"], spellcaster: { ability: "INT" } }], skills: [] }
  );
  assert.equal(caster.initiative, 4); // 2 DES + 2 Alerta
  assert.equal(caster.spellSaveDc, 13); // 8 + 2 + 3
  assert.equal(caster.spellAttackBonus, 5);
});

test("Ordem II derived vitals, hash route parsing, and spell filtering work properly", () => {
  assert.equal(ordemDieMaxValue("d8"), 8);
  assert.equal(ordemDieMaxValue("invalid"), 4);
  const ordem = computeOrdemSheetDerived({
    attrFisico: "d8",
    attrMente: "d6",
    attrEmocao: "d10",
    nivelNex: "2 / 10%"
  });
  assert.equal(ordem.suggestedPvMax, 18); // 8 + 8 + 2
  assert.equal(ordem.suggestedPdMax, 18); // 10 + 6 + 2

  assert.deepEqual(
    JSON.parse(JSON.stringify(parseSheetRouteHash("#ficha/nova/classe"))),
    { mode: "wizard", agentId: null, step: "classe" }
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(parseSheetRouteHash("#ficha/nova"))),
    { mode: "wizard", agentId: null, step: "conceito" }
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(parseSheetRouteHash("#ficha/42"))),
    { mode: "edit", agentId: 42, step: null }
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(parseSheetRouteHash("#ficha/42/imprimir"))),
    { mode: "print", agentId: 42, step: null }
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(parseSheetRouteHash("#fichas"))),
    { mode: "list", agentId: null, step: null }
  );
  assert.equal(parseSheetRouteHash("#outra-coisa"), null);

  const sampleSpells = [
    { name: "Bola de Fogo", level: 3, school: "Evocação", classes: ["Mago", "Feiticeiro"], conc: false, ritual: false, summary: "Explosão ígnea." },
    { name: "Detectar Magia", level: 1, school: "Adivinhação", classes: ["Mago", "Clérigo"], conc: true, ritual: true, summary: "Auras mágicas." },
    { name: "Bênção", level: 1, school: "Encantamento", classes: ["Clérigo"], conc: true, ritual: false, summary: "+1d4 em ataques." }
  ];
  assert.equal(filterDndSpells(sampleSpells, { level: "3" }).length, 1);
  assert.equal(filterDndSpells(sampleSpells, { school: "adivinhacao", ritualOnly: true }).length, 1);
  assert.equal(filterDndSpells(sampleSpells, { className: "clérigo", concentrationOnly: true }).length, 2);
  assert.equal(filterDndSpells(sampleSpells, { query: "explosao" }).length, 1);
});

test("computeBoardDeltaPercent preserves position on zero movement and unprojects 2.5D rotation/tilt", () => {
  const zero = computeBoardDeltaPercent(0, 0, 1000, 800, false, 0, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(zero)), { dxPct: 0, dyPct: 0 });

  const moved2d = computeBoardDeltaPercent(100, -80, 1000, 800, false, 0, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(moved2d)), { dxPct: 10, dyPct: -10 });

  // 2.5D tilted at 60deg (cos(60)=0.5): 40px screen Y corresponds to 80px map Y (10% of 800px)
  const tilted = computeBoardDeltaPercent(0, 40, 1000, 800, true, 0, 60);
  assert.equal(Math.round(tilted.dxPct * 100) / 100, 0);
  assert.equal(Math.round(tilted.dyPct * 100) / 100, 10);
});

test("computePropResizeScale computes proportional scaling and clamps to 0.2..8", () => {
  assert.equal(computePropResizeScale(1, 50, 100), 2);
  assert.equal(computePropResizeScale(1.5, 100, 50), 0.75);
  assert.equal(computePropResizeScale(2, 100, 1000), 8);
  assert.equal(computePropResizeScale(0.5, 100, 5), 0.2);
  assert.equal(computePropResizeScale(1, 12, 12), 1);
});

test("computeTightPropBoxMetrics trims transparent margins and adapts box ratio to wide art", () => {
  // Square image with a wide wooden fence occupying only the bottom 25% of height
  const fence = computeTightPropBoxMetrics(1024, 1024, {
    u0: 0.08,
    v0: 0.65,
    uw: 0.84,
    vh: 0.25
  });
  assert.equal(fence.cropped, true);
  assert.ok(fence.widthRatio > fence.heightRatio * 2, "wide fence box should be much wider than tall");
  assert.ok(fence.imgWidthPct > 110 && fence.imgHeightPct >= 400, "image scales to fill trimmed region");

  // Full opaque square stays uncropped with balanced aspect ratio
  const full = computeTightPropBoxMetrics(512, 512, {
    u0: 0,
    v0: 0,
    uw: 1,
    vh: 1
  });
  assert.equal(full.cropped, false);
  assert.equal(full.widthRatio, full.heightRatio);
});
