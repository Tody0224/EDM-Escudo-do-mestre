// =========================================================================
// ABA: NOTAS DO CASO — PAINÉIS POR CATEGORIA & MECÂNICAS DA TEMPORADA
// =========================================================================
const CASE_NOTE_PANELS = [
  {
    category: "clue",
    title: "Pistas",
    subtitle: "Evidências, conexões e mistérios em aberto",
    metaPlaceholder: "Origem / Local (ex: Sala 2)",
    bodyPlaceholder: "O que foi descoberto ou ainda falta ligar..."
  },
  {
    category: "npc",
    title: "NPCs",
    subtitle: "Contatos, aliados, suspeitos e facções",
    metaPlaceholder: "Papel / Vínculo (ex: Delegado)",
    bodyPlaceholder: "Motivação, segredos e atitude perante o grupo..."
  },
  {
    category: "timeline",
    title: "Linha do tempo",
    subtitle: "Ordem cronológica de eventos e sessões",
    metaPlaceholder: "Data / Sessão (ex: Dia 2 · Noite)",
    bodyPlaceholder: "O que aconteceu e quais consequências gerou..."
  },
  {
    category: "idea",
    title: "Ideias",
    subtitle: "Ganchos futuros, reviravoltas e rascunhos",
    metaPlaceholder: "Etiqueta (ex: Ato 2)",
    bodyPlaceholder: "Notas livres para desenvolver nas próximas sessões..."
  }
];

const CASE_NOTE_STATUS_META = {
  open: { label: "Em aberto", next: "key", cls: "status-open" },
  key: { label: "Chave", next: "done", cls: "status-key" },
  done: { label: "Resolvido", next: "open", cls: "status-done" }
};

function getCampaignNoteItems(campaignId) {
  return (state.campaign_note_items || [])
    .filter((item) => item.campaign_id === campaignId)
    .sort((a, b) => (Number(a.sort_order) - Number(b.sort_order)) || (Number(a.id) - Number(b.id)));
}

function matchesCaseNoteQuery(item, rawQuery) {
  const q = String(rawQuery || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  if (!q) return true;
  const hay = `${item.title || ""} ${item.body || ""} ${item.meta_label || ""}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return q.split(/\s+/).every((tok) => hay.includes(tok));
}

function renderCaseNoteItemRow(item, idx, totalInCat) {
  const st = CASE_NOTE_STATUS_META[item.status] || CASE_NOTE_STATUS_META.open;
  const isEditing = state.notesEditingItemId === item.id;
  const isTimeline = item.category === "timeline";

  if (isEditing) {
    const panel = CASE_NOTE_PANELS.find((p) => p.category === item.category) || CASE_NOTE_PANELS[0];
    return `
      <form class="case-note-inline-form" onsubmit="submitEditCaseNoteItem(event, ${item.id})">
        <div class="case-note-form-row">
          <input id="noteEditTitle_${item.id}" type="text" maxlength="160" value="${esc(item.title)}" placeholder="Título" required />
          <input id="noteEditMeta_${item.id}" type="text" maxlength="80" value="${esc(item.meta_label || "")}" placeholder="${esc(panel.metaPlaceholder)}" />
        </div>
        <textarea id="noteEditBody_${item.id}" rows="3" placeholder="${esc(panel.bodyPlaceholder)}">${esc(item.body || "")}</textarea>
        <div class="case-note-form-actions">
          <select id="noteEditStatus_${item.id}" aria-label="Status da nota">
            <option value="open" ${item.status === "open" ? "selected" : ""}>Em aberto</option>
            <option value="key" ${item.status === "key" ? "selected" : ""}>Chave</option>
            <option value="done" ${item.status === "done" ? "selected" : ""}>Resolvido</option>
          </select>
          <div class="case-note-form-btns">
            <button type="button" class="icon-btn" onclick="cancelCaseNoteEdit()">Cancelar</button>
            <button type="submit" class="primary">Salvar</button>
          </div>
        </div>
      </form>
    `;
  }

  return `
    <article class="case-note-item ${st.cls}">
      <div class="case-note-item-head">
        <div class="case-note-item-title-wrap">
          ${isTimeline ? `<span class="case-note-order mono tabular">${String(idx + 1).padStart(2, "0")}</span>` : ""}
          <strong class="case-note-item-title">${esc(item.title)}</strong>
        </div>
        <button
          type="button"
          class="case-note-status-btn ${st.cls}"
          title="Clique para alternar status"
          onclick="cycleCaseNoteStatus(${item.id})"
        >${esc(st.label)}</button>
      </div>
      ${item.meta_label ? `<div class="case-note-item-meta mono">${esc(item.meta_label)}</div>` : ""}
      ${item.body ? `<p class="case-note-item-body">${esc(item.body)}</p>` : ""}
      <div class="case-note-item-actions">
        ${isTimeline ? `
          <button type="button" class="icon-btn" title="Subir evento" aria-label="Subir evento" ${idx === 0 ? "disabled" : ""} onclick="moveCaseNoteTimelineItem(${item.id}, -1)">↑</button>
          <button type="button" class="icon-btn" title="Descer evento" aria-label="Descer evento" ${idx === totalInCat - 1 ? "disabled" : ""} onclick="moveCaseNoteTimelineItem(${item.id}, 1)">↓</button>
        ` : ""}
        <button type="button" class="icon-btn" onclick="startCaseNoteEdit(${item.id})">Editar</button>
        <button type="button" class="icon-btn danger" onclick="deleteCaseNoteItem(${item.id})">Excluir</button>
      </div>
    </article>
  `;
}

function renderCaseNotePanel(panel, allItems, query) {
  const catItems = allItems.filter((item) => item.category === panel.category);
  const filtered = catItems.filter((item) => matchesCaseNoteQuery(item, query));
  const isAdding = state.notesAddingCategory === panel.category;

  return `
    <section class="case-note-panel" data-note-category="${panel.category}">
      <div class="case-note-panel-head">
        <div>
          <h3 class="case-note-panel-title">
            <span>${esc(panel.title)}</span>
            <span class="case-note-panel-count mono tabular">${query.trim() ? `${filtered.length}/${catItems.length}` : catItems.length}</span>
          </h3>
          <p class="case-note-panel-sub">${esc(panel.subtitle)}</p>
        </div>
        <button
          type="button"
          class="${isAdding ? "icon-btn" : "primary"} case-note-add-btn"
          onclick="toggleAddCaseNote('${panel.category}')"
        >${isAdding ? "Fechar" : "+ Novo"}</button>
      </div>

      ${isAdding ? `
        <form class="case-note-inline-form is-new" onsubmit="submitNewCaseNoteItem(event, '${panel.category}')">
          <div class="case-note-form-row">
            <input id="noteNewTitle_${panel.category}" type="text" maxlength="160" placeholder="Título" required />
            <input id="noteNewMeta_${panel.category}" type="text" maxlength="80" placeholder="${esc(panel.metaPlaceholder)}" />
          </div>
          <textarea id="noteNewBody_${panel.category}" rows="3" placeholder="${esc(panel.bodyPlaceholder)}"></textarea>
          <div class="case-note-form-actions">
            <select id="noteNewStatus_${panel.category}" aria-label="Status inicial">
              <option value="open">Em aberto</option>
              <option value="key">Chave</option>
              <option value="done">Resolvido</option>
            </select>
            <div class="case-note-form-btns">
              <button type="button" class="icon-btn" onclick="toggleAddCaseNote(null)">Cancelar</button>
              <button type="submit" class="primary">Adicionar</button>
            </div>
          </div>
        </form>
      ` : ""}

      <div class="case-note-panel-list">
        ${filtered.length === 0 ? `
          <div class="case-note-empty">
            ${catItems.length === 0
              ? `Nenhum registro em ${esc(panel.title)} ainda.`
              : `Nenhum resultado em ${esc(panel.title)} para "${esc(query)}".`}
          </div>
        ` : filtered.map((item, idx) => renderCaseNoteItemRow(item, idx, filtered.length)).join("")}
      </div>
    </section>
  `;
}

function renderCampaignMechanicsWorkspace() {
  const main = $("mainWorkspace");
  if (!main) return;

  if (!state.activeCampaignId) {
    main.innerHTML = `
      <div class="empty-state">
        <h2>Nenhuma campanha ativa</h2>
        <p>Crie ou selecione uma campanha na barra lateral para organizar as notas do caso e mecânicas da temporada.</p>
        <button type="button" class="primary" onclick="createCampaign()">+ Criar campanha</button>
      </div>
    `;
    return;
  }

  const camp = state.campaigns.find((c) => c.id === state.activeCampaignId);
  if (!camp) return;

  const isSameNotesView =
    _lastRenderContext.viewMode === "mechanics" &&
    _lastRenderContext.campaignId === state.activeCampaignId;

  _lastRenderContext = {
    viewMode: "mechanics",
    campaignId: state.activeCampaignId,
    sceneId: null,
    stepId: null,
    sectionFilter: null,
    sheetFilter: null
  };

  const activeSubTab = state.notesSubTab === "mechanics" ? "mechanics" : "panels";
  const allItems = getCampaignNoteItems(camp.id);
  const query = state.notesSearchQuery || "";
  const sysLabel = getCampaignSystemLabel(getActiveCampaignSystem());
  const legacyGeneral = String(camp.general_notes || "").trim();

  preserveScrollAround(() => {
    main.innerHTML = `
      <div class="case-notes-shell">
        <header class="case-notes-topbar">
          <div class="case-notes-title-group">
            <strong class="case-notes-camp-name">${esc(camp.name)}</strong>
            <span class="case-notes-sys-label mono">${esc(sysLabel)}</span>
            <span class="case-notes-total mono tabular">${allItems.length} ${allItems.length === 1 ? "registro" : "registros"}</span>
          </div>

          <div class="case-notes-controls">
            ${activeSubTab === "panels" ? `
              <input
                id="caseNotesSearchInput"
                type="search"
                class="case-notes-search"
                aria-label="Filtrar notas do caso"
                placeholder="Buscar pistas, NPCs, eventos..."
                value="${esc(query)}"
                oninput="updateCaseNotesSearch(this.value)"
              />
            ` : ""}
            <div class="case-notes-subtabs" role="tablist" aria-label="Modo das notas">
              <button
                type="button"
                role="tab"
                aria-selected="${activeSubTab === "panels"}"
                class="case-notes-tab-btn ${activeSubTab === "panels" ? "active" : ""}"
                onclick="setCaseNotesSubTab('panels')"
              >Painéis (4)</button>
              <button
                type="button"
                role="tab"
                aria-selected="${activeSubTab === "mechanics"}"
                class="case-notes-tab-btn ${activeSubTab === "mechanics" ? "active" : ""}"
                onclick="setCaseNotesSubTab('mechanics')"
              >Mecânicas da Temporada</button>
            </div>
          </div>
        </header>

        <div class="case-notes-scroll scene-scroll-body" id="caseNotesScrollBody">
          ${activeSubTab === "panels" ? `
            <div class="case-notes-grid" id="caseNotesGrid">
              ${CASE_NOTE_PANELS.map((panel) => renderCaseNotePanel(panel, allItems, query)).join("")}
            </div>
          ` : `
            <div class="campaign-notes-workspace case-mechanics-grid">
              <section class="campaign-note-pane">
                <div class="campaign-note-pane-header">
                  <div>
                    <div class="campaign-note-pane-title">Mecânicas exclusivas da temporada</div>
                    <div class="campaign-note-pane-sub">Regras especiais, medidores e efeitos da campanha</div>
                  </div>
                  <button type="button" class="primary icon-btn" onclick="saveCampaignNotes(${camp.id})">Salvar</button>
                </div>
                <div class="campaign-note-pane-body">
                  <textarea
                    id="campSeasonMechanicsInput"
                    class="campaign-note-textarea"
                    aria-label="Mecânicas exclusivas da temporada"
                    placeholder="Descreva aqui as regras exclusivas desta temporada..."
                    onblur="saveCampaignNotes(${camp.id})"
                  >${esc(camp.season_mechanics || "")}</textarea>
                </div>
              </section>

              <section class="campaign-note-pane">
                <div class="campaign-note-pane-header">
                  <div>
                    <div class="campaign-note-pane-title">Anotações livres anteriores</div>
                    <div class="campaign-note-pane-sub">Texto corrido preservado para consulta ou migração</div>
                  </div>
                  <div class="case-legacy-actions">
                    ${legacyGeneral ? `
                      <button type="button" class="icon-btn" onclick="importLegacyNotesToIdeas(${camp.id})">Copiar para Ideias</button>
                    ` : ""}
                    <button type="button" class="primary icon-btn" onclick="saveCampaignNotes(${camp.id})">Salvar</button>
                  </div>
                </div>
                <div class="campaign-note-pane-body">
                  <textarea
                    id="campGeneralNotesInput"
                    class="campaign-note-textarea"
                    aria-label="Anotações gerais da campanha"
                    placeholder="Notas livres da campanha..."
                    onblur="saveCampaignNotes(${camp.id})"
                  >${esc(camp.general_notes || "")}</textarea>
                </div>
              </section>
            </div>
          `}
        </div>
      </div>
    `;
  }, { keepSceneScroll: isSameNotesView, keepSheetsScroll: false, keepSidebarScroll: false, keepDiceScroll: false });
}

function setCaseNotesSubTab(tab) {
  state.notesSubTab = tab === "mechanics" ? "mechanics" : "panels";
  renderCampaignMechanicsWorkspace();
}

function updateCaseNotesSearch(val) {
  state.notesSearchQuery = val;
  const camp = getActiveCampaign();
  const grid = $("caseNotesGrid");
  if (camp && grid) {
    const allItems = getCampaignNoteItems(camp.id);
    grid.innerHTML = CASE_NOTE_PANELS.map((panel) => renderCaseNotePanel(panel, allItems, val)).join("");
  } else {
    renderCampaignMechanicsWorkspace();
  }
}

function toggleAddCaseNote(category) {
  state.notesAddingCategory = state.notesAddingCategory === category ? null : category;
  state.notesEditingItemId = null;
  renderCampaignMechanicsWorkspace();
  if (state.notesAddingCategory) {
    setTimeout(() => $(`noteNewTitle_${state.notesAddingCategory}`)?.focus(), 20);
  }
}

function startCaseNoteEdit(itemId) {
  state.notesEditingItemId = itemId;
  state.notesAddingCategory = null;
  renderCampaignMechanicsWorkspace();
  setTimeout(() => $(`noteEditTitle_${itemId}`)?.focus(), 20);
}

function cancelCaseNoteEdit() {
  state.notesEditingItemId = null;
  renderCampaignMechanicsWorkspace();
}

async function submitNewCaseNoteItem(event, category) {
  event.preventDefault();
  if (!state.activeCampaignId) return;
  const title = ($(`noteNewTitle_${category}`)?.value || "").trim();
  const meta_label = ($(`noteNewMeta_${category}`)?.value || "").trim();
  const body = ($(`noteNewBody_${category}`)?.value || "").trim();
  const status = $(`noteNewStatus_${category}`)?.value || "open";
  if (!title) return;
  await api("/api/campaign_note_items", "POST", {
    campaign_id: state.activeCampaignId,
    category,
    title,
    meta_label,
    body,
    status
  });
  state.notesAddingCategory = null;
  await loadAllData();
}

async function submitEditCaseNoteItem(event, itemId) {
  event.preventDefault();
  const title = ($(`noteEditTitle_${itemId}`)?.value || "").trim();
  const meta_label = ($(`noteEditMeta_${itemId}`)?.value || "").trim();
  const body = ($(`noteEditBody_${itemId}`)?.value || "").trim();
  const status = $(`noteEditStatus_${itemId}`)?.value || "open";
  if (!title) return;
  await api(`/api/campaign_note_items/${itemId}`, "PUT", {
    title,
    meta_label,
    body,
    status
  });
  state.notesEditingItemId = null;
  await loadAllData();
}

async function cycleCaseNoteStatus(itemId) {
  const item = (state.campaign_note_items || []).find((n) => n.id === itemId);
  if (!item) return;
  const nextStatus = (CASE_NOTE_STATUS_META[item.status] || CASE_NOTE_STATUS_META.open).next;
  item.status = nextStatus;
  await api(`/api/campaign_note_items/${itemId}`, "PUT", { status: nextStatus });
  renderCampaignMechanicsWorkspace();
}

async function moveCaseNoteTimelineItem(itemId, dir) {
  const campId = state.activeCampaignId;
  if (!campId) return;
  const list = getCampaignNoteItems(campId).filter((item) => item.category === "timeline");
  const idx = list.findIndex((item) => item.id === itemId);
  const target = idx + dir;
  if (idx < 0 || target < 0 || target >= list.length) return;
  const current = list[idx];
  const neighbor = list[target];
  const curOrder = Number(current.sort_order) ?? idx;
  const neiOrder = Number(neighbor.sort_order) ?? target;
  const nextCurOrder = curOrder === neiOrder ? target : neiOrder;
  const nextNeiOrder = curOrder === neiOrder ? idx : curOrder;
  await Promise.all([
    api(`/api/campaign_note_items/${current.id}`, "PUT", { sort_order: nextCurOrder }),
    api(`/api/campaign_note_items/${neighbor.id}`, "PUT", { sort_order: nextNeiOrder })
  ]);
  await loadAllData();
}

async function deleteCaseNoteItem(itemId) {
  const item = (state.campaign_note_items || []).find((n) => n.id === itemId);
  if (!item || !confirm(`Excluir a nota "${item.title}"?`)) return;
  await api(`/api/campaign_note_items/${itemId}`, "DELETE");
  await loadAllData();
}

async function importLegacyNotesToIdeas(campaignId) {
  const camp = state.campaigns.find((c) => c.id === campaignId);
  const text = String(camp?.general_notes || "").trim();
  if (!camp || !text) return;
  await api("/api/campaign_note_items", "POST", {
    campaign_id: campaignId,
    category: "idea",
    title: "Anotações gerais importadas",
    meta_label: "Legado",
    body: text,
    status: "open"
  });
  state.notesSubTab = "panels";
  await loadAllData();
}

async function saveCampaignNotes(campaignId) {
  const camp = state.campaigns.find((c) => c.id === campaignId);
  if (!camp) return;

  const mechEl = $("campSeasonMechanicsInput");
  const notesEl = $("campGeneralNotesInput");
  if (!mechEl || !notesEl) return;

  const nextMechanics = mechEl.value;
  const nextNotes = notesEl.value;

  if (
    (camp.season_mechanics || "") === nextMechanics &&
    (camp.general_notes || "") === nextNotes
  ) {
    return;
  }

  camp.season_mechanics = nextMechanics;
  camp.general_notes = nextNotes;

  await api(`/api/campaigns/${campaignId}`, "PUT", {
    season_mechanics: nextMechanics,
    general_notes: nextNotes
  });
}
