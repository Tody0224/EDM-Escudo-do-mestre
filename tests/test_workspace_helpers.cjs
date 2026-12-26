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
  clampBoardContextMenuPosition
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
  assert.match(main.innerHTML, /class="board-token\s+is-hidden"/);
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
  assert.match(main.innerHTML, /z-index:90;/);
  assert.match(main.innerHTML, /z-index:111;/);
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
