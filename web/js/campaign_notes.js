// =========================================================================
// ABA: MECÂNICAS EXCLUSIVAS DA TEMPORADA & ANOTAÇÕES GERAIS DA CAMPANHA
// =========================================================================
function renderCampaignMechanicsWorkspace() {
  const main = $("mainWorkspace");

  if (!state.activeCampaignId) {
    main.innerHTML = `
      <div class="empty-state">
        <h2>Nenhuma campanha ativa</h2>
        <p>Crie ou selecione uma campanha na barra lateral para registrar as mecânicas exclusivas da temporada e suas anotações gerais.</p>
        <button class="primary" onclick="createCampaign()">+ Criar campanha</button>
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

  preserveScrollAround(() => {
    main.innerHTML = `
    <div class="scene-topbar">
      <div class="scene-title-row">
        <span class="dossier-tag">Notas do Caso</span>
        <strong style="font-size:15px; font-weight:700; color:var(--text);">${esc(camp.name)}</strong>
      </div>
    </div>

    <div class="scene-scroll-body scene-cockpit-mode">
      <div class="campaign-notes-workspace">
        <section class="campaign-note-pane">
          <div class="campaign-note-pane-header">
            <div>
              <div class="campaign-note-pane-title">Mecânicas Exclusivas da Temporada</div>
              <div class="campaign-note-pane-sub">Regras especiais, condições e efeitos da campanha</div>
            </div>
            <button class="primary icon-btn" onclick="saveCampaignNotes(${camp.id})">Salvar</button>
          </div>
          <div class="campaign-note-pane-body">
            <textarea
              id="campSeasonMechanicsInput"
              class="campaign-note-textarea"
              aria-label="Mecânicas exclusivas da temporada"
              placeholder="Descreva aqui as mecânicas exclusivas desta temporada (medidores de exposição, regras especiais de pavor, efeitos do elemento dominante)..."
              onblur="saveCampaignNotes(${camp.id})"
            >${esc(camp.season_mechanics || "")}</textarea>
          </div>
        </section>

        <section class="campaign-note-pane">
          <div class="campaign-note-pane-header">
            <div>
              <div class="campaign-note-pane-title">Anotações Gerais da Campanha</div>
              <div class="campaign-note-pane-sub">Lembretes de sessão, ganchos, facções e ideias</div>
            </div>
            <button class="primary icon-btn" onclick="saveCampaignNotes(${camp.id})">Salvar</button>
          </div>
          <div class="campaign-note-pane-body">
            <textarea
              id="campGeneralNotesInput"
              class="campaign-note-textarea"
              aria-label="Anotações gerais da campanha"
              placeholder="Anote aqui informações gerais da campanha, nomes de NPCs improvisados, resumos de sessões e segredos da trama..."
              onblur="saveCampaignNotes(${camp.id})"
            >${esc(camp.general_notes || "")}</textarea>
          </div>
        </section>
      </div>
    </div>
  `;
  }, { keepSceneScroll: isSameNotesView, keepSheetsScroll: false, keepSidebarScroll: false, keepDiceScroll: false });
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
