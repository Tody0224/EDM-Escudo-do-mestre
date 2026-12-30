// =========================================================================
// FICHAS: LISTA, CRIAÇÃO ASSISTIDA POR ROTAS E EDITOR ONLINE (ORDEM II / D&D 2024)
// =========================================================================
const WIZARD_STEPS_DND = [
  { id: "conceito", label: "Conceito" },
  { id: "classe", label: "Classe" },
  { id: "origem", label: "Origem" },
  { id: "atributos", label: "Atributos" },
  { id: "equipamento", label: "Equip. & Magias" },
  { id: "revisao", label: "Revisão" }
];

const WIZARD_STEPS_ORDEM = [
  { id: "conceito", label: "Conceito" },
  { id: "atributos", label: "Atributos" },
  { id: "pericias", label: "Perícias" },
  { id: "habilidades", label: "Habilidades" },
  { id: "equipamento", label: "Equip. & Rituais" },
  { id: "revisao", label: "Revisão" }
];

const ORDEM_DIE_OPTIONS = ["d4", "d6", "d8", "d10", "d12", "d20"];

function getWizardStepsForSystem(sys) {
  return sys === "dnd_2024" ? WIZARD_STEPS_DND : WIZARD_STEPS_ORDEM;
}

function getDndCatalogObject() {
  return {
    abilities: typeof DND_ABILITIES !== "undefined" ? DND_ABILITIES : [],
    skills: typeof DND_SKILLS !== "undefined" ? DND_SKILLS : [],
    classes: typeof DND_CLASSES !== "undefined" ? DND_CLASSES : [],
    species: typeof DND_SPECIES !== "undefined" ? DND_SPECIES : [],
    backgrounds: typeof DND_BACKGROUNDS !== "undefined" ? DND_BACKGROUNDS : [],
    originFeats: typeof DND_ORIGIN_FEATS !== "undefined" ? DND_ORIGIN_FEATS : [],
    spells: typeof DND_SPELLS !== "undefined" ? DND_SPELLS : []
  };
}

function getAgentSystem(agent) {
  const d = parseAgentData(agent?.data_json);
  return d.system === "dnd_2024" ? "dnd_2024" : "ordem_v2";
}

function getAgentInitials(name) {
  const parts = String(name || "?")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getAgentSummarySubtitle(agent) {
  const d = parseAgentData(agent.data_json);
  if (d.system === "dnd_2024") {
    const cat = getDndCatalogObject();
    const cls = cat.classes.find((c) => c.id === d.classId);
    const sp = cat.species.find((s) => s.id === d.speciesId);
    return [cls?.name || "Aventureiro", `Nível ${Number(d.level) || 1}`, sp?.name || ""].filter(Boolean).join(" · ");
  }
  return [d.ocupacao || "Agente", d.nivelNex ? `Nív./NEX ${d.nivelNex}` : ""].filter(Boolean).join(" · ");
}

function resetSheetWizardDraft(overrideSystem = "", isPersonal = false) {
  const sys = overrideSystem === "dnd_2024" || overrideSystem === "ordem_v2"
    ? overrideSystem
    : getActiveCampaignSystem();
  const baseList = isPersonal ? (state.agents || []).filter((a) => a.is_mine) : getCampaignAgents();
  const preset = SHEET_COLOR_PRESETS[baseList.length % SHEET_COLOR_PRESETS.length];
  if (sys === "dnd_2024") {
    const cat = getDndCatalogObject();
    const defCls = cat.classes.find((c) => c.id === "guerreiro") || cat.classes[0];
    const defBg = cat.backgrounds.find((b) => b.id === "soldado") || cat.backgrounds[0];
    state.sheetWizardDraft = {
      system: "dnd_2024",
      isPersonal: Boolean(isPersonal),
      name: "",
      portrait_data: "",
      accent_color: preset.accent,
      soft_color: preset.soft,
      classSkillPicks: defCls ? defCls.skillsPool.slice(0, defCls.skillChoices) : [],
      bgBonusMode: "2_1",
      bgPlus2: defBg?.abilities?.[0] || "FOR",
      bgPlus1: defBg?.abilities?.[1] || "CON",
      bgPlus1C: defBg?.abilities?.[2] || "DES",
      equipmentText: defCls?.equipment || "",
      cantripPicks: [],
      spellPicks: [],
      data: createDefaultDndAgentData()
    };
  } else {
    state.sheetWizardDraft = {
      system: "ordem_v2",
      isPersonal: Boolean(isPersonal),
      name: "",
      portrait_data: "",
      accent_color: preset.accent,
      soft_color: preset.soft,
      data: createDefaultAgentData()
    };
  }
}

function ensureSheetWizardDraft() {
  const isPersonal = state.sheetContextMode === "personal";
  const activeSys = isPersonal
    ? (state.newCharacterSystem === "dnd_2024" ? "dnd_2024" : "ordem_v2")
    : getActiveCampaignSystem();
  if (!state.sheetWizardDraft || state.sheetWizardDraft.system !== activeSys || Boolean(state.sheetWizardDraft.isPersonal) !== isPersonal) {
    resetSheetWizardDraft(activeSys, isPersonal);
  }
  return state.sheetWizardDraft;
}

function startGuidedSheetWizard() {
  state.sheetContextMode = "campaign";
  resetSheetWizardDraft(getActiveCampaignSystem(), false);
  navigateSheetHash("#ficha/nova/conceito");
}

function renderSheetsWorkspace() {
  if (state.sheetContextMode === "personal" && typeof renderPersonalCharactersWorkspace === "function") {
    renderPersonalCharactersWorkspace();
    return;
  }
  const main = $("mainWorkspace");
  if (!main) return;
  const playerView = isPlayerView();

  preserveScrollAround(() => {
    if (!state.activeCampaignId) {
      main.innerHTML = playerView ? `
        <div class="empty-state">
          <h2>Nenhuma campanha vinculada</h2>
          <p>Peça o código de convite ao seu Mestre para entrar na campanha e acessar sua ficha.</p>
          <div class="player-join-inline-box">
            <input id="sheetsEmptyJoinCode" class="mono" placeholder="Código de convite" aria-label="Código de convite" maxlength="16" />
            <button type="button" class="primary" onclick="joinCampaignByCode('sheetsEmptyJoinCode')">Entrar</button>
          </div>
        </div>
      ` : `
        <div class="empty-state">
          <h2>Nenhuma campanha ativa</h2>
          <p>Abra uma campanha na aba Campanhas para montar e editar as fichas da mesa.</p>
          <button type="button" class="primary" onclick="createCampaign()">+ Criar primeira campanha</button>
        </div>
      `;
      return;
    }

    const route = state.sheetRoute || { mode: "list", agentId: null, step: null };
    if (route.mode === "wizard") {
      if (playerView) {
        navigateSheetHash("#fichas");
        return;
      }
      renderSheetWizardView(main, route.step || "conceito");
      return;
    }
    if (route.mode === "print") {
      const agent = getCampaignAgents().find((a) => a.id === route.agentId)
        || (state.agents || []).find((a) => a.id === route.agentId && a.is_mine);
      if (!agent) {
        renderSheetNotFound(main);
        return;
      }
      renderSheetPrintView(main, agent);
      return;
    }
    if (route.mode === "edit") {
      const agent = getCampaignAgents().find((a) => a.id === route.agentId)
        || (state.agents || []).find((a) => a.id === route.agentId && a.is_mine);
      if (!agent) {
        renderSheetNotFound(main);
        return;
      }
      renderSheetEditorView(main, agent);
      return;
    }

    renderSheetsListView(main);
  }, { keepSceneScroll: true, keepSheetsScroll: true, keepSidebarScroll: false, keepDiceScroll: false });
}

function renderSheetNotFound(main) {
  const backHash = state.sheetContextMode === "personal" ? "#meus-personagens" : "#fichas";
  main.innerHTML = `
    <div class="empty-state">
      <h2>Ficha não encontrada</h2>
      <p>Esta ficha não pertence à campanha ativa ou foi removida.</p>
      <button type="button" class="primary" onclick="navigateSheetHash('${backHash}')">Voltar para personagens</button>
    </div>
  `;
}

// =========================================================================
// 1. LISTAGEM DE FICHAS (#fichas)
// =========================================================================
function renderSheetsListView(main) {
  const playerView = isPlayerView();
  const campAgents = getCampaignAgents();
  const sys = getActiveCampaignSystem();
  const sysLabel = getCampaignSystemLabel(sys);
  const detachedCompatible = playerView
    ? (state.agents || []).filter((a) => a && a.is_mine && !a.campaign_id && getAgentSystem(a) === sys)
    : [];

  main.innerHTML = `
    <div class="sheets-shell">
      <header class="sheets-topbar">
        <div class="sheets-title-group">
          <h2 class="sheets-heading">Personagens da Mesa</h2>
          <span class="sheets-sys-meta mono">${esc(sysLabel)} · <span class="tabular">${campAgents.length}</span></span>
        </div>

        <div class="sheets-top-actions">
          ${!playerView ? `
            <button type="button" class="icon-btn" onclick="createQuickBlankSheet()">+ Ficha em branco</button>
            <button type="button" class="primary" onclick="startGuidedSheetWizard()">+ Novo personagem assistido</button>
          ` : `
            <button type="button" class="primary" onclick="startPersonalCharacterWizard('${esc(sys)}')">+ Criar meu personagem</button>
          `}
        </div>
      </header>

      <div class="sheets-scroll-body">
        ${campAgents.length === 0 ? `
          <div class="empty-state sheets-empty-state">
            <h2>Nenhum personagem nesta mesa</h2>
            ${playerView
              ? `<p>Você ainda não tem um personagem vinculado a esta campanha de <strong>${esc(sysLabel)}</strong>.</p>
                 <div class="sheets-empty-actions">
                   ${detachedCompatible.length ? `
                     <select class="char-link-select" aria-label="Vincular personagem existente" onchange="if (this.value) linkCharacterToCampaign(Number(this.value), ${state.activeCampaignId})">
                       <option value="">Vincular um dos meus personagens...</option>
                       ${detachedCompatible.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join("")}
                     </select>
                   ` : ""}
                   <button type="button" class="primary" onclick="startPersonalCharacterWizard('${esc(sys)}')">+ Criar meu personagem (${esc(sysLabel)})</button>
                 </div>`
              : `<p>Use a criação assistida passo a passo para montar uma ficha de <strong>${esc(sysLabel)}</strong> ou comece com uma ficha em branco.</p>
                 <div class="sheets-empty-actions">
                   <button type="button" class="primary" onclick="startGuidedSheetWizard()">+ Novo personagem assistido</button>
                   <button type="button" class="icon-btn" onclick="createQuickBlankSheet()">+ Ficha em branco</button>
                 </div>`}
          </div>
        ` : `
          <div class="sheets-roster-grid">
            ${campAgents.map((agent) => {
              const d = parseAgentData(agent.data_json);
              const isDnd = d.system === "dnd_2024";
              const cat = getDndCatalogObject();
              const dndDerived = isDnd ? computeDndSheetDerived(d, cat) : null;
              const stat1Label = "PV";
              const stat1Val = isDnd
                ? `${d.hpCurrent || d.hpMax || dndDerived.suggestedMaxHp}/${d.hpMax || dndDerived.suggestedMaxHp}`
                : `${d.pvAtual || d.pvMax || "12"}/${d.pvMax || "12"}`;
              const stat2Label = isDnd ? "CA" : "PD";
              const stat2Val = isDnd
                ? `${d.ac || dndDerived.suggestedAc}`
                : `${d.pdAtual || d.pdMax || "10"}/${d.pdMax || "10"}`;
              const canEdit = !playerView || Boolean(agent.is_mine);

              return `
                <article class="sheet-roster-card">
                  <div class="sheet-roster-head">
                    <div class="sheet-roster-avatar" style="border-color:${esc(agent.accent_color || "var(--primary)")}">
                      ${agent.portrait_data
                        ? `<img src="${esc(agent.portrait_data)}" alt="Retrato de ${esc(agent.name)}" />`
                        : `<span class="mono">${esc(getAgentInitials(agent.name))}</span>`}
                    </div>
                    <div class="sheet-roster-info">
                      <h3 class="sheet-roster-name">${esc(agent.name)}</h3>
                      <div class="sheet-roster-sub">${esc(getAgentSummarySubtitle(agent))}</div>
                      ${playerView && agent.is_mine ? `<div class="sheet-roster-mine mono">Sua ficha</div>` : ""}
                      ${!playerView && agent.player_email ? `<div class="sheet-roster-owner mono">Jogador: ${esc(agent.player_email)}</div>` : ""}
                    </div>
                  </div>

                  <div class="sheet-roster-stats tabular">
                    <div class="sheet-roster-stat">
                      <span>${stat1Label}</span>
                      <strong>${esc(stat1Val)}</strong>
                    </div>
                    <div class="sheet-roster-stat">
                      <span>${stat2Label}</span>
                      <strong>${esc(stat2Val)}</strong>
                    </div>
                    <div class="sheet-roster-stat">
                      <span>Sistema</span>
                      <strong>${isDnd ? "D&amp;D 2024" : "Ordem II"}</strong>
                    </div>
                  </div>

                  <div class="sheet-roster-actions">
                    <button type="button" class="primary" onclick="navigateSheetHash('#ficha/${agent.id}')">${canEdit ? "Editar" : "Abrir"}</button>
                    <button type="button" class="icon-btn" onclick="navigateSheetHash('#ficha/${agent.id}/imprimir')">PDF A4</button>
                    ${!playerView ? `
                      <button type="button" class="icon-btn" onclick="duplicateAgentSheet(${agent.id})">Duplicar</button>
                      <button type="button" class="icon-btn danger" onclick="deleteAgentSheet(${agent.id})">Excluir</button>
                    ` : ""}
                  </div>
                </article>
              `;
            }).join("")}
          </div>
        `}
      </div>
    </div>
  `;
}

// =========================================================================
// 2. ASSISTENTE DE CRIAÇÃO POR ROTAS (#ficha/nova/<etapa>)
// =========================================================================
function syncWizardDndDerivedBonuses(draft) {
  if (!draft || draft.system !== "dnd_2024") return;
  const bonuses = { FOR: 0, DES: 0, CON: 0, INT: 0, SAB: 0, CAR: 0 };
  if (draft.bgBonusMode === "1_1_1") {
    if (draft.bgPlus2) bonuses[draft.bgPlus2] = (bonuses[draft.bgPlus2] || 0) + 1;
    if (draft.bgPlus1) bonuses[draft.bgPlus1] = (bonuses[draft.bgPlus1] || 0) + 1;
    if (draft.bgPlus1C) bonuses[draft.bgPlus1C] = (bonuses[draft.bgPlus1C] || 0) + 1;
  } else {
    if (draft.bgPlus2) bonuses[draft.bgPlus2] = (bonuses[draft.bgPlus2] || 0) + 2;
    if (draft.bgPlus1 && draft.bgPlus1 !== draft.bgPlus2) {
      bonuses[draft.bgPlus1] = (bonuses[draft.bgPlus1] || 0) + 1;
    }
  }
  draft.data.abilityBonuses = bonuses;
}

function syncWizardDndSkillsAndFeats(draft) {
  if (!draft || draft.system !== "dnd_2024") return;
  const cat = getDndCatalogObject();
  const cls = cat.classes.find((c) => c.id === draft.data.classId);
  const bg = cat.backgrounds.find((b) => b.id === draft.data.backgroundId);
  if (bg) {
    draft.data.originFeatId = bg.featId;
  }
  if (cls) {
    draft.data.savingThrowProfs = [...cls.saves];
  }
  const merged = new Set([...(draft.classSkillPicks || []), ...(bg?.skills || [])]);
  draft.data.skillProfs = Array.from(merged);
}

function renderSheetWizardView(main, rawStep) {
  const draft = ensureSheetWizardDraft();
  const sys = draft.system;
  const steps = getWizardStepsForSystem(sys);
  let stepIdx = steps.findIndex((s) => s.id === rawStep);
  if (stepIdx < 0) stepIdx = 0;
  const step = steps[stepIdx];
  const prevStep = stepIdx > 0 ? steps[stepIdx - 1] : null;
  const nextStep = stepIdx < steps.length - 1 ? steps[stepIdx + 1] : null;

  if (sys === "dnd_2024") {
    syncWizardDndDerivedBonuses(draft);
    syncWizardDndSkillsAndFeats(draft);
  }

  let bodyHtml = "";
  if (sys === "dnd_2024") {
    if (step.id === "conceito") bodyHtml = renderDndWizardConceito(draft);
    else if (step.id === "classe") bodyHtml = renderDndWizardClasse(draft);
    else if (step.id === "origem") bodyHtml = renderDndWizardOrigem(draft);
    else if (step.id === "atributos") bodyHtml = renderDndWizardAtributos(draft);
    else if (step.id === "equipamento") bodyHtml = renderDndWizardEquipamento(draft);
    else bodyHtml = renderDndWizardRevisao(draft);
  } else {
    if (step.id === "conceito") bodyHtml = renderOrdemWizardConceito(draft);
    else if (step.id === "atributos") bodyHtml = renderOrdemWizardAtributos(draft);
    else if (step.id === "pericias") bodyHtml = renderOrdemWizardPericias(draft);
    else if (step.id === "habilidades") bodyHtml = renderOrdemWizardHabilidades(draft);
    else if (step.id === "equipamento") bodyHtml = renderOrdemWizardEquipamento(draft);
    else bodyHtml = renderOrdemWizardRevisao(draft);
  }

  main.innerHTML = `
    <div class="wizard-shell">
      <header class="wizard-topbar">
        <div class="wizard-title-row">
          <button type="button" class="icon-btn" onclick="cancelSheetWizard()">← Fichas</button>
          <div>
            <h2 class="wizard-heading">Nova ficha assistida · ${esc(getCampaignSystemLabel(sys))}</h2>
            <p class="wizard-subheading mono tabular">Etapa ${stepIdx + 1} de ${steps.length} — ${esc(step.label)}</p>
          </div>
        </div>

        <nav class="wizard-stepper" aria-label="Etapas da criação">
          ${steps.map((s, idx) => `
            <button
              type="button"
              class="wizard-step-btn ${idx === stepIdx ? "active" : ""} ${idx < stepIdx ? "done" : ""}"
              onclick="navigateSheetHash('#ficha/nova/${s.id}')"
            >
              <span class="wizard-step-num mono tabular">${idx + 1}</span>
              <span class="wizard-step-label">${esc(s.label)}</span>
            </button>
          `).join("")}
        </nav>
      </header>

      <div class="wizard-scroll-body">
        <div class="wizard-content-card">
          ${bodyHtml}
        </div>
      </div>

      <footer class="wizard-footer">
        <div>
          ${prevStep ? `<button type="button" class="icon-btn" onclick="navigateSheetHash('#ficha/nova/${prevStep.id}')">← ${esc(prevStep.label)}</button>` : `<button type="button" class="icon-btn" onclick="cancelSheetWizard()">Cancelar</button>`}
        </div>
        <div class="wizard-footer-right">
          ${nextStep
            ? `<button type="button" class="primary" onclick="navigateSheetHash('#ficha/nova/${nextStep.id}')">Próximo: ${esc(nextStep.label)} →</button>`
            : `<button type="button" class="primary" onclick="finalizeSheetWizard()">Criar ficha</button>`}
        </div>
      </footer>
    </div>
  `;
}

function renderWizardPortraitField(draft) {
  return `
    <div class="wizard-portrait-row">
      <div class="wizard-portrait-preview">
        ${draft.portrait_data
          ? `<img src="${esc(draft.portrait_data)}" alt="Prévia do retrato" />`
          : `<span class="mono">${esc(getAgentInitials(draft.name || "NJ"))}</span>`}
      </div>
      <div class="wizard-portrait-controls">
        <label for="wizardPortraitInput" class="icon-btn" style="cursor:pointer;">Enviar retrato</label>
        <input id="wizardPortraitInput" type="file" accept="image/*" hidden onchange="handleWizardPortraitSelect(event)" />
        ${draft.portrait_data ? `<button type="button" class="icon-btn danger" onclick="clearWizardPortrait()">Remover</button>` : ""}
        <small>PNG, JPEG ou WebP opcional para a ficha e impressão A4.</small>
      </div>
    </div>
  `;
}

function renderDndWizardConceito(draft) {
  const d = draft.data;
  return `
    <h3 class="wizard-section-title">Conceito do personagem</h3>
    <p class="wizard-section-desc">Defina o nome, nível inicial e alinhamento antes de escolher sua classe.</p>
    <div class="wizard-form-grid">
      <div class="wizard-field wizard-field-wide">
        <label for="wizNameInput">Nome do personagem</label>
        <input id="wizNameInput" type="text" maxlength="80" placeholder="Ex: Eldrin Folhaverde" value="${esc(draft.name)}" oninput="state.sheetWizardDraft.name = this.value" />
      </div>
      <div class="wizard-field">
        <label for="wizLevelInput">Nível inicial</label>
        <input id="wizLevelInput" type="number" min="1" max="20" value="${Number(d.level) || 1}" onchange="updateWizardDndData('level', Math.max(1, Math.min(20, Number(this.value) || 1)))" />
      </div>
      <div class="wizard-field">
        <label for="wizAlignInput">Alinhamento</label>
        <select id="wizAlignInput" onchange="updateWizardDndData('alignment', this.value)">
          ${["Leal e Bom", "Neutro e Bom", "Caótico e Bom", "Leal e Neutro", "Neutro", "Caótico e Neutro", "Leal e Mau", "Neutro e Mau", "Caótico e Mau"].map((al) => `
            <option value="${al}" ${d.alignment === al ? "selected" : ""}>${al}</option>
          `).join("")}
        </select>
      </div>
    </div>
    ${renderWizardPortraitField(draft)}
  `;
}

function renderDndWizardClasse(draft) {
  const cat = getDndCatalogObject();
  const d = draft.data;
  const activeClass = cat.classes.find((c) => c.id === d.classId) || cat.classes[0];
  const picks = draft.classSkillPicks || [];

  return `
    <h3 class="wizard-section-title">Escolha a classe</h3>
    <p class="wizard-section-desc">Cada classe define seu Dado de Vida, salvaguardas, equipamento inicial e perícias.</p>

    <div class="wizard-option-grid">
      ${cat.classes.map((cls) => `
        <button
          type="button"
          class="wizard-option-card ${cls.id === d.classId ? "is-selected" : ""}"
          onclick="selectWizardDndClass('${cls.id}')"
        >
          <div class="wizard-opt-head">
            <strong>${esc(cls.name)}</strong>
            <span class="mono tabular">d${cls.hitDie}</span>
          </div>
          <div class="wizard-opt-meta mono">${esc(cls.primary.join("/"))} · Salv. ${esc(cls.saves.join(", "))}</div>
          <p>${esc(cls.summary)}</p>
        </button>
      `).join("")}
    </div>

    ${activeClass ? `
      <div class="wizard-sub-panel">
        <div class="wizard-sub-head">
          <strong>Perícias de ${esc(activeClass.name)}</strong>
          <span class="mono tabular">${picks.length}/${activeClass.skillChoices} selecionadas</span>
        </div>
        <div class="wizard-check-grid">
          ${activeClass.skillsPool.map((sk) => {
            const checked = picks.includes(sk);
            const disabled = !checked && picks.length >= activeClass.skillChoices;
            return `
              <label class="wizard-check-item ${checked ? "is-checked" : ""}">
                <input type="checkbox" ${checked ? "checked" : ""} ${disabled ? "disabled" : ""} onchange="toggleWizardDndClassSkill('${esc(sk)}')" />
                <span>${esc(sk)}</span>
              </label>
            `;
          }).join("")}
        </div>
      </div>
    ` : ""}
  `;
}

function renderDndWizardOrigem(draft) {
  const cat = getDndCatalogObject();
  const d = draft.data;
  const activeBg = cat.backgrounds.find((b) => b.id === d.backgroundId) || cat.backgrounds[0];
  const activeFeat = cat.originFeats.find((f) => f.id === activeBg?.featId);

  return `
    <h3 class="wizard-section-title">Espécie e Antecedente (2024)</h3>
    <p class="wizard-section-desc">Em D&amp;D 2024, os bônus de atributo e o Talento de Origem vêm do Antecedente.</p>

    <div class="wizard-sub-panel">
      <div class="wizard-sub-head"><strong>Espécie</strong></div>
      <div class="wizard-option-grid compact">
        ${cat.species.map((sp) => `
          <button
            type="button"
            class="wizard-option-card ${sp.id === d.speciesId ? "is-selected" : ""}"
            onclick="selectWizardDndSpecies('${sp.id}')"
          >
            <div class="wizard-opt-head">
              <strong>${esc(sp.name)}</strong>
              <span class="mono">${esc(sp.speed)}</span>
            </div>
            <p>${esc(sp.traits)}</p>
          </button>
        `).join("")}
      </div>
    </div>

    <div class="wizard-sub-panel">
      <div class="wizard-sub-head"><strong>Antecedente</strong></div>
      <div class="wizard-option-grid compact">
        ${cat.backgrounds.map((bg) => {
          const feat = cat.originFeats.find((f) => f.id === bg.featId);
          return `
            <button
              type="button"
              class="wizard-option-card ${bg.id === d.backgroundId ? "is-selected" : ""}"
              onclick="selectWizardDndBackground('${bg.id}')"
            >
              <div class="wizard-opt-head">
                <strong>${esc(bg.name)}</strong>
                <span class="mono">${esc(bg.abilities.join("/"))}</span>
              </div>
              <div class="wizard-opt-meta">${esc(bg.skills.join(", "))} · Talento: ${esc(feat?.name || bg.featId)}</div>
            </button>
          `;
        }).join("")}
      </div>

      ${activeFeat ? `
        <div class="wizard-callout-line">
          <strong>Talento de Origem automático — ${esc(activeFeat.name)}:</strong> ${esc(activeFeat.summary)}
        </div>
      ` : ""}
    </div>
  `;
}

function renderDndWizardAtributos(draft) {
  const cat = getDndCatalogObject();
  const d = draft.data;
  const bg = cat.backgrounds.find((b) => b.id === d.backgroundId) || cat.backgrounds[0];
  const allowedAttrs = bg?.abilities || ["FOR", "DES", "CON"];
  const derived = computeDndSheetDerived(d, cat);
  const pbCost = dndPointBuyCost(d.abilityScores);
  const method = d.scoreMethod || "array";

  return `
    <h3 class="wizard-section-title">Atributos e bônus de antecedente</h3>
    <p class="wizard-section-desc">Escolha o método de geração e distribua os bônus de <strong>${esc(bg?.name || "Antecedente")}</strong> (${esc(allowedAttrs.join(", "))}).</p>

    <div class="wizard-inline-tabs">
      <button type="button" class="wizard-tab-btn ${method === "array" ? "active" : ""}" onclick="setWizardDndScoreMethod('array')">Arranjo padrão</button>
      <button type="button" class="wizard-tab-btn ${method === "pointbuy" ? "active" : ""}" onclick="setWizardDndScoreMethod('pointbuy')">Compra de pontos (27)</button>
      <button type="button" class="wizard-tab-btn ${method === "manual" ? "active" : ""}" onclick="setWizardDndScoreMethod('manual')">Manual</button>
      ${method === "pointbuy" ? `
        <span class="wizard-pb-counter mono tabular ${pbCost > 27 ? "is-over" : ""}">
          ${Number.isNaN(pbCost) ? "Valor fora da faixa 8–15" : `Gastos: ${pbCost} / 27 pts`}
        </span>
      ` : ""}
    </div>

    <div class="wizard-abilities-grid tabular">
      ${cat.abilities.map((ab) => {
        const base = Number(d.abilityScores[ab.key]) || 10;
        const bonus = Number(d.abilityBonuses[ab.key]) || 0;
        const total = derived.finalScores[ab.key];
        const mod = derived.mods[ab.key];
        let controlHtml = "";
        if (method === "array") {
          controlHtml = `
            <select id="wizAttr_${ab.key}" aria-label="${esc(ab.label)}" onchange="setWizardDndStandardArray('${ab.key}', this.value)">
              ${DND_STANDARD_ARRAY.map((val) => `<option value="${val}" ${base === val ? "selected" : ""}>${val}</option>`).join("")}
            </select>
          `;
        } else if (method === "pointbuy") {
          const canMinus = base > 8;
          const nextCost = base < 15 ? dndPointBuyCost({ ...d.abilityScores, [ab.key]: base + 1 }) : 99;
          const canPlus = base < 15 && nextCost <= 27;
          controlHtml = `
            <div style="display:flex;align-items:center;gap:4px;">
              <button type="button" class="icon-btn" ${canMinus ? "" : "disabled"} onclick="stepWizardDndPointBuy('${ab.key}', -1)" aria-label="Diminuir ${esc(ab.label)}">−</button>
              <strong id="wizAttr_${ab.key}" class="mono" style="flex:1;text-align:center;font-size:15px;">${base}</strong>
              <button type="button" class="icon-btn" ${canPlus ? "" : "disabled"} onclick="stepWizardDndPointBuy('${ab.key}', 1)" aria-label="Aumentar ${esc(ab.label)}">+</button>
            </div>
          `;
        } else {
          controlHtml = `
            <input
              id="wizAttr_${ab.key}"
              type="number"
              min="3"
              max="20"
              value="${base}"
              onchange="setWizardDndBaseScore('${ab.key}', this.value)"
            />
          `;
        }
        return `
          <div class="wizard-ability-card">
            <label for="wizAttr_${ab.key}">${esc(ab.label)} <span class="mono">${ab.key}</span></label>
            ${controlHtml}
            <div class="wizard-ability-derived mono">
              <span>${bonus ? `${base} + ${bonus} = ` : ""}<strong>${total}</strong></span>
              <span class="wizard-mod">${formatSignedMod(mod)}</span>
            </div>
          </div>
        `;
      }).join("")}
    </div>

    <div class="wizard-sub-panel">
      <div class="wizard-sub-head">
        <strong>Bônus do antecedente</strong>
        <div class="wizard-inline-tabs compact">
          <button type="button" class="wizard-tab-btn ${draft.bgBonusMode !== "1_1_1" ? "active" : ""}" onclick="setWizardDndBonusMode('2_1')">+2 / +1</button>
          <button type="button" class="wizard-tab-btn ${draft.bgBonusMode === "1_1_1" ? "active" : ""}" onclick="setWizardDndBonusMode('1_1_1')">+1 / +1 / +1</button>
        </div>
      </div>

      ${draft.bgBonusMode === "1_1_1" ? `
        <div class="wizard-callout-line">Aplicando <strong>+1 em ${esc(allowedAttrs.join(", +1 em "))}</strong> automaticamente.</div>
      ` : `
        <div class="wizard-form-grid">
          <div class="wizard-field">
            <label for="wizBgPlus2">Recebe +2</label>
            <select id="wizBgPlus2" onchange="setWizardDndBgPick('bgPlus2', this.value)">
              ${allowedAttrs.map((k) => `<option value="${k}" ${draft.bgPlus2 === k ? "selected" : ""}>${k}</option>`).join("")}
            </select>
          </div>
          <div class="wizard-field">
            <label for="wizBgPlus1">Recebe +1</label>
            <select id="wizBgPlus1" onchange="setWizardDndBgPick('bgPlus1', this.value)">
              ${allowedAttrs.filter((k) => k !== draft.bgPlus2).map((k) => `<option value="${k}" ${draft.bgPlus1 === k ? "selected" : ""}>${k}</option>`).join("")}
            </select>
          </div>
        </div>
      `}
    </div>

    <div class="wizard-live-strip tabular mono">
      <span>PV máx. sugerido: <strong>${derived.suggestedMaxHp}</strong></span>
      <span>CA sugerida: <strong>${derived.suggestedAc}</strong></span>
      <span>Iniciativa: <strong>${formatSignedMod(derived.initiative)}</strong></span>
      <span>Proficiência: <strong>${formatSignedMod(derived.profBonus)}</strong></span>
    </div>
  `;
}

function renderDndWizardEquipamento(draft) {
  const cat = getDndCatalogObject();
  const d = draft.data;
  const cls = cat.classes.find((c) => c.id === d.classId);
  const sc = cls?.spellcaster || null;
  const classSpells = sc ? filterDndSpells(cat.spells, { className: cls.name }) : [];
  const cantrips = classSpells.filter((s) => s.level === 0);
  const lvl1Spells = classSpells.filter((s) => s.level === 1);
  const cantripPicks = draft.cantripPicks || [];
  const spellPicks = draft.spellPicks || [];

  return `
    <h3 class="wizard-section-title">Equipamento inicial ${sc ? "e magias" : ""}</h3>
    <p class="wizard-section-desc">Ajuste o kit inicial sugerido pela classe${sc ? " e selecione seus truques e magias de 1º círculo" : ""}.</p>

    <div class="wizard-field">
      <label for="wizEquipText">Equipamento inicial (um item por linha ou separado por vírgula)</label>
      <textarea id="wizEquipText" rows="4" oninput="state.sheetWizardDraft.equipmentText = this.value">${esc(draft.equipmentText || "")}</textarea>
    </div>

    ${sc ? `
      ${sc.cantrips > 0 ? `
        <div class="wizard-sub-panel">
          <div class="wizard-sub-head">
            <strong>Truques de ${esc(cls.name)}</strong>
            <span class="mono tabular">${cantripPicks.length}/${sc.cantrips}</span>
          </div>
          <div class="wizard-check-grid">
            ${cantrips.map((sp) => {
              const checked = cantripPicks.includes(sp.id);
              const disabled = !checked && cantripPicks.length >= sc.cantrips;
              return `
                <label class="wizard-check-item ${checked ? "is-checked" : ""}" title="${esc(sp.summary)}">
                  <input type="checkbox" ${checked ? "checked" : ""} ${disabled ? "disabled" : ""} onchange="toggleWizardDndSpell('cantripPicks', '${sp.id}', ${sc.cantrips})" />
                  <span>${esc(sp.name)}</span>
                </label>
              `;
            }).join("")}
          </div>
        </div>
      ` : ""}

      <div class="wizard-sub-panel">
        <div class="wizard-sub-head">
          <strong>Magias de 1º círculo</strong>
          <span class="mono tabular">${spellPicks.length}/${sc.level1Known}</span>
        </div>
        <div class="wizard-check-grid">
          ${lvl1Spells.map((sp) => {
            const checked = spellPicks.includes(sp.id);
            const disabled = !checked && spellPicks.length >= sc.level1Known;
            return `
              <label class="wizard-check-item ${checked ? "is-checked" : ""}" title="${esc(sp.summary)}">
                <input type="checkbox" ${checked ? "checked" : ""} ${disabled ? "disabled" : ""} onchange="toggleWizardDndSpell('spellPicks', '${sp.id}', ${sc.level1Known})" />
                <span>${esc(sp.name)}</span>
              </label>
            `;
          }).join("")}
        </div>
      </div>
    ` : `<div class="wizard-callout-line">A classe <strong>${esc(cls?.name || "")}</strong> não utiliza magias no nível 1.</div>`}
  `;
}

function renderDndWizardRevisao(draft) {
  const cat = getDndCatalogObject();
  const d = draft.data;
  const cls = cat.classes.find((c) => c.id === d.classId);
  const sp = cat.species.find((s) => s.id === d.speciesId);
  const bg = cat.backgrounds.find((b) => b.id === d.backgroundId);
  const feat = cat.originFeats.find((f) => f.id === d.originFeatId);
  const derived = computeDndSheetDerived(d, cat);
  const name = draft.name.trim() || `${cls?.name || "Aventureiro"} Nível ${derived.level}`;

  return `
    <h3 class="wizard-section-title">Revisão final</h3>
    <p class="wizard-section-desc">Confira o resumo calculado automaticamente. Depois você poderá editar tudo e gerar o PDF A4.</p>

    <div class="wizard-review-grid">
      <div class="wizard-review-block">
        <h4>Identidade</h4>
        <p><strong>${esc(name)}</strong></p>
        <p>${esc(cls?.name || "")} · Nível ${derived.level} · ${esc(sp?.name || "")}</p>
        <p>Antecedente: ${esc(bg?.name || "")} · ${esc(d.alignment || "Neutro")}</p>
        <p>Talento de Origem: <strong>${esc(feat?.name || "-")}</strong></p>
      </div>
      <div class="wizard-review-block tabular">
        <h4>Estatísticas iniciais</h4>
        <p>PV Máx.: <strong>${derived.suggestedMaxHp}</strong> · CA: <strong>${derived.suggestedAc}</strong> · Inic.: <strong>${formatSignedMod(derived.initiative)}</strong></p>
        <p>Proficiência: <strong>${formatSignedMod(derived.profBonus)}</strong> · Dado de Vida: <strong>${derived.level}d${derived.hitDie}</strong></p>
        <p class="mono">${cat.abilities.map((a) => `${a.key} ${derived.finalScores[a.key]} (${formatSignedMod(derived.mods[a.key])})`).join(" · ")}</p>
      </div>
      <div class="wizard-review-block">
        <h4>Perícias proficientes</h4>
        <p>${esc((d.skillProfs || []).join(", ") || "Nenhuma selecionada")}</p>
      </div>
      <div class="wizard-review-block">
        <h4>Salvaguardas</h4>
        <p>${esc((derived.saveProfs || []).join(", "))}</p>
      </div>
    </div>
  `;
}

// --- Wizard Ordem Paranormal II ---
function renderOrdemWizardConceito(draft) {
  const d = draft.data;
  return `
    <h3 class="wizard-section-title">Conceito do agente</h3>
    <p class="wizard-section-desc">Informe a identidade básica, ocupação e nível/NEX do personagem.</p>
    <div class="wizard-form-grid">
      <div class="wizard-field wizard-field-wide">
        <label for="wizOrdemName">Nome do agente</label>
        <input id="wizOrdemName" type="text" maxlength="80" placeholder="Ex: Marina Vasconcelos" value="${esc(draft.name)}" oninput="state.sheetWizardDraft.name = this.value" />
      </div>
      <div class="wizard-field">
        <label for="wizOrdemPerfil">Perfil</label>
        <input id="wizOrdemPerfil" type="text" value="${esc(d.perfil)}" oninput="state.sheetWizardDraft.data.perfil = this.value" />
      </div>
      <div class="wizard-field">
        <label for="wizOrdemOcup">Ocupação</label>
        <input id="wizOrdemOcup" type="text" value="${esc(d.ocupacao)}" oninput="state.sheetWizardDraft.data.ocupacao = this.value" />
      </div>
      <div class="wizard-field">
        <label for="wizOrdemNex">Nível / NEX</label>
        <input id="wizOrdemNex" type="text" value="${esc(d.nivelNex)}" oninput="state.sheetWizardDraft.data.nivelNex = this.value" />
      </div>
      <div class="wizard-field wizard-field-wide">
        <label for="wizOrdemPers">Personalidade / Conceito</label>
        <textarea id="wizOrdemPers" rows="3" oninput="state.sheetWizardDraft.data.personalidade = this.value">${esc(d.personalidade)}</textarea>
      </div>
    </div>
    ${renderWizardPortraitField(draft)}
  `;
}

function renderOrdemWizardAtributos(draft) {
  const d = draft.data;
  const derived = computeOrdemSheetDerived(d);
  return `
    <h3 class="wizard-section-title">Atributos (dados)</h3>
    <p class="wizard-section-desc">Em Ordem Paranormal II os atributos variam de d4 a d12 (d20 apenas por efeito paranormal).</p>
    <div class="wizard-abilities-grid three-cols">
      ${[
        { key: "attrFisico", label: "Físico" },
        { key: "attrMente", label: "Mente" },
        { key: "attrEmocao", label: "Emoção" }
      ].map((attr) => `
        <div class="wizard-ability-card">
          <label for="wizOrdem_${attr.key}">${attr.label}</label>
          <select id="wizOrdem_${attr.key}" onchange="updateWizardOrdemData('${attr.key}', this.value)">
            ${ORDEM_DIE_OPTIONS.map((die) => `<option value="${die}" ${d[attr.key] === die ? "selected" : ""}>${die}</option>`).join("")}
          </select>
        </div>
      `).join("")}
    </div>
    <div class="wizard-live-strip mono tabular">
      <span>PV máx. sugerido: <strong>${derived.suggestedPvMax}</strong></span>
      <span>PD máx. sugerido: <strong>${derived.suggestedPdMax}</strong></span>
    </div>
  `;
}

function getOrdemSkillAttrTag(skillName) {
  if (typeof ORDEM_SKILLS_META !== "undefined" && Array.isArray(ORDEM_SKILLS_META)) {
    const found = ORDEM_SKILLS_META.find((m) => m.name === skillName);
    if (found && found.attr) {
      if (found.attr.startsWith("F")) return "FÍS";
      if (found.attr.startsWith("M")) return "MEN";
      if (found.attr.startsWith("E")) return "EMO";
      return found.attr.slice(0, 3).toUpperCase();
    }
  }
  return "";
}

function renderOrdemWizardPericias(draft) {
  const d = draft.data;
  const trainedCount = SHEET_SKILLS_LIST.filter((sk) => d.skills[sk] && d.skills[sk] !== "d4").length;
  return `
    <h3 class="wizard-section-title">Perícias iniciais</h3>
    <p class="wizard-section-desc">Todas as 20 perícias iniciam em d4. Ajuste os dados treinados do personagem. <strong class="mono">Treinadas: ${trainedCount}</strong></p>
    <div class="wizard-skills-grid">
      ${SHEET_SKILLS_LIST.map((sk) => {
        const attrTag = getOrdemSkillAttrTag(sk);
        return `
          <div class="wizard-skill-row">
            <label for="wizOrdemSk_${sk}">${esc(sk)}${attrTag ? ` <small class="mono" style="opacity:0.7;">(${attrTag})</small>` : ""}</label>
            <select id="wizOrdemSk_${sk}" onchange="state.sheetWizardDraft.data.skills['${sk}'] = this.value; renderSheetsWorkspace();">
              ${ORDEM_DIE_OPTIONS.map((die) => `<option value="${die}" ${(d.skills[sk] || "d4") === die ? "selected" : ""}>${die}</option>`).join("")}
            </select>
          </div>
        `;
      }).join("")}
    </div>
    <div class="wizard-field" style="margin-top:14px;">
      <label for="wizOrdemApt">Aptidão especializada</label>
      <input id="wizOrdemApt" type="text" value="${esc(d.aptidao)}" oninput="state.sheetWizardDraft.data.aptidao = this.value" />
    </div>
  `;
}

function renderOrdemWizardHabilidades(draft) {
  const d = draft.data;
  return `
    <h3 class="wizard-section-title">Habilidades e mecânica da campanha</h3>
    <p class="wizard-section-desc">Adicione habilidades iniciais ou anote a mecânica exclusiva do personagem.</p>
    <div class="wizard-ability-editor-list">
      ${d.abilities.map((ab, idx) => `
        <div class="wizard-ability-edit-row">
          <input type="text" value="${esc(ab.title)}" placeholder="Nome da habilidade" oninput="state.sheetWizardDraft.data.abilities[${idx}].title = this.value" />
          <textarea rows="2" placeholder="Descrição do efeito" oninput="state.sheetWizardDraft.data.abilities[${idx}].desc = this.value">${esc(ab.desc)}</textarea>
          <button type="button" class="icon-btn danger" onclick="removeWizardOrdemAbility(${idx})">Remover</button>
        </div>
      `).join("")}
    </div>
    <button type="button" class="icon-btn" style="margin-top:8px;" onclick="addWizardOrdemAbility()">+ Adicionar habilidade</button>

    <div class="wizard-form-grid" style="margin-top:16px;">
      <div class="wizard-field">
        <label for="wizOrdemMechTitle">Título da mecânica</label>
        <input id="wizOrdemMechTitle" type="text" value="${esc(d.dejavuTitle)}" oninput="state.sheetWizardDraft.data.dejavuTitle = this.value" />
      </div>
      <div class="wizard-field wizard-field-wide">
        <label for="wizOrdemMechDesc">Descrição da mecânica</label>
        <textarea id="wizOrdemMechDesc" rows="2" oninput="state.sheetWizardDraft.data.dejavuDesc = this.value">${esc(d.dejavuDesc)}</textarea>
      </div>
    </div>
  `;
}

function renderOrdemWizardEquipamento(draft) {
  const d = draft.data;
  const catalogItems = typeof ORDEM_ITEMS !== "undefined" && Array.isArray(ORDEM_ITEMS) ? ORDEM_ITEMS.slice(0, 16) : [];
  const catalogRituals = typeof ORDEM_RITUALS !== "undefined" && Array.isArray(ORDEM_RITUALS) ? ORDEM_RITUALS.filter((r) => r.circle === 1).slice(0, 12) : [];
  const pickedItems = Array.isArray(d.inventoryItems) ? d.inventoryItems : [];
  const pickedRituals = Array.isArray(d.rituals) ? d.rituals : [];

  return `
    <h3 class="wizard-section-title">Equipamento e rituais iniciais</h3>
    <p class="wizard-section-desc">Escolha armas, proteções, kits ou rituais de 1º círculo para começar a sessão pronto. Você pode editar tudo depois na ficha.</p>

    <div class="wizard-sub-panel">
      <div class="wizard-sub-head">
        <strong>Equipamentos (${pickedItems.length} selecionados)</strong>
      </div>
      <div class="wizard-chip-list">
        ${catalogItems.map((it) => {
          const active = pickedItems.some((x) => x.name === it.name);
          return `
            <button type="button" class="wizard-chip ${active ? "active" : ""}" onclick="toggleWizardOrdemCatalogItem('${esc(it.name)}')" title="${esc(it.summary || "")}">
              ${esc(it.name)}${it.meta ? ` <small>(${esc(it.meta)})</small>` : ""}
            </button>
          `;
        }).join("")}
      </div>
    </div>

    <div class="wizard-sub-panel" style="margin-top:12px;">
      <div class="wizard-sub-head">
        <strong>Rituais de 1º círculo (${pickedRituals.length} selecionados)</strong>
      </div>
      <div class="wizard-chip-list">
        ${catalogRituals.map((rt) => {
          const active = pickedRituals.some((x) => x.name === rt.name);
          return `
            <button type="button" class="wizard-chip ${active ? "active" : ""}" onclick="toggleWizardOrdemCatalogRitual('${esc(rt.name)}')" title="${esc(rt.summary || "")}">
              ${esc(rt.name)} <small>(${esc(rt.element || "")})</small>
            </button>
          `;
        }).join("")}
      </div>
    </div>
  `;
}

function renderOrdemWizardRevisao(draft) {
  const d = draft.data;
  const derived = computeOrdemSheetDerived(d);
  const name = draft.name.trim() || `Agente ${getCampaignAgents().length + 1}`;
  const trained = SHEET_SKILLS_LIST.filter((sk) => d.skills[sk] && d.skills[sk] !== "d4");

  return `
    <h3 class="wizard-section-title">Revisão final</h3>
    <p class="wizard-section-desc">Confira os dados do agente antes de criar a ficha editável.</p>
    <div class="wizard-review-grid">
      <div class="wizard-review-block">
        <h4>Identidade</h4>
        <p><strong>${esc(name)}</strong></p>
        <p>${esc(d.perfil)} · ${esc(d.ocupacao)} · Nív./NEX ${esc(d.nivelNex)}</p>
      </div>
      <div class="wizard-review-block tabular">
        <h4>Atributos &amp; Vitais</h4>
        <p>Físico <strong>${esc(d.attrFisico)}</strong> · Mente <strong>${esc(d.attrMente)}</strong> · Emoção <strong>${esc(d.attrEmocao)}</strong></p>
        <p>PV Máx.: <strong>${derived.suggestedPvMax}</strong> · PD Máx.: <strong>${derived.suggestedPdMax}</strong></p>
      </div>
      <div class="wizard-review-block">
        <h4>Perícias treinadas (${trained.length})</h4>
        <p>${trained.length ? esc(trained.map((sk) => `${sk} (${d.skills[sk]})`).join(", ")) : "Todas em d4"}</p>
      </div>
      <div class="wizard-review-block">
        <h4>Habilidades (${d.abilities.length})</h4>
        <p>${esc(d.abilities.map((a) => a.title).join(", ") || "Nenhuma")}</p>
      </div>
    </div>
  `;
}

// --- Ações do Wizard ---
function updateWizardDndData(key, value) {
  const draft = ensureSheetWizardDraft();
  draft.data[key] = value;
  renderSheetsWorkspace();
}

function updateWizardOrdemData(key, value) {
  const draft = ensureSheetWizardDraft();
  draft.data[key] = value;
  renderSheetsWorkspace();
}

const DND_CLASS_STARTER_ATTACKS = {
  barbaro: [{ name: "Machado grande", bonus: "+5", damage: "1d12 + 3 cortante" }],
  bardo: [{ name: "Adaga", bonus: "+4", damage: "1d4 + 2 perfurante" }],
  bruxo: [{ name: "Rajada Mística", bonus: "+5", damage: "1d10 força" }],
  clerigo: [{ name: "Maça", bonus: "+4", damage: "1d6 + 2 contundente" }],
  druida: [{ name: "Foice", bonus: "+4", damage: "1d4 + 2 cortante" }],
  feiticeiro: [{ name: "Raio de Fogo", bonus: "+5", damage: "1d10 ígneo" }],
  guardiao: [{ name: "Arco longo", bonus: "+5", damage: "1d8 + 3 perfurante" }],
  guerreiro: [{ name: "Espada longa", bonus: "+5", damage: "1d8 + 3 cortante" }],
  ladino: [{ name: "Espada curta", bonus: "+5", damage: "1d6 + 3 perfurante" }],
  mago: [{ name: "Cajado / Raio de Fogo", bonus: "+5", damage: "1d10 ígneo" }],
  monge: [{ name: "Golpe desarmado", bonus: "+5", damage: "1d6 + 3 contundente" }],
  paladino: [{ name: "Espada longa", bonus: "+5", damage: "1d8 + 3 cortante" }]
};

function selectWizardDndClass(classId) {
  const draft = ensureSheetWizardDraft();
  const cat = getDndCatalogObject();
  const cls = cat.classes.find((c) => c.id === classId);
  if (!cls) return;
  draft.data.classId = classId;
  draft.classSkillPicks = cls.skillsPool.slice(0, cls.skillChoices);
  draft.equipmentText = cls.equipment;
  draft.cantripPicks = [];
  draft.spellPicks = [];
  if (DND_CLASS_STARTER_ATTACKS[classId]) {
    draft.data.attacks = DND_CLASS_STARTER_ATTACKS[classId].map((a) => ({ ...a }));
  }
  if ((draft.data.scoreMethod || "array") === "array") {
    const priority = [...cls.primary, "CON", "DES", "SAB", "INT", "FOR", "CAR"];
    const uniqueOrder = [...new Set(priority)];
    uniqueOrder.slice(0, 6).forEach((k, idx) => {
      draft.data.abilityScores[k] = DND_STANDARD_ARRAY[idx];
    });
  }
  renderSheetsWorkspace();
}

function toggleWizardDndClassSkill(skillName) {
  const draft = ensureSheetWizardDraft();
  const cat = getDndCatalogObject();
  const cls = cat.classes.find((c) => c.id === draft.data.classId);
  const picks = draft.classSkillPicks || [];
  if (picks.includes(skillName)) {
    draft.classSkillPicks = picks.filter((s) => s !== skillName);
  } else if (!cls || picks.length < cls.skillChoices) {
    draft.classSkillPicks = [...picks, skillName];
  }
  renderSheetsWorkspace();
}

function selectWizardDndSpecies(speciesId) {
  const draft = ensureSheetWizardDraft();
  const cat = getDndCatalogObject();
  const sp = cat.species.find((s) => s.id === speciesId);
  draft.data.speciesId = speciesId;
  if (sp) draft.data.speed = sp.speed;
  renderSheetsWorkspace();
}

function selectWizardDndBackground(bgId) {
  const draft = ensureSheetWizardDraft();
  const cat = getDndCatalogObject();
  const bg = cat.backgrounds.find((b) => b.id === bgId);
  if (!bg) return;
  draft.data.backgroundId = bgId;
  draft.data.originFeatId = bg.featId;
  draft.bgPlus2 = bg.abilities[0];
  draft.bgPlus1 = bg.abilities[1];
  draft.bgPlus1C = bg.abilities[2];
  draft.data.tools = bg.tool || "";
  renderSheetsWorkspace();
}

function setWizardDndScoreMethod(method) {
  const draft = ensureSheetWizardDraft();
  draft.data.scoreMethod = method;
  if (method === "array") {
    const keys = ["FOR", "DES", "CON", "INT", "SAB", "CAR"];
    keys.forEach((k, idx) => { draft.data.abilityScores[k] = DND_STANDARD_ARRAY[idx]; });
  } else if (method === "pointbuy") {
    ["FOR", "DES", "CON", "INT", "SAB", "CAR"].forEach((k) => { draft.data.abilityScores[k] = 8; });
  }
  renderSheetsWorkspace();
}

function setWizardDndBaseScore(attrKey, rawVal) {
  const draft = ensureSheetWizardDraft();
  const min = draft.data.scoreMethod === "pointbuy" ? 8 : 3;
  const max = draft.data.scoreMethod === "pointbuy" ? 15 : 20;
  draft.data.abilityScores[attrKey] = Math.max(min, Math.min(max, Math.trunc(Number(rawVal) || 10)));
  renderSheetsWorkspace();
}

function setWizardDndStandardArray(attrKey, rawVal) {
  const draft = ensureSheetWizardDraft();
  if (typeof assignDndStandardArrayScore === "function") {
    draft.data.abilityScores = assignDndStandardArrayScore(draft.data.abilityScores, attrKey, rawVal);
  } else {
    draft.data.abilityScores[attrKey] = Number(rawVal) || 10;
  }
  renderSheetsWorkspace();
}

function stepWizardDndPointBuy(attrKey, delta) {
  const draft = ensureSheetWizardDraft();
  if (typeof adjustDndPointBuyScore === "function") {
    const res = adjustDndPointBuyScore(draft.data.abilityScores, attrKey, delta);
    if (res.changed) {
      draft.data.abilityScores = res.scores;
    }
  }
  renderSheetsWorkspace();
}

function toggleWizardOrdemCatalogItem(itemName) {
  const draft = ensureSheetWizardDraft();
  const d = draft.data;
  const list = Array.isArray(d.inventoryItems) ? [...d.inventoryItems] : [];
  const idx = list.findIndex((x) => x.name === itemName);
  if (idx >= 0) {
    list.splice(idx, 1);
    d.inventoryItems = list;
  } else if (typeof ORDEM_ITEMS !== "undefined") {
    const catItem = ORDEM_ITEMS.find((x) => x.name === itemName);
    if (catItem && typeof addLibraryEntryToSheetData === "function") {
      draft.data = addLibraryEntryToSheetData(d, { ...catItem, system: "ordem_v2", kind: "item" }, "ordem_v2");
    } else if (catItem) {
      list.push({ name: catItem.name, qty: 1, meta: catItem.meta || "", summary: catItem.summary || "" });
      d.inventoryItems = list;
    }
  }
  renderSheetsWorkspace();
}

function toggleWizardOrdemCatalogRitual(ritualName) {
  const draft = ensureSheetWizardDraft();
  const d = draft.data;
  const list = Array.isArray(d.rituals) ? [...d.rituals] : [];
  const idx = list.findIndex((x) => x.name === ritualName);
  if (idx >= 0) {
    list.splice(idx, 1);
    d.rituals = list;
  } else if (typeof ORDEM_RITUALS !== "undefined") {
    const catRitual = ORDEM_RITUALS.find((x) => x.name === ritualName);
    if (catRitual && typeof addLibraryEntryToSheetData === "function") {
      draft.data = addLibraryEntryToSheetData(d, { ...catRitual, system: "ordem_v2", kind: "spell" }, "ordem_v2");
    } else if (catRitual) {
      list.push({ ...catRitual });
      d.rituals = list;
    }
  }
  renderSheetsWorkspace();
}

function setWizardDndBonusMode(mode) {
  const draft = ensureSheetWizardDraft();
  draft.bgBonusMode = mode === "1_1_1" ? "1_1_1" : "2_1";
  renderSheetsWorkspace();
}

function setWizardDndBgPick(field, val) {
  const draft = ensureSheetWizardDraft();
  draft[field] = val;
  if (draft.bgPlus1 === draft.bgPlus2) {
    const cat = getDndCatalogObject();
    const bg = cat.backgrounds.find((b) => b.id === draft.data.backgroundId);
    const other = (bg?.abilities || ["FOR", "DES", "CON"]).find((k) => k !== draft.bgPlus2);
    if (other) draft.bgPlus1 = other;
  }
  renderSheetsWorkspace();
}

function toggleWizardDndSpell(pickKey, spellId, maxCount) {
  const draft = ensureSheetWizardDraft();
  const arr = draft[pickKey] || [];
  if (arr.includes(spellId)) {
    draft[pickKey] = arr.filter((id) => id !== spellId);
  } else if (arr.length < maxCount) {
    draft[pickKey] = [...arr, spellId];
  }
  renderSheetsWorkspace();
}

function addWizardOrdemAbility() {
  const draft = ensureSheetWizardDraft();
  draft.data.abilities.push({ title: `Habilidade ${draft.data.abilities.length + 1}`, desc: "" });
  renderSheetsWorkspace();
}

function removeWizardOrdemAbility(idx) {
  const draft = ensureSheetWizardDraft();
  draft.data.abilities.splice(idx, 1);
  renderSheetsWorkspace();
}

function handleWizardPortraitSelect(event) {
  const file = event.target.files?.[0];
  if (!file || !file.type.startsWith("image/")) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    ensureSheetWizardDraft().portrait_data = e.target.result;
    renderSheetsWorkspace();
  };
  reader.readAsDataURL(file);
}

function clearWizardPortrait() {
  ensureSheetWizardDraft().portrait_data = "";
  renderSheetsWorkspace();
}

function cancelSheetWizard() {
  state.sheetWizardDraft = null;
  navigateSheetHash("#fichas");
}

async function finalizeSheetWizard() {
  const draft = ensureSheetWizardDraft();
  const isPersonal = Boolean(draft.isPersonal || state.sheetContextMode === "personal");
  if (!isPersonal && !state.activeCampaignId) return;
  const count = isPersonal ? (typeof getPersonalAgents === "function" ? getPersonalAgents().length : 0) : getCampaignAgents().length;
  let finalData;
  let finalName = draft.name.trim();

  if (draft.system === "dnd_2024") {
    syncWizardDndDerivedBonuses(draft);
    syncWizardDndSkillsAndFeats(draft);
    const cat = getDndCatalogObject();
    const derived = computeDndSheetDerived(draft.data, cat);
    const cls = cat.classes.find((c) => c.id === draft.data.classId);
    const sp = cat.species.find((s) => s.id === draft.data.speciesId);
    if (!finalName) finalName = `${cls?.name || "Aventureiro"} ${count + 1}`;
    const spellIds = [...(draft.cantripPicks || []), ...(draft.spellPicks || [])];
    const pickedSpells = spellIds.map((id) => {
      const s = cat.spells.find((x) => x.id === id);
      return s
        ? {
            id: s.id,
            name: s.name,
            level: s.level,
            school: s.school,
            time: s.time || "",
            range: s.range || "",
            duration: s.duration || "",
            conc: Boolean(s.conc),
            ritual: Boolean(s.ritual),
            classes: Array.isArray(s.classes) ? [...s.classes] : [],
            summary: s.summary || ""
          }
        : null;
    }).filter(Boolean);
    const equipLines = String(draft.equipmentText || "")
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const dndCatalogItems = typeof DND_ITEMS !== "undefined" ? DND_ITEMS : [];
    const richItems = equipLines.map((line) => {
      const matched = dndCatalogItems.find((it) => normalizeLibraryTextToken(it.name) === normalizeLibraryTextToken(line));
      return matched
        ? normalizeSheetItemEntry({ ...matched, qty: 1 })
        : normalizeSheetItemEntry(line);
    }).filter(Boolean);
    finalData = syncLegacyInventoryFields({
      ...draft.data,
      system: "dnd_2024",
      hpMax: String(derived.suggestedMaxHp),
      hpCurrent: String(derived.suggestedMaxHp),
      ac: String(derived.suggestedAc),
      speed: sp?.speed || "9 m",
      features: cls ? [...cls.features] : [],
      spells: pickedSpells,
      equipmentItems: richItems,
      equipment: equipLines
    }, "dnd_2024");
  } else {
    const derived = computeOrdemSheetDerived(draft.data);
    if (!finalName) finalName = `Agente ${count + 1}`;
    finalData = {
      ...draft.data,
      system: "ordem_v2",
      meta: `${draft.data.perfil} · ${draft.data.ocupacao} · Nív./NEX ${draft.data.nivelNex}`,
      pvMax: String(derived.suggestedPvMax),
      pvAtual: String(derived.suggestedPvMax),
      pdMax: String(derived.suggestedPdMax),
      pdAtual: String(derived.suggestedPdMax),
      inventoryItems: Array.isArray(draft.data.inventoryItems) ? draft.data.inventoryItems : [],
      rituals: Array.isArray(draft.data.rituals) ? draft.data.rituals : []
    };
  }

  const res = await api("/api/agents", "POST", {
    campaign_id: isPersonal ? null : state.activeCampaignId,
    name: finalName,
    accent_color: draft.accent_color,
    soft_color: draft.soft_color,
    portrait_data: draft.portrait_data || "",
    data_json: finalData
  });
  state.sheetWizardDraft = null;
  await loadAllData();
  if (res && res.id) {
    navigateSheetHash(`#ficha/${res.id}`);
  } else {
    navigateSheetHash("#fichas");
  }
}

// =========================================================================
// 3. EDITOR ONLINE DEDICADO (#ficha/<id>)
// =========================================================================
function renderSheetEditorView(main, agent) {
  const d = parseAgentData(agent.data_json);
  const isDnd = d.system === "dnd_2024";
  const playerView = isPlayerView();
  const canEdit = !playerView || Boolean(agent.is_mine);
  const dis = canEdit ? "" : "disabled";

  main.innerHTML = `
    <div class="sheet-editor-shell">
      <header class="sheet-editor-topbar">
        <div class="sheet-editor-nav">
          <button type="button" class="icon-btn" onclick="navigateSheetHash('#fichas')">← Fichas</button>
          <span class="sheet-editor-sys mono">${isDnd ? "D&amp;D 2024" : "Ordem Paranormal II"}</span>
          ${playerView && !canEdit ? `<span class="sheet-editor-readonly mono">Somente leitura</span>` : ""}
        </div>

        <div class="sheet-editor-actions">
          ${!playerView && agent.campaign_id ? `
            <label class="sheet-player-assign">
              <span>Jogador</span>
              <input
                type="text"
                value="${esc(agent.player_email || "")}"
                placeholder="usuário"
                onchange="saveAgentPlayerEmail(${agent.id}, this.value)"
              />
            </label>
          ` : ""}
          ${agent.is_mine && agent.campaign_id ? `
            <button type="button" class="icon-btn" onclick="unlinkCharacterFromCampaign(${agent.id})">Desvincular</button>
          ` : ""}
          <button type="button" class="primary" onclick="navigateSheetHash('#ficha/${agent.id}/imprimir')">Salvar PDF / Imprimir A4</button>
          ${!playerView || (agent.is_mine && !agent.campaign_id) ? `
            <button type="button" class="icon-btn" onclick="duplicateAgentSheet(${agent.id})">Duplicar</button>
            <button type="button" class="icon-btn danger" onclick="deleteAgentSheet(${agent.id})">Excluir</button>
          ` : ""}
        </div>
      </header>

      <div class="sheet-editor-scroll">
        <div class="sheet-editor-card">
          <div class="sheet-editor-identity">
            <div class="sheet-editor-portrait" ${canEdit ? `onclick="triggerSheetUpload(${agent.id})" title="Alterar retrato"` : ""}>
              ${canEdit ? `<input id="portraitInput_${agent.id}" type="file" accept="image/*" hidden onchange="loadSheetPortrait(event, ${agent.id})" />` : ""}
              ${agent.portrait_data
                ? `<img src="${esc(agent.portrait_data)}" alt="Retrato de ${esc(agent.name)}" />`
                : `<span class="mono">${esc(getAgentInitials(agent.name))}</span>`}
              ${canEdit && agent.portrait_data ? `<button type="button" class="sheet-remove-portrait" onclick="removeSheetPortrait(event, ${agent.id})" aria-label="Remover retrato">×</button>` : ""}
            </div>

            <div class="sheet-editor-name-block">
              <label for="editorCharName">Nome do personagem</label>
              <input id="editorCharName" class="sheet-name-input" type="text" value="${esc(agent.name)}" ${dis} onblur="saveSheetName(${agent.id}, this.value)" />
              <div class="sheet-editor-subrow">
                ${canEdit ? `
                  <div class="color-swatches" title="Cor de destaque">
                    ${SHEET_COLOR_PRESETS.map((c) => `
                      <button
                        type="button"
                        class="swatch-btn ${c.accent.toLowerCase() === String(agent.accent_color || "").toLowerCase() ? "active" : ""}"
                        style="background:${c.accent};"
                        title="${c.name}"
                        onclick="updateAgentColor(${agent.id}, '${c.accent}', '${c.soft}')"
                      ></button>
                    `).join("")}
                  </div>
                ` : ""}
                <span class="sheet-editor-subtitle">${esc(getAgentSummarySubtitle(agent))}</span>
              </div>
            </div>
          </div>

          ${isDnd ? renderDndOnlineEditorBody(agent, d, canEdit) : renderOrdemOnlineEditorBody(agent, d, canEdit)}

          <section class="editor-section">
            <div class="editor-section-head">
              <h3>Anotações do personagem <span class="mono">· Verso da folha A4</span></h3>
            </div>
            <div class="editor-notes-grid">
              <div class="wizard-field wizard-field-wide">
                <label for="edPlayerNotes_${agent.id}">Anotações gerais de mesa</label>
                <textarea id="edPlayerNotes_${agent.id}" rows="4" ${dis} placeholder="Anotações de sessão, objetivos, lembretes..." onblur="saveAgentDataKey(${agent.id}, 'playerNotes', this.value)">${esc(d.playerNotes || "")}</textarea>
              </div>
              <div class="wizard-field">
                <label for="edAllies_${agent.id}">Aliados e contatos</label>
                <textarea id="edAllies_${agent.id}" rows="3" ${dis} onblur="saveAgentDataKey(${agent.id}, 'allies', this.value)">${esc(d.allies || "")}</textarea>
              </div>
              <div class="wizard-field">
                <label for="edClues_${agent.id}">Pistas e segredos</label>
                <textarea id="edClues_${agent.id}" rows="3" ${dis} onblur="saveAgentDataKey(${agent.id}, 'clues', this.value)">${esc(d.clues || "")}</textarea>
              </div>
              <div class="wizard-field wizard-field-wide">
                <label for="edHistory_${agent.id}">Histórico e objetivos</label>
                <textarea id="edHistory_${agent.id}" rows="3" ${dis} onblur="saveAgentDataKey(${agent.id}, 'history', this.value)">${esc(d.history || "")}</textarea>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  `;
}

function renderDndOnlineEditorBody(agent, d, canEdit) {
  const cat = getDndCatalogObject();
  const derived = computeDndSheetDerived(d, cat);
  const cls = cat.classes.find((c) => c.id === d.classId);
  const sp = cat.species.find((s) => s.id === d.speciesId);
  const bg = cat.backgrounds.find((b) => b.id === d.backgroundId);
  const feat = cat.originFeats.find((f) => f.id === d.originFeatId);
  const dis = canEdit ? "" : "disabled";

  return `
    <section class="editor-vitals-strip tabular">
      <div class="editor-vital-box">
        <label>PV Atual</label>
        <input type="text" value="${esc(d.hpCurrent)}" ${dis} onblur="saveAgentDataKey(${agent.id}, 'hpCurrent', this.value)" />
      </div>
      <div class="editor-vital-box">
        <label>PV Máx. ${canEdit && String(d.hpMax || "") !== String(derived.suggestedMaxHp) ? `<button type="button" class="link-mini-btn" style="margin-left:4px;font-size:10px;border:0;background:transparent;color:var(--primary);cursor:pointer;text-decoration:underline;" onclick="saveAgentDataKey(${agent.id}, 'hpMax', '${derived.suggestedMaxHp}', true)" title="Aplicar PV máximo sugerido (${derived.suggestedMaxHp})">Sug. ${derived.suggestedMaxHp}</button>` : ""}</label>
        <input type="text" value="${esc(d.hpMax || derived.suggestedMaxHp)}" ${dis} onblur="saveAgentDataKey(${agent.id}, 'hpMax', this.value)" />
      </div>
      <div class="editor-vital-box">
        <label>PV Temp.</label>
        <input type="text" value="${esc(d.hpTemp)}" ${dis} onblur="saveAgentDataKey(${agent.id}, 'hpTemp', this.value)" />
      </div>
      <div class="editor-vital-box">
        <label>CA ${canEdit && String(d.ac || "") !== String(derived.suggestedAc) ? `<button type="button" class="link-mini-btn" style="margin-left:4px;font-size:10px;border:0;background:transparent;color:var(--primary);cursor:pointer;text-decoration:underline;" onclick="saveAgentDataKey(${agent.id}, 'ac', '${derived.suggestedAc}', true)" title="Aplicar CA sugerida (${derived.suggestedAc})">Sug. ${derived.suggestedAc}</button>` : ""}</label>
        <input type="text" value="${esc(d.ac || derived.suggestedAc)}" ${dis} onblur="saveAgentDataKey(${agent.id}, 'ac', this.value)" />
      </div>
      <div class="editor-vital-box">
        <label>Desloc.</label>
        <input type="text" value="${esc(d.speed || sp?.speed || "9 m")}" ${dis} onblur="saveAgentDataKey(${agent.id}, 'speed', this.value)" />
      </div>
      <div class="editor-vital-box is-computed">
        <label>Iniciativa</label>
        <strong class="mono">${formatSignedMod(derived.initiative)}</strong>
      </div>
      <div class="editor-vital-box is-computed">
        <label>Proficiência</label>
        <strong class="mono">${formatSignedMod(derived.profBonus)}</strong>
      </div>
      <div class="editor-vital-box is-computed" title="10 + Percepção">
        <label>Perc. Passiva</label>
        <strong class="mono">${derived.passivePerception}</strong>
      </div>
      <div class="editor-vital-box">
        <label>Nível</label>
        <input type="number" min="1" max="20" value="${derived.level}" ${dis} onchange="saveAgentDataKey(${agent.id}, 'level', Math.max(1, Math.min(20, Number(this.value)||1)), true)" />
      </div>
    </section>

    <section class="editor-section">
      <div class="editor-section-head">
        <h3>Classe, Espécie e Antecedente</h3>
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:12.5px;">
          <label style="display:inline-flex;align-items:center;gap:6px;margin:0;cursor:pointer;">
            <input type="checkbox" ${d.heroicInspiration ? "checked" : ""} ${dis} onchange="saveAgentDataKey(${agent.id}, 'heroicInspiration', this.checked, true)" />
            <span>Inspiração Heroica</span>
          </label>
          <span class="mono" style="color:var(--text-muted);">Morte: Sucessos ${Number(d.deathSaves?.success) || 0}/3 · Falhas ${Number(d.deathSaves?.failure) || 0}/3</span>
        </div>
      </div>
      <div class="wizard-form-grid three-cols">
        <div class="wizard-field">
          <label>Classe</label>
          <select ${dis} onchange="saveAgentDataKey(${agent.id}, 'classId', this.value, true)">
            ${cat.classes.map((c) => `<option value="${c.id}" ${d.classId === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
          </select>
        </div>
        <div class="wizard-field">
          <label>Espécie</label>
          <select ${dis} onchange="saveAgentDataKey(${agent.id}, 'speciesId', this.value, true)">
            ${cat.species.map((s) => `<option value="${s.id}" ${d.speciesId === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
          </select>
        </div>
        <div class="wizard-field">
          <label>Antecedente</label>
          <select ${dis} onchange="saveAgentDataKey(${agent.id}, 'backgroundId', this.value, true)">
            ${cat.backgrounds.map((b) => `<option value="${b.id}" ${d.backgroundId === b.id ? "selected" : ""}>${esc(b.name)}</option>`).join("")}
          </select>
        </div>
        <div class="wizard-field">
          <label>Subclasse</label>
          <input type="text" value="${esc(d.subclass || "")}" ${dis} placeholder="Opcional" onblur="saveAgentDataKey(${agent.id}, 'subclass', this.value)" />
        </div>
        <div class="wizard-field">
          <label>Talento de Origem</label>
          <select ${dis} onchange="saveAgentDataKey(${agent.id}, 'originFeatId', this.value, true)">
            ${cat.originFeats.map((f) => `<option value="${f.id}" ${d.originFeatId === f.id ? "selected" : ""}>${esc(f.name)}</option>`).join("")}
          </select>
        </div>
        <div class="wizard-field">
          <label>Idiomas &amp; Proficiências</label>
          <input type="text" value="${esc(d.languages || "Comum")}" ${dis} placeholder="Ex: Comum, Élfico" onblur="saveAgentDataKey(${agent.id}, 'languages', this.value)" />
        </div>
      </div>
      ${feat ? `<div class="wizard-callout-line"><strong>${esc(feat.name)}:</strong> ${esc(feat.summary)}</div>` : ""}
    </section>

    <section class="editor-section">
      <div class="editor-section-head"><h3>Atributos, Bônus e Salvaguardas</h3></div>
      <div class="editor-dnd-abilities-grid tabular">
        ${cat.abilities.map((ab) => {
          const score = derived.finalScores[ab.key];
          const mod = derived.mods[ab.key];
          const bonusVal = Number(d.abilityBonuses?.[ab.key]) || 0;
          const isProf = derived.saveProfs.includes(ab.key);
          const saveVal = mod + (isProf ? derived.profBonus : 0);
          return `
            <div class="editor-ability-box">
              <div class="editor-ability-head">${esc(ab.key)}</div>
              <input
                type="number" min="1" max="20" value="${Number(d.abilityScores[ab.key]) || 10}" ${dis}
                title="Valor base de ${esc(ab.label)}"
                onchange="saveAgentDndAbilityBase(${agent.id}, '${ab.key}', this.value)"
              />
              <label style="display:flex;align-items:center;justify-content:center;gap:4px;margin:2px 0;font-size:11px;">
                <span>Bônus</span>
                <input
                  type="number" min="-4" max="6" value="${bonusVal}" ${dis}
                  style="width:46px;padding:2px 4px;text-align:center;font-size:11.5px;"
                  title="Bônus de antecedente ou evolução em ${esc(ab.label)}"
                  onchange="saveAgentDndAbilityBonus(${agent.id}, '${ab.key}', this.value)"
                />
              </label>
              <div class="editor-ability-mod mono">${formatSignedMod(mod)} <small>(tot. ${score})</small></div>
              <label class="editor-save-toggle">
                <input type="checkbox" ${isProf ? "checked" : ""} ${dis} onchange="toggleAgentDndSaveProf(${agent.id}, '${ab.key}')" />
                <span>Salv. ${formatSignedMod(saveVal)}</span>
              </label>
            </div>
          `;
        }).join("")}
      </div>
    </section>

    <section class="editor-two-col">
      <div class="editor-section">
        <div class="editor-section-head"><h3>Perícias (18)</h3></div>
        <div class="editor-skills-list tabular">
          ${cat.skills.map((sk) => {
            const isProf = (d.skillProfs || []).includes(sk.key);
            return `
              <label class="editor-dnd-skill-row">
                <input type="checkbox" ${isProf ? "checked" : ""} ${dis} onchange="toggleAgentDndSkillProf(${agent.id}, '${esc(sk.key)}')" />
                <span class="editor-skill-name">${esc(sk.key)} <small class="mono">${sk.attr}</small></span>
                <strong class="mono">${formatSignedMod(derived.skillBonuses[sk.key])}</strong>
              </label>
            `;
          }).join("")}
        </div>
      </div>

      <div class="editor-right-stack">
        <div class="editor-section">
          <div class="editor-section-head">
            <h3>Ataques</h3>
            ${canEdit ? `<button type="button" class="icon-btn" onclick="addAgentDndAttack(${agent.id})">+ Ataque</button>` : ""}
          </div>
          <div class="editor-attacks-list">
            ${(d.attacks || []).map((atk, idx) => `
              <div class="editor-attack-row">
                <input type="text" value="${esc(atk.name)}" placeholder="Arma" ${dis} onblur="saveAgentDndAttack(${agent.id}, ${idx}, 'name', this.value)" />
                <input type="text" value="${esc(atk.bonus)}" placeholder="+5" ${dis} onblur="saveAgentDndAttack(${agent.id}, ${idx}, 'bonus', this.value)" />
                <input type="text" value="${esc(atk.damage)}" placeholder="1d8+3" ${dis} onblur="saveAgentDndAttack(${agent.id}, ${idx}, 'damage', this.value)" />
                ${canEdit ? `<button type="button" class="icon-btn danger" onclick="removeAgentDndAttack(${agent.id}, ${idx})">×</button>` : ""}
              </div>
            `).join("")}
          </div>
        </div>

        <div class="editor-section">
          <div class="editor-section-head">
            <h3>Equipamento e Moedas</h3>
            ${canEdit ? `
              <div class="editor-section-actions">
                <button type="button" class="primary" onclick="openSheetLibraryPickerModal(${agent.id}, 'item')">+ Da Biblioteca</button>
                <button type="button" class="icon-btn" onclick="addCustomSheetItem(${agent.id}, 'dnd_2024')">+ Item manual</button>
              </div>
            ` : ""}
          </div>
          ${renderRichSheetItemsList(agent.id, "dnd_2024", getSheetEquipmentItems(d, "dnd_2024"), canEdit)}
          <div class="editor-coins-row tabular">
            ${["pc", "pp", "po", "pl"].map((c) => `
              <label>
                <span class="mono">${c.toUpperCase()}</span>
                <input type="number" min="0" value="${Number(d.coins?.[c]) || 0}" ${dis} onchange="saveAgentDndCoin(${agent.id}, '${c}', this.value)" />
              </label>
            `).join("")}
          </div>
        </div>

        <div class="editor-section">
          <div class="editor-section-head">
            <h3>Características e Magias</h3>
            ${canEdit ? `
              <div class="editor-section-actions">
                <button type="button" class="primary" onclick="openSheetLibraryPickerModal(${agent.id}, 'spell')">+ Da Biblioteca</button>
                <button type="button" class="icon-btn" onclick="addCustomSheetSpell(${agent.id}, 'dnd_2024')">+ Magia manual</button>
              </div>
            ` : ""}
          </div>
          <div class="wizard-field">
            <label>Características de classe / raça (uma por linha)</label>
            <textarea rows="3" ${dis} onblur="saveAgentDndLines(${agent.id}, 'features', this.value)">${esc((d.features || []).join("\n"))}</textarea>
          </div>
          ${derived.spellAbility ? `
            <div class="wizard-live-strip mono tabular" style="margin-top:8px;">
              <span>Atrib. ${derived.spellAbility}</span>
              <span>CD Magia: <strong>${derived.spellSaveDc}</strong></span>
              <span>Ataque mágico: <strong>${formatSignedMod(derived.spellAttackBonus)}</strong></span>
            </div>
          ` : ""}
          <div class="wizard-field" style="margin-top:8px;">
            <label>Magias conhecidas / preparadas (${getSheetRitualsOrSpells(d, "dnd_2024").length})</label>
            ${renderRichSheetSpellsList(agent.id, "dnd_2024", getSheetRitualsOrSpells(d, "dnd_2024"), canEdit)}
          </div>
        </div>
      </div>
    </section>
  `;
}

function renderOrdemOnlineEditorBody(agent, d, canEdit) {
  const dis = canEdit ? "" : "disabled";
  return `
    <section class="editor-vitals-strip tabular">
      <div class="editor-vital-box">
        <label>PV Atual</label>
        <input type="text" value="${esc(d.pvAtual)}" ${dis} onblur="saveAgentDataKey(${agent.id}, 'pvAtual', this.value)" />
      </div>
      <div class="editor-vital-box">
        <label>PV Máx.</label>
        <input type="text" value="${esc(d.pvMax)}" ${dis} onblur="saveAgentDataKey(${agent.id}, 'pvMax', this.value)" />
      </div>
      <div class="editor-vital-box">
        <label>PD Atual</label>
        <input type="text" value="${esc(d.pdAtual)}" ${dis} onblur="saveAgentDataKey(${agent.id}, 'pdAtual', this.value)" />
      </div>
      <div class="editor-vital-box">
        <label>PD Máx.</label>
        <input type="text" value="${esc(d.pdMax)}" ${dis} onblur="saveAgentDataKey(${agent.id}, 'pdMax', this.value)" />
      </div>
      <div class="editor-vital-box">
        <label>Defesa / PA</label>
        <input type="text" value="${esc(d.protecaoPa || d.defesa || "")}" ${dis} placeholder="Ex: 2 PA" onblur="saveAgentDataKey(${agent.id}, 'protecaoPa', this.value)" />
      </div>
      ${[
        { key: "attrFisico", label: "Físico" },
        { key: "attrMente", label: "Mente" },
        { key: "attrEmocao", label: "Emoção" }
      ].map((attr) => `
        <div class="editor-vital-box">
          <label>${attr.label}</label>
          <select ${dis} onchange="saveAgentDataKey(${agent.id}, '${attr.key}', this.value)">
            ${ORDEM_DIE_OPTIONS.map((die) => `<option value="${die}" ${d[attr.key] === die ? "selected" : ""}>${die}</option>`).join("")}
          </select>
        </div>
      `).join("")}
    </section>

    <section class="editor-section">
      <div class="wizard-form-grid three-cols">
        <div class="wizard-field">
          <label>Perfil</label>
          <input type="text" value="${esc(d.perfil)}" ${dis} onblur="saveAgentDataKey(${agent.id}, 'perfil', this.value)" />
        </div>
        <div class="wizard-field">
          <label>Ocupação</label>
          <input type="text" value="${esc(d.ocupacao)}" ${dis} onblur="saveAgentDataKey(${agent.id}, 'ocupacao', this.value)" />
        </div>
        <div class="wizard-field">
          <label>Nível / NEX</label>
          <input type="text" value="${esc(d.nivelNex)}" ${dis} onblur="saveAgentDataKey(${agent.id}, 'nivelNex', this.value)" />
        </div>
      </div>
    </section>

    <section class="editor-two-col">
      <div class="editor-section">
        <div class="editor-section-head"><h3>Perícias (20)</h3></div>
        <div class="editor-ordem-skills-grid">
          ${SHEET_SKILLS_LIST.map((sk) => {
            const attrTag = getOrdemSkillAttrTag(sk);
            return `
              <div class="wizard-skill-row">
                <label>${esc(sk)}${attrTag ? ` <small class="mono" style="opacity:0.7;">(${attrTag})</small>` : ""}</label>
                <select ${dis} onchange="saveAgentOrdemSkill(${agent.id}, '${sk}', this.value)">
                  ${ORDEM_DIE_OPTIONS.map((die) => `<option value="${die}" ${(d.skills[sk] || "d4") === die ? "selected" : ""}>${die}</option>`).join("")}
                </select>
              </div>
            `;
          }).join("")}
        </div>
        <div class="wizard-field" style="margin-top:12px;">
          <label>Aptidão especializada</label>
          <input type="text" value="${esc(d.aptidao)}" ${dis} onblur="saveAgentDataKey(${agent.id}, 'aptidao', this.value)" />
        </div>
      </div>

      <div class="editor-right-stack">
        <div class="editor-section">
          <div class="editor-section-head">
            <h3>Ataques &amp; Armas (${(d.attacks || []).length})</h3>
            ${canEdit ? `<button type="button" class="icon-btn" onclick="addAgentDndAttack(${agent.id})">+ Ataque</button>` : ""}
          </div>
          ${(d.attacks || []).length === 0 ? `<div class="editor-empty-hint">Nenhum ataque cadastrado.</div>` : ""}
          ${(d.attacks || []).map((atk, idx) => `
            <div class="editor-attack-row">
              <input type="text" value="${esc(atk.name)}" placeholder="Arma / ataque" ${dis} onblur="saveAgentDndAttack(${agent.id}, ${idx}, 'name', this.value)" />
              <input type="text" value="${esc(atk.bonus)}" placeholder="Teste (ex: Luta)" ${dis} onblur="saveAgentDndAttack(${agent.id}, ${idx}, 'bonus', this.value)" />
              <input type="text" value="${esc(atk.damage)}" placeholder="Dano / crítico" ${dis} onblur="saveAgentDndAttack(${agent.id}, ${idx}, 'damage', this.value)" />
              ${canEdit ? `<button type="button" class="icon-btn danger" onclick="removeAgentDndAttack(${agent.id}, ${idx})">×</button>` : ""}
            </div>
          `).join("")}
        </div>

        <div class="editor-section">
          <div class="editor-section-head">
            <h3>Habilidades (${d.abilities.length})</h3>
            ${canEdit ? `<button type="button" class="icon-btn" onclick="addAgentAbility(${agent.id})">+ Habilidade</button>` : ""}
          </div>
          ${d.abilities.map((ab, idx) => `
            <div class="editor-ability-item">
              <div class="editor-attack-row" style="grid-template-columns:1fr auto;">
                <input type="text" value="${esc(ab.title)}" ${dis} onblur="saveSheetAbility(${agent.id}, ${idx}, 'title', this.value)" />
                ${canEdit ? `<button type="button" class="icon-btn danger" onclick="removeAgentAbility(${agent.id}, ${idx})">×</button>` : ""}
              </div>
              <textarea rows="2" ${dis} onblur="saveSheetAbility(${agent.id}, ${idx}, 'desc', this.value)">${esc(ab.desc)}</textarea>
            </div>
          `).join("")}
        </div>

        <div class="editor-section">
          <div class="editor-section-head"><h3>Personalidade &amp; Mecânica</h3></div>
          <div class="wizard-field">
            <label>Personalidade / Conceito</label>
            <textarea rows="2" ${dis} onblur="saveAgentDataKey(${agent.id}, 'personalidade', this.value)">${esc(d.personalidade)}</textarea>
          </div>
          <div class="wizard-field" style="margin-top:8px;">
            <label>${esc(d.dejavuTitle || "Mecânica")}</label>
            <textarea rows="2" ${dis} onblur="saveAgentDataKey(${agent.id}, 'dejavuDesc', this.value)">${esc(String(d.dejavuDesc || "").replace(/<[^>]+>/g, ""))}</textarea>
          </div>
          <div class="editor-points-row">
            <span>Pontos:</span>
            ${(d.dejavuPoints || ["○", "○", "○"]).map((pt, pIdx) => `
              <button type="button" class="icon-btn mono" ${dis} onclick="toggleSheetDejaVuPoint(${agent.id}, ${pIdx})">${esc(pt)}</button>
            `).join("")}
          </div>
        </div>

        <div class="editor-section">
          <div class="editor-section-head">
            <h3>Inventário &amp; Equipamento (${getSheetEquipmentItems(d, "ordem_v2").length})</h3>
            ${canEdit ? `
              <div class="editor-section-actions">
                <button type="button" class="primary" onclick="openSheetLibraryPickerModal(${agent.id}, 'item')">+ Da Biblioteca</button>
                <button type="button" class="icon-btn" onclick="addCustomSheetItem(${agent.id}, 'ordem_v2')">+ Item manual</button>
              </div>
            ` : ""}
          </div>
          ${renderRichSheetItemsList(agent.id, "ordem_v2", getSheetEquipmentItems(d, "ordem_v2"), canEdit)}
        </div>

        <div class="editor-section">
          <div class="editor-section-head">
            <h3>Rituais &amp; Magias (${getSheetRitualsOrSpells(d, "ordem_v2").length})</h3>
            ${canEdit ? `
              <div class="editor-section-actions">
                <button type="button" class="primary" onclick="openSheetLibraryPickerModal(${agent.id}, 'spell')">+ Da Biblioteca</button>
                <button type="button" class="icon-btn" onclick="addCustomSheetSpell(${agent.id}, 'ordem_v2')">+ Ritual manual</button>
              </div>
            ` : ""}
          </div>
          ${renderRichSheetSpellsList(agent.id, "ordem_v2", getSheetRitualsOrSpells(d, "ordem_v2"), canEdit)}
        </div>
      </div>
    </section>
  `;
}

// =========================================================================
// 4. PERSISTÊNCIA E MUTAÇÕES DE FICHAS
// =========================================================================
async function createQuickBlankSheet() {
  if (!state.activeCampaignId) return;
  const sys = getActiveCampaignSystem();
  const count = getCampaignAgents().length;
  const preset = SHEET_COLOR_PRESETS[count % SHEET_COLOR_PRESETS.length];
  const data = sys === "dnd_2024" ? createDefaultDndAgentData() : createDefaultAgentData();
  const res = await api("/api/agents", "POST", {
    campaign_id: state.activeCampaignId,
    name: sys === "dnd_2024" ? `Personagem ${count + 1}` : `Agente ${count + 1}`,
    accent_color: preset.accent,
    soft_color: preset.soft,
    portrait_data: "",
    data_json: data
  });
  await loadAllData();
  if (res && res.id) navigateSheetHash(`#ficha/${res.id}`);
}

async function duplicateAgentSheet(agentId) {
  const orig = state.agents.find((a) => a.id === agentId);
  if (!orig) return;
  await api("/api/agents", "POST", {
    campaign_id: orig.campaign_id,
    name: `${orig.name} (Cópia)`,
    accent_color: orig.accent_color,
    soft_color: orig.soft_color,
    portrait_data: orig.portrait_data || "",
    data_json: parseAgentData(orig.data_json)
  });
  await loadAllData();
}

async function deleteAgentSheet(agentId) {
  const ag = state.agents.find((a) => a.id === agentId);
  if (!ag || !(await confirmAction(`Excluir a ficha de "${ag.name}"?`))) return;
  await api(`/api/agents/${agentId}`, "DELETE");
  state.sheetRoute = { mode: "list", agentId: null, step: null };
  try { window.history.replaceState(null, "", "#fichas"); } catch {}
  await loadAllData();
}

async function updateAgentColor(agentId, accent, soft) {
  const ag = state.agents.find((a) => a.id === agentId);
  if (!ag) return;
  ag.accent_color = accent;
  ag.soft_color = soft;
  await api(`/api/agents/${agentId}`, "PUT", { accent_color: accent, soft_color: soft });
  if (state.viewMode === "characters" && typeof renderPersonalCharactersWorkspace === "function") {
    renderPersonalCharactersWorkspace();
  } else {
    renderSheetsWorkspace();
  }
}

async function saveSheetName(agentId, rawText) {
  const ag = state.agents.find((a) => a.id === agentId);
  const nextName = String(rawText || "").trim() || "Personagem";
  if (!ag || ag.name === nextName) return;
  ag.name = nextName;
  await api(`/api/agents/${agentId}`, "PUT", { name: nextName });
  updateTopBreadcrumb();
}

async function saveAgentDataKey(agentId, key, value, rerender = false) {
  const ag = state.agents.find((a) => a.id === agentId);
  if (!ag) return;
  const d = parseAgentData(ag.data_json);
  if (d[key] === value) return;
  d[key] = value;
  ag.data_json = JSON.stringify(d);
  await api(`/api/agents/${agentId}`, "PUT", { data_json: d });
  if (rerender) renderSheetsWorkspace();
}

async function saveAgentDndAbilityBase(agentId, attrKey, rawVal) {
  const ag = state.agents.find((a) => a.id === agentId);
  if (!ag) return;
  const d = parseAgentData(ag.data_json);
  d.abilityScores[attrKey] = Math.max(1, Math.min(20, Math.trunc(Number(rawVal) || 10)));
  ag.data_json = JSON.stringify(d);
  await api(`/api/agents/${agentId}`, "PUT", { data_json: d });
  renderSheetsWorkspace();
}

async function saveAgentDndAbilityBonus(agentId, attrKey, rawVal) {
  const ag = state.agents.find((a) => a.id === agentId);
  if (!ag) return;
  const d = parseAgentData(ag.data_json);
  if (!d.abilityBonuses || typeof d.abilityBonuses !== "object") d.abilityBonuses = {};
  d.abilityBonuses[attrKey] = Math.max(-4, Math.min(6, Math.trunc(Number(rawVal) || 0)));
  ag.data_json = JSON.stringify(d);
  await api(`/api/agents/${agentId}`, "PUT", { data_json: d });
  renderSheetsWorkspace();
}

async function toggleAgentDndSaveProf(agentId, attrKey) {
  const ag = state.agents.find((a) => a.id === agentId);
  if (!ag) return;
  const d = parseAgentData(ag.data_json);
  const arr = Array.isArray(d.savingThrowProfs) ? [...d.savingThrowProfs] : [];
  d.savingThrowProfs = arr.includes(attrKey) ? arr.filter((k) => k !== attrKey) : [...arr, attrKey];
  ag.data_json = JSON.stringify(d);
  await api(`/api/agents/${agentId}`, "PUT", { data_json: d });
  renderSheetsWorkspace();
}

async function toggleAgentDndSkillProf(agentId, skillName) {
  const ag = state.agents.find((a) => a.id === agentId);
  if (!ag) return;
  const d = parseAgentData(ag.data_json);
  const arr = Array.isArray(d.skillProfs) ? [...d.skillProfs] : [];
  d.skillProfs = arr.includes(skillName) ? arr.filter((k) => k !== skillName) : [...arr, skillName];
  ag.data_json = JSON.stringify(d);
  await api(`/api/agents/${agentId}`, "PUT", { data_json: d });
  renderSheetsWorkspace();
}

async function addAgentDndAttack(agentId) {
  const ag = state.agents.find((a) => a.id === agentId);
  if (!ag) return;
  const d = parseAgentData(ag.data_json);
  d.attacks = [...(d.attacks || []), { name: "Novo ataque", bonus: "+0", damage: "1d6" }];
  ag.data_json = JSON.stringify(d);
  await api(`/api/agents/${agentId}`, "PUT", { data_json: d });
  renderSheetsWorkspace();
}

async function saveAgentDndAttack(agentId, idx, field, value) {
  const ag = state.agents.find((a) => a.id === agentId);
  if (!ag) return;
  const d = parseAgentData(ag.data_json);
  if (!d.attacks?.[idx]) return;
  d.attacks[idx][field] = String(value || "").trim();
  ag.data_json = JSON.stringify(d);
  await api(`/api/agents/${agentId}`, "PUT", { data_json: d });
}

async function removeAgentDndAttack(agentId, idx) {
  const ag = state.agents.find((a) => a.id === agentId);
  if (!ag) return;
  const d = parseAgentData(ag.data_json);
  d.attacks.splice(idx, 1);
  ag.data_json = JSON.stringify(d);
  await api(`/api/agents/${agentId}`, "PUT", { data_json: d });
  renderSheetsWorkspace();
}

async function saveAgentDndLines(agentId, key, rawText) {
  const lines = String(rawText || "").split("\n").map((s) => s.trim()).filter(Boolean);
  await saveAgentDataKey(agentId, key, lines, false);
}

async function saveAgentDndSpellsText(agentId, rawText) {
  const cat = getDndCatalogObject();
  const names = String(rawText || "").split("\n").map((s) => s.trim()).filter(Boolean);
  const spells = names.map((name) => {
    const found = cat.spells.find((sp) => sp.name.toLowerCase() === name.toLowerCase());
    return found ? { name: found.name, level: found.level, school: found.school, summary: found.summary } : { name, level: 0, school: "", summary: "" };
  });
  await saveAgentDataKey(agentId, "spells", spells, false);
}

async function saveAgentDndCoin(agentId, coinKey, rawVal) {
  const ag = state.agents.find((a) => a.id === agentId);
  if (!ag) return;
  const d = parseAgentData(ag.data_json);
  d.coins = { ...(d.coins || {}), [coinKey]: Math.max(0, Math.trunc(Number(rawVal) || 0)) };
  ag.data_json = JSON.stringify(d);
  await api(`/api/agents/${agentId}`, "PUT", { data_json: d });
}

async function saveAgentOrdemSkill(agentId, skillName, val) {
  const ag = state.agents.find((a) => a.id === agentId);
  if (!ag) return;
  const d = parseAgentData(ag.data_json);
  d.skills[skillName] = val;
  ag.data_json = JSON.stringify(d);
  await api(`/api/agents/${agentId}`, "PUT", { data_json: d });
}

async function saveAgentOrdemInventory(agentId, rawText) {
  const lines = String(rawText || "").split("\n").map((s) => s.trim());
  while (lines.length < 18) lines.push("");
  await saveAgentDataKey(agentId, "inventoryLines", lines, false);
}

async function toggleSheetDejaVuPoint(agentId, idx) {
  const ag = state.agents.find((a) => a.id === agentId);
  if (!ag) return;
  const d = parseAgentData(ag.data_json);
  d.dejavuPoints[idx] = d.dejavuPoints[idx] === "○" ? "●" : "○";
  ag.data_json = JSON.stringify(d);
  await api(`/api/agents/${agentId}`, "PUT", { data_json: d });
  renderSheetsWorkspace();
}

async function saveSheetAbility(agentId, idx, subKey, rawText) {
  const ag = state.agents.find((a) => a.id === agentId);
  if (!ag) return;
  const d = parseAgentData(ag.data_json);
  if (!d.abilities[idx]) return;
  d.abilities[idx][subKey] = String(rawText || "").trim();
  ag.data_json = JSON.stringify(d);
  await api(`/api/agents/${agentId}`, "PUT", { data_json: d });
}

async function addAgentAbility(agentId) {
  const ag = state.agents.find((a) => a.id === agentId);
  if (!ag) return;
  const d = parseAgentData(ag.data_json);
  d.abilities.push({ title: `Habilidade ${d.abilities.length + 1}`, desc: "" });
  ag.data_json = JSON.stringify(d);
  await api(`/api/agents/${agentId}`, "PUT", { data_json: d });
  renderSheetsWorkspace();
}

async function removeAgentAbility(agentId, idx) {
  const ag = state.agents.find((a) => a.id === agentId);
  if (!ag) return;
  const d = parseAgentData(ag.data_json);
  d.abilities.splice(idx, 1);
  ag.data_json = JSON.stringify(d);
  await api(`/api/agents/${agentId}`, "PUT", { data_json: d });
  renderSheetsWorkspace();
}

function triggerSheetUpload(agentId) {
  $(`portraitInput_${agentId}`)?.click();
}

function loadSheetPortrait(event, agentId) {
  const file = event.target.files?.[0];
  if (!file || !file.type.startsWith("image/")) return;
  const reader = new FileReader();
  reader.onload = async (e) => {
    const dataUrl = e.target.result;
    const ag = state.agents.find((a) => a.id === agentId);
    if (ag) ag.portrait_data = dataUrl;
    await api(`/api/agents/${agentId}`, "PUT", { portrait_data: dataUrl });
    renderSheetsWorkspace();
  };
  reader.readAsDataURL(file);
}

async function removeSheetPortrait(event, agentId) {
  event.stopPropagation();
  const ag = state.agents.find((a) => a.id === agentId);
  if (ag) ag.portrait_data = "";
  await api(`/api/agents/${agentId}`, "PUT", { portrait_data: "" });
  renderSheetsWorkspace();
}

// =========================================================================
// 5. ITENS, EQUIPAMENTOS, MAGIAS E RITUAIS COM DESCRIÇÃO NAS FICHAS
// =========================================================================
function renderRichSheetItemsList(agentId, system, items, canEdit) {
  if (!items.length) {
    return `<div class="sheet-rich-empty">Nenhum item registrado ainda. Use <strong>+ Da Biblioteca</strong> ou <strong>+ Item manual</strong>.</div>`;
  }
  const sys = normalizeLibrarySystemClient(system);
  const weightPlaceholder = sys === "ordem_v2" ? "Espaços (ex: 1 esp.)" : "Peso (ex: 1,5 kg)";
  const costPlaceholder = sys === "ordem_v2" ? "Categoria (ex: Cat. I)" : "Preço (ex: 15 po)";

  return `
    <div class="sheet-rich-list">
      ${items.map((item, idx) => {
        const editKey = `item_${agentId}_${idx}`;
        const isEditing = canEdit && state.sheetInlineEditKey === editKey;
        const specs = [
          item.category && item.category !== "Equipamento" ? item.category : "",
          item.meta || "",
          item.cost ? `Custo: ${item.cost}` : "",
          item.weight ? `${sys === "ordem_v2" ? "Esp." : "Peso"}: ${item.weight}` : ""
        ].filter(Boolean).join(" · ");

        if (isEditing) {
          return `
            <div class="sheet-rich-card is-editing">
              <div class="sheet-rich-edit-grid">
                <input type="text" value="${esc(item.name)}" placeholder="Nome do item" onchange="saveSheetRichItemField(${agentId}, '${sys}', ${idx}, 'name', this.value)" />
                <input type="text" value="${esc(item.category)}" placeholder="Categoria" onchange="saveSheetRichItemField(${agentId}, '${sys}', ${idx}, 'category', this.value)" />
                <input type="text" value="${esc(item.meta)}" placeholder="Dano, bônus ou stats" onchange="saveSheetRichItemField(${agentId}, '${sys}', ${idx}, 'meta', this.value)" />
                <div class="sheet-rich-edit-pair">
                  <input type="text" value="${esc(item.cost)}" placeholder="${costPlaceholder}" onchange="saveSheetRichItemField(${agentId}, '${sys}', ${idx}, 'cost', this.value)" />
                  <input type="text" value="${esc(item.weight)}" placeholder="${weightPlaceholder}" onchange="saveSheetRichItemField(${agentId}, '${sys}', ${idx}, 'weight', this.value)" />
                </div>
                <textarea rows="3" placeholder="Descrição, efeitos, propriedades..." onchange="saveSheetRichItemField(${agentId}, '${sys}', ${idx}, 'summary', this.value)">${esc(item.summary || "")}</textarea>
              </div>
              <div class="sheet-rich-edit-foot">
                <button type="button" class="primary" onclick="toggleSheetRichEdit(null)">Concluir</button>
                <button type="button" class="icon-btn danger" onclick="removeSheetRichItem(${agentId}, '${sys}', ${idx})">Excluir</button>
              </div>
            </div>
          `;
        }

        return `
          <div class="sheet-rich-card">
            <div class="sheet-rich-head">
              <div class="sheet-rich-title-col">
                <strong>${esc(item.name)}${item.qty > 1 ? ` <span class="mono sheet-rich-qty">(${item.qty}x)</span>` : ""}</strong>
                ${specs ? `<span class="sheet-rich-specs mono">${esc(specs)}</span>` : ""}
              </div>
              ${canEdit ? `
                <div class="sheet-rich-controls">
                  <div class="sheet-qty-stepper" aria-label="Quantidade">
                    <button type="button" class="icon-btn" onclick="adjustSheetRichItemQty(${agentId}, '${sys}', ${idx}, -1)" title="Diminuir quantidade">−</button>
                    <span class="mono">${item.qty || 1}</span>
                    <button type="button" class="icon-btn" onclick="adjustSheetRichItemQty(${agentId}, '${sys}', ${idx}, 1)" title="Aumentar quantidade">+</button>
                  </div>
                  <button type="button" class="icon-btn" onclick="toggleSheetRichEdit('${editKey}')">Editar</button>
                  <button type="button" class="icon-btn danger" onclick="removeSheetRichItem(${agentId}, '${sys}', ${idx})" aria-label="Remover item">×</button>
                </div>
              ` : ""}
            </div>
            ${item.summary
              ? `<p class="sheet-rich-summary">${esc(item.summary)}</p>`
              : `<p class="sheet-rich-summary is-empty">Sem descrição detalhada.</p>`}
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function renderRichSheetSpellsList(agentId, system, spells, canEdit) {
  const sys = normalizeLibrarySystemClient(system);
  const noun = sys === "ordem_v2" ? "ritual" : "magia";
  if (!spells.length) {
    return `<div class="sheet-rich-empty">Nenhum ${noun} registrado ainda. Use <strong>+ Da Biblioteca</strong> ou <strong>+ ${sys === "ordem_v2" ? "Ritual" : "Magia"} manual</strong>.</div>`;
  }

  return `
    <div class="sheet-rich-list">
      ${spells.map((sp, idx) => {
        const editKey = `spell_${agentId}_${idx}`;
        const isEditing = canEdit && state.sheetInlineEditKey === editKey;

        if (isEditing) {
          if (sys === "ordem_v2") {
            return `
              <div class="sheet-rich-card is-editing">
                <div class="sheet-rich-edit-grid">
                  <input type="text" value="${esc(sp.name)}" placeholder="Nome do ritual" onchange="saveSheetRichSpellField(${agentId}, '${sys}', ${idx}, 'name', this.value)" />
                  <div class="sheet-rich-edit-pair">
                    <select onchange="saveSheetRichSpellField(${agentId}, '${sys}', ${idx}, 'element', this.value)">
                      ${(typeof ORDEM_RITUAL_ELEMENTS !== "undefined" ? ORDEM_RITUAL_ELEMENTS : ["Sangue", "Morte", "Conhecimento", "Energia", "Medo"]).map((el) => `
                        <option value="${esc(el)}" ${sp.element === el ? "selected" : ""}>${esc(el)}</option>
                      `).join("")}
                    </select>
                    <select onchange="saveSheetRichSpellField(${agentId}, '${sys}', ${idx}, 'circle', Number(this.value))">
                      ${[1, 2, 3, 4].map((c) => `<option value="${c}" ${Number(sp.circle) === c ? "selected" : ""}>${c}º Círculo</option>`).join("")}
                    </select>
                  </div>
                  <div class="sheet-rich-edit-pair">
                    <input type="text" value="${esc(sp.cost || "")}" placeholder="Custo (ex: 2 PD)" onchange="saveSheetRichSpellField(${agentId}, '${sys}', ${idx}, 'cost', this.value)" />
                    <input type="text" value="${esc(sp.exec || "")}" placeholder="Execução (ex: 1 Ação)" onchange="saveSheetRichSpellField(${agentId}, '${sys}', ${idx}, 'exec', this.value)" />
                  </div>
                  <div class="sheet-rich-edit-pair">
                    <input type="text" value="${esc(sp.range || "")}" placeholder="Alcance (ex: Curto)" onchange="saveSheetRichSpellField(${agentId}, '${sys}', ${idx}, 'range', this.value)" />
                    <input type="text" value="${esc(sp.duration || "")}" placeholder="Duração (ex: Cena)" onchange="saveSheetRichSpellField(${agentId}, '${sys}', ${idx}, 'duration', this.value)" />
                  </div>
                  <textarea rows="3" placeholder="Descrição e efeito do ritual..." onchange="saveSheetRichSpellField(${agentId}, '${sys}', ${idx}, 'summary', this.value)">${esc(sp.summary || "")}</textarea>
                </div>
                <div class="sheet-rich-edit-foot">
                  <button type="button" class="primary" onclick="toggleSheetRichEdit(null)">Concluir</button>
                  <button type="button" class="icon-btn danger" onclick="removeSheetRichSpell(${agentId}, '${sys}', ${idx})">Excluir</button>
                </div>
              </div>
            `;
          }

          return `
            <div class="sheet-rich-card is-editing">
              <div class="sheet-rich-edit-grid">
                <input type="text" value="${esc(sp.name)}" placeholder="Nome da magia" onchange="saveSheetRichSpellField(${agentId}, '${sys}', ${idx}, 'name', this.value)" />
                <div class="sheet-rich-edit-pair">
                  <select onchange="saveSheetRichSpellField(${agentId}, '${sys}', ${idx}, 'level', Number(this.value))">
                    ${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((l) => `<option value="${l}" ${Number(sp.level) === l ? "selected" : ""}>${l === 0 ? "Truque" : `${l}º nível`}</option>`).join("")}
                  </select>
                  <input type="text" value="${esc(sp.school || "")}" placeholder="Escola (ex: Evocação)" onchange="saveSheetRichSpellField(${agentId}, '${sys}', ${idx}, 'school', this.value)" />
                </div>
                <div class="sheet-rich-edit-pair">
                  <input type="text" value="${esc(sp.time || "")}" placeholder="Conjuração (ex: 1 ação)" onchange="saveSheetRichSpellField(${agentId}, '${sys}', ${idx}, 'time', this.value)" />
                  <input type="text" value="${esc(sp.range || "")}" placeholder="Alcance (ex: 18 m)" onchange="saveSheetRichSpellField(${agentId}, '${sys}', ${idx}, 'range', this.value)" />
                </div>
                <input type="text" value="${esc(sp.duration || "")}" placeholder="Duração (ex: Instantânea)" onchange="saveSheetRichSpellField(${agentId}, '${sys}', ${idx}, 'duration', this.value)" />
                <textarea rows="3" placeholder="Descrição completa, dano, teste de resistência..." onchange="saveSheetRichSpellField(${agentId}, '${sys}', ${idx}, 'summary', this.value)">${esc(sp.summary || "")}</textarea>
              </div>
              <div class="sheet-rich-edit-foot">
                <button type="button" class="primary" onclick="toggleSheetRichEdit(null)">Concluir</button>
                <button type="button" class="icon-btn danger" onclick="removeSheetRichSpell(${agentId}, '${sys}', ${idx})">Excluir</button>
              </div>
            </div>
          `;
        }

        const badge = sys === "ordem_v2"
          ? `${sp.circle || 1}º Círculo · ${sp.element || "Medo"}`
          : `${Number(sp.level) === 0 ? "Truque" : `${sp.level || 1}º nível`}${sp.school ? ` · ${sp.school}` : ""}`;
        const specs = sys === "ordem_v2"
          ? [sp.cost ? `Custo: ${sp.cost}` : "", sp.exec ? `Exec.: ${sp.exec}` : "", sp.range ? `Alcance: ${sp.range}` : "", sp.duration ? `Duração: ${sp.duration}` : ""].filter(Boolean).join(" · ")
          : [sp.time ? `Conj.: ${sp.time}` : "", sp.range ? `Alcance: ${sp.range}` : "", sp.duration ? `Duração: ${sp.duration}` : "", sp.conc ? "Conc." : "", sp.ritual ? "Ritual" : ""].filter(Boolean).join(" · ");

        return `
          <div class="sheet-rich-card">
            <div class="sheet-rich-head">
              <div class="sheet-rich-title-col">
                <strong>${esc(sp.name)} <span class="mono sheet-rich-badge">${esc(badge)}</span></strong>
                ${specs ? `<span class="sheet-rich-specs mono">${esc(specs)}</span>` : ""}
              </div>
              ${canEdit ? `
                <div class="sheet-rich-controls">
                  <button type="button" class="icon-btn" onclick="toggleSheetRichEdit('${editKey}')">Editar</button>
                  <button type="button" class="icon-btn danger" onclick="removeSheetRichSpell(${agentId}, '${sys}', ${idx})" aria-label="Remover">×</button>
                </div>
              ` : ""}
            </div>
            ${sp.summary
              ? `<p class="sheet-rich-summary">${esc(sp.summary)}</p>`
              : `<p class="sheet-rich-summary is-empty">Sem descrição detalhada.</p>`}
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function toggleSheetRichEdit(editKey) {
  state.sheetInlineEditKey = state.sheetInlineEditKey === editKey ? null : editKey;
  renderSheetsWorkspace();
}

async function persistSheetRichItems(agentId, sys, items, rerender = true) {
  const ag = state.agents.find((a) => a.id === Number(agentId));
  if (!ag) return;
  const parsed = parseAgentData(ag.data_json);
  const key = sys === "dnd_2024" ? "equipmentItems" : "inventoryItems";
  parsed[key] = items;
  const synced = syncLegacyInventoryFields(parsed, sys);
  ag.data_json = JSON.stringify(synced);
  await api(`/api/agents/${ag.id}`, "PUT", { data_json: synced });
  if (rerender) renderSheetsWorkspace();
}

async function adjustSheetRichItemQty(agentId, sys, idx, delta) {
  const ag = state.agents.find((a) => a.id === Number(agentId));
  if (!ag) return;
  const parsed = parseAgentData(ag.data_json);
  const list = getSheetEquipmentItems(parsed, sys);
  if (!list[idx]) return;
  list[idx].qty = Math.max(1, Math.min(999, (list[idx].qty || 1) + Number(delta || 0)));
  await persistSheetRichItems(agentId, sys, list, true);
}

async function saveSheetRichItemField(agentId, sys, idx, field, value) {
  const ag = state.agents.find((a) => a.id === Number(agentId));
  if (!ag) return;
  const parsed = parseAgentData(ag.data_json);
  const list = getSheetEquipmentItems(parsed, sys);
  if (!list[idx]) return;
  const cleanVal = String(value || "").trim();
  if (field === "name" && !cleanVal) return;
  list[idx][field] = cleanVal;
  await persistSheetRichItems(agentId, sys, list, false);
}

async function addCustomSheetItem(agentId, sys) {
  const ag = state.agents.find((a) => a.id === Number(agentId));
  if (!ag) return;
  const parsed = parseAgentData(ag.data_json);
  const list = getSheetEquipmentItems(parsed, sys);
  list.push(normalizeSheetItemEntry({
    name: `Novo item ${list.length + 1}`,
    category: "Equipamento",
    meta: "",
    cost: "",
    weight: "",
    qty: 1,
    summary: ""
  }));
  state.sheetInlineEditKey = `item_${agentId}_${list.length - 1}`;
  await persistSheetRichItems(agentId, sys, list, true);
}

async function removeSheetRichItem(agentId, sys, idx) {
  const ag = state.agents.find((a) => a.id === Number(agentId));
  if (!ag) return;
  const parsed = parseAgentData(ag.data_json);
  const list = getSheetEquipmentItems(parsed, sys);
  list.splice(idx, 1);
  if (state.sheetInlineEditKey === `item_${agentId}_${idx}`) {
    state.sheetInlineEditKey = null;
  }
  await persistSheetRichItems(agentId, sys, list, true);
}

async function persistSheetRichSpells(agentId, sys, list, rerender = true) {
  const ag = state.agents.find((a) => a.id === Number(agentId));
  if (!ag) return;
  const parsed = parseAgentData(ag.data_json);
  const key = sys === "dnd_2024" ? "spells" : "rituals";
  parsed[key] = list;
  ag.data_json = JSON.stringify(parsed);
  await api(`/api/agents/${ag.id}`, "PUT", { data_json: parsed });
  if (rerender) renderSheetsWorkspace();
}

async function saveSheetRichSpellField(agentId, sys, idx, field, value) {
  const ag = state.agents.find((a) => a.id === Number(agentId));
  if (!ag) return;
  const parsed = parseAgentData(ag.data_json);
  const list = getSheetRitualsOrSpells(parsed, sys);
  if (!list[idx]) return;
  if (field === "name" && !String(value || "").trim()) return;
  if (field === "circle" || field === "level") {
    list[idx][field] = Number(value) || 0;
  } else {
    list[idx][field] = String(value || "").trim();
  }
  await persistSheetRichSpells(agentId, sys, list, false);
}

async function addCustomSheetSpell(agentId, sys) {
  const ag = state.agents.find((a) => a.id === Number(agentId));
  if (!ag) return;
  const parsed = parseAgentData(ag.data_json);
  const list = getSheetRitualsOrSpells(parsed, sys);
  const newEntry = sys === "ordem_v2"
    ? normalizeSheetSpellEntry({
        name: `Novo ritual ${list.length + 1}`,
        element: "Medo",
        circle: 1,
        cost: "2 PD",
        exec: "1 Ação",
        range: "Curto",
        duration: "Cena",
        summary: ""
      }, "ordem_v2")
    : normalizeSheetSpellEntry({
        name: `Nova magia ${list.length + 1}`,
        level: 1,
        school: "Evocação",
        time: "1 ação",
        range: "18 m",
        duration: "Instantânea",
        summary: ""
      }, "dnd_2024");
  list.push(newEntry);
  state.sheetInlineEditKey = `spell_${agentId}_${list.length - 1}`;
  await persistSheetRichSpells(agentId, sys, list, true);
}

async function removeSheetRichSpell(agentId, sys, idx) {
  const ag = state.agents.find((a) => a.id === Number(agentId));
  if (!ag) return;
  const parsed = parseAgentData(ag.data_json);
  const list = getSheetRitualsOrSpells(parsed, sys);
  list.splice(idx, 1);
  if (state.sheetInlineEditKey === `spell_${agentId}_${idx}`) {
    state.sheetInlineEditKey = null;
  }
  await persistSheetRichSpells(agentId, sys, list, true);
}

