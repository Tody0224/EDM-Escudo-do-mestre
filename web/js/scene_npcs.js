// =========================================================================
// NPCS & AMEAÇAS
// =========================================================================
function getNpcAppearancesForStep(sceneNpcs, stepId) {
  if (stepId === null || stepId === undefined) return sceneNpcs;

  return sceneNpcs.filter((npc) => {
    const assignedStepIds = state.npc_step_appearances
      .filter((appearance) => appearance.npc_id === npc.id)
      .map((appearance) => appearance.step_id);
    return npc.appearance_mode !== "steps" || assignedStepIds.includes(stepId);
  });
}

function renderNpcStepAppearanceFields(
  sceneId,
  fieldName,
  selectedStepIds = [],
  appearanceMode = "scene"
) {
  const steps = getSceneSteps(sceneId);
  return `
    <fieldset class="npc-step-appearance">
      <legend>Onde o NPC aparece</legend>
      <select
        id="${fieldName}_mode"
        onchange="toggleNpcStepOptions('${fieldName}')"
        aria-label="Escopo da presença do NPC"
      >
        <option value="scene" ${appearanceMode !== "steps" ? "selected" : ""}>Em toda a cena</option>
        <option value="steps" ${appearanceMode === "steps" ? "selected" : ""} ${steps.length ? "" : "disabled"}>
          Somente nas etapas marcadas
        </option>
      </select>
      <div class="npc-step-appearance-options">
        ${steps.map((step) => `
          <label class="npc-step-checkbox" for="${fieldName}_${step.id}">
            <input
              id="${fieldName}_${step.id}"
              type="checkbox"
              name="${fieldName}"
              value="${step.id}"
              ${appearanceMode !== "steps" ? "disabled" : ""}
              ${selectedStepIds.includes(step.id) ? "checked" : ""}
            />
            <span>${esc(step.title)}</span>
          </label>
        `).join("")}
      </div>
      <small class="npc-step-appearance-help">
        ${steps.length
          ? appearanceMode === "steps"
            ? "Sem etapas marcadas, o NPC não aparece no resumo de nenhuma etapa."
            : "No modo de cena, as marcações são ignoradas."
          : "Sem etapas disponíveis; use o modo de cena até criar uma etapa."}
      </small>
    </fieldset>
  `;
}

function toggleNpcStepOptions(fieldName) {
  const enabled = $(`${fieldName}_mode`).value === "steps";
  document.querySelectorAll(`input[name="${fieldName}"]`).forEach((input) => {
    input.disabled = !enabled;
  });
}

function getSelectedNpcStepIds(fieldName) {
  if ($(`${fieldName}_mode`).value !== "steps") return [];
  return Array.from(document.querySelectorAll(`input[name="${fieldName}"]:checked`))
    .map((input) => Number(input.value));
}

function renderSceneContextRailHtml(sceneId, sceneNpcs, stepNpcs, activeStep) {
  const visibleNpcs = activeStep ? stepNpcs : sceneNpcs;
  const scenePois = state.pois.filter((poi) => poi.scene_id === sceneId);
  const poiById = new Map(scenePois.map((poi) => [poi.id, poi]));
  const steps = getSceneSteps(sceneId);
  const stepById = new Map(steps.map((step) => [step.id, step]));
  const activePoiIds = new Set(
    activeStep
      ? scenePois
          .filter((poi) => poi.step_id === activeStep.id)
          .map((poi) => poi.id)
      : []
  );
  const sceneItems = activeStep
    ? state.items.filter(
        (item) => item.scene_id === sceneId && activePoiIds.has(item.poi_id)
      )
    : [];

  return `
    <aside class="scene-npc-rail scene-context-rail" aria-label="NPCs e Pistas da etapa">
      <section class="scene-rail-pane scene-rail-pane-npcs" aria-label="NPCs da etapa">
        ${renderSceneNpcRailPanelHtml(sceneNpcs, visibleNpcs, activeStep)}
      </section>
      <section class="scene-rail-pane scene-rail-pane-items" aria-label="Pistas e itens da etapa">
        ${renderSceneItemsRailPanelHtml(sceneItems, poiById, stepById, activeStep)}
      </section>
    </aside>
  `;
}

function renderSceneNpcRailPanelHtml(sceneNpcs, visibleNpcs, activeStep) {
  const playerView = isPlayerView();
  return `
    <div class="scene-rail-pane-header">
      <div class="scene-npc-rail-title">
        <strong>${activeStep ? "NPCs da etapa" : "NPCs da cena"}</strong>
        <span class="mono" style="color:var(--text-muted); font-size:11.5px;">· ${visibleNpcs.length}</span>
      </div>
      <div class="scene-rail-pane-actions">
        ${!playerView ? `
          <button class="icon-btn" onclick="state.sceneSectionFilter = 'npcs'; state.showNewNpcForm = true; renderWorkspace();" title="Adicionar NPC nesta cena">+ NPC</button>
        ` : ""}
        <button class="icon-btn" onclick="setSceneFilter('npcs')" title="${playerView ? "Ver fichas públicas" : "Abrir fichas completas"}">
          ${playerView ? "Lista" : "Gerenciar"}
        </button>
      </div>
    </div>

    <div class="scene-rail-pane-body">
      ${visibleNpcs.length ? `
        <div class="npc-quick-list">
          ${visibleNpcs.map((npc) => renderNpcQuickCardHtml(npc)).join("")}
        </div>
      ` : sceneNpcs.length ? `
        <div class="npc-quick-empty">
          <span>Nenhum NPC vinculado a esta etapa.</span>
        </div>
      ` : `
        <div class="npc-quick-empty">
          <span>Nenhum NPC cadastrado nesta cena.</span>
        </div>
      `}
    </div>
  `;
}

function renderSceneItemsRailPanelHtml(sceneItems, poiById, stepById, activeStep) {
  const emptyMessage = activeStep
    ? "Nenhum item ou pista nesta etapa."
    : "Selecione uma etapa para ver suas pistas e itens.";

  return `
    <div class="scene-rail-pane-header">
      <div class="scene-npc-rail-title">
        <strong>Pistas &amp; Itens</strong>
        <span class="mono" style="color:var(--text-muted); font-size:11.5px;">· ${sceneItems.length}</span>
      </div>
    </div>

    <div class="scene-rail-pane-body">
      ${sceneItems.length ? `
        <div class="scene-item-quick-list">
          ${sceneItems.map((item) => {
            const poi = poiById.get(item.poi_id);
            const step = poi ? stepById.get(poi.step_id) : null;
            return renderSceneItemQuickCardHtml(item, poi, step);
          }).join("")}
        </div>
      ` : `
        <div class="npc-quick-empty">
          <span>${emptyMessage}</span>
        </div>
      `}
    </div>
  `;
}

function renderSceneItemQuickCardHtml(item, poi, step) {
  const playerView = isPlayerView();
  const meta = getItemVisualMeta(item.category);
  const locationText = poi ? poi.title : "Sem vínculo";

  return `
    <article class="scene-item-quick-card ${meta.cls} ${item.collected ? "collected" : ""}">
      <div class="scene-item-quick-top">
        <strong class="scene-item-quick-title" title="${esc(item.name)}">${esc(item.name)}</strong>
        <span class="scene-item-quick-cat">${esc(item.category)}</span>
      </div>
      <div class="scene-item-quick-sub">
        <span class="scene-item-quick-location" title="${esc(locationText)}">${esc(locationText)}</span>
        <div class="scene-item-quick-actions">
          ${!playerView ? `
            <button
              class="icon-btn ${item.collected ? "" : "primary"}"
              onclick="toggleItem(${item.id}, ${item.collected ? 0 : 1})"
              title="${item.collected ? "Marcar como não coletado" : "Coletar / revelar"}"
            >
              ${item.collected ? "Devolver" : "Coletar"}
            </button>
          ` : ""}
          ${poi && step ? `
            <button
              class="icon-btn"
              title="Abrir ${esc(poi.title)}"
              onclick="openPoiInScene(${step.id}, ${poi.id})"
            >Abrir</button>
          ` : ""}
        </div>
      </div>
      ${item.description ? `<p class="scene-item-quick-description" title="${esc(item.description)}">${esc(item.description)}</p>` : ""}
    </article>
  `;
}

function renderNpcQuickCardHtml(n) {
  const playerView = isPlayerView();
  const isDnd = typeof isDndNpc === "function" && isDndNpc(n, getActiveCampaignSystem());
  const sheet = isDnd && typeof parseNpcSheetData === "function" ? parseNpcSheetData(n.sheet_json) : null;
  const hpPct = n.hp_max > 0 ? Math.max(0, Math.min(100, Math.round((n.hp_current / n.hp_max) * 100))) : 0;
  const pdPct = n.pd_max > 0 ? Math.max(0, Math.min(100, Math.round((n.pd_current / n.pd_max) * 100))) : 0;
  const roleBadgeCls = n.role === "Inimigo" || n.role === "Criatura" ? "danger" : n.role === "Aliado" ? "success" : "warning";

  return `
    <article class="npc-quick-card">
      <div class="npc-quick-card-title">
        <strong title="${esc(n.name)}">${esc(n.name)}</strong>
        <span class="npc-quick-role ${roleBadgeCls}">${esc(n.role)}</span>
      </div>
      ${n.location ? `<div class="npc-quick-location" title="${esc(n.location)}">${esc(n.location)}</div>` : ""}
      ${playerView
        ? (n.description ? `<div class="npc-quick-location" style="opacity:0.85;">${esc(n.description)}</div>` : "")
        : `
          <div class="npc-quick-vitals-row">
            <div class="npc-quick-vital">
              <div class="npc-quick-vital-label">
                <span>PV</span><span class="mono">${n.hp_current}/${n.hp_max}</span>
              </div>
              <div class="npc-vital-bar-track"><div class="npc-vital-bar-fill hp" style="width:${hpPct}%;"></div></div>
            </div>
            ${isDnd ? `
              <div class="npc-quick-vital">
                <div class="npc-quick-vital-label">
                  <span>CA</span><span class="mono">${esc(sheet?.defesa || "—")}</span>
                </div>
                ${sheet?.vd ? `<div class="npc-quick-location" style="margin:0;">${esc(sheet.vd)}</div>` : ""}
              </div>
            ` : `
              <div class="npc-quick-vital">
                <div class="npc-quick-vital-label">
                  <span>PD</span><span class="mono">${n.pd_current}/${n.pd_max}</span>
                </div>
                <div class="npc-vital-bar-track"><div class="npc-vital-bar-fill pd" style="width:${pdPct}%;"></div></div>
              </div>
            `}
          </div>
        `}
    </article>
  `;
}

function renderNewNpcFormHtml() {
  const isDnd = getActiveCampaignSystem() === "dnd_2024";
  if (isDnd) {
    const types = typeof DND_NPC_CREATURE_TYPES !== "undefined" ? DND_NPC_CREATURE_TYPES : ["Humanoide", "Fera", "Morto-Vivo", "Monstruosidade"];
    const abils = typeof DND_NPC_ABILITY_FIELDS !== "undefined"
      ? DND_NPC_ABILITY_FIELDS
      : [{ key: "str", label: "FOR" }, { key: "dex", label: "DES" }, { key: "con", label: "CON" }, { key: "int", label: "INT" }, { key: "wis", label: "SAB" }, { key: "cha", label: "CAR" }];
    return `
      <div class="inline-drawer-form">
        <strong style="display:block; font-size:15px; margin-bottom:10px;">Novo NPC / Criatura (D&amp;D 2024)</strong>
        <div class="grid-3" style="margin-bottom:10px;">
          <div>
            <label>Nome</label>
            <input id="npcName" placeholder="Ex: Goblin Saqueador / Guarda da Vila" />
          </div>
          <div>
            <label>Papel</label>
            <select id="npcRole">
              <option value="Inimigo">Inimigo</option>
              <option value="Criatura">Criatura</option>
              <option value="Neutro">Neutro</option>
              <option value="Aliado">Aliado</option>
            </select>
          </div>
          <div>
            <label>Tipo de Criatura</label>
            <select id="npcCreatureType">
              <option value="">Selecionar...</option>
              ${types.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join("")}
            </select>
          </div>
        </div>

        <div class="grid-2" style="margin-bottom:10px;">
          <div>
            <label>Localização / Onde Encontrar</label>
            <input id="npcLocation" placeholder="Ex: Taverna, Ruínas, Entrada da caverna..." />
          </div>
          <div>
            <label>Descrição / Aparência &amp; Comportamento</label>
            <input id="npcDescription" placeholder="Aparência, postura e comportamento..." />
          </div>
        </div>

        ${renderNpcStepAppearanceFields(getActiveScene()?.id, "newNpcStepId")}

        <div class="grid-4" style="margin-bottom:10px;">
          <div>
            <label>PV Máximo</label>
            <input id="npcHp" type="number" min="1" value="15" />
          </div>
          <div>
            <label>CA (Armadura)</label>
            <input id="npcAc" placeholder="Ex: 13" />
          </div>
          <div>
            <label>ND (Desafio)</label>
            <input id="npcCr" placeholder="Ex: ND 1/4" />
          </div>
          <div>
            <label>Deslocamento</label>
            <input id="npcSpeed" placeholder="Ex: 9 m" />
          </div>
        </div>

        <label>Atributos (D&amp;D 2024)</label>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(84px, 1fr)); gap:8px; margin-bottom:10px;">
          ${abils.map((ab) => `
            <div>
              <label for="npcDnd_${ab.key}">${ab.label}</label>
              <input id="npcDnd_${ab.key}" class="mono" type="number" min="1" max="30" value="10" />
            </div>
          `).join("")}
        </div>

        <div style="margin-bottom:10px;">
          <label>Ações / Ataques &amp; Habilidades</label>
          <textarea id="npcActions" rows="2" placeholder="Descreva ataques, traços e reações..."></textarea>
        </div>

        <div style="display:flex; justify-content:flex-end; gap:8px;">
          <button onclick="state.showNewNpcForm = false; renderWorkspace();">Cancelar</button>
          <button class="primary" onclick="addNpc()">Salvar NPC</button>
        </div>
      </div>
    `;
  }
  return `
    <div class="inline-drawer-form">
      <strong style="display:block; font-size:15px; margin-bottom:10px;">Novo NPC / Criatura Paranormal</strong>
      <div class="grid-3" style="margin-bottom:10px;">
        <div>
          <label>Nome</label>
          <input id="npcName" placeholder="Ex: Agentes de Terno Preto / Aberração" />
        </div>
        <div>
          <label>Papel</label>
          <select id="npcRole">
            <option value="Inimigo">Inimigo</option>
            <option value="Criatura">Criatura Paranormal</option>
            <option value="Neutro">Neutro</option>
            <option value="Aliado">Aliado</option>
          </select>
        </div>
        <div>
          <label>Elemento</label>
          <select id="npcElement">
            ${ELEMENTOS.map(el => `<option value="${el}">${el}</option>`).join("")}
          </select>
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:10px;">
        <div>
          <label>Localização / Onde Encontrar</label>
          <input id="npcLocation" placeholder="Ex: Porão da mansão, Sala 04, Rondando o pátio..." />
        </div>
        <div>
          <label>Descrição / Aparência &amp; Comportamento</label>
          <input id="npcDescription" placeholder="Ex: Homem pálido de sobretudo, fala baixo e evita contato visual..." />
        </div>
      </div>

      ${renderNpcStepAppearanceFields(getActiveScene()?.id, "newNpcStepId")}

      <div class="grid-3" style="margin-bottom:10px;">
        <div>
          <label>PV Máximo</label>
          <input id="npcHp" type="number" value="20" />
        </div>
        <div>
          <label>PD Máximo</label>
          <input id="npcPd" type="number" value="10" />
        </div>
        <div>
          <label>Redução de Dano (RD)</label>
          <input id="npcRd" type="number" value="0" />
        </div>
      </div>

      <div class="grid-3" style="margin-bottom:10px;">
        <div>
          <label>Atributo: Físico</label>
          <select id="npcAttrFisico">
            ${DIE_LEVELS.map(d => `<option value="${d.value}" ${d.value === 4 ? "selected" : ""}>${d.label}</option>`).join("")}
          </select>
        </div>
        <div>
          <label>Atributo: Mente</label>
          <select id="npcAttrMente">
            ${DIE_LEVELS.map(d => `<option value="${d.value}" ${d.value === 4 ? "selected" : ""}>${d.label}</option>`).join("")}
          </select>
        </div>
        <div>
          <label>Atributo: Emoção</label>
          <select id="npcAttrEmocao">
            ${DIE_LEVELS.map(d => `<option value="${d.value}" ${d.value === 4 ? "selected" : ""}>${d.label}</option>`).join("")}
          </select>
        </div>
      </div>

      <label>Perícias do NPC (20 perícias de Ordem II)</label>
      <div class="skills-grid" style="margin-bottom:10px;">
        ${ORDEM_SKILLS_META.map(s => `
          <div class="skill-field">
            <label>${s.key} <span style="opacity:0.7;">(${s.attr.slice(0,3)})</span></label>
            <select id="newNpcSkill_${s.key}">
              ${DIE_LEVELS.map(d => `<option value="${d.value}" ${d.value === 4 ? "selected" : ""}>${d.label}</option>`).join("")}
            </select>
          </div>
        `).join("")}
      </div>

      <div style="margin-bottom:10px;">
        <label>Ações / Habilidades / Enigma de Medo</label>
        <textarea id="npcActions" rows="2" placeholder="Descreva ataques, habilidades e comportamentos..."></textarea>
      </div>

      <div style="display:flex; justify-content:flex-end; gap:8px;">
        <button onclick="state.showNewNpcForm = false; renderWorkspace();">Cancelar</button>
        <button class="primary" onclick="addNpc()">Salvar NPC</button>
      </div>
    </div>
  `;
}

function renderNpcCardHtml(n) {
  const playerView = isPlayerView();
  const campSys = getActiveCampaignSystem();
  const isDnd = typeof isDndNpc === "function" && isDndNpc(n, campSys);
  const sheet = parseNpcSheetData(n.sheet_json);
  const dndStats = sheet.dnd_stats || { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const skills = parseSkills(n.skills_json);
  const npcStepIds = state.npc_step_appearances
    .filter((appearance) => appearance.npc_id === n.id)
    .map((appearance) => appearance.step_id);
  const trainedSkills = isDnd ? [] : ORDEM_SKILLS_META.filter(s => (skills[s.key] || 4) > 4);
  const isEditing = !playerView && state.editingNpcId === n.id;

  const roleCls = n.role === "Aliado" ? "role-aliado" : n.role === "Neutro" ? "role-neutro" : "role-inimigo";
  const hpPct = n.hp_max > 0 ? Math.max(0, Math.min(100, Math.round((n.hp_current / n.hp_max) * 100))) : 0;
  const pdPct = n.pd_max > 0 ? Math.max(0, Math.min(100, Math.round((n.pd_current / n.pd_max) * 100))) : 0;
  const npcMeta = typeof formatNpcMetaText === "function"
    ? formatNpcMetaText(n, playerView, campSys)
    : [n.role, n.element && n.element !== "Nenhum" ? n.element : "", !playerView ? `RD ${n.rd || 0}` : "", n.location].filter(Boolean).join(" · ");

  const npcImgSrc = n.image_url ? authMediaUrl(n.image_url) : "";

  return `
    <div class="npc-dossier-card ${roleCls}" id="npc-card-${n.id}">
      <div class="npc-dossier-header">
        <div class="npc-dossier-title-group" style="display:flex; align-items:center; gap:10px;">
          ${npcImgSrc ? `<img src="${esc(npcImgSrc)}" alt="${esc(n.name)}" style="width:40px; height:40px; border-radius:8px; object-fit:cover; object-position:${esc(n.image_position || "center")}; border:1px solid var(--border); flex-shrink:0;" loading="lazy" />` : ""}
          <div style="min-width:0;">
            <strong class="npc-dossier-name">${esc(n.name)}</strong>
            ${npcMeta ? `<div class="npc-dossier-meta">${esc(npcMeta)}</div>` : ""}
          </div>
        </div>
        ${!playerView ? `
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button class="icon-btn" onclick="sendNpcToActiveCombat(${n.id}, false)" title="Adicionar ao combate ativo">+ Combate</button>
            <button class="icon-btn" onclick="openEditCatalogNpcSheet(${n.id})" title="Abrir ficha completa com imagem e estatísticas">Ficha</button>
            <button class="icon-btn" onclick="toggleEditNpc(${n.id})">${isEditing ? "Fechar Edição" : "Editar Rápido"}</button>
            <button class="icon-btn danger" onclick="deleteEntity('npcs', ${n.id})">✕</button>
          </div>
        ` : ""}
      </div>

      <div class="npc-dossier-body">
        ${n.description ? `
          <p class="npc-description-note">${esc(n.description)}</p>
        ` : ""}

        ${!playerView ? `
          <div class="npc-vitals-grid" ${isDnd ? 'style="grid-template-columns:1fr;"' : ""}>
            <div class="npc-vital-meter">
              <div class="npc-vital-top">
                <span class="stat-label mono" style="color:var(--danger);">PV: ${n.hp_current} / ${n.hp_max}</span>
                <div style="display:flex; align-items:center; gap:5px;">
                  <input id="hpDelta_${n.id}" class="stat-delta-input" type="number" min="1" value="1" />
                  <button class="icon-btn danger" onclick="applyNpcDelta(${n.id}, 'hp_current', -1, ${n.hp_max})">-</button>
                  <button class="icon-btn" onclick="applyNpcDelta(${n.id}, 'hp_current', 1, ${n.hp_max})">+</button>
                </div>
              </div>
              <div class="npc-vital-bar-track">
                <div class="npc-vital-bar-fill hp" style="width:${hpPct}%;"></div>
              </div>
            </div>

            ${!isDnd ? `
              <div class="npc-vital-meter">
                <div class="npc-vital-top">
                  <span class="stat-label mono" style="color:var(--info);">PD: ${n.pd_current} / ${n.pd_max}</span>
                  <div style="display:flex; align-items:center; gap:5px;">
                    <input id="pdDelta_${n.id}" class="stat-delta-input" type="number" min="1" value="1" />
                    <button class="icon-btn danger" onclick="applyNpcDelta(${n.id}, 'pd_current', -1, ${n.pd_max})">-</button>
                    <button class="icon-btn" onclick="applyNpcDelta(${n.id}, 'pd_current', 1, ${n.pd_max})">+</button>
                  </div>
                </div>
                <div class="npc-vital-bar-track">
                  <div class="npc-vital-bar-fill pd" style="width:${pdPct}%;"></div>
                </div>
              </div>
            ` : ""}
          </div>

          ${isDnd ? `
            <div class="npc-stats-line">
              ${(typeof DND_NPC_ABILITY_FIELDS !== "undefined" ? DND_NPC_ABILITY_FIELDS : [{ key: "str", label: "FOR" }, { key: "dex", label: "DES" }, { key: "con", label: "CON" }, { key: "int", label: "INT" }, { key: "wis", label: "SAB" }, { key: "cha", label: "CAR" }]).map((ab) => {
                const sc = dndStats[ab.key] ?? 10;
                const mod = computeNpcAbilityMod(sc);
                return `<button type="button" class="icon-btn mono" style="padding:2px 7px; font-size:11.5px;" title="Rolar ${esc(n.name)}: ${ab.label} (1d20${formatNpcSignedMod(mod)})" onclick="rollNpcDndCheck(${n.id}, '${ab.label}', ${mod})">${ab.label} ${sc} (${formatNpcSignedMod(mod)})</button>`;
              }).join("")}
            </div>
          ` : `
            <div class="npc-stats-line">
              <span class="mono">FÍS d${n.attr_fisico || 4} · MEN d${n.attr_mente || 4} · EMO d${n.attr_emocao || 4}</span>
              <span style="color:var(--text-muted);">|</span>
              ${trainedSkills.length ? trainedSkills.map(s => {
                const attrVal = s.attr === "Físico" ? (n.attr_fisico || 4) : s.attr === "Mente" ? (n.attr_mente || 4) : (n.attr_emocao || 4);
                const skillVal = skills[s.key];
                return `<button type="button" class="icon-btn mono" style="padding:2px 7px; font-size:11.5px;" title="Clique para rolar ${esc(n.name)}: ${s.key}" onclick="rollNpcSkillById(${n.id}, '${s.key}', ${attrVal}, ${skillVal})">${s.key} d${skillVal}</button>`;
              }).join("") : `<span style="font-size:12.5px; color:var(--text-muted);">Todas em d4</span>`}
            </div>
          `}
        ` : ""}

        ${isEditing ? (isDnd ? `
          <div class="inline-drawer-form" style="margin-top:12px;">
            <div class="grid-3" style="margin-bottom:10px;">
              <div>
                <label>Nome</label>
                <input id="editNpcName_${n.id}" value="${esc(n.name)}" />
              </div>
              <div>
                <label>Papel</label>
                <select id="editNpcRole_${n.id}">
                  <option value="Inimigo" ${n.role === "Inimigo" ? "selected" : ""}>Inimigo</option>
                  <option value="Criatura" ${n.role === "Criatura" ? "selected" : ""}>Criatura</option>
                  <option value="Neutro" ${n.role === "Neutro" ? "selected" : ""}>Neutro</option>
                  <option value="Aliado" ${n.role === "Aliado" ? "selected" : ""}>Aliado</option>
                </select>
              </div>
              <div>
                <label>Tipo de Criatura</label>
                <select id="editNpcCreatureType_${n.id}">
                  <option value="">Selecionar...</option>
                  ${(typeof DND_NPC_CREATURE_TYPES !== "undefined" ? DND_NPC_CREATURE_TYPES : ["Humanoide", "Fera", "Morto-Vivo", "Monstruosidade"]).map((t) => `<option value="${esc(t)}" ${sheet.creature_type === t ? "selected" : ""}>${esc(t)}</option>`).join("")}
                </select>
              </div>
            </div>

            <div class="grid-4" style="margin-bottom:10px;">
              <div>
                <label>PV Máximo</label>
                <input id="editNpcHpMax_${n.id}" type="number" min="1" value="${n.hp_max || 1}" />
              </div>
              <div>
                <label>CA (Armadura)</label>
                <input id="editNpcAc_${n.id}" value="${esc(sheet.defesa)}" placeholder="Ex: 13" />
              </div>
              <div>
                <label>ND (Desafio)</label>
                <input id="editNpcCr_${n.id}" value="${esc(sheet.vd)}" placeholder="Ex: ND 1/4" />
              </div>
              <div>
                <label>Deslocamento</label>
                <input id="editNpcSpeed_${n.id}" value="${esc(sheet.deslocamento)}" placeholder="Ex: 9 m" />
              </div>
            </div>

            <div style="margin-bottom:10px;">
              <label>Localização / Onde Encontrar</label>
              <input id="editNpcLocation_${n.id}" value="${esc(n.location || "")}" placeholder="Ex: Taverna, Masmorra..." />
            </div>

            <div style="margin-bottom:10px;">
              <label>Descrição / Aparência &amp; Comportamento</label>
              <textarea id="editNpcDescription_${n.id}" rows="2">${esc(n.description || "")}</textarea>
            </div>

            ${renderNpcStepAppearanceFields(
              n.scene_id,
              `editNpcStepId_${n.id}`,
              npcStepIds,
              n.appearance_mode
            )}

            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(84px, 1fr)); gap:8px; margin-bottom:10px;">
              ${(typeof DND_NPC_ABILITY_FIELDS !== "undefined" ? DND_NPC_ABILITY_FIELDS : [{ key: "str", label: "FOR" }, { key: "dex", label: "DES" }, { key: "con", label: "CON" }, { key: "int", label: "INT" }, { key: "wis", label: "SAB" }, { key: "cha", label: "CAR" }]).map((ab) => `
                <div>
                  <label>${ab.label}</label>
                  <input id="editNpcDnd_${n.id}_${ab.key}" class="mono" type="number" min="1" max="30" value="${dndStats[ab.key] ?? 10}" />
                </div>
              `).join("")}
            </div>

            <div style="margin-bottom:10px;">
              <label>Ações &amp; Habilidades</label>
              <textarea id="editNpcActions_${n.id}" rows="2">${esc(n.actions || "")}</textarea>
            </div>

            <div style="display:flex; justify-content:flex-end;">
              <button class="primary" onclick="saveNpcSkills(${n.id})">Salvar Alterações do NPC</button>
            </div>
          </div>
        ` : `
          <div class="inline-drawer-form" style="margin-top:12px;">
            <div class="grid-3" style="margin-bottom:10px;">
              <div>
                <label>Nome</label>
                <input id="editNpcName_${n.id}" value="${esc(n.name)}" />
              </div>
              <div>
                <label>Papel</label>
                <select id="editNpcRole_${n.id}">
                  <option value="Inimigo" ${n.role === "Inimigo" ? "selected" : ""}>Inimigo</option>
                  <option value="Criatura" ${n.role === "Criatura" ? "selected" : ""}>Criatura Paranormal</option>
                  <option value="Neutro" ${n.role === "Neutro" ? "selected" : ""}>Neutro</option>
                  <option value="Aliado" ${n.role === "Aliado" ? "selected" : ""}>Aliado</option>
                </select>
              </div>
              <div>
                <label>Elemento</label>
                <select id="editNpcElement_${n.id}">
                  ${ELEMENTOS.map(el => `<option value="${el}" ${el === (n.element || "Nenhum") ? "selected" : ""}>${el}</option>`).join("")}
                </select>
              </div>
            </div>

            <div class="grid-3" style="margin-bottom:10px;">
              <div>
                <label>PV Máximo</label>
                <input id="editNpcHpMax_${n.id}" type="number" min="1" value="${n.hp_max || 1}" />
              </div>
              <div>
                <label>PD Máximo</label>
                <input id="editNpcPdMax_${n.id}" type="number" min="0" value="${n.pd_max ?? 0}" />
              </div>
              <div>
                <label>Redução de Dano (RD)</label>
                <input id="editNpcRd_${n.id}" type="number" value="${n.rd || 0}" />
              </div>
            </div>

            <div style="margin-bottom:10px;">
              <label>Localização / Onde Encontrar</label>
              <input id="editNpcLocation_${n.id}" value="${esc(n.location || "")}" placeholder="Ex: Porão, Sala 04..." />
            </div>

            <div style="margin-bottom:10px;">
              <label>Descrição / Aparência &amp; Comportamento</label>
              <textarea id="editNpcDescription_${n.id}" rows="2" placeholder="Aparência, trejeitos, motivação...">${esc(n.description || "")}</textarea>
            </div>

            ${renderNpcStepAppearanceFields(
              n.scene_id,
              `editNpcStepId_${n.id}`,
              npcStepIds,
              n.appearance_mode
            )}

            <div class="grid-3" style="margin-bottom:10px;">
              <div>
                <label>Físico</label>
                <select id="editAttrFis_${n.id}">
                  ${DIE_LEVELS.map(d => `<option value="${d.value}" ${d.value === (n.attr_fisico || 4) ? "selected" : ""}>${d.label}</option>`).join("")}
                </select>
              </div>
              <div>
                <label>Mente</label>
                <select id="editAttrMen_${n.id}">
                  ${DIE_LEVELS.map(d => `<option value="${d.value}" ${d.value === (n.attr_mente || 4) ? "selected" : ""}>${d.label}</option>`).join("")}
                </select>
              </div>
              <div>
                <label>Emoção</label>
                <select id="editAttrEmo_${n.id}">
                  ${DIE_LEVELS.map(d => `<option value="${d.value}" ${d.value === (n.attr_emocao || 4) ? "selected" : ""}>${d.label}</option>`).join("")}
                </select>
              </div>
            </div>

            <div class="skills-grid" style="margin-bottom:10px;">
              ${ORDEM_SKILLS_META.map(s => `
                <div class="skill-field">
                  <label>${s.key} (${s.attr.slice(0,3)})</label>
                  <select id="editNpcSkill_${n.id}_${s.key}">
                    ${DIE_LEVELS.map(d => `<option value="${d.value}" ${d.value === (skills[s.key] || 4) ? "selected" : ""}>${d.label}</option>`).join("")}
                  </select>
                </div>
              `).join("")}
            </div>

            <div style="margin-bottom:10px;">
              <label>Ações &amp; Habilidades</label>
              <textarea id="editNpcActions_${n.id}" rows="2">${esc(n.actions || "")}</textarea>
            </div>

            <div style="display:flex; justify-content:flex-end;">
              <button class="primary" onclick="saveNpcSkills(${n.id})">Salvar Alterações do NPC</button>
            </div>
          </div>
        `) : ""}

        ${!playerView && n.actions ? `<div class="npc-actions-box"><strong>Ações &amp; Habilidades:</strong>
${esc(n.actions)}</div>` : ""}
      </div>
    </div>
  `;
}
