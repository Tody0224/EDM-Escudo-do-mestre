const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const rootDir = path.join(__dirname, "..");
const webJsDir = path.join(rootDir, "web", "js");

function loadWorkspaceHelpers() {
  const ctx = vm.createContext({ Math, Number, String, Array, Boolean, Object, Set, JSON });
  vm.runInContext(fs.readFileSync(path.join(webJsDir, "workspace_helpers.js"), "utf8"), ctx);
  return ctx;
}

test("web/js contains zero blocking alert(), confirm(), or prompt() calls", () => {
  const files = fs.readdirSync(webJsDir).filter((f) => f.endsWith(".js"));
  for (const file of files) {
    const src = fs.readFileSync(path.join(webJsDir, file), "utf8");
    assert.doesNotMatch(src, /(?<![.\w])alert\(/, `Found blocking alert() in ${file}`);
    assert.doesNotMatch(src, /(?<![.\w])confirm\(/, `Found blocking confirm() in ${file}`);
    assert.doesNotMatch(src, /(?<![.\w])prompt\(/, `Found blocking prompt() in ${file}`);
  }
});

test("global account, theme toggle, and logout controls exist in topbar outside leftSidebar", () => {
  const html = fs.readFileSync(path.join(rootDir, "web", "index.html"), "utf8");
  const mainStart = html.indexOf("<main>");
  assert.ok(mainStart > 0);
  const mainHtml = html.slice(mainStart);
  assert.match(mainHtml, /id="topAccountMenu"/);
  assert.match(mainHtml, /id="topThemeToggleBtn"/);
  assert.match(mainHtml, /id="topLogoutBtn"/);
  assert.doesNotMatch(mainHtml, /&laquo;\s*Arquivo/);
});

test("UI copy avoids leaked English labels and technical jargon", () => {
  const combatJs = fs.readFileSync(path.join(webJsDir, "combat.js"), "utf8");
  const notesJs = fs.readFileSync(path.join(webJsDir, "campaign_notes.js"), "utf8");
  const hubJs = fs.readFileSync(path.join(webJsDir, "campaigns_hub.js"), "utf8");
  const rulesJs = fs.readFileSync(path.join(webJsDir, "rules_reference.js"), "utf8");

  assert.doesNotMatch(combatJs, /\+ Add/);
  assert.doesNotMatch(combatJs, /placeholder="Δ"/);
  assert.doesNotMatch(combatJs, /Init \$\{/);
  assert.doesNotMatch(notesJs, /Painéis \(4\)/);
  assert.doesNotMatch(hubJs, /Importar JSON/);
  assert.doesNotMatch(rulesJs, /Magias \(SRD\)/);
});

test("2.5D diorama camera uses unified CSS custom properties read by JS unprojection", () => {
  const boardCss = fs.readFileSync(path.join(rootDir, "web", "css", "board.css"), "utf8");
  const helpersJs = fs.readFileSync(path.join(webJsDir, "workspace_helpers.js"), "utf8");
  const boardJs = fs.readFileSync(path.join(webJsDir, "board.js"), "utf8");

  assert.match(boardCss, /--board-diorama-perspective:\s*1180px;/);
  assert.match(boardCss, /--board-diorama-scale:\s*0\.86;/);
  assert.match(boardCss, /scale\(var\(--board-diorama-scale,\s*0\.86\)\)/);
  assert.match(helpersJs, /getPropertyValue\?\.\("--board-diorama-scale"\)/);
  assert.match(boardJs, /id="boardDioramaTiltLabel"/);
  assert.match(boardJs, /Visão padrão/);
});

test("character creation helpers handle Standard Array swaps, Point Buy limits, Dwarf HP, Passive Perception, NEX parsing, and personal routes", () => {
  const ctx = loadWorkspaceHelpers();

  // Standard Array swap keeps all 6 unique values
  const swapped = ctx.assignDndStandardArrayScore(
    { FOR: 15, DES: 14, CON: 13, INT: 12, SAB: 10, CAR: 8 },
    "INT",
    15
  );
  assert.equal(swapped.INT, 15);
  assert.equal(swapped.FOR, 12);

  // Point Buy blocks exceeding 27 pts
  const pbBase = { FOR: 15, DES: 15, CON: 15, INT: 8, SAB: 8, CAR: 8 }; // 27 pts
  const pbOver = ctx.adjustDndPointBuyScore(pbBase, "INT", 1);
  assert.equal(pbOver.changed, false);
  assert.equal(pbOver.spent, 27);
  const pbDown = ctx.adjustDndPointBuyScore(pbBase, "FOR", -1);
  assert.equal(pbDown.changed, true);
  assert.equal(pbDown.scores.FOR, 14);
  assert.equal(pbDown.spent, 25);

  // Dwarf +1 HP/level + Passive Perception
  const dwarf = ctx.computeDndSheetDerived(
    {
      level: 3,
      classId: "guerreiro",
      speciesId: "anao",
      abilityScores: { FOR: 15, DES: 10, CON: 14, INT: 10, SAB: 12, CAR: 8 },
      skillProfs: ["Percepção"]
    },
    {
      classes: [{ id: "guerreiro", hitDie: 10, saves: ["FOR", "CON"] }],
      skills: [{ key: "Percepção", attr: "SAB" }]
    }
  );
  // Lv1: 10 + 2 = 12; Lv2-3: 2 * (6 + 2) = 16; Dwarf: +3 => 31
  assert.equal(dwarf.suggestedMaxHp, 31);
  assert.equal(dwarf.passivePerception, 13); // 10 + 1 (SAB) + 2 (prof)

  // Ordem NEX-only parsing ("15%" => level 3, not 15)
  const ordemNex = ctx.computeOrdemSheetDerived({
    attrFisico: "d6",
    attrMente: "d6",
    attrEmocao: "d6",
    nivelNex: "15%"
  });
  assert.equal(ordemNex.level, 3);

  // Personal character hash routes preserve context across reloads
  assert.deepEqual(
    JSON.parse(JSON.stringify(ctx.parseSheetRouteHash("#meus-personagens/99"))),
    { mode: "edit", agentId: 99, step: null, context: "personal" }
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(ctx.parseSheetRouteHash("#meus-personagens/99/imprimir"))),
    { mode: "print", agentId: 99, step: null, context: "personal" }
  );
});

test("A4 PDF pagination plans 2 or 3 pages cleanly and includes upgraded sheet sections", () => {
  const ctx = loadWorkspaceHelpers();
  const compactPlan = ctx.planA4PrintPages({ spells: [{ name: "Luz" }], equipmentItems: [{ name: "Corda" }] }, true);
  assert.equal(compactPlan.totalPages, 2);
  assert.equal(compactPlan.needsCompendiumPage, false);

  const bigPlan = ctx.planA4PrintPages({
    spells: [1, 2, 3, 4, 5, 6].map((n) => ({ name: `Magia ${n}` })),
    equipmentItems: []
  }, true);
  assert.equal(bigPlan.totalPages, 3);
  assert.equal(bigPlan.needsCompendiumPage, true);

  const printJs = fs.readFileSync(path.join(webJsDir, "sheets_print.js"), "utf8");
  assert.match(printJs, /PERC\. PASS\./);
  assert.match(printJs, /Inspiração Heroica/);
  assert.match(printJs, /Testes contra a Morte/);
  assert.match(printJs, /ATAQUES &amp; ARMAS/);
  assert.match(printJs, /toggleA4PortraitColorMode/);
  assert.match(printJs, /renderA4CompendiumPage/);
});
