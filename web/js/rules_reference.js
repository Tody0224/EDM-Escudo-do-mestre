// =========================================================================
// ABA: COMPÊNDIO DE REGRAS MULTISSISTEMA (ORDEM PARANORMAL II & D&D 2024)
// =========================================================================
function normalizeRuleText(str) {
  return String(str ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function getRuleSearchTokens(query) {
  const norm = normalizeRuleText(query).trim();
  if (!norm) return [];
  return norm.split(/\s+/).filter(Boolean);
}

function matchesRuleTokens(text, tokens) {
  if (!tokens || tokens.length === 0) return true;
  const hay = normalizeRuleText(text);
  return tokens.every((t) => hay.includes(t));
}

function highlightRuleText(rawText, tokens) {
  const str = String(rawText ?? "");
  if (!tokens || tokens.length === 0 || !str) return esc(str);

  const normChars = [];
  const origStarts = [];
  const origEnds = [];

  let idx = 0;
  for (const ch of str) {
    const chLen = ch.length;
    const stripped = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    for (let j = 0; j < stripped.length; j++) {
      normChars.push(stripped[j]);
      origStarts.push(idx);
      origEnds.push(idx + chLen);
    }
    idx += chLen;
  }

  const normStr = normChars.join("");
  const ranges = [];

  for (const tok of tokens) {
    if (!tok) continue;
    let pos = 0;
    while (pos <= normStr.length - tok.length) {
      const found = normStr.indexOf(tok, pos);
      if (found === -1) break;
      ranges.push([origStarts[found], origEnds[found + tok.length - 1]]);
      pos = found + tok.length;
    }
  }

  if (ranges.length === 0) return esc(str);

  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [ranges[0]];
  for (let i = 1; i < ranges.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = ranges[i];
    if (curr[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], curr[1]);
    } else {
      merged.push(curr);
    }
  }

  let out = "";
  let cursor = 0;
  for (const [s, e] of merged) {
    if (s > cursor) out += esc(str.slice(cursor, s));
    out += `<mark class="rules-highlight">${esc(str.slice(s, e))}</mark>`;
    cursor = e;
  }
  if (cursor < str.length) out += esc(str.slice(cursor));
  return out;
}

function getEffectiveRulesSystem() {
  if (state.rulesSystemOverride === "dnd_2024" || state.rulesSystemOverride === "ordem_v2") {
    return state.rulesSystemOverride;
  }
  return getActiveCampaignSystem();
}

function getRulesCompendiumForSystem(sys) {
  if (sys === "dnd_2024") {
    return typeof DND_RULES_COMPENDIUM !== "undefined" ? DND_RULES_COMPENDIUM : [];
  }
  return typeof ORDEM_RULES_COMPENDIUM !== "undefined" ? ORDEM_RULES_COMPENDIUM : [];
}

function getRulesCategoriesForSystem(sys) {
  const compendium = getRulesCompendiumForSystem(sys);
  const cats = ["Todas", ...new Set(compendium.map((sec) => sec.category))];
  if (sys === "dnd_2024" && !cats.includes("Magias (SRD)")) {
    cats.push("Magias (SRD)");
  }
  return cats;
}

function getFilteredRuleEntries(sys = getEffectiveRulesSystem()) {
  const compendium = getRulesCompendiumForSystem(sys);
  const tokens = getRuleSearchTokens(state.rulesSearchQuery);
  const expandedMap = state.rulesExpandedSections || {};
  const activeCat = state.rulesCategoryFilter || "Todas";

  if (activeCat === "Magias (SRD)") return [];

  return compendium.map((sec) => {
    const matchCat = activeCat === "Todas" || sec.category === activeCat;
    if (!matchCat) return null;

    const blocks = Array.isArray(sec.blocks) ? sec.blocks : [];
    const table = sec.table || null;

    if (tokens.length === 0) {
      return { sec, blocks, table, hiddenCount: 0, isExpanded: false };
    }

    const headerText = `${sec.category} ${sec.title} ${sec.summary}`;
    const headerMatches = matchesRuleTokens(headerText, tokens);

    const totalItems =
      blocks.reduce((acc, b) => acc + (b.items?.length || 0), 0) +
      (table ? table.rows.length : 0);

    const filteredBlocks = [];
    for (const blk of blocks) {
      const subMatches = matchesRuleTokens(`${sec.title} ${blk.subtitle}`, tokens);
      if (subMatches) {
        filteredBlocks.push(blk);
      } else {
        const matchedItems = (blk.items || []).filter((it) =>
          matchesRuleTokens(`${sec.category} ${sec.title} ${blk.subtitle} ${it}`, tokens)
        );
        if (matchedItems.length > 0) {
          filteredBlocks.push({ subtitle: blk.subtitle, items: matchedItems });
        }
      }
    }

    let filteredTable = null;
    if (table) {
      const tableHeaderMatches = matchesRuleTokens(`${sec.title} ${table.headers.join(" ")}`, tokens);
      if (tableHeaderMatches) {
        filteredTable = table;
      } else {
        const matchedRows = table.rows.filter((row) =>
          matchesRuleTokens(`${sec.category} ${sec.title} ${row.join(" ")}`, tokens)
        );
        if (matchedRows.length > 0) {
          filteredTable = { headers: table.headers, rows: matchedRows };
        }
      }
    }

    const hasSpecificMatches = filteredBlocks.length > 0 || filteredTable !== null;
    if (!headerMatches && !hasSpecificMatches) return null;

    const isExpanded = Boolean(expandedMap[sec.id]);
    if (isExpanded || !hasSpecificMatches) {
      return { sec, blocks, table, hiddenCount: 0, isExpanded };
    }

    const shownItems =
      filteredBlocks.reduce((acc, b) => acc + (b.items?.length || 0), 0) +
      (filteredTable ? filteredTable.rows.length : 0);
    const hiddenCount = Math.max(0, totalItems - shownItems);

    return { sec, blocks: filteredBlocks, table: filteredTable, hiddenCount, isExpanded: false };
  }).filter(Boolean);
}

function getFilteredRulesSpells(sys = getEffectiveRulesSystem()) {
  if (sys !== "dnd_2024" || typeof DND_SPELLS === "undefined") return [];
  return filterDndSpells(DND_SPELLS, {
    query: state.rulesSearchQuery,
    level: state.rulesSpellLevel,
    school: state.rulesSpellSchool,
    className: state.rulesSpellClass,
    concentrationOnly: Boolean(state.rulesSpellConc),
    ritualOnly: Boolean(state.rulesSpellRitual)
  });
}

function hasActiveSpellFacets() {
  return (
    state.rulesSpellLevel !== "all" ||
    state.rulesSpellSchool !== "all" ||
    state.rulesSpellClass !== "all" ||
    Boolean(state.rulesSpellConc) ||
    Boolean(state.rulesSpellRitual)
  );
}

function renderDndSpellFilterBar() {
  const schools = typeof DND_SPELL_SCHOOLS !== "undefined" ? DND_SPELL_SCHOOLS : [];
  const casterClasses = ["Bardo", "Bruxo", "Clérigo", "Druida", "Feiticeiro", "Guardião", "Mago", "Paladino"];
  const levelOpts = [
    { value: "all", label: "Todos os círculos" },
    { value: "0", label: "Truques (0)" },
    { value: "1", label: "1º círculo" },
    { value: "2", label: "2º círculo" },
    { value: "3", label: "3º círculo" },
    { value: "4", label: "4º círculo" },
    { value: "5", label: "5º círculo" },
    { value: "6", label: "6º círculo" },
    { value: "7", label: "7º círculo" },
    { value: "8", label: "8º círculo" },
    { value: "9", label: "9º círculo" }
  ];

  return `
    <div class="rules-spell-filter-bar" role="region" aria-label="Filtros de magias">
      <div class="rules-filter-field">
        <label for="spellLevelFilter">Círculo</label>
        <select id="spellLevelFilter" onchange="setRulesSpellFacet('rulesSpellLevel', this.value)">
          ${levelOpts.map((opt) => `
            <option value="${opt.value}" ${String(state.rulesSpellLevel) === opt.value ? "selected" : ""}>${opt.label}</option>
          `).join("")}
        </select>
      </div>

      <div class="rules-filter-field">
        <label for="spellSchoolFilter">Escola</label>
        <select id="spellSchoolFilter" onchange="setRulesSpellFacet('rulesSpellSchool', this.value)">
          <option value="all" ${state.rulesSpellSchool === "all" ? "selected" : ""}>Todas</option>
          ${schools.map((sch) => `
            <option value="${esc(sch)}" ${state.rulesSpellSchool === sch ? "selected" : ""}>${esc(sch)}</option>
          `).join("")}
        </select>
      </div>

      <div class="rules-filter-field">
        <label for="spellClassFilter">Classe</label>
        <select id="spellClassFilter" onchange="setRulesSpellFacet('rulesSpellClass', this.value)">
          <option value="all" ${state.rulesSpellClass === "all" ? "selected" : ""}>Todas</option>
          ${casterClasses.map((cls) => `
            <option value="${esc(cls)}" ${state.rulesSpellClass === cls ? "selected" : ""}>${esc(cls)}</option>
          `).join("")}
        </select>
      </div>

      <div class="rules-filter-toggles">
        <label class="rules-check-label">
          <input type="checkbox" ${state.rulesSpellConc ? "checked" : ""} onchange="setRulesSpellFacet('rulesSpellConc', this.checked)" />
          <span>Concentração</span>
        </label>
        <label class="rules-check-label">
          <input type="checkbox" ${state.rulesSpellRitual ? "checked" : ""} onchange="setRulesSpellFacet('rulesSpellRitual', this.checked)" />
          <span>Ritual</span>
        </label>
        ${hasActiveSpellFacets() ? `
          <button type="button" class="icon-btn" onclick="resetRulesSpellFacets()">Limpar filtros</button>
        ` : ""}
      </div>
    </div>
  `;
}

function renderDndSpellsSectionHtml(spells, tokens) {
  const hl = (txt) => highlightRuleText(txt, tokens);
  const spellLevelLabel = (lvl) => (Number(lvl) === 0 ? "Truque" : `${lvl}º círculo`);

  return `
    <section class="rules-card rules-spells-panel" id="rule_dnd_spells">
      <div class="rules-card-head">
        <div>
          <div class="rules-card-kicker mono">Magias (SRD 5.2) · <span class="tabular">${spells.length}</span> ${spells.length === 1 ? "magia" : "magias"}</div>
          <h3 class="rules-card-title">Catálogo de Magias D&amp;D 2024</h3>
        </div>
        <p class="rules-card-summary">Filtre por círculo, escola, classe, concentração ou ritual.</p>
      </div>

      ${renderDndSpellFilterBar()}

      ${spells.length === 0 ? `
        <div class="rules-inline-empty">
          Nenhuma magia corresponde aos filtros atuais.
          <button type="button" class="icon-btn" onclick="resetRulesSpellFacets()">Limpar filtros de magias</button>
        </div>
      ` : `
        <div class="rules-spell-list">
          ${spells.map((sp) => {
            const metaParts = [
              spellLevelLabel(sp.level),
              sp.school,
              sp.time,
              sp.range
            ];
            if (sp.conc) metaParts.push("Concentração");
            if (sp.ritual) metaParts.push("Ritual");
            return `
              <article class="rules-spell-row">
                <div class="rules-spell-row-head">
                  <strong class="rules-spell-name">${hl(sp.name)}</strong>
                  <span class="rules-spell-classes">${hl((sp.classes || []).join(", "))}</span>
                </div>
                <div class="rules-spell-meta mono tabular">${hl(metaParts.join(" · "))}</div>
                <p class="rules-spell-desc">${hl(sp.summary)}</p>
              </article>
            `;
          }).join("")}
        </div>
      `}
    </section>
  `;
}

function renderRuleSectionCard(entry, tokens) {
  const { sec, blocks, table, hiddenCount, isExpanded } = entry;
  const hl = (txt) => highlightRuleText(txt, tokens);

  return `
    <section class="rules-card" id="rule_${esc(sec.id)}">
      <div class="rules-card-head">
        <div class="rules-card-title-group">
          <div class="rules-card-kicker mono">${hl(sec.category)}</div>
          <h3 class="rules-card-title">${hl(sec.title)}</h3>
        </div>
        <div class="rules-card-head-right">
          ${hiddenCount > 0 ? `
            <button type="button" class="icon-btn" onclick="toggleRuleSectionExpand('${esc(sec.id)}')">
              Mostrar seção (+${hiddenCount})
            </button>
          ` : (isExpanded && tokens.length > 0 ? `
            <button type="button" class="icon-btn" onclick="toggleRuleSectionExpand('${esc(sec.id)}')">
              Só correspondências
            </button>
          ` : "")}
        </div>
      </div>

      <p class="rules-card-summary">${hl(sec.summary)}</p>

      ${blocks.length > 0 ? `
        <div class="rules-blocks-grid ${blocks.length === 1 ? "single-col" : ""}">
          ${blocks.map((blk) => `
            <div class="rules-block-item">
              <h4 class="rules-block-title">${hl(blk.subtitle)}</h4>
              <ul class="rules-block-list">
                ${(blk.items || []).map((it) => `<li>${hl(it)}</li>`).join("")}
              </ul>
            </div>
          `).join("")}
        </div>
      ` : ""}

      ${table ? `
        <div class="rules-table-wrap">
          <table class="rules-table tabular">
            <thead>
              <tr>
                ${table.headers.map((h) => `<th>${hl(h)}</th>`).join("")}
              </tr>
            </thead>
            <tbody>
              ${table.rows.map((row) => `
                <tr>
                  ${row.map((cell, cIdx) => `
                    <td class="${cIdx === 0 ? "rules-table-key" : ""}">${hl(cell)}</td>
                  `).join("")}
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      ` : ""}
    </section>
  `;
}

function getRulesResultsCountLabel(sys, entries, spells, showSpells) {
  const activeCat = state.rulesCategoryFilter || "Todas";
  if (activeCat === "Magias (SRD)") {
    return `${spells.length} ${spells.length === 1 ? "magia" : "magias"}`;
  }
  const topicText = `${entries.length} ${entries.length === 1 ? "tópico" : "tópicos"}`;
  if (sys === "dnd_2024" && showSpells && (state.rulesSearchQuery.trim() || hasActiveSpellFacets())) {
    return `${topicText} · ${spells.length} ${spells.length === 1 ? "magia" : "magias"}`;
  }
  return topicText;
}

function renderRulesCardsHtml(sys = getEffectiveRulesSystem()) {
  const entries = getFilteredRuleEntries(sys);
  const tokens = getRuleSearchTokens(state.rulesSearchQuery);
  const activeCat = state.rulesCategoryFilter || "Todas";
  const showSpells = sys === "dnd_2024" && (
    activeCat === "Magias (SRD)" ||
    (activeCat === "Todas" && (tokens.length > 0 || hasActiveSpellFacets()))
  );
  const spells = showSpells ? getFilteredRulesSpells(sys) : [];

  if (activeCat === "Magias (SRD)") {
    return renderDndSpellsSectionHtml(spells, tokens);
  }

  if (entries.length === 0 && spells.length === 0) {
    const isCatFiltered = activeCat !== "Todas";
    return `
      <div class="empty-state rules-empty-state">
        <h2>Nenhuma regra encontrada</h2>
        <p>
          Nenhum conteúdo corresponde a <strong>"${esc(state.rulesSearchQuery)}"</strong>
          ${isCatFiltered ? `em <strong>${esc(activeCat)}</strong>` : ""}.
        </p>
        <div class="rules-empty-actions">
          ${isCatFiltered ? `
            <button type="button" class="primary" onclick="setRulesCategory('Todas')">Buscar em todas as categorias</button>
          ` : ""}
          <button type="button" class="${isCatFiltered ? "icon-btn" : "primary"}" onclick="clearRulesSearch()">Limpar busca</button>
        </div>
      </div>
    `;
  }

  const parts = entries.map((entry) => renderRuleSectionCard(entry, tokens));
  if (showSpells && (spells.length > 0 || hasActiveSpellFacets())) {
    parts.unshift(renderDndSpellsSectionHtml(spells, tokens));
  }
  return parts.join("");
}

function renderRulesReferenceWorkspace() {
  const main = $("mainWorkspace");
  if (!main) return;
  const sys = getEffectiveRulesSystem();
  const categories = getRulesCategoriesForSystem(sys);
  if (!categories.includes(state.rulesCategoryFilter)) {
    state.rulesCategoryFilter = "Todas";
  }

  const entries = getFilteredRuleEntries(sys);
  const tokens = getRuleSearchTokens(state.rulesSearchQuery);
  const showSpells = sys === "dnd_2024" && (
    state.rulesCategoryFilter === "Magias (SRD)" ||
    (state.rulesCategoryFilter === "Todas" && (tokens.length > 0 || hasActiveSpellFacets()))
  );
  const spells = showSpells ? getFilteredRulesSpells(sys) : [];
  const countLabel = getRulesResultsCountLabel(sys, entries, spells, showSpells);

  const compendium = getRulesCompendiumForSystem(sys);
  const getCatCount = (cat) => {
    if (cat === "Todas") {
      return compendium.length + (sys === "dnd_2024" && typeof DND_SPELLS !== "undefined" ? 1 : 0);
    }
    if (cat === "Magias (SRD)") {
      return typeof DND_SPELLS !== "undefined" ? DND_SPELLS.length : 0;
    }
    return compendium.filter((sec) => sec.category === cat).length;
  };

  preserveScrollAround(() => {
    main.innerHTML = `
      <div class="rules-workspace">
        <header class="rules-topbar">
          <div class="rules-topbar-left">
            <div class="rules-system-switch" role="tablist" aria-label="Sistema de regras">
              <button
                type="button"
                role="tab"
                aria-selected="${sys === "ordem_v2"}"
                class="rules-sys-btn ${sys === "ordem_v2" ? "active" : ""}"
                onclick="setRulesSystem('ordem_v2')"
              >Ordem Paranormal II</button>
              <button
                type="button"
                role="tab"
                aria-selected="${sys === "dnd_2024"}"
                class="rules-sys-btn ${sys === "dnd_2024" ? "active" : ""}"
                onclick="setRulesSystem('dnd_2024')"
              >D&amp;D 2024 (SRD 5.2)</button>
            </div>
            <span id="rulesMatchCounter" class="rules-match-count mono tabular">${esc(countLabel)}</span>
          </div>

          <div class="rules-search-group">
            <input
              id="rulesSearchInput"
              type="search"
              class="rules-search-input"
              aria-label="Buscar regras"
              placeholder="${sys === "dnd_2024" ? "Buscar regra, condição, maestria, magia..." : "Buscar regra, perícia, lesão, pavor..."}"
              value="${esc(state.rulesSearchQuery)}"
              oninput="updateRulesSearch(this.value)"
            />
            <button
              id="rulesClearSearchBtn"
              type="button"
              class="icon-btn ${state.rulesSearchQuery ? "" : "hidden"}"
              onclick="clearRulesSearch()"
            >Limpar</button>
          </div>
        </header>

        <div class="rules-body-layout">
          <nav class="rules-cat-nav" aria-label="Categorias de regras">
            ${categories.map((cat) => `
              <button
                type="button"
                class="rules-cat-btn ${state.rulesCategoryFilter === cat ? "active" : ""}"
                onclick="setRulesCategory('${esc(cat)}')"
              >
                <span class="rules-cat-name">${esc(cat)}</span>
                <span class="rules-cat-num mono tabular">${getCatCount(cat)}</span>
              </button>
            `).join("")}
          </nav>

          <div class="rules-content-scroll" id="rulesScrollBody">
            <div class="rules-content-inner">
              ${renderRulesCardsHtml(sys)}
            </div>
          </div>
        </div>
      </div>
    `;
  }, { keepSceneScroll: true, keepSheetsScroll: true, keepSidebarScroll: false, keepDiceScroll: false });
}

function setRulesSystem(sys) {
  state.rulesSystemOverride = sys === "dnd_2024" ? "dnd_2024" : "ordem_v2";
  state.rulesCategoryFilter = "Todas";
  state.rulesExpandedSections = {};
  updateTopBreadcrumb();
  renderRulesReferenceWorkspace();
}

function setRulesCategory(cat) {
  state.rulesCategoryFilter = cat;
  renderRulesReferenceWorkspace();
}

function setRulesSpellFacet(key, value) {
  state[key] = value;
  const sys = getEffectiveRulesSystem();
  const inner = document.querySelector(".rules-content-inner");
  const counterEl = $("rulesMatchCounter");
  const entries = getFilteredRuleEntries(sys);
  const spells = getFilteredRulesSpells(sys);
  if (counterEl) {
    counterEl.textContent = getRulesResultsCountLabel(sys, entries, spells, true);
  }
  if (inner) {
    preserveScrollAround(() => {
      inner.innerHTML = renderRulesCardsHtml(sys);
    }, { keepSceneScroll: true, keepSheetsScroll: true, keepSidebarScroll: false, keepDiceScroll: false });
  } else {
    renderRulesReferenceWorkspace();
  }
}

function resetRulesSpellFacets() {
  state.rulesSpellLevel = "all";
  state.rulesSpellSchool = "all";
  state.rulesSpellClass = "all";
  state.rulesSpellConc = false;
  state.rulesSpellRitual = false;
  renderRulesReferenceWorkspace();
}

function toggleRuleSectionExpand(secId) {
  if (!state.rulesExpandedSections) state.rulesExpandedSections = {};
  state.rulesExpandedSections[secId] = !state.rulesExpandedSections[secId];
  const inner = document.querySelector(".rules-content-inner");
  if (inner) {
    preserveScrollAround(() => {
      inner.innerHTML = renderRulesCardsHtml();
    }, { keepSceneScroll: true, keepSheetsScroll: true, keepSidebarScroll: false, keepDiceScroll: false });
  } else {
    renderRulesReferenceWorkspace();
  }
}

function updateRulesSearch(val) {
  state.rulesSearchQuery = val;
  state.rulesExpandedSections = {};
  const sys = getEffectiveRulesSystem();
  const inner = document.querySelector(".rules-content-inner");
  const clearBtn = $("rulesClearSearchBtn");
  const counterEl = $("rulesMatchCounter");

  if (clearBtn) {
    clearBtn.classList.toggle("hidden", !val);
  }
  const entries = getFilteredRuleEntries(sys);
  const showSpells = sys === "dnd_2024" && (
    state.rulesCategoryFilter === "Magias (SRD)" ||
    (state.rulesCategoryFilter === "Todas" && (Boolean(val.trim()) || hasActiveSpellFacets()))
  );
  const spells = showSpells ? getFilteredRulesSpells(sys) : [];
  if (counterEl) {
    counterEl.textContent = getRulesResultsCountLabel(sys, entries, spells, showSpells);
  }
  if (inner) {
    preserveScrollAround(() => {
      inner.innerHTML = renderRulesCardsHtml(sys);
    }, { keepSceneScroll: true, keepSheetsScroll: true, keepSidebarScroll: false, keepDiceScroll: false });
  } else {
    renderRulesReferenceWorkspace();
  }
}

function clearRulesSearch() {
  state.rulesSearchQuery = "";
  state.rulesExpandedSections = {};
  const input = $("rulesSearchInput");
  if (input) input.value = "";
  updateRulesSearch("");
}
