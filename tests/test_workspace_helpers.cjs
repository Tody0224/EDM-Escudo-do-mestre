const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

function loadWorkspaceHelpers() {
  const context = vm.createContext({ Math, Number, String, Array, Boolean, Object, Set, JSON });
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
  computePropCornerResizeScale,
  computeTightPropBoxMetrics,
  BOARD_LAYER_ORDER,
  normalizeBoardLayerClient,
  computeBoardElementZIndex,
  getMediaLayerCounts,
  sortCombatantsByInitiative,
  advanceCombatTurn,
  buildUniqueCombatantCopyName,
  parseNpcSheetData,
  filterCampaignNpcs,
  computeNpcAbilityMod,
  formatNpcSignedMod,
  isDndNpc,
  stripBinaryMediaFromCampaignJson,
  stepBoardZoom,
  parseSceneBranchTargets,
  computeFlowEdgeCurve,
  extractInviteCodeClient,
  buildCampaignInviteUrl,
  getAgentSystemClient,
  filterDetachedCompatibleAgents,
  filterSceneMarkerCandidates,
  shouldReplaceMapOnDrop,
  computeMaqueteDiceLayout,
  buildBoardDiceRollPayload,
  normalizeClientGridMeters,
  formatGridMetersLabel,
  computeAdaptiveBoardGridMetrics,
  BOARD_DICE_COLOR_PRESETS,
  normalizeHexDiceColor,
  buildDiceColorPalette,
  computeDiceThrowPhysics,
  pointToSegmentDistance2D,
  doesPointHitDrawingShape,
  eraseDrawingsAtPoint,
  isPointInsideFogOp,
  isPointIlluminatedByTokens,
  getPointFogCoverageType,
  isPointCoveredBySceneFog,
  parseBoardFogState,
  computePerpendicularMistBillows,
  snapPercentToBoardGridCell,
  resolveKeyboardTokenMoveDirection,
  stepPercentByBoardGrid,
  unprojectDioramaClientPoint,
  normalizeLibrarySystemClient,
  normalizeLibraryKindClient,
  normalizeSheetItemEntry,
  normalizeSheetSpellEntry,
  getSheetEquipmentItems,
  syncLegacyInventoryFields,
  getSheetRitualsOrSpells,
  addLibraryEntryToSheetData,
  filterLibraryEntries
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
  assert.equal(fallbackStep.meters, 1);
  assert.equal(fallbackStep.label, "1,0 m · 1,0 q");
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
    classList: { toggle() {} },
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
  assert.match(main.innerHTML, /id="boardMapGround"[\s\S]*class="board-map-ground is-diorama has-grid"/);
  assert.match(main.innerHTML, /id="boardStageGrid" class="board-stage-grid"\s+aria-hidden="true"/);
  assert.match(main.innerHTML, /class="board-map-stage is-diorama has-grid"/);
  assert.match(main.innerHTML, /--board-standee-pitch:-54deg/);
  assert.match(main.innerHTML, /z-index:765;/);
  assert.match(main.innerHTML, /z-index:1225;/);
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
  assert.equal(computeDioramaStandeePitch(54), -54);
  assert.equal(computeDioramaStandeePitch(30), -30);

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

test("combat initiative sorting, turn cycling, and unique monster copy naming work cleanly", () => {
  const sorted = sortCombatantsByInitiative([
    { uid: "n1", name: "Zumbi", side: "enemy", initiative: 12 },
    { uid: "a1", name: "Arthur", side: "player", initiative: 12 },
    { uid: "n2", name: "Chefe", side: "enemy", initiative: 18 }
  ]);
  assert.deepEqual(
    Array.from(sorted.map((p) => p.uid)),
    ["n2", "a1", "n1"],
    "higher initiative first, players win ties over threats"
  );

  const step1 = advanceCombatTurn(sorted, "n2", 1, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(step1)), { activeUid: "a1", round: 1, started: true });
  const wrapNext = advanceCombatTurn(sorted, "n1", 1, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(wrapNext)), { activeUid: "n2", round: 2, started: true });
  const wrapPrev = advanceCombatTurn(sorted, "n2", 2, -1);
  assert.deepEqual(JSON.parse(JSON.stringify(wrapPrev)), { activeUid: "n1", round: 1, started: true });

  assert.equal(buildUniqueCombatantCopyName("Cultista", []), "Cultista");
  assert.equal(buildUniqueCombatantCopyName("Cultista", [{ name: "Cultista" }]), "Cultista #2");
  assert.equal(
    buildUniqueCombatantCopyName("Cultista", [{ name: "Cultista" }, { name: "Cultista #2" }]),
    "Cultista #3"
  );
});

test("NPC sheet parsing and campaign-wide bestiary filtering handle general and scene NPCs", () => {
  const sheet = parseNpcSheetData(
    JSON.stringify({ vd: "VD 40", defesa: "18", deslocamento: "9 m", ataques: "Garras 2d8" })
  );
  assert.equal(sheet.vd, "VD 40");
  assert.equal(sheet.defesa, "18");
  assert.equal(sheet.enigma_medo, "");
  assert.equal(parseNpcSheetData("{bad json").vd, "");

  const npcs = [
    { id: 1, name: "Bestial de Sangue", role: "Criatura", element: "Sangue", scene_id: null, sheet_json: JSON.stringify({ vd: "VD 60", ataques: "Mordida" }) },
    { id: 2, name: "Delegado Silva", role: "Aliado", element: "Nenhum", scene_id: 10, sheet_json: "{}" },
    { id: 3, name: "Cultista Mascarado", role: "Inimigo", element: "Conhecimento", scene_id: 10, sheet_json: "{}" }
  ];

  assert.equal(filterCampaignNpcs(npcs, { role: "Criatura" }).length, 1);
  assert.equal(filterCampaignNpcs(npcs, { sceneId: "__general__" }).map((n) => n.id)[0], 1);
  assert.equal(filterCampaignNpcs(npcs, { sceneId: "10" }).length, 2);
  assert.equal(filterCampaignNpcs(npcs, { query: "mordida vd 60" }).map((n) => n.id)[0], 1);
});

test("stripBinaryMediaFromCampaignJson removes all binary image/video/audio bits while preserving campaign structure", () => {
  const dirty = {
    schema_version: "ordem_paranormal_2_escudo_v4",
    campaign: {
      name: "Déjà Vu",
      npcs: [
        {
          id: 9,
          name: "Aberração",
          image_data: "data:image/png;base64,AAAA",
          image_url: "/api/npcs/9/image?v=123",
          has_image: 1,
          image_position: "top",
          sheet_json: { vd: "VD 80", defesa: "20" }
        }
      ],
      campaign_combats: [
        {
          id: 4,
          name: "Emboscada",
          status: "ativo",
          round: 2,
          participants: [{ uid: "npc_9", name: "Aberração", initiative: 15 }]
        }
      ],
      agents: [
        {
          id: 2,
          name: "Arthur",
          portrait_data: "data:image/webp;base64,BBBB",
          data_json: { pvMax: "18", customNote: "data:video/mp4;base64,CCCC" }
        }
      ],
      scenes: [
        {
          id: 1,
          title: "Fazenda",
          map_image_data: "data:image/jpeg;base64,DDDD",
          map_url: "/api/scenes/1/map",
          has_map: 1,
          scene_media: [
            { id: 5, title: "Intro.mp4", kind: "video", folder: "Cinematografia", data_url: "data:video/mp4;base64,EEEE" }
          ],
          board_props: [
            { id: 7, label: "Cerca", x: 40, y: 55, image_data: "data:image/png;base64,FFFF" }
          ]
        }
      ],
      campaign_sounds: [
        { id: 3, title: "Chuva", audio_data: "data:audio/mpeg;base64,GGGG" }
      ]
    }
  };

  const cleaned = stripBinaryMediaFromCampaignJson(dirty);
  const serialized = JSON.stringify(cleaned);
  assert.equal(/data:(image|video|audio|application)\//i.test(serialized), false);
  assert.equal(serialized.includes("image_data"), false);
  assert.equal(serialized.includes("portrait_data"), false);
  assert.equal(serialized.includes("map_image_data"), false);
  assert.equal(serialized.includes("data_url"), false);
  assert.equal(serialized.includes("audio_data"), false);
  assert.equal(serialized.includes("image_url"), false);
  assert.equal(serialized.includes("map_url"), false);

  assert.equal(cleaned.campaign.npcs[0].name, "Aberração");
  assert.equal(cleaned.campaign.npcs[0].sheet_json.vd, "VD 80");
  assert.equal(cleaned.campaign.campaign_combats[0].name, "Emboscada");
  assert.equal(cleaned.campaign.scenes[0].scene_media[0].title, "Intro.mp4");
  assert.equal(cleaned.campaign.scenes[0].board_props[0].label, "Cerca");
  assert.equal(cleaned.campaign.campaign_sounds[0].title, "Chuva");
});

test("stepBoardZoom increments and decrements cleanly in 10% steps without float drift", () => {
  assert.equal(stepBoardZoom(1, 0.1), 1.1);
  assert.equal(stepBoardZoom(1.1, 0.1), 1.2);
  assert.equal(stepBoardZoom(1.2, 0.1), 1.3);
  assert.equal(stepBoardZoom(1, -0.1), 0.9);
  assert.equal(stepBoardZoom(0.5, -0.1), 0.5);
  assert.equal(stepBoardZoom(3, 0.1), 3);
  assert.equal(stepBoardZoom(1.15, 0.1), 1.25);
});

test("parseSceneBranchTargets and computeFlowEdgeCurve handle bifurcation destinations and edge anchors", () => {
  const parsed = parseSceneBranchTargets(
    JSON.stringify([
      { scene_id: 2, label: "Caminho da mata" },
      { scene_id: 3, label: "Porão trancado" },
      { scene_id: 2, label: "Duplicado" },
      { scene_id: "invalid", label: "Ignorar" }
    ])
  );
  assert.deepEqual(JSON.parse(JSON.stringify(parsed)), [
    { scene_id: 2, label: "Caminho da mata" },
    { scene_id: 3, label: "Porão trancado" }
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(parseSceneBranchTargets("bad json"))), []);

  const horizontal = computeFlowEdgeCurve(
    { x: 40, y: 100, w: 220, h: 120 },
    { x: 420, y: 120, w: 220, h: 120 }
  );
  assert.match(horizontal.path, /^M 260 160 C /);
  assert.ok(horizontal.midX > 260 && horizontal.midX < 420);

  const vertical = computeFlowEdgeCurve(
    { x: 100, y: 40, w: 220, h: 120 },
    { x: 110, y: 340, w: 220, h: 120 }
  );
  assert.match(vertical.path, /^M 210 160 C /);
  assert.ok(vertical.midY > 160 && vertical.midY < 340);
});

test("player/game view hides POIs, lock indicators, and prop names, and supports toggling player HUD", () => {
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
    classList: { toggle() {} },
    offsetWidth: 800,
    offsetHeight: 600,
    clientWidth: 800,
    clientHeight: 600
  };
  const bodyClasses = new Set();
  const state = {
    activeCampaignId: 1,
    boardMode: "map",
    boardSceneId: 1,
    boardGameMode: true,
    boardPlayerHudHidden: false,
    boardZoom: 1,
    boardOverviewOffsets: {},
    boardSceneAssets: { 1: { map_image_data: "" } },
    boardSceneHistory: [],
    boardDice: { attribute: 6, skill: 6, target: 0 },
    campaigns: [{ id: 1, name: "Teste" }],
    scenes: [{ id: 1, campaign_id: 1, position: 0, title: "Fazenda", grid_size: 48, grid_enabled: 1 }],
    scene_links: [],
    scene_branches: [],
    scene_media: [],
    campaign_sounds: [],
    npcs: [{ id: 7, scene_id: 1, name: "Monstro" }],
    agents: [{ id: 1, campaign_id: 1, name: "Arthur" }],
    pois: [{ id: 9, scene_id: 1, title: "Ponto Secreto" }],
    items: [{ id: 15, scene_id: 1, name: "Diário", found: 1 }],
    board_tokens: [
      { id: 11, scene_id: 1, entity_type: "npc", entity_id: 7, x: 30, y: 40, locked: 1, is_hidden: 0 }
    ],
    board_props: [
      { id: 21, scene_id: 1, label: "Cerca Secreta", x: 45, y: 50, scale: 1, locked: 1, is_hidden: 0 }
    ],
    board_markers: [
      { id: 12, scene_id: 1, target_type: "poi", target_id: 9, x: 60, y: 50, locked: 1, is_hidden: 0 },
      { id: 13, scene_id: 1, target_type: "item", target_id: 15, x: 70, y: 55, locked: 1, is_hidden: 0 }
    ],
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
      body: {
        classList: {
          toggle(cls, force) {
            if (force) bodyClasses.add(cls);
            else bodyClasses.delete(cls);
          }
        }
      }
    },
    window: {
      addEventListener() {},
      devicePixelRatio: 1,
      getComputedStyle: () => ({
        borderLeftWidth: "0",
        borderRightWidth: "0",
        borderTopWidth: "0",
        borderBottomWidth: "0",
        paddingLeft: "0",
        paddingRight: "0",
        paddingTop: "0",
        paddingBottom: "0"
      })
    },
    getCampaignAgents: () => state.agents,
    $: (id) => (id === "mainWorkspace" ? main : stageStub),
    esc: (v) => String(v),
    api: async () => ({})
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "web", "js", "workspace_helpers.js"), "utf8"), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "web", "js", "board.js"), "utf8"), context);

  context.renderSceneBoard(state.scenes[0]);
  assert.doesNotMatch(main.innerHTML, /marker-poi|Ponto Secreto/);
  assert.doesNotMatch(main.innerHTML, /board-lock-badge|is-locked|posição travada/);
  assert.doesNotMatch(main.innerHTML, /Cerca Secreta/);
  assert.match(main.innerHTML, /Diário/);
  assert.match(main.innerHTML, /Ocultar interface/);

  context.toggleBoardPlayerHud(true);
  assert.equal(state.boardPlayerHudHidden, true);
  assert.equal(bodyClasses.has("board-player-hud-hidden"), true);
  assert.match(main.innerHTML, /Mostrar interface/);

  context.toggleBoardPlayerHud(false);
  assert.equal(state.boardPlayerHudHidden, false);
  assert.equal(bodyClasses.has("board-player-hud-hidden"), false);
});

test("computePropCornerResizeScale tracks signed diagonal projection without bouncing past center", () => {
  // Center (100, 100), grabbing SE corner at (150, 150) at scale 1.0
  assert.equal(computePropCornerResizeScale(1, 100, 100, 150, 150, 150, 150), 1);
  // Drag outward 2x -> scale 2.0
  assert.equal(computePropCornerResizeScale(1, 100, 100, 150, 150, 200, 200), 2);
  // Drag inward halfway -> scale 0.5
  assert.equal(computePropCornerResizeScale(1, 100, 100, 150, 150, 125, 125), 0.5);
  // Drag inward PAST center to (20, 20) -> clamps at minScale 0.2 instead of bouncing up
  assert.equal(computePropCornerResizeScale(1, 100, 100, 150, 150, 20, 20), 0.2);
  // Drag NW corner at (50, 50) outward to (25, 25) -> 1.5x
  assert.equal(computePropCornerResizeScale(1, 100, 100, 50, 50, 25, 25), 1.5);
  // Smooth 1% precision (not chunky 5% steps)
  assert.equal(computePropCornerResizeScale(1, 100, 100, 150, 150, 156, 156), 1.12);
});

test("overlay layers enforce strict bottom-to-top z-index order in 2D and 3D and scope folders per layer", () => {
  assert.deepEqual(Array.from(BOARD_LAYER_ORDER), ["map", "terrain", "prop", "character", "overlay"]);
  assert.equal(normalizeBoardLayerClient("overlay"), "overlay");
  assert.equal(normalizeBoardLayerClient("unknown"), "prop");

  const z2d = BOARD_LAYER_ORDER.map((l) => computeBoardElementZIndex(l, false, 50, 50, 0, false, false));
  for (let i = 1; i < z2d.length; i++) {
    assert.ok(z2d[i] > z2d[i - 1], `Expected 2D layer ${BOARD_LAYER_ORDER[i]} > ${BOARD_LAYER_ORDER[i - 1]}`);
  }
  // Even selected lower layer stays strictly below higher layer
  assert.ok(
    computeBoardElementZIndex("terrain", false, 50, 50, 0, true, false) <
      computeBoardElementZIndex("prop", false, 50, 50, 0, false, false)
  );
  // Markers always sit above overlay layer
  assert.ok(
    computeBoardElementZIndex("overlay", false, 50, 50, 0, true, false) <
      computeBoardElementZIndex("overlay", false, 50, 50, 0, false, true)
  );

  // 3D Maquete: even worst-case front/back positions never cross layer boundaries
  const propFront3d = computeBoardElementZIndex("prop", true, 100, 100, 45, true, false);
  const overlayBack3d = computeBoardElementZIndex("overlay", true, 0, 0, 45, false, false);
  assert.ok(propFront3d < overlayBack3d, `Expected propFront3d (${propFront3d}) < overlayBack3d (${overlayBack3d})`);

  // Folders and media counts are scoped per layer
  const folders = [
    { id: 1, name: "Telhados", layer: "overlay" },
    { id: 2, name: "Móveis", layer: "prop" }
  ];
  const media = [
    { id: 10, kind: "image", title: "Telhado.png", folder: "Telhados", layer: "overlay" },
    { id: 11, kind: "image", title: "Cadeira.png", folder: "Móveis", layer: "prop" },
    { id: 12, kind: "image", title: "Lama.png", folder: "", layer: "terrain" }
  ];
  assert.deepEqual(collectMediaFolderNames(folders, media, "overlay"), ["Telhados"]);
  assert.deepEqual(collectMediaFolderNames(folders, media, "prop"), ["Móveis"]);
  assert.equal(filterSceneImageMedia(media, "__all__", "", "overlay").length, 1);
  assert.equal(filterSceneImageMedia(media, "__all__", "", "terrain").length, 1);
  const layerCounts = getMediaLayerCounts(media);
  assert.equal(layerCounts.overlay, 1);
  assert.equal(layerCounts.prop, 1);
  assert.equal(layerCounts.terrain, 1);
  assert.equal(layerCounts.map, 0);
});

test("index.html starts auth gate hidden and body in auth-checking state to prevent F5 login flash", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "web", "index.html"), "utf8");
  assert.match(html, /<body[^>]*data-auth-checking="true"/);
  assert.match(html, /id="authGateOverlay"[^>]*hidden/);
});

test("D&D 2024 NPC helpers compute modifiers, detect system, format metadata, and parse stat blocks", () => {
  assert.equal(computeNpcAbilityMod(10), 0);
  assert.equal(computeNpcAbilityMod(16), 3);
  assert.equal(computeNpcAbilityMod(7), -2);
  assert.equal(formatNpcSignedMod(3), "+3");
  assert.equal(formatNpcSignedMod(0), "+0");
  assert.equal(formatNpcSignedMod(-2), "-2");

  const dndSheet = parseNpcSheetData(JSON.stringify({
    system: "dnd_2024",
    creature_type: "Morto-vivo",
    alignment: "Neutro e Mau",
    vd: "ND 3",
    xp: "700",
    defesa: "14",
    dnd_stats: { str: 16, dex: 8, con: 15, int: 6, wis: 10, cha: 50 }
  }));
  assert.equal(dndSheet.system, "dnd_2024");
  assert.equal(dndSheet.creature_type, "Morto-vivo");
  assert.equal(dndSheet.dnd_stats.str, 16);
  assert.equal(dndSheet.dnd_stats.cha, 30);

  const dndNpc = {
    id: 101,
    name: "Carniçal",
    role: "Criatura",
    element: "Nenhum",
    rd: 0,
    location: "Cripta",
    sheet_json: JSON.stringify(dndSheet)
  };
  assert.equal(isDndNpc(dndNpc, "ordem_v2"), true);
  assert.equal(isDndNpc({ sheet_json: "{}" }, "dnd_2024"), true);
  assert.equal(isDndNpc({ sheet_json: JSON.stringify({ system: "ordem_v2" }) }, "dnd_2024"), false);
  assert.equal(formatNpcMetaText(dndNpc, false, "dnd_2024"), "Criatura · Morto-vivo · ND 3 · CA 14 · Cripta");
  assert.equal(formatNpcMetaText(dndNpc, true, "dnd_2024"), "Criatura · Morto-vivo · Cripta");
  assert.equal(filterCampaignNpcs([dndNpc], { query: "morto-vivo" }).length, 1);
  assert.equal(filterCampaignNpcs([dndNpc], { query: "neutro e mau" }).length, 1);
});

test("invite link parsing and detached compatible character filtering behave accurately", () => {
  assert.equal(extractInviteCodeClient("ab12cd34"), "AB12CD34");
  assert.equal(extractInviteCodeClient("https://mesa.local/?convite=qw99er88"), "QW99ER88");
  assert.equal(buildCampaignInviteUrl("https://mesa.local/", "ab12cd34"), "https://mesa.local/?convite=AB12CD34");

  const list = [
    { id: 1, name: "Kael", is_mine: true, campaign_id: null, data_json: JSON.stringify({ system: "dnd_2024" }) },
    { id: 2, name: "Luna", is_mine: true, campaign_id: null, data_json: JSON.stringify({ system: "ordem_v2" }) },
    { id: 3, name: "Ocupado", is_mine: true, campaign_id: 5, data_json: JSON.stringify({ system: "dnd_2024" }) },
    { id: 4, name: "Outro", is_mine: false, campaign_id: null, data_json: JSON.stringify({ system: "dnd_2024" }) }
  ];
  assert.equal(getAgentSystemClient(list[0], "ordem_v2"), "dnd_2024");
  assert.deepEqual(
    Array.from(filterDetachedCompatibleAgents(list, "dnd_2024"), (a) => a.id),
    [1]
  );
  assert.deepEqual(
    Array.from(filterDetachedCompatibleAgents(list, "ordem_v2"), (a) => a.id),
    [2]
  );
});

test("scene marker picker scopes strictly to current map scene, map layer drops replace map, and 3D dice payloads normalize cleanly", () => {
  const pois = [
    { id: 1, scene_id: 10, title: "Altar" },
    { id: 2, scene_id: 10, title: "Já marcado" },
    { id: 3, scene_id: 20, title: "Outra cena" }
  ];
  const items = [
    { id: 11, scene_id: 10, name: "Diário" },
    { id: 12, scene_id: 20, name: "Chave de outra cena" },
    { id: 13, scene_id: 10, name: "Pista já marcada" }
  ];
  const markers = [
    { id: 100, scene_id: 10, target_type: "poi", target_id: 2 },
    { id: 101, scene_id: 10, target_type: "item", target_id: 13 },
    { id: 102, scene_id: 20, target_type: "poi", target_id: 1 }
  ];
  const scoped = filterSceneMarkerCandidates(10, pois, items, markers);
  assert.deepEqual(Array.from(scoped.pois, (p) => p.id), [1]);
  assert.deepEqual(Array.from(scoped.items, (i) => i.id), [11]);

  assert.equal(shouldReplaceMapOnDrop("map", "prop"), true);
  assert.equal(shouldReplaceMapOnDrop("prop", "map"), true);
  assert.equal(shouldReplaceMapOnDrop("prop", "overlay"), false);

  const layout2 = computeMaqueteDiceLayout(2);
  assert.equal(layout2.length, 2);
  assert.notEqual(layout2[0].xPct, layout2[1].xPct);
  const layout6 = computeMaqueteDiceLayout(6);
  assert.equal(layout6.length, 6);

  const dualPayload = buildBoardDiceRollPayload({
    type: "dual",
    title: "Tabuleiro · d6 + d8",
    total: 11,
    dtStatus: "PASSOU (DT 10)",
    isCrit: false,
    isFumble: false,
    pavorDie: 6,
    pavorVal: 2,
    rolls: [
      { label: "Atributo (d6)", val: 4, cancelled: false },
      { label: "Perícia (d8)", val: 7, cancelled: false }
    ]
  }, "roll-1");
  assert.equal(dualPayload.rollId, "roll-1");
  assert.equal(dualPayload.total, 11);
  assert.equal(dualPayload.dice.length, 3);
  assert.equal(dualPayload.dice[0].role, "attr");
  assert.equal(dualPayload.dice[1].sides, 8);
  assert.equal(dualPayload.dice[2].role, "pavor");

  const singlePayload = buildBoardDiceRollPayload({
    type: "single",
    title: "1d20+3",
    total: 18,
    results: [15]
  }, "roll-2");
  assert.equal(singlePayload.dice[0].sides, 20);
  assert.equal(singlePayload.dice[0].value, 15);
  assert.equal(singlePayload.total, 18);
});

test("grid meters normalization/formatting and adaptive Maquete SVG grid metrics", () => {
  assert.equal(normalizeClientGridMeters(undefined), 1);
  assert.equal(normalizeClientGridMeters(""), 1);
  assert.equal(normalizeClientGridMeters("1,5"), 1.5);
  assert.equal(normalizeClientGridMeters(0.1), 0.25);
  assert.equal(normalizeClientGridMeters(250), 100);
  assert.equal(formatGridMetersLabel(1), "1 m");
  assert.equal(formatGridMetersLabel("2,5"), "2,5 m");

  const flat = computeAdaptiveBoardGridMetrics(900, 500, 48, false, 54);
  assert.equal(flat.cellW, 48);
  assert.equal(flat.cellH, 48);
  assert.equal(flat.strokeWidth, 1);

  const maqueteLow = computeAdaptiveBoardGridMetrics(900, 500, 48, true, 24);
  const maqueteHigh = computeAdaptiveBoardGridMetrics(900, 500, 48, true, 72);
  assert.equal(Math.round(maqueteLow.cols * maqueteLow.cellW), 900);
  assert.equal(Math.round(maqueteLow.rows * maqueteLow.cellH), 500);
  assert.equal(maqueteLow.verticalLines.length, maqueteLow.cols - 1);
  assert.equal(maqueteLow.horizontalLines.length, maqueteLow.rows - 1);
  assert.equal(maqueteLow.verticalLines.some((l) => l.major), true);
  assert.ok(maqueteHigh.strokeWidth > maqueteLow.strokeWidth);
  assert.ok(maqueteHigh.majorStrokeWidth > maqueteHigh.strokeWidth);
});

test("dice color presets, contrast palette, throw physics, and payload metadata", () => {
  assert.ok(BOARD_DICE_COLOR_PRESETS.length >= 6);
  assert.equal(normalizeHexDiceColor("#EF4444"), "#ef4444");
  assert.equal(normalizeHexDiceColor("invalid"), "#38bdf8");

  const darkPalette = buildDiceColorPalette("#0f172a");
  assert.equal(darkPalette.text, "#f8fafc");
  const lightPalette = buildDiceColorPalette("#f8fafc");
  assert.equal(lightPalette.text, "#0f172a");

  const p0 = computeDiceThrowPhysics(0, 2, 123);
  const p0Again = computeDiceThrowPhysics(0, 2, 123);
  const p1 = computeDiceThrowPhysics(1, 2, 123);
  assert.deepEqual(p0, p0Again);
  assert.ok(p0.startZ >= 200);
  assert.ok(p1.delayMs > p0.delayMs);
  assert.ok(p0.durationMs >= 1000);

  const payload = buildBoardDiceRollPayload(
    { type: "single", title: "1d20", total: 20, results: [20], isCrit: true },
    "roll-color",
    { color: "#ec4899", rollerName: "Agente Mia", rollerRole: "player", userId: 9, seed: 55 }
  );
  assert.equal(payload.color, "#ec4899");
  assert.equal(payload.rollerName, "Agente Mia");
  assert.equal(payload.rollerRole, "player");
  assert.equal(payload.userId, 9);
  assert.equal(payload.seed, 55);
});

test("eraser hits midpoints and perimeters of lines, arrows, rects, circles, and freehand strokes", () => {
  const shapes = [
    { id: "line1", kind: "line", width: 4, points: [[10, 20], [90, 20]] },
    { id: "arrow1", kind: "arrow", width: 4, points: [[15, 40], [75, 40]] },
    { id: "rect1", kind: "rect", width: 4, points: [[20, 50], [60, 80]] },
    { id: "circle1", kind: "circle", width: 4, points: [[65, 50], [95, 80]] },
    { id: "free1", kind: "freehand", width: 4, points: [[5, 88], [25, 92], [45, 90]] }
  ];

  // Clicking midpoint of line should hit & erase line1
  assert.equal(doesPointHitDrawingShape(shapes[0], [50, 20.5]), true);
  assert.equal(doesPointHitDrawingShape(shapes[0], [50, 32]), false);
  // Clicking midpoint of arrow shaft hits arrow1
  assert.equal(doesPointHitDrawingShape(shapes[1], [45, 40]), true);
  // Clicking top/right border of rect hits rect1, empty center far from border does not
  assert.equal(doesPointHitDrawingShape(shapes[2], [40, 50]), true);
  assert.equal(doesPointHitDrawingShape(shapes[2], [60, 65]), true);
  assert.equal(doesPointHitDrawingShape(shapes[2], [40, 65]), false);
  // Clicking right edge of circle perimeter hits circle1, center does not
  assert.equal(doesPointHitDrawingShape(shapes[3], [95, 65]), true);
  assert.equal(doesPointHitDrawingShape(shapes[3], [80, 65]), false);
  // Clicking midpoint between freehand vertices hits free1
  assert.equal(doesPointHitDrawingShape(shapes[4], [15, 90]), true);

  const afterEraseLine = eraseDrawingsAtPoint(shapes, [50, 20]);
  assert.deepEqual(afterEraseLine.map((s) => s.id), ["arrow1", "rect1", "circle1", "free1"]);
  const afterEraseRect = eraseDrawingsAtPoint(afterEraseLine, [40, 50]);
  assert.deepEqual(afterEraseRect.map((s) => s.id), ["arrow1", "circle1", "free1"]);
});

test("fog visibility hides objects under covered shapes/lines and reveals inside revealed areas or lantern beams", () => {
  const scene = { grid_size: 48, grid_meters: 1 };
  const fogState = {
    enabled: true,
    baseMode: "clear",
    ops: [
      { id: "f1", action: "cover", shape: "rect", size: 10, points: [[10, 10], [80, 80]] },
      { id: "f2", action: "reveal", shape: "circle", size: 10, points: [[15, 15], [35, 35]] },
      { id: "f3", action: "cover", shape: "line", size: 12, points: [[20, 90], [60, 90]] }
    ]
  };
  assert.equal(isPointInsideFogOp(45, 45, fogState.ops[0], 960, 540), true);
  assert.equal(isPointInsideFogOp(40, 90, fogState.ops[2], 960, 540), true);

  // Inside covered rect & outside reveal circle => hidden
  assert.equal(isPointCoveredBySceneFog(60, 60, fogState, scene, [], 960, 540), true);
  // Inside reveal circle => visible
  assert.equal(isPointCoveredBySceneFog(25, 25, fogState, scene, [], 960, 540), false);
  // Outside all fog => visible
  assert.equal(isPointCoveredBySceneFog(92, 50, fogState, scene, [], 960, 540), false);
  // On covered fog line => hidden
  assert.equal(isPointCoveredBySceneFog(40, 90, fogState, scene, [], 960, 540), true);

  // Token with radius lantern reveals point inside covered rect
  const radiusTokens = [
    {
      id: 1,
      x: 55,
      y: 60,
      is_hidden: 0,
      light_json: JSON.stringify({ enabled: true, mode: "radius", rangeMeters: 5 })
    }
  ];
  assert.equal(isPointCoveredBySceneFog(60, 60, fogState, scene, radiusTokens, 960, 540), false);

  // Cone lantern pointing right (0 deg) reveals east point (65, 60) but not west point (40, 60)
  const coneTokens = [
    {
      id: 2,
      x: 55,
      y: 60,
      is_hidden: 0,
      light_json: JSON.stringify({ enabled: true, mode: "cone", rangeMeters: 6, angleDeg: 60, directionDeg: 0 })
    }
  ];
  assert.equal(isPointCoveredBySceneFog(65, 60, fogState, scene, coneTokens, 960, 540), false);
  assert.equal(isPointCoveredBySceneFog(40, 60, fogState, scene, coneTokens, 960, 540), true);
});

test("UI ships only Escuro/Claro themes with Escudo logo, no Salvo badge, and collapsible sidebar controls", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "web", "index.html"), "utf8");
  const themesCss = fs.readFileSync(path.join(__dirname, "..", "web", "css", "themes.css"), "utf8");
  const layoutCss = fs.readFileSync(path.join(__dirname, "..", "web", "css", "layout.css"), "utf8");

  assert.match(html, /<option value="theme-morte" selected>Escuro<\/option>/);
  assert.match(html, /<option value="theme-medo">Claro<\/option>/);
  assert.doesNotMatch(html, /theme-sangue|theme-conhecimento|theme-energia/);
  assert.doesNotMatch(themesCss, /theme-sangue|theme-conhecimento|theme-energia|assets\/sigils/);
  assert.match(themesCss, /--element-sigil:\s*url\("\.\.\/assets\/logo-mark\.png"\)/);

  assert.doesNotMatch(html, /id="saveStatus"|class="sync-pill"/);
  assert.doesNotMatch(layoutCss, /\.sync-pill\b/);

  assert.match(html, /id="toggleCampaignSectionBtn"[^>]*onclick="toggleSidebarSection\('campaign'\)"/);
  assert.match(html, /id="toggleCampaignManageBtn"[^>]*onclick="toggleCampaignManagePanel\(this\)"/);
  assert.match(html, /id="campaignManagePanel"[^>]*hidden/);
  assert.match(html, /id="toggleScenesSectionBtn"[^>]*onclick="toggleSidebarSection\('scenes'\)"/);
  assert.match(html, /id="toggleSceneFilterBtn"[^>]*onclick="toggleSceneFilterPanel\(this\)"/);
  assert.match(html, /id="sceneFilterBox"[^>]*hidden/);
});

test("board 2.5D mode removes artificial image shadows, center-pins standees without orbit, and isolates flat overlay", () => {
  const boardCss = fs.readFileSync(path.join(__dirname, "..", "web", "css", "board.css"), "utf8");
  const boardJs = fs.readFileSync(path.join(__dirname, "..", "web", "js", "board.js"), "utf8");
  const jogoJs = fs.readFileSync(path.join(__dirname, "..", "web", "js", "jogo.js"), "utf8");

  assert.doesNotMatch(boardCss, /\.board-map-stage\.is-diorama\s+\.board-(prop|token|marker)::after/);
  assert.doesNotMatch(boardCss, /\.board-prop(?:\.selected)?\s+\.board-standee-visual\s+img\s*\{[^}]*drop-shadow/);
  assert.doesNotMatch(boardCss, /\.board-crop-mini-standee\s+img\s*\{[^}]*drop-shadow/);
  assert.match(
    boardCss,
    /\.board-map-stage\.is-diorama\s+\.board-prop\s*\{[\s\S]*?transform-origin:\s*50%\s+50%;[\s\S]*?translate\(-50%,\s*-50%\)/
  );
  assert.match(boardCss, /\.board-map-overlay\.is-diorama\s*\{/);
  assert.match(boardJs, /id="boardMapOverlay"/);
  assert.match(jogoJs, /id="boardMapOverlay"/);

  const stageW = 800;
  const stageH = 500;
  const stageLeft = 200;
  const stageTop = 150;
  const p = 1180;
  const ox = 600;
  const oy = 336;
  const k = 0.86;
  const projectPoint = (xPct, yPct, tiltDeg, yawDeg) => {
    const u = (xPct / 100) * stageW;
    const v = (yPct / 100) * stageH;
    const lx = u - stageW / 2;
    const ly = v - stageH / 2;
    const g = (yawDeg * Math.PI) / 180;
    const a = (tiltDeg * Math.PI) / 180;
    const x1 = lx * Math.cos(g) - ly * Math.sin(g);
    const y1 = lx * Math.sin(g) + ly * Math.cos(g);
    const cx = stageLeft + stageW / 2;
    const cy = stageTop + stageH / 2;
    const x3 = cx + k * x1;
    const y3 = cy + k * y1 * Math.cos(a);
    const z3 = y1 * Math.sin(a);
    const s = p / (p - z3);
    return { mx: ox + (x3 - ox) * s, my: oy + (y3 - oy) * s };
  };

  for (const [xPct, yPct, tiltDeg, yawDeg] of [
    [25, 30, 54, 0],
    [80, 70, 54, 0],
    [35, 65, 24, 90],
    [70, 25, 72, 180]
  ]) {
    const projected = projectPoint(xPct, yPct, tiltDeg, yawDeg);
    const recovered = unprojectDioramaClientPoint({
      mx: projected.mx,
      my: projected.my,
      stageLeft,
      stageTop,
      stageWidth: stageW,
      stageHeight: stageH,
      perspectivePx: p,
      perspOriginX: ox,
      perspOriginY: oy,
      dioramaScale: k,
      tiltDeg,
      yawDeg
    });
    assert.ok(recovered, `Expected valid unprojection for ${xPct},${yPct}`);
    assert.ok(Math.abs(recovered.xPct - xPct) < 0.05, `Expected xPct ${recovered.xPct} ≈ ${xPct}`);
    assert.ok(Math.abs(recovered.yPct - yPct) < 0.05, `Expected yPct ${recovered.yPct} ≈ ${yPct}`);
  }
});

test("fog supports lighting vs 2.5D perpendicular mist, with lantern cone & lampião sphere cutouts", () => {
  const parsed = parseBoardFogState(JSON.stringify({
    enabled: true,
    baseMode: "clear",
    baseType: "mist",
    ops: [
      { id: "m1", action: "cover", fogType: "mist", shape: "rect", size: 12, points: [[10, 10], [50, 90]] },
      { id: "l1", action: "cover", fogType: "lighting", shape: "rect", size: 12, points: [[55, 10], [95, 90]] },
      { id: "r1", action: "reveal", shape: "circle", size: 10, points: [[18, 40], [32, 60]] }
    ]
  }));
  assert.equal(parsed.baseType, "mist");
  assert.equal(parsed.ops[0].fogType, "mist");
  assert.equal(parsed.ops[1].fogType, "lighting");

  const scene = { grid_size: 48, grid_meters: 1 };
  assert.equal(getPointFogCoverageType(25, 25, parsed, scene, [], 960, 540), "mist");
  assert.equal(getPointFogCoverageType(75, 50, parsed, scene, [], 960, 540), "lighting");
  assert.equal(getPointFogCoverageType(25, 50, parsed, scene, [], 960, 540), null);

  // Without tokens, mist billows only appear inside mist area (not lighting, not revealed pocket)
  const billows = computePerpendicularMistBillows(parsed, scene, [], 960, 540, 0, 48);
  assert.ok(billows.length > 0, "Expected mist billows for mist region");
  assert.equal(billows.every((b) => b.x < 52), true, "Mist billows should not spawn in lighting-only area");
  assert.equal(billows.some((b) => Math.abs(b.x - 25) < 4 && Math.abs(b.y - 50) < 5), false, "Revealed area should be clear of mist billows");

  // Lampião (sphere) clears mist billows around token
  const lampToken = {
    id: 1,
    x: 30,
    y: 25,
    is_hidden: 0,
    light_json: JSON.stringify({ enabled: true, mode: "radius", rangeMeters: 5 })
  };
  assert.equal(isPointIlluminatedByTokens(35, 25, scene, [lampToken], 960, 540, 48), true);
  assert.equal(getPointFogCoverageType(35, 25, parsed, scene, [lampToken], 960, 540, 48), null);
  const billowsWithLamp = computePerpendicularMistBillows(parsed, scene, [lampToken], 960, 540, 0, 48);
  assert.ok(billowsWithLamp.length < billows.length, "Lampião sphere should clear nearby mist billows");

  // Cone lantern clears only in front of directionDeg
  const coneToken = {
    id: 2,
    x: 65,
    y: 50,
    is_hidden: 0,
    light_json: JSON.stringify({ enabled: true, mode: "cone", rangeMeters: 6, angleDeg: 60, directionDeg: 0 })
  };
  assert.equal(isPointIlluminatedByTokens(78, 50, scene, [coneToken], 960, 540, 48), true);
  assert.equal(isPointIlluminatedByTokens(57, 50, scene, [coneToken], 960, 540, 48), false);
});

test("snapPercentToBoardGridCell snaps to exact current grid cell centers in 2D and Maquete 2.5D", () => {
  const sw = 960;
  const sh = 540;
  // In Maquete 2.5D with gridStepPx=60, metrics divides board cleanly into whole columns & rows
  const m60 = computeAdaptiveBoardGridMetrics(sw, sh, 60, true, 54);
  const snap1 = snapPercentToBoardGridCell(10.2, 18.7, sw, sh, 60, true, 54);
  const expectedX1 = ((snap1.col + 0.5) * m60.cellW / sw) * 100;
  const expectedY1 = ((snap1.row + 0.5) * m60.cellH / sh) * 100;
  assert.ok(Math.abs(snap1.xPct - expectedX1) < 0.01);
  assert.ok(Math.abs(snap1.yPct - expectedY1) < 0.01);

  // Changing current grid size (60 -> 120) adapts cell centers to the new grid
  const m120 = computeAdaptiveBoardGridMetrics(sw, sh, 120, true, 54);
  const snap2 = snapPercentToBoardGridCell(10.2, 18.7, sw, sh, 120, true, 54);
  const expectedX2 = ((snap2.col + 0.5) * m120.cellW / sw) * 100;
  const expectedY2 = ((snap2.row + 0.5) * m120.cellH / sh) * 100;
  assert.ok(Math.abs(snap2.xPct - expectedX2) < 0.01);
  assert.ok(Math.abs(snap2.yPct - expectedY2) < 0.01);
  assert.notEqual(snap1.cellW, snap2.cellW);

  // 2D mode also snaps to cell center (col + 0.5) * cellW
  const snap2d = snapPercentToBoardGridCell(2.0, 2.0, sw, sh, 48, false, 54);
  assert.equal(snap2d.col, 0);
  assert.equal(snap2d.row, 0);
  assert.ok(Math.abs(snap2d.xPct - (24 / sw) * 100) < 0.01);
  assert.ok(Math.abs(snap2d.yPct - (24 / sh) * 100) < 0.01);
});

test("WASD and Arrow keys map directions with Maquete yaw and step cleanly along current grid", () => {
  // 2D / yaw 0
  assert.deepEqual(JSON.parse(JSON.stringify(resolveKeyboardTokenMoveDirection("w", false, 0))), { dx: 0, dy: -1 });
  assert.deepEqual(JSON.parse(JSON.stringify(resolveKeyboardTokenMoveDirection("ArrowUp", true, 0))), { dx: 0, dy: -1 });
  assert.deepEqual(JSON.parse(JSON.stringify(resolveKeyboardTokenMoveDirection("d", true, 0))), { dx: 1, dy: 0 });
  assert.deepEqual(JSON.parse(JSON.stringify(resolveKeyboardTokenMoveDirection("ArrowLeft", true, 0))), { dx: -1, dy: 0 });
  assert.deepEqual(JSON.parse(JSON.stringify(resolveKeyboardTokenMoveDirection("S", true, 0))), { dx: 0, dy: 1 });
  assert.equal(resolveKeyboardTokenMoveDirection("x", true, 0), null);

  // Yaw 90 deg rotates keyboard movement to match screen perspective
  assert.deepEqual(JSON.parse(JSON.stringify(resolveKeyboardTokenMoveDirection("d", true, 90))), { dx: 0, dy: -1 });
  assert.deepEqual(JSON.parse(JSON.stringify(resolveKeyboardTokenMoveDirection("w", true, 90))), { dx: -1, dy: 0 });

  // Stepping with snapToGrid=true advances exactly 1 cell center in Maquete 2.5D
  const start = snapPercentToBoardGridCell(30, 40, 960, 540, 60, true, 54);
  const movedRight = stepPercentByBoardGrid(start.xPct, start.yPct, 1, 0, 960, 540, 60, true, 54, true);
  assert.equal(movedRight.col, start.col + 1);
  assert.equal(movedRight.row, start.row);
  const movedDown = stepPercentByBoardGrid(movedRight.xPct, movedRight.yPct, 0, 1, 960, 540, 60, true, 54, true);
  assert.equal(movedDown.col, start.col + 1);
  assert.equal(movedDown.row, start.row + 1);
});

test("board, jogo, and repository wire 2.5D mist layer, light glow canvas, player light permissions, and WASD support", () => {
  const boardJs = fs.readFileSync(path.join(__dirname, "..", "web", "js", "board.js"), "utf8");
  const boardLayersJs = fs.readFileSync(path.join(__dirname, "..", "web", "js", "board_layers.js"), "utf8");
  const jogoJs = fs.readFileSync(path.join(__dirname, "..", "web", "js", "jogo.js"), "utf8");
  const repoTs = fs.readFileSync(path.join(__dirname, "..", "src", "db", "repository.ts"), "utf8");

  assert.match(boardJs, /renderBoardFogMistLayer\(scene\)/);
  assert.match(boardJs, /snapPercentToBoardGridCell\(/);
  assert.match(boardJs, /resolveKeyboardTokenMoveDirection\(/);
  assert.match(boardLayersJs, /id="boardLightGlowCanvas"/);
  assert.match(boardLayersJs, /id="boardFogMistLayer"/);
  assert.match(boardLayersJs, /setBoardFogType\('mist'\)/);
  assert.match(jogoJs, /id="boardFogMistLayer"/);
  assert.match(jogoJs, /id="boardLightGlowCanvas"/);
  assert.match(jogoJs, /isPointCoveredBySceneFog\(x,\s*y,\s*fogState,\s*game\.scene,\s*emitters/);
  assert.match(jogoJs, /resolveKeyboardTokenMoveDirection\(/);
  assert.match(jogoJs, /snapPercentToBoardGridCell\(/);
  assert.match(repoTs, /allowedPlayerFields\s*=\s*new Set\(\['x',\s*'y',\s*'light_json'\]\)/);
});

test("character-layer board_props act as lantern/lampião emitters, have right-click light menu, and move via WASD/Arrows", () => {
  const scene = { grid_size: 48, grid_meters: 1 };
  const fog = {
    enabled: true,
    baseMode: "covered",
    baseType: "mist",
    ops: []
  };
  const charProp = {
    id: 77,
    name: "Beatriz_Lemos",
    layer: "character",
    x: 40,
    y: 50,
    is_hidden: 0,
    light_json: JSON.stringify({ enabled: true, mode: "cone", rangeMeters: 6, angleDeg: 70, directionDeg: 0 })
  };

  // Point ahead in cone is illuminated and uncovered; point behind remains covered by mist
  assert.equal(isPointIlluminatedByTokens(55, 50, scene, [charProp], 960, 540, 48), true);
  assert.equal(isPointCoveredBySceneFog(55, 50, fog, scene, [charProp], 960, 540, 48), false);
  assert.equal(isPointCoveredBySceneFog(25, 50, fog, scene, [charProp], 960, 540, 48), true);

  // Perpendicular mist billows are cleared inside the prop's lantern cone
  const billows = computePerpendicularMistBillows(fog, scene, [charProp], 960, 540, 0, 48);
  const insideCone = billows.filter((b) => b.x > 43 && b.x < 60 && Math.abs(b.y - 50) < 4);
  assert.equal(insideCone.length, 0, "mist billows should be cleared inside Beatriz_Lemos cone");

  // Source wiring across frontend & backend
  const boardJs = fs.readFileSync(path.join(__dirname, "..", "web", "js", "board.js"), "utf8");
  const boardLayersJs = fs.readFileSync(path.join(__dirname, "..", "web", "js", "board_layers.js"), "utf8");
  const jogoJs = fs.readFileSync(path.join(__dirname, "..", "web", "js", "jogo.js"), "utf8");
  const schemaTs = fs.readFileSync(path.join(__dirname, "..", "src", "db", "schema.ts"), "utf8");
  const repoTs = fs.readFileSync(path.join(__dirname, "..", "src", "db", "repository.ts"), "utf8");

  assert.match(boardJs, /openTokenLightModal\(\$\{context\.id\},\s*'prop'\)/);
  assert.match(boardJs, /resolveActiveKeyboardBoardElement\(/);
  assert.match(boardJs, /entry\.layer === "character" && boardCanEditProp\(entry\)/);
  assert.match(boardLayersJs, /getSceneLightEmitters\(/);
  assert.match(boardLayersJs, /getAllSceneLightRawItems\(/);
  assert.match(jogoJs, /getAllJogoLightItems\(/);
  assert.match(jogoJs, /getControllableJogoActors\(/);
  assert.match(schemaTs, /lightJson:\s*text\('light_json'\)\.notNull\(\)\.default\('\{\}'\)/);
  assert.match(repoTs, /board_props:[\s\S]*?'light_json'/);
});

test("Biblioteca catalogs (D&D 2024 and Ordem II), filterLibraryEntries, and sheet integration with descriptions", () => {
  const catalogCtx = vm.createContext({ Math, Number, String, Array, Boolean, Object, Set, JSON });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "web", "js", "constants.js"), "utf8"), catalogCtx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "web", "js", "dnd_catalog.js"), "utf8"), catalogCtx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "web", "js", "workspace_helpers.js"), "utf8"), catalogCtx);
  const catalogs = vm.runInContext("({ ORDEM_ITEMS, ORDEM_RITUALS, DND_ITEMS, DND_SPELLS })", catalogCtx);

  assert.ok(Array.isArray(catalogs.ORDEM_ITEMS) && catalogs.ORDEM_ITEMS.length >= 20);
  assert.ok(Array.isArray(catalogs.ORDEM_RITUALS) && catalogs.ORDEM_RITUALS.length >= 20);
  assert.ok(Array.isArray(catalogs.DND_ITEMS) && catalogs.DND_ITEMS.length >= 20);
  assert.ok(Array.isArray(catalogs.DND_SPELLS) && catalogs.DND_SPELLS.length >= 25);

  for (const it of catalogs.ORDEM_ITEMS) {
    assert.ok(it.name && it.summary && it.summary.length > 10, `Ordem item missing summary: ${it.name}`);
  }
  for (const rt of catalogs.ORDEM_RITUALS) {
    assert.ok(rt.name && rt.element && rt.circle >= 1 && rt.summary && rt.summary.length > 10, `Ordem ritual missing fields: ${rt.name}`);
  }
  for (const it of catalogs.DND_ITEMS) {
    assert.ok(it.name && it.summary && it.summary.length > 10, `D&D item missing summary: ${it.name}`);
  }

  // Filtering test across accents and attributes
  const allOrdem = [
    ...catalogs.ORDEM_ITEMS.map((x) => ({ ...x, system: "ordem_v2", kind: "item" })),
    ...catalogs.ORDEM_RITUALS.map((x) => ({ ...x, system: "ordem_v2", kind: "spell", category: x.element }))
  ];
  const sangueCircle2 = filterLibraryEntries(allOrdem, {
    system: "ordem_v2",
    kind: "spell",
    category: "Sangue",
    level: "2"
  });
  assert.ok(sangueCircle2.length >= 1);
  assert.ok(sangueCircle2.every((r) => r.element === "Sangue" && r.circle === 2));

  const searchDecadencia = filterLibraryEntries(allOrdem, {
    system: "ordem_v2",
    query: "decadencia"
  });
  assert.ok(searchDecadencia.some((r) => r.name === "Decadência"));

  // Adding items & spells to D&D 2024 sheet preserves description and syncs legacy equipment lines
  const baseDnd = { system: "dnd_2024", equipment: ["Corda"], spells: [] };
  const dndSword = { ...catalogs.DND_ITEMS[0], system: "dnd_2024", kind: "item" };
  let updatedDnd = addLibraryEntryToSheetData(baseDnd, dndSword, "dnd_2024");
  updatedDnd = addLibraryEntryToSheetData(updatedDnd, dndSword, "dnd_2024");
  const dndEquip = getSheetEquipmentItems(updatedDnd, "dnd_2024");
  assert.equal(dndEquip.length, 2);
  assert.equal(dndEquip[1].name, dndSword.name);
  assert.equal(dndEquip[1].qty, 2);
  assert.equal(dndEquip[1].summary, dndSword.summary);
  assert.ok(updatedDnd.equipment.includes(`${dndSword.name} (2x)`));

  const fireball = { ...catalogs.DND_SPELLS.find((s) => s.id === "bola_fogo"), system: "dnd_2024", kind: "spell" };
  assert.ok(fireball && fireball.name === "Bola de Fogo");
  updatedDnd = addLibraryEntryToSheetData(updatedDnd, fireball, "dnd_2024");
  const dndSpells = getSheetRitualsOrSpells(updatedDnd, "dnd_2024");
  assert.equal(dndSpells.length, 1);
  assert.equal(dndSpells[0].name, fireball.name);
  assert.equal(dndSpells[0].summary, fireball.summary);

  // Adding items & rituals to Ordem II sheet preserves description and syncs legacy inventoryLines
  const baseOrdem = { system: "ordem_v2", inventoryLines: ["Lanterna", "", ""] };
  const ordemItem = { ...catalogs.ORDEM_ITEMS[0], system: "ordem_v2", kind: "item" };
  const ordemRitual = { ...catalogs.ORDEM_RITUALS[0], system: "ordem_v2", kind: "spell" };
  let updatedOrdem = addLibraryEntryToSheetData(baseOrdem, ordemItem, "ordem_v2");
  updatedOrdem = addLibraryEntryToSheetData(updatedOrdem, ordemRitual, "ordem_v2");
  const ordemItems = getSheetEquipmentItems(updatedOrdem, "ordem_v2");
  const ordemRituals = getSheetRitualsOrSpells(updatedOrdem, "ordem_v2");
  assert.equal(ordemItems.length, 2);
  assert.equal(ordemItems[1].summary, ordemItem.summary);
  assert.equal(updatedOrdem.inventoryLines.length, 18);
  assert.equal(updatedOrdem.inventoryLines[1], ordemItem.name);
  assert.equal(ordemRituals.length, 1);
  assert.equal(ordemRituals[0].name, ordemRitual.name);
  assert.equal(ordemRituals[0].summary, ordemRitual.summary);

  // Source wiring checks
  const indexHtml = fs.readFileSync(path.join(__dirname, "..", "web", "index.html"), "utf8");
  const navJs = fs.readFileSync(path.join(__dirname, "..", "web", "js", "navigation.js"), "utf8");
  const sheetsJs = fs.readFileSync(path.join(__dirname, "..", "web", "js", "sheets.js"), "utf8");
  const schemaTs = fs.readFileSync(path.join(__dirname, "..", "src", "db", "schema.ts"), "utf8");
  const repoTs = fs.readFileSync(path.join(__dirname, "..", "src", "db", "repository.ts"), "utf8");

  assert.match(indexHtml, /id="navLibraryBtn"/);
  assert.match(indexHtml, /src="js\/library\.js"/);
  assert.match(navJs, /renderLibraryWorkspace\(\)/);
  assert.match(sheetsJs, /openSheetLibraryPickerModal\(/);
  assert.match(schemaTs, /pgTable\('library_entries'/);
  assert.match(repoTs, /routePath === '\/api\/library_entries'/);
});

