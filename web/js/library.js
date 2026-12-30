// =========================================================================
// BIBLIOTECA COMPARTILHADA DE ITENS & MAGIAS / RITUAIS (ORDEM II E D&D 2024)
// =========================================================================

function parseLibraryMetaJson(raw) {
  if (!raw) return {};
  if (typeof raw === "object") return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function normalizeCustomLibraryRow(row) {
  if (!row || typeof row !== "object") return null;
  const sys = normalizeLibrarySystemClient(row.system);
  const kind = normalizeLibraryKindClient(row.kind);
  const meta = parseLibraryMetaJson(row.meta_json);
  return {
    entryKey: `custom_${row.id}`,
    id: `custom_${row.id}`,
    customId: Number(row.id),
    isCustom: true,
    system: sys,
    kind,
    name: String(row.name || "").trim(),
    category: String(row.category || (kind === "spell" ? (sys === "ordem_v2" ? "Medo" : "Evocação") : "Equipamento")).trim(),
    element: sys === "ordem_v2" && kind === "spell" ? String(meta.element || row.category || "Medo") : "",
    school: sys === "dnd_2024" && kind === "spell" ? String(meta.school || row.category || "") : "",
    circle: sys === "ordem_v2" && kind === "spell" ? (Number(meta.circle) || 1) : undefined,
    level: sys === "dnd_2024" && kind === "spell" ? (meta.level !== undefined ? Number(meta.level) : 0) : undefined,
    meta: String(meta.meta || ""),
    cost: String(meta.cost || ""),
    weight: String(meta.weight || ""),
    exec: String(meta.exec || ""),
    time: String(meta.time || ""),
    range: String(meta.range || ""),
    duration: String(meta.duration || ""),
    conc: Boolean(meta.conc),
    ritual: Boolean(meta.ritual),
    classes: Array.isArray(meta.classes) ? meta.classes : [],
    summary: String(row.summary || "").trim()
  };
}

function getAllLibraryEntries(systemFilter = "all") {
  const customEntries = (state.library_entries || [])
    .map(normalizeCustomLibraryRow)
    .filter(Boolean)
    .reverse();

  const ordemItems = (typeof ORDEM_ITEMS !== "undefined" ? ORDEM_ITEMS : []).map((it) => ({
    ...it,
    entryKey: `builtin_ordem_item_${it.id}`,
    system: "ordem_v2",
    kind: "item",
    isCustom: false
  }));

  const ordemRituals = (typeof ORDEM_RITUALS !== "undefined" ? ORDEM_RITUALS : []).map((rt) => ({
    ...rt,
    entryKey: `builtin_ordem_ritual_${rt.id}`,
    system: "ordem_v2",
    kind: "spell",
    category: rt.element || "Medo",
    isCustom: false
  }));

  const dndItems = (typeof DND_ITEMS !== "undefined" ? DND_ITEMS : []).map((it) => ({
    ...it,
    entryKey: `builtin_dnd_item_${it.id}`,
    system: "dnd_2024",
    kind: "item",
    isCustom: false
  }));

  const dndSpells = (typeof DND_SPELLS !== "undefined" ? DND_SPELLS : []).map((sp) => ({
    ...sp,
    entryKey: `builtin_dnd_spell_${sp.id}`,
    system: "dnd_2024",
    kind: "spell",
    category: sp.school || "Magia",
    isCustom: false
  }));

  const combined = [...customEntries, ...ordemItems, ...ordemRituals, ...dndItems, ...dndSpells];
  if (systemFilter === "all") return combined;
  const sys = normalizeLibrarySystemClient(systemFilter);
  return combined.filter((e) => e.system === sys);
}

function findLibraryEntryByKey(entryKey) {
  return getAllLibraryEntries("all").find((e) => e.entryKey === entryKey) || null;
}

function getLibraryEntrySubtitle(entry) {
  if (!entry) return "";
  if (entry.kind === "spell") {
    if (entry.system === "ordem_v2") {
      const el = entry.element || entry.category || "Medo";
      const circle = entry.circle || 1;
      return `${circle}º Círculo · ${el}`;
    }
    const lvl = Number(entry.level) || 0;
    const lvlLabel = lvl === 0 ? "Truque" : `${lvl}º nível`;
    const school = entry.school || entry.category || "Magia";
    return `${lvlLabel} · ${school}`;
  }
  return entry.category || "Equipamento";
}

function getLibraryEntrySpecsLine(entry) {
  if (!entry) return "";
  if (entry.kind === "spell") {
    if (entry.system === "ordem_v2") {
      return [
        entry.cost ? `Custo: ${entry.cost}` : "",
        entry.exec ? `Exec.: ${entry.exec}` : "",
        entry.range ? `Alcance: ${entry.range}` : "",
        entry.duration ? `Duração: ${entry.duration}` : ""
      ].filter(Boolean).join(" · ");
    }
    return [
      entry.time ? `Conj.: ${entry.time}` : "",
      entry.range ? `Alcance: ${entry.range}` : "",
      entry.duration ? `Duração: ${entry.duration}` : "",
      entry.conc ? "Concentração" : "",
      entry.ritual ? "Ritual" : ""
    ].filter(Boolean).join(" · ");
  }
  return [
    entry.meta || "",
    entry.cost ? `Custo: ${entry.cost}` : "",
    entry.weight ? `Peso/Espaço: ${entry.weight}` : ""
  ].filter(Boolean).join(" · ");
}

function getEditableSheetsForSystem(system) {
  const targetSys = normalizeLibrarySystemClient(system);
  const campById = new Map((state.campaigns || []).map((c) => [c.id, c]));
  const playerView = typeof isPlayerView === "function" ? isPlayerView() : false;

  return (state.agents || [])
    .filter((ag) => {
      const parsed = parseAgentData(ag.data_json);
      if (normalizeLibrarySystemClient(parsed.system) !== targetSys) return false;
      if (ag.is_mine) return true;
      if (!playerView && ag.campaign_id && campById.get(ag.campaign_id)?.is_owner) return true;
      return false;
    })
    .map((ag) => {
      const camp = ag.campaign_id ? campById.get(ag.campaign_id) : null;
      return {
        agent: ag,
        parsed: parseAgentData(ag.data_json),
        contextLabel: camp ? camp.name : "Meus Personagens"
      };
    });
}

function getActiveLibrarySystem() {
  if (state.librarySystem === "dnd_2024" || state.librarySystem === "ordem_v2") {
    return state.librarySystem;
  }
  return getActiveCampaignSystem();
}

function getLibraryCategoryOptions(system, kind) {
  const entries = getAllLibraryEntries(system).filter((e) => kind === "all" || e.kind === kind);
  const cats = new Set();
  for (const e of entries) {
    const label = e.kind === "spell"
      ? (e.system === "ordem_v2" ? (e.element || e.category) : (e.school || e.category))
      : e.category;
    if (label) cats.add(label);
  }
  return Array.from(cats).sort((a, b) => a.localeCompare(b, "pt-BR"));
}

function rerenderActiveSheetIfVisible() {
  if (state.viewMode === "sheets" || state.viewMode === "characters") {
    if (typeof renderSheetsWorkspace === "function") {
      renderSheetsWorkspace();
    }
  } else if (state.viewMode === "library") {
    renderLibraryResultsOnly();
  }
}

function setLibrarySystem(system) {
  state.librarySystem = normalizeLibrarySystemClient(system);
  state.libraryCategory = "all";
  state.libraryLevel = "all";
  updateTopBreadcrumb();
  renderLibraryWorkspace();
}

function setLibraryKind(kind) {
  state.libraryKind = ["all", "item", "spell"].includes(kind) ? kind : "all";
  state.libraryCategory = "all";
  state.libraryLevel = "all";
  renderLibraryWorkspace();
}

function setLibraryCategory(val) {
  state.libraryCategory = val || "all";
  renderLibraryResultsOnly();
}

function setLibraryLevel(val) {
  state.libraryLevel = val || "all";
  renderLibraryResultsOnly();
}

function setLibraryOnlyCustom(checked) {
  state.libraryOnlyCustom = Boolean(checked);
  renderLibraryResultsOnly();
}

function updateLibrarySearch(query) {
  state.librarySearchQuery = String(query || "");
  renderLibraryResultsOnly();
}

function clearLibraryFilters() {
  state.libraryKind = "all";
  state.libraryCategory = "all";
  state.libraryLevel = "all";
  state.librarySearchQuery = "";
  state.libraryOnlyCustom = false;
  renderLibraryWorkspace();
}

function renderLibraryCardHtml(entry) {
  const subtitle = getLibraryEntrySubtitle(entry);
  const specs = getLibraryEntrySpecsLine(entry);
  const kindLabel = entry.kind === "spell"
    ? (entry.system === "ordem_v2" ? "Ritual" : "Magia")
    : "Item";
  const classesLine = entry.kind === "spell" && entry.system === "dnd_2024" && entry.classes?.length
    ? `<div class="lib-card-classes mono">Classes: ${esc(entry.classes.join(", "))}</div>`
    : "";

  return `
    <article class="lib-entry-card ${entry.isCustom ? "is-custom" : ""}" data-entry-key="${esc(entry.entryKey)}">
      <div class="lib-card-head">
        <div class="lib-card-title-wrap">
          <div class="lib-card-kicker mono">
            <span>${esc(kindLabel)}</span>
            ${subtitle ? `<span>· ${esc(subtitle)}</span>` : ""}
            ${entry.isCustom ? `<span class="lib-custom-tag">Personalizado</span>` : ""}
          </div>
          <h4>${esc(entry.name)}</h4>
        </div>
      </div>
      ${specs ? `<div class="lib-card-specs mono">${esc(specs)}</div>` : ""}
      <p class="lib-card-summary">${esc(entry.summary || "Sem descrição cadastrada.")}</p>
      ${classesLine}
      <div class="lib-card-actions">
        <button type="button" class="primary" onclick="openLibraryAssignModal('${esc(entry.entryKey)}')">+ Colocar na ficha</button>
        ${entry.isCustom ? `
          <div class="lib-card-owner-actions">
            <button type="button" class="icon-btn" onclick="openLibraryEditModal(${entry.customId})">Editar</button>
            <button type="button" class="icon-btn danger" onclick="deleteCustomLibraryEntry(${entry.customId})">Excluir</button>
          </div>
        ` : ""}
      </div>
    </article>
  `;
}

function renderLibraryResultsOnly() {
  const grid = $("libraryResultsGrid");
  const counter = $("libraryResultsCount");
  if (!grid) return;

  const sys = getActiveLibrarySystem();
  const entries = getAllLibraryEntries(sys);
  const filtered = filterLibraryEntries(entries, {
    system: sys,
    kind: state.libraryKind || "all",
    category: state.libraryCategory || "all",
    level: state.libraryLevel || "all",
    query: state.librarySearchQuery || "",
    onlyCustom: state.libraryOnlyCustom
  });

  if (counter) {
    counter.textContent = `${filtered.length} ${filtered.length === 1 ? "entrada" : "entradas"}`;
  }

  if (!filtered.length) {
    grid.innerHTML = `
      <div class="lib-empty-state">
        <strong>Nenhum item ou magia encontrado</strong>
        <p>Tente limpar os filtros ou crie uma entrada personalizada para sua mesa.</p>
        <div class="lib-empty-actions">
          <button type="button" class="icon-btn" onclick="clearLibraryFilters()">Limpar filtros</button>
          <button type="button" class="primary" onclick="openLibraryCreateModal('${esc(sys)}', '${state.libraryKind === "spell" ? "spell" : "item"}')">+ Criar entrada</button>
        </div>
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered.map(renderLibraryCardHtml).join("");
}

function renderLibraryWorkspace() {
  const main = $("mainWorkspace");
  if (!main) return;
  const sys = getActiveLibrarySystem();
  state.librarySystem = sys;
  const kind = state.libraryKind || "all";
  const spellWord = sys === "ordem_v2" ? "Rituais" : "Magias";
  const categories = getLibraryCategoryOptions(sys, kind);
  const showLevelFilter = kind !== "item";
  const levelOptions = sys === "ordem_v2"
    ? [
        { val: "1", label: "1º Círculo" },
        { val: "2", label: "2º Círculo" },
        { val: "3", label: "3º Círculo" },
        { val: "4", label: "4º Círculo" }
      ]
    : [
        { val: "0", label: "Truque" },
        { val: "1", label: "1º nível" },
        { val: "2", label: "2º nível" },
        { val: "3", label: "3º nível" },
        { val: "4", label: "4º nível" },
        { val: "5", label: "5º nível" }
      ];

  main.innerHTML = `
    <div class="lib-shell">
      <div class="lib-container">
        <header class="lib-header">
          <div class="lib-header-info">
            <span class="lib-kicker mono">Compêndio da Mesa</span>
            <h2>Biblioteca de Itens &amp; Magias</h2>
            <p>Consulte itens, armas, equipamentos, magias e rituais com descrição completa e adicione diretamente às fichas de D&amp;D 2024 ou Ordem Paranormal II.</p>
          </div>
          <div class="lib-header-actions">
            <div class="rules-system-switch" role="group" aria-label="Sistema da biblioteca">
              <button type="button" class="rules-sys-btn ${sys === "ordem_v2" ? "active" : ""}" onclick="setLibrarySystem('ordem_v2')">Ordem Paranormal II</button>
              <button type="button" class="rules-sys-btn ${sys === "dnd_2024" ? "active" : ""}" onclick="setLibrarySystem('dnd_2024')">D&amp;D 2024</button>
            </div>
            <button type="button" class="primary" onclick="openLibraryCreateModal('${esc(sys)}', '${kind === "spell" ? "spell" : "item"}')">+ Novo item / magia</button>
          </div>
        </header>

        <section class="lib-filter-bar" aria-label="Filtros da biblioteca">
          <div class="lib-kind-tabs" role="group" aria-label="Tipo">
            <button type="button" class="lib-kind-btn ${kind === "all" ? "active" : ""}" onclick="setLibraryKind('all')">Todos</button>
            <button type="button" class="lib-kind-btn ${kind === "item" ? "active" : ""}" onclick="setLibraryKind('item')">Itens</button>
            <button type="button" class="lib-kind-btn ${kind === "spell" ? "active" : ""}" onclick="setLibraryKind('spell')">${esc(spellWord)}</button>
          </div>

          <div class="lib-filter-inputs">
            <input
              id="librarySearchInput"
              type="search"
              placeholder="Buscar nome, efeito, dano, alcance..."
              value="${esc(state.librarySearchQuery || "")}"
              oninput="updateLibrarySearch(this.value)"
            />
            <select aria-label="Categoria ou elemento" onchange="setLibraryCategory(this.value)">
              <option value="all">${sys === "ordem_v2" && kind === "spell" ? "Todos os elementos" : "Todas as categorias"}</option>
              ${categories.map((cat) => `<option value="${esc(cat)}" ${state.libraryCategory === cat ? "selected" : ""}>${esc(cat)}</option>`).join("")}
            </select>
            ${showLevelFilter ? `
              <select aria-label="Círculo ou nível" onchange="setLibraryLevel(this.value)">
                <option value="all">${sys === "ordem_v2" ? "Todos os círculos" : "Todos os níveis"}</option>
                ${levelOptions.map((opt) => `<option value="${opt.val}" ${String(state.libraryLevel) === opt.val ? "selected" : ""}>${esc(opt.label)}</option>`).join("")}
              </select>
            ` : ""}
            <label class="lib-custom-check">
              <input type="checkbox" ${state.libraryOnlyCustom ? "checked" : ""} onchange="setLibraryOnlyCustom(this.checked)" />
              <span>Personalizados</span>
            </label>
            <span id="libraryResultsCount" class="lib-results-count mono"></span>
          </div>
        </section>

        <section id="libraryResultsGrid" class="lib-grid" aria-live="polite"></section>
      </div>
    </div>
  `;

  renderLibraryResultsOnly();
}

// =========================================================================
// MODAIS: COLOCAR NA FICHA / PICKER NA FICHA / CRIAR & EDITAR PERSONALIZADO
// =========================================================================

function closeLibraryModal() {
  state.libraryPickerModal = null;
  state.libraryAssignModal = null;
  state.libraryCreateModal = null;
  const overlay = $("libraryModalOverlay");
  if (overlay) {
    overlay.classList.add("hidden");
    overlay.setAttribute("aria-hidden", "true");
    overlay.innerHTML = "";
  }
}

function getCountOfEntryInSheet(parsedData, entry) {
  if (!entry) return 0;
  const token = normalizeLibraryTextToken(entry.name);
  if (entry.kind === "item") {
    const items = getSheetEquipmentItems(parsedData, entry.system);
    const match = items.find((it) => normalizeLibraryTextToken(it.name) === token);
    return match ? (match.qty || 1) : 0;
  }
  const spells = getSheetRitualsOrSpells(parsedData, entry.system);
  return spells.some((sp) => normalizeLibraryTextToken(sp.name) === token) ? 1 : 0;
}

function openLibraryAssignModal(entryKey) {
  const entry = findLibraryEntryByKey(entryKey);
  if (!entry) return;
  state.libraryPickerModal = null;
  state.libraryCreateModal = null;
  state.libraryAssignModal = { entryKey };
  renderLibraryAssignModal();
}

function renderLibraryAssignModal() {
  const overlay = $("libraryModalOverlay");
  const modalState = state.libraryAssignModal;
  if (!overlay || !modalState) return;
  const entry = findLibraryEntryByKey(modalState.entryKey);
  if (!entry) {
    closeLibraryModal();
    return;
  }

  const sysLabel = entry.system === "dnd_2024" ? "D&D 2024" : "Ordem Paranormal II";
  const sheets = getEditableSheetsForSystem(entry.system);
  const subtitle = getLibraryEntrySubtitle(entry);
  const specs = getLibraryEntrySpecsLine(entry);

  overlay.classList.remove("hidden");
  overlay.setAttribute("aria-hidden", "false");
  overlay.innerHTML = `
    <div class="hub-modal-card lib-modal-card" role="dialog" aria-modal="true" aria-labelledby="libAssignTitle">
      <div class="hub-modal-head">
        <div>
          <span class="hub-modal-kicker mono">${esc(sysLabel)} · ${esc(subtitle || (entry.kind === "spell" ? "Magia" : "Item"))}</span>
          <h3 id="libAssignTitle">Colocar na ficha</h3>
        </div>
        <button type="button" class="icon-btn" onclick="closeLibraryModal()" aria-label="Fechar">✕</button>
      </div>

      <div class="lib-modal-preview">
        <div class="lib-modal-preview-head">
          <strong>${esc(entry.name)}</strong>
          ${specs ? `<span class="mono">${esc(specs)}</span>` : ""}
        </div>
        <p>${esc(entry.summary || "Sem descrição.")}</p>
      </div>

      <div class="lib-assign-list">
        ${sheets.length
          ? sheets.map(({ agent, parsed, contextLabel }) => {
              const count = getCountOfEntryInSheet(parsed, entry);
              const btnLabel = entry.kind === "item"
                ? (count > 0 ? `+1 (${count} na ficha)` : "+ Adicionar item")
                : (count > 0 ? "✓ Na ficha" : "+ Adicionar");
              return `
                <div class="lib-assign-row">
                  <div class="lib-assign-info">
                    <strong>${esc(agent.name)}</strong>
                    <span>${esc(contextLabel)}</span>
                  </div>
                  <div class="lib-assign-btns">
                    <button
                      type="button"
                      class="${count > 0 ? "icon-btn" : "primary"}"
                      ${entry.kind === "spell" && count > 0 ? "disabled" : ""}
                      onclick="assignLibraryEntryToAgent('${esc(entry.entryKey)}', ${agent.id})"
                    >${esc(btnLabel)}</button>
                    <button type="button" class="icon-btn" onclick="openSheetFromLibraryAssign(${agent.id})">Abrir ficha</button>
                  </div>
                </div>
              `;
            }).join("")
          : `
            <div class="lib-empty-inline">
              <p>Você ainda não possui fichas editáveis de <strong>${esc(sysLabel)}</strong>.</p>
              <button type="button" class="primary" onclick="closeLibraryModal(); setMainView('characters');">Ir para Meus Personagens</button>
            </div>
          `}
      </div>

      <div class="hub-modal-actions">
        <button type="button" class="icon-btn" onclick="closeLibraryModal()">Fechar</button>
      </div>
    </div>
  `;
}

async function assignLibraryEntryToAgent(entryKey, agentId) {
  const entry = findLibraryEntryByKey(entryKey);
  const ag = (state.agents || []).find((a) => a.id === Number(agentId));
  if (!entry || !ag) return;

  const parsed = parseAgentData(ag.data_json);
  const updated = addLibraryEntryToSheetData(parsed, entry, entry.system);
  const serialized = JSON.stringify(updated);
  ag.data_json = serialized;

  try {
    await api(`/api/agents/${ag.id}`, "PUT", { data_json: updated });
    notifyUser?.(`"${entry.name}" adicionado à ficha de ${ag.name}.`, "success");
    if (state.libraryAssignModal) {
      renderLibraryAssignModal();
    }
    if (state.libraryPickerModal) {
      renderSheetLibraryPickerModal();
    }
    rerenderActiveSheetIfVisible();
  } catch (err) {
    notifyUser?.(err?.message || "Não foi possível atualizar a ficha.", "error");
  }
}

function openSheetFromLibraryAssign(agentId) {
  const ag = (state.agents || []).find((a) => a.id === Number(agentId));
  closeLibraryModal();
  if (!ag) return;
  if (ag.campaign_id && typeof selectCampaign === "function") {
    state.activeCampaignId = ag.campaign_id;
    state.sheetContextMode = "campaign";
    state.viewMode = "sheets";
  } else {
    state.sheetContextMode = "personal";
    state.viewMode = "characters";
  }
  navigateSheetHash(`#ficha/${ag.id}`);
}

function openSheetLibraryPickerModal(agentId, kind = "item") {
  const ag = (state.agents || []).find((a) => a.id === Number(agentId));
  if (!ag) return;
  const parsed = parseAgentData(ag.data_json);
  const sys = normalizeLibrarySystemClient(parsed.system);
  state.libraryAssignModal = null;
  state.libraryCreateModal = null;
  state.libraryPickerModal = {
    agentId: ag.id,
    system: sys,
    kind: normalizeLibraryKindClient(kind),
    query: "",
    category: "all",
    level: "all"
  };
  renderSheetLibraryPickerModal();
}

function updateSheetPickerFilter(field, value) {
  if (!state.libraryPickerModal) return;
  state.libraryPickerModal[field] = value;
  if (field === "query") {
    renderSheetPickerListOnly();
  } else {
    renderSheetLibraryPickerModal();
  }
}

function renderSheetPickerListOnly() {
  const listEl = $("sheetPickerResultsList");
  const modalState = state.libraryPickerModal;
  if (!listEl || !modalState) return;
  const ag = (state.agents || []).find((a) => a.id === modalState.agentId);
  if (!ag) return;
  const parsed = parseAgentData(ag.data_json);

  const entries = getAllLibraryEntries(modalState.system);
  const filtered = filterLibraryEntries(entries, {
    system: modalState.system,
    kind: modalState.kind,
    category: modalState.category || "all",
    level: modalState.level || "all",
    query: modalState.query || ""
  });

  if (!filtered.length) {
    listEl.innerHTML = `
      <div class="lib-empty-inline">
        <p>Nenhum resultado encontrado para este filtro.</p>
        <button type="button" class="primary" onclick="openLibraryCreateModal('${esc(modalState.system)}', '${esc(modalState.kind)}', ${ag.id})">+ Criar personalizado</button>
      </div>
    `;
    return;
  }

  listEl.innerHTML = filtered.map((entry) => {
    const count = getCountOfEntryInSheet(parsed, entry);
    const subtitle = getLibraryEntrySubtitle(entry);
    const specs = getLibraryEntrySpecsLine(entry);
    const actionLabel = entry.kind === "item"
      ? (count > 0 ? `+1 (${count} na ficha)` : "+ Adicionar")
      : (count > 0 ? "✓ Na ficha" : "+ Adicionar");
    return `
      <div class="lib-picker-item">
        <div class="lib-picker-item-main">
          <div class="lib-picker-item-head">
            <strong>${esc(entry.name)}</strong>
            ${subtitle ? `<span class="mono lib-picker-sub">${esc(subtitle)}</span>` : ""}
            ${entry.isCustom ? `<span class="lib-custom-tag mono">Personalizado</span>` : ""}
          </div>
          ${specs ? `<div class="lib-picker-specs mono">${esc(specs)}</div>` : ""}
          <p class="lib-picker-summary">${esc(entry.summary || "Sem descrição.")}</p>
        </div>
        <button
          type="button"
          class="${count > 0 ? "icon-btn" : "primary"}"
          ${entry.kind === "spell" && count > 0 ? "disabled" : ""}
          onclick="assignLibraryEntryToAgent('${esc(entry.entryKey)}', ${ag.id})"
        >${esc(actionLabel)}</button>
      </div>
    `;
  }).join("");
}

function renderSheetLibraryPickerModal() {
  const overlay = $("libraryModalOverlay");
  const modalState = state.libraryPickerModal;
  if (!overlay || !modalState) return;
  const ag = (state.agents || []).find((a) => a.id === modalState.agentId);
  if (!ag) {
    closeLibraryModal();
    return;
  }
  const sysLabel = modalState.system === "dnd_2024" ? "D&D 2024" : "Ordem Paranormal II";
  const titleKind = modalState.kind === "spell"
    ? (modalState.system === "ordem_v2" ? "Rituais" : "Magias")
    : "Itens e Equipamentos";
  const categories = getLibraryCategoryOptions(modalState.system, modalState.kind);

  overlay.classList.remove("hidden");
  overlay.setAttribute("aria-hidden", "false");
  overlay.innerHTML = `
    <div class="hub-modal-card lib-picker-modal-card" role="dialog" aria-modal="true" aria-labelledby="libPickerTitle">
      <div class="hub-modal-head">
        <div>
          <span class="hub-modal-kicker mono">Biblioteca · ${esc(sysLabel)}</span>
          <h3 id="libPickerTitle">Adicionar ${esc(titleKind)} — ${esc(ag.name)}</h3>
        </div>
        <button type="button" class="icon-btn" onclick="closeLibraryModal()" aria-label="Fechar">✕</button>
      </div>

      <div class="lib-picker-filters">
        <input
          id="sheetPickerSearchInput"
          type="search"
          placeholder="Buscar na biblioteca..."
          value="${esc(modalState.query || "")}"
          oninput="updateSheetPickerFilter('query', this.value)"
        />
        <select aria-label="Filtrar categoria" onchange="updateSheetPickerFilter('category', this.value)">
          <option value="all">${modalState.system === "ordem_v2" && modalState.kind === "spell" ? "Todos os elementos" : "Todas as categorias"}</option>
          ${categories.map((cat) => `<option value="${esc(cat)}" ${modalState.category === cat ? "selected" : ""}>${esc(cat)}</option>`).join("")}
        </select>
        <button type="button" class="icon-btn" onclick="openLibraryCreateModal('${esc(modalState.system)}', '${esc(modalState.kind)}', ${ag.id})">+ Criar novo</button>
      </div>

      <div id="sheetPickerResultsList" class="lib-picker-list"></div>

      <div class="hub-modal-actions">
        <button type="button" class="primary" onclick="closeLibraryModal()">Concluir</button>
      </div>
    </div>
  `;

  renderSheetPickerListOnly();
}

function openLibraryCreateModal(defaultSystem = null, defaultKind = "item", returnToAgentId = null) {
  const sys = normalizeLibrarySystemClient(defaultSystem || getActiveLibrarySystem());
  const kind = normalizeLibraryKindClient(defaultKind);
  state.libraryAssignModal = null;
  state.libraryCreateModal = {
    mode: "create",
    customId: null,
    returnToAgentId: returnToAgentId ? Number(returnToAgentId) : null,
    draft: {
      system: sys,
      kind,
      name: "",
      category: kind === "spell" ? (sys === "ordem_v2" ? "Sangue" : "Evocação") : "Equipamento",
      circle: 1,
      level: 1,
      meta: "",
      cost: "",
      weight: "",
      exec: "1 Ação",
      time: "1 ação",
      range: "",
      duration: "",
      summary: ""
    }
  };
  renderLibraryCreateModal();
}

function openLibraryEditModal(customId) {
  const entry = getAllLibraryEntries("all").find((e) => e.isCustom && e.customId === Number(customId));
  if (!entry) return;
  state.libraryAssignModal = null;
  state.libraryPickerModal = null;
  state.libraryCreateModal = {
    mode: "edit",
    customId: entry.customId,
    returnToAgentId: null,
    draft: {
      system: entry.system,
      kind: entry.kind,
      name: entry.name,
      category: entry.category || "",
      circle: entry.circle || 1,
      level: entry.level !== undefined ? entry.level : 1,
      meta: entry.meta || "",
      cost: entry.cost || "",
      weight: entry.weight || "",
      exec: entry.exec || "",
      time: entry.time || "",
      range: entry.range || "",
      duration: entry.duration || "",
      summary: entry.summary || ""
    }
  };
  renderLibraryCreateModal();
}

function updateLibraryCreateDraft(field, value) {
  if (!state.libraryCreateModal) return;
  state.libraryCreateModal.draft[field] = value;
  if (field === "system" || field === "kind") {
    const d = state.libraryCreateModal.draft;
    if (d.kind === "spell") {
      d.category = d.system === "ordem_v2" ? "Sangue" : "Evocação";
    } else if (!d.category || ["Sangue", "Morte", "Conhecimento", "Energia", "Medo", "Evocação"].includes(d.category)) {
      d.category = "Equipamento";
    }
    renderLibraryCreateModal();
  }
}

function renderLibraryCreateModal() {
  const overlay = $("libraryModalOverlay");
  const modalState = state.libraryCreateModal;
  if (!overlay || !modalState) return;
  const d = modalState.draft;
  const isSpell = d.kind === "spell";
  const isOrdem = d.system === "ordem_v2";

  overlay.classList.remove("hidden");
  overlay.setAttribute("aria-hidden", "false");
  overlay.innerHTML = `
    <form class="hub-modal-card lib-modal-card" role="dialog" aria-modal="true" aria-labelledby="libCreateTitle" onsubmit="submitLibraryCreateForm(event)">
      <div class="hub-modal-head">
        <div>
          <span class="hub-modal-kicker mono">Biblioteca Personalizada</span>
          <h3 id="libCreateTitle">${modalState.mode === "edit" ? "Editar entrada" : "Nova entrada na biblioteca"}</h3>
        </div>
        <button type="button" class="icon-btn" onclick="closeLibraryCreateModal()" aria-label="Fechar">✕</button>
      </div>

      <div class="lib-form-grid">
        <div class="hub-modal-field">
          <label for="libFormSystem">Sistema</label>
          <select id="libFormSystem" onchange="updateLibraryCreateDraft('system', this.value)">
            <option value="ordem_v2" ${isOrdem ? "selected" : ""}>Ordem Paranormal II</option>
            <option value="dnd_2024" ${!isOrdem ? "selected" : ""}>D&amp;D 2024</option>
          </select>
        </div>

        <div class="hub-modal-field">
          <label for="libFormKind">Tipo</label>
          <select id="libFormKind" onchange="updateLibraryCreateDraft('kind', this.value)">
            <option value="item" ${!isSpell ? "selected" : ""}>Item / Equipamento</option>
            <option value="spell" ${isSpell ? "selected" : ""}>${isOrdem ? "Ritual / Magia" : "Magia"}</option>
          </select>
        </div>

        <div class="hub-modal-field lib-form-wide">
          <label for="libFormName">Nome</label>
          <input id="libFormName" type="text" required maxlength="140" placeholder="${isSpell ? "Ex: Chamas do Caos" : "Ex: Lanterna Tática"}" value="${esc(d.name)}" oninput="state.libraryCreateModal.draft.name = this.value" />
        </div>

        <div class="hub-modal-field">
          <label for="libFormCategory">${isSpell && isOrdem ? "Elemento" : (isSpell ? "Escola de Magia" : "Categoria")}</label>
          ${isSpell && isOrdem ? `
            <select id="libFormCategory" onchange="state.libraryCreateModal.draft.category = this.value">
              ${(typeof ORDEM_RITUAL_ELEMENTS !== "undefined" ? ORDEM_RITUAL_ELEMENTS : ["Sangue", "Morte", "Conhecimento", "Energia", "Medo"]).map((el) => `
                <option value="${esc(el)}" ${d.category === el ? "selected" : ""}>${esc(el)}</option>
              `).join("")}
            </select>
          ` : `
            <input id="libFormCategory" type="text" maxlength="80" placeholder="${isSpell ? "Ex: Evocação, Ilusão..." : "Ex: Armas, Proteções, Poções..."}" value="${esc(d.category)}" oninput="state.libraryCreateModal.draft.category = this.value" />
          `}
        </div>

        ${isSpell ? `
          <div class="hub-modal-field">
            <label for="libFormLevel">${isOrdem ? "Círculo" : "Nível da magia"}</label>
            <select id="libFormLevel" onchange="state.libraryCreateModal.draft['${isOrdem ? "circle" : "level"}'] = Number(this.value)">
              ${isOrdem
                ? [1, 2, 3, 4].map((c) => `<option value="${c}" ${Number(d.circle) === c ? "selected" : ""}>${c}º Círculo</option>`).join("")
                : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => `<option value="${l}" ${Number(d.level) === l ? "selected" : ""}>${l === 0 ? "Truque" : `${l}º nível`}</option>`).join("")}
            </select>
          </div>
        ` : `
          <div class="hub-modal-field">
            <label for="libFormMeta">Atributos / Dano / Defesa</label>
            <input id="libFormMeta" type="text" maxlength="160" placeholder="${isOrdem ? "Ex: +2 Pontaria · Dano 2d6" : "Ex: 1d8 Cortante · Versátil"}" value="${esc(d.meta)}" oninput="state.libraryCreateModal.draft.meta = this.value" />
          </div>
        `}

        ${isSpell ? `
          <div class="hub-modal-field">
            <label for="libFormTime">${isOrdem ? "Custo & Execução" : "Tempo de conjuração"}</label>
            <input id="libFormTime" type="text" maxlength="64" placeholder="${isOrdem ? "Ex: 2 PD · 1 Ação" : "Ex: 1 ação"}" value="${esc(isOrdem ? d.exec : d.time)}" oninput="state.libraryCreateModal.draft['${isOrdem ? "exec" : "time"}'] = this.value" />
          </div>
          <div class="hub-modal-field">
            <label for="libFormRange">Alcance</label>
            <input id="libFormRange" type="text" maxlength="64" placeholder="${isOrdem ? "Ex: Curto (9m)" : "Ex: 18 m"}" value="${esc(d.range)}" oninput="state.libraryCreateModal.draft.range = this.value" />
          </div>
          <div class="hub-modal-field">
            <label for="libFormDuration">Duração</label>
            <input id="libFormDuration" type="text" maxlength="64" placeholder="${isOrdem ? "Ex: Cena / Instantânea" : "Ex: Instantânea / 1 min"}" value="${esc(d.duration)}" oninput="state.libraryCreateModal.draft.duration = this.value" />
          </div>
          ${isOrdem ? `
            <div class="hub-modal-field">
              <label for="libFormCost">Custo em PD</label>
              <input id="libFormCost" type="text" maxlength="40" placeholder="Ex: 2 PD" value="${esc(d.cost)}" oninput="state.libraryCreateModal.draft.cost = this.value" />
            </div>
          ` : ""}
        ` : `
          <div class="hub-modal-field">
            <label for="libFormCost">${isOrdem ? "Categoria / Custo" : "Preço / Raridade"}</label>
            <input id="libFormCost" type="text" maxlength="64" placeholder="${isOrdem ? "Ex: Cat. I" : "Ex: 50 po"}" value="${esc(d.cost)}" oninput="state.libraryCreateModal.draft.cost = this.value" />
          </div>
          <div class="hub-modal-field">
            <label for="libFormWeight">${isOrdem ? "Espaços" : "Peso"}</label>
            <input id="libFormWeight" type="text" maxlength="64" placeholder="${isOrdem ? "Ex: 1 espaço" : "Ex: 1 kg"}" value="${esc(d.weight)}" oninput="state.libraryCreateModal.draft.weight = this.value" />
          </div>
        `}

        <div class="hub-modal-field lib-form-wide">
          <label for="libFormSummary">Descrição completa</label>
          <textarea id="libFormSummary" rows="4" maxlength="4000" placeholder="Descreva efeitos, regras, bônus, alvos e observações..." oninput="state.libraryCreateModal.draft.summary = this.value">${esc(d.summary)}</textarea>
        </div>
      </div>

      <div class="hub-modal-actions">
        <button type="button" class="icon-btn" onclick="closeLibraryCreateModal()">Cancelar</button>
        <button type="submit" class="primary">${modalState.mode === "edit" ? "Salvar alterações" : "Salvar na biblioteca"}</button>
      </div>
    </form>
  `;
}

function closeLibraryCreateModal() {
  const returnAgentId = state.libraryCreateModal?.returnToAgentId;
  const returnKind = state.libraryCreateModal?.draft?.kind || "item";
  state.libraryCreateModal = null;
  if (returnAgentId && state.libraryPickerModal) {
    renderSheetLibraryPickerModal();
  } else if (returnAgentId) {
    openSheetLibraryPickerModal(returnAgentId, returnKind);
  } else {
    closeLibraryModal();
  }
}

async function submitLibraryCreateForm(event) {
  event.preventDefault();
  const modalState = state.libraryCreateModal;
  if (!modalState) return;
  const d = modalState.draft;
  const name = String(d.name || "").trim();
  if (!name) {
    notifyUser?.("Informe o nome do item ou magia.", "error");
    return;
  }

  const isOrdem = d.system === "ordem_v2";
  const isSpell = d.kind === "spell";
  const metaPayload = isSpell
    ? (isOrdem
        ? {
            element: d.category || "Medo",
            circle: Number(d.circle) || 1,
            cost: d.cost || `${Math.max(1, Number(d.circle) || 1) * 2} PD`,
            exec: d.exec || "1 Ação",
            range: d.range || "Curto",
            duration: d.duration || "Cena"
          }
        : {
            school: d.category || "Evocação",
            level: Number(d.level) || 0,
            time: d.time || "1 ação",
            range: d.range || "9 m",
            duration: d.duration || "Instantânea"
          })
    : {
        meta: d.meta || "",
        cost: d.cost || "",
        weight: d.weight || ""
      };

  const payload = {
    system: d.system,
    kind: d.kind,
    name,
    category: String(d.category || "").trim(),
    meta_json: JSON.stringify(metaPayload),
    summary: String(d.summary || "").trim()
  };

  try {
    let createdOrId = modalState.customId;
    if (modalState.mode === "edit" && modalState.customId) {
      await api(`/api/library_entries/${modalState.customId}`, "PUT", payload);
      const idx = (state.library_entries || []).findIndex((r) => r.id === modalState.customId);
      if (idx >= 0) {
        state.library_entries[idx] = { ...state.library_entries[idx], ...payload };
      }
      notifyUser?.("Entrada da biblioteca atualizada.", "success");
    } else {
      const res = await api("/api/library_entries", "POST", payload);
      if (res && res.id) {
        createdOrId = res.id;
        state.library_entries = [...(state.library_entries || []), res];
      }
      notifyUser?.(`"${name}" salvo na sua biblioteca.`, "success");
    }

    const returnAgentId = modalState.returnToAgentId;
    if (returnAgentId && createdOrId) {
      await assignLibraryEntryToAgent(`custom_${createdOrId}`, returnAgentId);
      state.libraryCreateModal = null;
      if (state.libraryPickerModal) {
        renderSheetLibraryPickerModal();
      } else {
        closeLibraryModal();
      }
      return;
    }

    state.libraryCreateModal = null;
    closeLibraryModal();
    if (state.viewMode === "library") {
      renderLibraryWorkspace();
    }
  } catch (err) {
    notifyUser?.(err?.message || "Não foi possível salvar na biblioteca.", "error");
  }
}

async function deleteCustomLibraryEntry(customId) {
  const entry = getAllLibraryEntries("all").find((e) => e.isCustom && e.customId === Number(customId));
  if (!entry) return;
  if (!(await confirmAction(`Excluir "${entry.name}" da sua biblioteca?`))) return;
  try {
    await api(`/api/library_entries/${customId}`, "DELETE");
    state.library_entries = (state.library_entries || []).filter((r) => r.id !== Number(customId));
    notifyUser?.("Entrada removida da biblioteca.", "success");
    renderLibraryResultsOnly();
  } catch (err) {
    notifyUser?.(err?.message || "Não foi possível excluir a entrada.", "error");
  }
}
