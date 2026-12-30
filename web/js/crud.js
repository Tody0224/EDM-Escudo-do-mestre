// =========================================================================
// CRUD E CONTROLE DE FORMULÁRIOS NA HIERARQUIA
// =========================================================================
function onInlineMechanicChange(formKey, key) {
  const mech = ORDEM_MECHANICS.find((m) => m.key === key);
  if (!mech) return;
  $(`testMechName_${formKey}`).value = mech.name;
  $(`testMechRules_${formKey}`).value = mech.rules;
  $(`testAttr_${formKey}`).value = mech.defaultAttr;
  $(`testSkill_${formKey}`).value = mech.defaultSkill;
  $(`testDt_${formKey}`).value = mech.defaultDt;
}

function cancelAllInlineForms(skipRender = false) {
  state.showNewStepForm = false;
  state.editingStepId = null;
  state.openAddPoiStepId = null;
  state.editingPoiId = null;
  state.openAddTestPoiId = null;
  state.editingTestId = null;
  state.openAddItemPoiId = null;
  state.openAddItemTestId = null;
  state.openLinkItemTestId = null;
  state.editingItemId = null;
  if (!skipRender) {
    renderWorkspace();
  }
}

function toggleAddPoiInStep(stepId) {
  const next = state.openAddPoiStepId === stepId ? null : stepId;
  cancelAllInlineForms(true);
  state.openAddPoiStepId = next;
  renderWorkspace();
}

function toggleEditPoi(poiId) {
  const next = state.editingPoiId === poiId ? null : poiId;
  cancelAllInlineForms(true);
  state.editingPoiId = next;
  const poi = state.pois.find((p) => p.id === poiId);
  if (poi) state.activePoiByStep[poi.step_id] = poi.id;
  renderWorkspace();
}

function toggleAddTestInPoi(poiId) {
  const next = state.openAddTestPoiId === poiId ? null : poiId;
  cancelAllInlineForms(true);
  state.openAddTestPoiId = next;
  renderWorkspace();
}

function toggleEditTest(testId) {
  const next = state.editingTestId === testId ? null : testId;
  cancelAllInlineForms(true);
  state.editingTestId = next;
  renderWorkspace();
}

function toggleAddItemInPoi(poiId) {
  const next = state.openAddItemPoiId === poiId ? null : poiId;
  cancelAllInlineForms(true);
  state.openAddItemPoiId = next;
  renderWorkspace();
}

function toggleAddItemFromTest(testId) {
  const next = state.openAddItemTestId === testId ? null : testId;
  cancelAllInlineForms(true);
  state.openAddItemTestId = next;
  renderWorkspace();
}

function toggleLinkItemToTest(testId) {
  const next = state.openLinkItemTestId === testId ? null : testId;
  cancelAllInlineForms(true);
  state.openLinkItemTestId = next;
  renderWorkspace();
}

function toggleEditItem(itemId) {
  const next = state.editingItemId === itemId ? null : itemId;
  cancelAllInlineForms(true);
  state.editingItemId = next;
  renderWorkspace();
}

function createCampaign() {
  const existing = document.getElementById("createCampaignModalOverlay");
  if (existing) existing.remove();
  const overlay = document.createElement("div");
  overlay.id = "createCampaignModalOverlay";
  overlay.className = "app-modal-overlay";
  overlay.innerHTML = `
    <div class="app-modal-card" role="dialog" aria-modal="true" aria-labelledby="newCampaignModalTitle">
      <div class="app-modal-head">
        <div>
          <h3 id="newCampaignModalTitle">Nova campanha</h3>
          <p>Escolha o nome e o sistema de regras da mesa.</p>
        </div>
        <button type="button" class="icon-btn" onclick="closeCreateCampaignModal()" aria-label="Fechar">×</button>
      </div>
      <form class="app-modal-form" onsubmit="submitCreateCampaignModal(event)">
        <label for="newCampaignNameInput">Nome da campanha</label>
        <input id="newCampaignNameInput" type="text" maxlength="120" placeholder="Ex: A Casa da Colina ou A Tumba dos Reis" required />

        <div class="system-picker-label">Sistema de regras</div>
        <div class="system-picker-grid" role="radiogroup" aria-label="Sistema de regras">
          <label class="system-option-card is-selected">
            <input type="radio" name="newCampaignSystem" value="ordem_v2" checked onchange="syncCampaignSystemCards()" />
            <strong>Ordem Paranormal II</strong>
            <span>Físico, Mente e Emoção · PV e PD · 20 perícias em dados · Sobrevivendo ao Horror</span>
          </label>
          <label class="system-option-card">
            <input type="radio" name="newCampaignSystem" value="dnd_2024" onchange="syncCampaignSystemCards()" />
            <strong>D&amp;D 2024</strong>
            <span>12 classes · Espécies e Antecedentes com Talento de Origem · Magias e Maestrias</span>
          </label>
        </div>

        <div id="newCampaignModalError" class="app-modal-error hidden" role="alert"></div>
        <div class="app-modal-actions">
          <button type="button" class="icon-btn" onclick="closeCreateCampaignModal()">Cancelar</button>
          <button type="submit" class="primary">Criar campanha</button>
        </div>
      </form>
    </div>
  `;
  overlay.addEventListener("click", (ev) => {
    if (ev.target === overlay) closeCreateCampaignModal();
  });
  document.body.appendChild(overlay);
  setTimeout(() => document.getElementById("newCampaignNameInput")?.focus(), 20);
}

function syncCampaignSystemCards() {
  document.querySelectorAll("#createCampaignModalOverlay .system-option-card").forEach((card) => {
    const radio = card.querySelector("input[type='radio']");
    card.classList.toggle("is-selected", Boolean(radio && radio.checked));
  });
}

function closeCreateCampaignModal() {
  document.getElementById("createCampaignModalOverlay")?.remove();
}

async function submitCreateCampaignModal(event) {
  event.preventDefault();
  const nameEl = document.getElementById("newCampaignNameInput");
  const errEl = document.getElementById("newCampaignModalError");
  const sysEl = document.querySelector("input[name='newCampaignSystem']:checked");
  const name = (nameEl?.value || "").trim();
  const system = sysEl?.value === "dnd_2024" ? "dnd_2024" : "ordem_v2";
  if (!name) {
    if (errEl) {
      errEl.textContent = "Informe o nome da campanha.";
      errEl.classList.remove("hidden");
    }
    return;
  }
  try {
    const res = await api("/api/campaigns", "POST", { name, system });
    state.activeCampaignId = res.id;
    state.rulesSystemOverride = null;
    closeCreateCampaignModal();
    await loadAllData();
  } catch (error) {
    if (errEl) {
      errEl.textContent = error.message || "Não foi possível criar a campanha.";
      errEl.classList.remove("hidden");
    }
  }
}

async function renameCampaign() {
  const camp = state.campaigns.find((c) => c.id === state.activeCampaignId);
  if (!camp) return;
  const name = await askText("Novo nome da campanha:", camp.name);
  if (!name || !name.trim()) return;
  await api(`/api/campaigns/${camp.id}`, "PUT", { name: name.trim() });
  await loadAllData();
}

async function deleteCampaign() {
  const camp = state.campaigns.find((c) => c.id === state.activeCampaignId);
  if (!camp || !(await confirmAction(`Excluir a campanha "${camp.name}" e todas as suas cenas?`))) return;
  await api(`/api/campaigns/${camp.id}`, "DELETE");
  await loadAllData();
}

async function createScene() {
  if (!state.activeCampaignId) return;
  const count = state.scenes.filter((s) => s.campaign_id === state.activeCampaignId).length;
  const title = await askText("Título da nova cena:", `Cena ${count + 1}`);
  if (!title || !title.trim()) return;
  const res = await api("/api/scenes", "POST", {
    campaign_id: state.activeCampaignId,
    title: title.trim()
  });
  state.activeSceneId = res.id;
  state.activeStepId = null;
  await loadAllData();
}

async function updateSceneTitle(val) {
  const scene = getActiveScene();
  if (!scene || !val.trim()) return;
  await api(`/api/scenes/${scene.id}`, "PUT", { title: val.trim() });
  await loadAllData();
}

async function moveScene(sceneId, dir) {
  const list = getFilteredCampaignScenes();
  const idx = list.findIndex((s) => s.id === sceneId);
  const target = idx + dir;
  if (target < 0 || target >= list.length) return;
  [list[idx], list[target]] = [list[target], list[idx]];
  await api("/api/scenes/reorder", "POST", { scene_ids: list.map((s) => s.id) });
  await loadAllData();
}

async function deleteScene(sceneId) {
  if (!(await confirmAction("Excluir esta cena e todo o seu conteúdo?"))) return;
  await api(`/api/scenes/${sceneId}`, "DELETE");
  await loadAllData();
}

async function addSceneStep() {
  const scene = getActiveScene();
  const title = $("newStepTitle").value.trim();
  if (!scene || !title) return;
  const res = await api("/api/scene_steps", "POST", {
    scene_id: scene.id,
    title,
    narration: $("newStepNarration").value.trim()
  });
  state.showNewStepForm = false;
  if (res && res.id) state.activeStepId = res.id;
  await loadAllData();
}

function toggleEditStep(stepId) {
  state.editingStepId = state.editingStepId === stepId ? null : stepId;
  renderWorkspace();
}

async function saveSceneStep(stepId) {
  const title = $(`editStepTitle_${stepId}`).value.trim();
  if (!title) return;
  await api(`/api/scene_steps/${stepId}`, "PUT", {
    title,
    narration: $(`editStepNarr_${stepId}`).value
  });
  state.editingStepId = null;
  await loadAllData();
}

async function toggleStepCompleted(stepId, completed) {
  await api(`/api/scene_steps/${stepId}`, "PUT", { completed });
  await loadAllData();
}

async function moveSceneStep(stepId, dir) {
  const scene = getActiveScene();
  if (!scene) return;
  const list = getSceneSteps(scene.id);
  const idx = list.findIndex((s) => s.id === stepId);
  const target = idx + dir;
  if (target < 0 || target >= list.length) return;
  [list[idx], list[target]] = [list[target], list[idx]];
  await api("/api/scene_steps/reorder", "POST", { step_ids: list.map((s) => s.id) });
  await loadAllData();
}

async function addPoi(stepId) {
  const scene = getActiveScene();
  const formKey = `new_${stepId}`;
  const title = $(`poiTitle_${formKey}`).value.trim();
  if (!scene || !title) return;

  const result = await api("/api/pois", "POST", {
    scene_id: scene.id,
    step_id: stepId,
    poi_type: $(`poiType_${formKey}`).value,
    title,
    info: $(`poiInfo_${formKey}`).value.trim()
  });
  if (result && result.id) state.activePoiByStep[stepId] = result.id;
  state.openAddPoiStepId = null;
  await loadAllData();
}

async function savePoi(poiId) {
  const formKey = `edit_${poiId}`;
  const title = $(`poiTitle_${formKey}`).value.trim();
  if (!title) return;

  await api(`/api/pois/${poiId}`, "PUT", {
    poi_type: $(`poiType_${formKey}`).value,
    title,
    info: $(`poiInfo_${formKey}`).value.trim()
  });
  state.editingPoiId = null;
  await loadAllData();
}

async function togglePoi(id, discovered) {
  await api(`/api/pois/${id}`, "PUT", { discovered });
  await loadAllData();
}

async function addTestToPoi(poiId, stepId) {
  const scene = getActiveScene();
  const formKey = `new_${poiId}`;
  const situation = $(`testSit_${formKey}`).value.trim();
  if (!scene || !situation) return;

  const mechKey = $(`testMechKey_${formKey}`).value;
  const mechName = $(`testMechName_${formKey}`).value.trim() || "Teste Padrão";
  const mechRules = $(`testMechRules_${formKey}`).value.trim();

  await api("/api/tests", "POST", {
    scene_id: scene.id,
    step_id: stepId,
    poi_id: poiId,
    situation,
    action_description: $(`testActionDesc_${formKey}`).value.trim(),
    mechanic_key: mechKey,
    mechanic_name: mechName,
    attribute: $(`testAttr_${formKey}`).value,
    skill: $(`testSkill_${formKey}`).value,
    dt: Number($(`testDt_${formKey}`).value),
    mechanic_rules: mechRules,
    success_outcome: $(`testSucc_${formKey}`).value.trim(),
    failure_outcome: $(`testFail_${formKey}`).value.trim()
  });
  state.openAddTestPoiId = null;
  await loadAllData();
}

async function saveTest(testId) {
  const formKey = `edit_${testId}`;
  const situation = $(`testSit_${formKey}`).value.trim();
  if (!situation) return;

  await api(`/api/tests/${testId}`, "PUT", {
    situation,
    action_description: $(`testActionDesc_${formKey}`).value.trim(),
    mechanic_key: $(`testMechKey_${formKey}`).value,
    mechanic_name: $(`testMechName_${formKey}`).value.trim() || "Teste Padrão",
    mechanic_rules: $(`testMechRules_${formKey}`).value.trim(),
    attribute: $(`testAttr_${formKey}`).value,
    skill: $(`testSkill_${formKey}`).value,
    dt: Number($(`testDt_${formKey}`).value),
    success_outcome: $(`testSucc_${formKey}`).value.trim(),
    failure_outcome: $(`testFail_${formKey}`).value.trim()
  });
  state.editingTestId = null;
  await loadAllData();
}

async function addItemToPoi(poiId, testId = null) {
  const scene = getActiveScene();
  const formKey = testId
    ? `new_${poiId}_test_${testId}`
    : `new_${poiId}_direct`;
  const name = $(`poiItemName_${formKey}`).value.trim();
  if (!scene || !name) return;

  await api("/api/items", "POST", {
    scene_id: scene.id,
    poi_id: poiId,
    name,
    category: $(`poiItemCat_${formKey}`).value,
    description: $(`poiItemDesc_${formKey}`).value.trim(),
    test_ids: testId ? [testId] : [],
    collected: 0
  });
  state.openAddItemPoiId = null;
  state.openAddItemTestId = null;
  await loadAllData();
}

async function linkItemToTestFromForm(testId) {
  const itemId = Number($(`itemTestLink_${testId}`).value);
  if (!itemId) {
    throw new Error("Selecione um item ou uma pista para associar.");
  }
  await linkItemToTest(itemId, testId);
}

async function linkItemToTest(itemId, testId) {
  const item = state.items.find((candidate) => candidate.id === itemId);
  const test = state.tests.find((candidate) => candidate.id === testId);
  if (
    !item ||
    !test ||
    item.scene_id !== test.scene_id ||
    item.poi_id !== test.poi_id
  ) {
    throw new Error("O item e o teste precisam pertencer ao mesmo ponto de interesse.");
  }

  const testIds = getItemTestIds(itemId);
  if (!testIds.includes(testId)) testIds.push(testId);
  await api(`/api/items/${itemId}`, "PUT", { test_ids: testIds });
  state.openLinkItemTestId = null;
  await loadAllData();
}

async function saveItem(itemId) {
  const formKey = `edit_${itemId}`;
  const name = $(`poiItemName_${formKey}`).value.trim();
  if (!name) return;

  await api(`/api/items/${itemId}`, "PUT", {
    name,
    category: $(`poiItemCat_${formKey}`).value,
    description: $(`poiItemDesc_${formKey}`).value.trim()
  });
  state.editingItemId = null;
  await loadAllData();
}

async function toggleItem(id, collected) {
  await api(`/api/items/${id}`, "PUT", { collected });
  await loadAllData();
}

async function assignPoiToStep(poiId, stepId) {
  await api(`/api/pois/${poiId}`, "PUT", {
    step_id: stepId ? Number(stepId) : null
  });
  await loadAllData();
}

async function assignSceneRecordToPoi(table, recordId, poiId) {
  if (table !== "tests" && table !== "items") {
    throw new Error("Tipo de registro inválido.");
  }

  const scene = getActiveScene();
  const poi = poiId
    ? state.pois.find((candidate) =>
        candidate.id === Number(poiId) && candidate.scene_id === scene?.id
      )
    : null;
  if (poiId && !poi) {
    throw new Error("O ponto de interesse selecionado não pertence à cena ativa.");
  }

  const updates = { poi_id: poi ? poi.id : null };
  if (table === "tests" && poi) updates.step_id = poi.step_id;
  await api(`/api/${table}/${recordId}`, "PUT", updates);
  await loadAllData();
}

async function addNpc() {
  const scene = getActiveScene();
  const name = $("npcName").value.trim();
  if (!scene || !name) return;

  const hp = Math.max(1, Number($("npcHp").value) || 10);
  const isDnd = getActiveCampaignSystem() === "dnd_2024";
  if (isDnd) {
    const clampDndScore = (id) => {
      const n = parseInt($(id)?.value, 10);
      return Number.isFinite(n) ? Math.max(1, Math.min(30, n)) : 10;
    };
    const actionsText = ($("npcActions")?.value || "").trim();
    const sheetData = {
      system: "dnd_2024",
      vd: ($("npcCr")?.value || "").trim(),
      defesa: ($("npcAc")?.value || "").trim(),
      deslocamento: ($("npcSpeed")?.value || "").trim(),
      creature_type: ($("npcCreatureType")?.value || "").trim(),
      ataques: actionsText,
      dnd_stats: {
        str: clampDndScore("npcDnd_str"),
        dex: clampDndScore("npcDnd_dex"),
        con: clampDndScore("npcDnd_con"),
        int: clampDndScore("npcDnd_int"),
        wis: clampDndScore("npcDnd_wis"),
        cha: clampDndScore("npcDnd_cha")
      }
    };
    await api("/api/npcs", "POST", {
      campaign_id: state.activeCampaignId,
      scene_id: scene.id,
      name,
      role: $("npcRole").value,
      element: "Nenhum",
      location: $("npcLocation").value.trim(),
      description: $("npcDescription").value.trim(),
      hp_current: hp,
      hp_max: hp,
      pd_current: 0,
      pd_max: 0,
      rd: 0,
      attr_fisico: 4,
      attr_mente: 4,
      attr_emocao: 4,
      skills_json: {},
      actions: actionsText,
      sheet_json: sheetData,
      appearance_mode: $("newNpcStepId_mode").value,
      step_ids: getSelectedNpcStepIds("newNpcStepId")
    });
    state.showNewNpcForm = false;
    await loadAllData();
    return;
  }

  const pd = Number($("npcPd").value) || 10;
  const skillsObj = {};
  ORDEM_SKILLS_META.forEach((s) => {
    skillsObj[s.key] = Number($(`newNpcSkill_${s.key}`).value) || 4;
  });

  await api("/api/npcs", "POST", {
    campaign_id: state.activeCampaignId,
    scene_id: scene.id,
    name,
    role: $("npcRole").value,
    element: $("npcElement").value,
    location: $("npcLocation").value.trim(),
    description: $("npcDescription").value.trim(),
    hp_current: hp,
    hp_max: hp,
    pd_current: pd,
    pd_max: pd,
    rd: Number($("npcRd").value) || 0,
    attr_fisico: Number($("npcAttrFisico").value) || 4,
    attr_mente: Number($("npcAttrMente").value) || 4,
    attr_emocao: Number($("npcAttrEmocao").value) || 4,
    skills_json: skillsObj,
    actions: $("npcActions").value.trim(),
    sheet_json: { system: "ordem_v2" },
    appearance_mode: $("newNpcStepId_mode").value,
    step_ids: getSelectedNpcStepIds("newNpcStepId")
  });
  state.showNewNpcForm = false;
  await loadAllData();
}

async function applyNpcDelta(id, field, sign, maxVal) {
  const npc = state.npcs.find((n) => n.id === id);
  if (!npc) return;
  const inputId = field === "hp_current" ? `hpDelta_${id}` : `pdDelta_${id}`;
  const amount = Math.abs(Number($(inputId).value) || 0);
  if (amount === 0) return;
  const next = Math.max(0, Math.min(maxVal, npc[field] + sign * amount));
  await api(`/api/npcs/${id}`, "PUT", { [field]: next });
  await loadAllData();
}

function toggleEditNpc(id) {
  state.editingNpcId = state.editingNpcId === id ? null : id;
  renderWorkspace();
}

async function saveNpcSkills(id) {
  const npc = state.npcs.find((n) => n.id === id);
  const nextName = $(`editNpcName_${id}`).value.trim();
  const nextHpMax = Math.max(1, parseInt($(`editNpcHpMax_${id}`)?.value, 10) || (npc ? npc.hp_max : 10));
  let nextHpCur = npc ? Number(npc.hp_current ?? nextHpMax) : nextHpMax;
  if (npc) {
    if (nextHpMax > npc.hp_max && npc.hp_current === npc.hp_max) {
      nextHpCur = nextHpMax;
    } else if (nextHpCur > nextHpMax) {
      nextHpCur = nextHpMax;
    }
  }

  const isDnd = typeof isDndNpc === "function" && isDndNpc(npc, getActiveCampaignSystem());
  if (isDnd) {
    const prevSheet = parseNpcSheetData(npc?.sheet_json);
    const clampDndScore = (elId, fallback) => {
      const n = parseInt($(elId)?.value, 10);
      return Number.isFinite(n) ? Math.max(1, Math.min(30, n)) : fallback;
    };
    const nextActions = $(`editNpcActions_${id}`).value;
    const sheetData = {
      ...prevSheet,
      system: "dnd_2024",
      vd: ($(`editNpcCr_${id}`)?.value || "").trim(),
      defesa: ($(`editNpcAc_${id}`)?.value || "").trim(),
      deslocamento: ($(`editNpcSpeed_${id}`)?.value || "").trim(),
      creature_type: ($(`editNpcCreatureType_${id}`)?.value || "").trim(),
      dnd_stats: {
        str: clampDndScore(`editNpcDnd_${id}_str`, prevSheet.dnd_stats.str),
        dex: clampDndScore(`editNpcDnd_${id}_dex`, prevSheet.dnd_stats.dex),
        con: clampDndScore(`editNpcDnd_${id}_con`, prevSheet.dnd_stats.con),
        int: clampDndScore(`editNpcDnd_${id}_int`, prevSheet.dnd_stats.int),
        wis: clampDndScore(`editNpcDnd_${id}_wis`, prevSheet.dnd_stats.wis),
        cha: clampDndScore(`editNpcDnd_${id}_cha`, prevSheet.dnd_stats.cha)
      }
    };
    await api(`/api/npcs/${id}`, "PUT", {
      ...(nextName ? { name: nextName } : {}),
      role: $(`editNpcRole_${id}`).value,
      element: "Nenhum",
      location: $(`editNpcLocation_${id}`).value.trim(),
      description: $(`editNpcDescription_${id}`).value.trim(),
      hp_max: nextHpMax,
      hp_current: nextHpCur,
      pd_max: 0,
      pd_current: 0,
      rd: 0,
      actions: nextActions,
      sheet_json: sheetData,
      appearance_mode: $(`editNpcStepId_${id}_mode`).value,
      step_ids: getSelectedNpcStepIds(`editNpcStepId_${id}`)
    });
    state.editingNpcId = null;
    await loadAllData();
    return;
  }

  const skillsObj = {};
  ORDEM_SKILLS_META.forEach((s) => {
    skillsObj[s.key] = Number($(`editNpcSkill_${id}_${s.key}`).value) || 4;
  });
  const rawPdMax = parseInt($(`editNpcPdMax_${id}`)?.value, 10);
  const nextPdMax = Number.isNaN(rawPdMax) ? (npc ? npc.pd_max : 10) : Math.max(0, rawPdMax);

  let nextPdCur = npc ? Number(npc.pd_current ?? nextPdMax) : nextPdMax;
  if (npc) {
    if (nextPdMax > npc.pd_max && npc.pd_current === npc.pd_max) {
      nextPdCur = nextPdMax;
    } else if (nextPdCur > nextPdMax) {
      nextPdCur = nextPdMax;
    }
  }

  await api(`/api/npcs/${id}`, "PUT", {
    ...(nextName ? { name: nextName } : {}),
    role: $(`editNpcRole_${id}`).value,
    element: $(`editNpcElement_${id}`).value,
    location: $(`editNpcLocation_${id}`).value.trim(),
    description: $(`editNpcDescription_${id}`).value.trim(),
    hp_max: nextHpMax,
    hp_current: nextHpCur,
    pd_max: nextPdMax,
    pd_current: nextPdCur,
    rd: Number($(`editNpcRd_${id}`).value) || 0,
    attr_fisico: Number($(`editAttrFis_${id}`).value) || 4,
    attr_mente: Number($(`editAttrMen_${id}`).value) || 4,
    attr_emocao: Number($(`editAttrEmo_${id}`).value) || 4,
    skills_json: skillsObj,
    actions: $(`editNpcActions_${id}`).value,
    appearance_mode: $(`editNpcStepId_${id}_mode`).value,
    step_ids: getSelectedNpcStepIds(`editNpcStepId_${id}`)
  });
  state.editingNpcId = null;
  await loadAllData();
}

async function deleteEntity(table, id) {
  const labels = {
    steps: "esta etapa",
    pois: "este ponto de interesse",
    tests: "este teste",
    items: "este item ou pista",
    npcs: "este NPC"
  };
  const targetLabel = labels[table] || "este item";
  if (!(await confirmAction({ title: "Confirmar exclusão", message: `Deseja excluir ${targetLabel}?`, confirmLabel: "Excluir", danger: true }))) {
    return;
  }
  await api(`/api/${table}/${id}`, "DELETE");
  await loadAllData();
}


// =========================================================================
// EXPORTAR & IMPORTAR CAMPANHA EM JSON (COMPLETO E SEM BITS DE MÍDIA)
// =========================================================================
function cleanForAiPayload(value) {
  if (typeof stripBinaryMediaFromCampaignJson === "function") {
    return stripBinaryMediaFromCampaignJson(value);
  }
  if (typeof value === "string") {
    if (/^data:(image|video|audio|application)\//i.test(value.trim())) return undefined;
    return value === "" ? undefined : value;
  }
  if (Array.isArray(value)) {
    const arr = value
      .map(cleanForAiPayload)
      .filter((item) => item !== undefined);
    return arr.length ? arr : undefined;
  }
  if (value && typeof value === "object") {
    const obj = {};
    for (const [k, v] of Object.entries(value)) {
      if (
        k === "portrait_data" ||
        k === "portraitImage" ||
        k === "portrait" ||
        k === "avatar" ||
        k === "image_data" ||
        k === "map_image_data" ||
        k === "data_url" ||
        k === "video_data" ||
        k === "audio_data" ||
        k === "image_url" ||
        k === "file_url" ||
        k === "video_url" ||
        k === "has_map" ||
        k === "has_image" ||
        k === "has_custom_image"
      ) {
        continue;
      }
      const cleaned = cleanForAiPayload(v);
      if (cleaned !== undefined) {
        obj[k] = cleaned;
      }
    }
    return Object.keys(obj).length ? obj : undefined;
  }
  return value;
}

function serializeNpcForCampaignJson(n, includeStepIds = true) {
  const {
    image_data,
    image_url,
    has_image,
    ...rest
  } = n;
  return {
    ...rest,
    ...(includeStepIds
      ? {
          step_ids: state.npc_step_appearances
            .filter((appearance) => appearance.npc_id === n.id)
            .map((appearance) => appearance.step_id)
        }
      : {}),
    skills_json: parseSkills(n.skills_json),
    sheet_json: typeof parseNpcSheetData === "function" ? parseNpcSheetData(n.sheet_json) : undefined
  };
}

function buildCampaignJsonObject(campaignId) {
  const camp = state.campaigns.find((c) => c.id === campaignId);
  if (!camp) return null;

  const campScenes = state.scenes
    .filter((s) => s.campaign_id === campaignId)
    .sort((a, b) => (a.position - b.position) || (a.id - b.id));

  const scenesPayload = campScenes.map((sc) => {
    const scSteps = state.scene_steps
      .filter((st) => st.scene_id === sc.id)
      .sort((a, b) => (a.position - b.position) || (a.id - b.id));

    const scPois = state.pois.filter((p) => p.scene_id === sc.id);
    const scTests = state.tests.filter((t) => t.scene_id === sc.id);
    const scItems = state.items
      .filter((i) => i.scene_id === sc.id)
      .map((item) => ({
        ...item,
        test_ids: state.item_tests
          .filter((link) => link.item_id === item.id)
          .map((link) => link.test_id)
      }));
    const scNpcs = state.npcs
      .filter((n) => n.scene_id === sc.id)
      .map((n) => serializeNpcForCampaignJson(n, true));
    const { has_map, map_image_data, map_url, ...sceneData } = sc;
    const scBoardTokens = state.board_tokens
      .filter((token) => token.scene_id === sc.id)
      .map(({ image_data, image_url, has_custom_image, ...token }) => token);
    const scBoardMarkers = state.board_markers.filter(
      (marker) => marker.scene_id === sc.id
    );
    const scMediaFolders = (state.media_folders || [])
      .filter((folder) => folder.scene_id === sc.id)
      .map(({ id, name, layer }) => ({ id, name, layer: layer || "prop" }));
    const scMediaMeta = (state.scene_media || [])
      .filter((media) => media.scene_id === sc.id)
      .map(({ id, title, kind, folder, layer }) => ({ id, title, kind, folder, layer: layer || "prop" }));
    const scBoardPropsMeta = (state.board_props || [])
      .filter((prop) => prop.scene_id === sc.id)
      .map(({ id, label, x, y, scale, facing_mode, layer, locked, is_hidden }) => ({
        id,
        label,
        x,
        y,
        scale,
        facing_mode,
        layer: layer || "prop",
        locked,
        is_hidden
      }));

    return {
      ...sceneData,
      steps: scSteps,
      pois: scPois,
      tests: scTests,
      items: scItems,
      npcs: scNpcs,
      media_folders: scMediaFolders,
      scene_media: scMediaMeta,
      board_tokens: scBoardTokens,
      board_markers: scBoardMarkers,
      board_props: scBoardPropsMeta
    };
  });

  const campaignWideNpcs = state.npcs
    .filter((n) => n.campaign_id === campaignId && (n.scene_id === null || n.scene_id === undefined))
    .map((n) => serializeNpcForCampaignJson(n, false));

  const campCombats = getCampaignCombats(campaignId).map((c) => ({
    id: c.id,
    name: c.name,
    status: c.status || "prep",
    round: Math.max(1, Number(c.round) || 1),
    active_uid: c.active_uid || "",
    started: Boolean(c.started),
    notes: c.notes || "",
    participants: typeof parseCombatParticipants === "function"
      ? parseCombatParticipants(c._participants || c.participants_json)
      : []
  }));

  const campLinks = state.scene_links.filter((l) => l.campaign_id === campaignId);
  const campBranches = (state.scene_branches || [])
    .filter((b) => b.campaign_id === campaignId)
    .map((b) => ({
      id: b.id,
      from_scene_id: b.from_scene_id,
      title: b.title || "Bifurcação",
      flow_x: Number(b.flow_x) || 0,
      flow_y: Number(b.flow_y) || 0,
      targets: typeof parseSceneBranchTargets === "function"
        ? parseSceneBranchTargets(b.targets_json)
        : []
    }));
  const campAgents = state.agents
    .filter((a) => a.campaign_id === campaignId)
    .map((a) => {
      const { portrait_data, ...agentWithoutPortrait } = a;
      return {
        ...agentWithoutPortrait,
        data_json: parseAgentData(a.data_json)
      };
    });

  const campSoundsMeta = (state.campaign_sounds || [])
    .filter((s) => s.campaign_id === campaignId)
    .map(({ id, title }) => ({ id, title }));

  const payload = {
    schema_version: "ordem_paranormal_2_escudo_v4",
    exported_at: new Date().toISOString(),
    campaign: {
      name: camp.name,
      system: camp.system || "ordem_v2",
      season_mechanics: camp.season_mechanics || "",
      general_notes: camp.general_notes || "",
      scenes: scenesPayload,
      npcs: campaignWideNpcs,
      campaign_combats: campCombats,
      scene_links: campLinks,
      scene_branches: campBranches,
      agents: campAgents,
      campaign_note_items: (state.campaign_note_items || []).filter((n) => n.campaign_id === campaignId),
      campaign_sounds: campSoundsMeta,
      termo_games: getTermoGamesForCampaign(campaignId)
    }
  };

  return cleanForAiPayload(payload);
}

async function downloadCampaignJsonFile() {
  if (!state.activeCampaignId) {
    notifyUser("Selecione uma campanha ativa para exportar.");
    return null;
  }
  const exportObj = buildCampaignJsonObject(state.activeCampaignId);
  if (!exportObj) return null;

  const jsonText = JSON.stringify(exportObj, null, 2);

  const slug = exportObj.campaign.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "") || "campanha";

  const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return jsonText;
}

async function exportCampaignJson() {
  const jsonText = await downloadCampaignJsonFile();
  if (!jsonText) return;
  showCampaignJsonModal("export", jsonText);
}

function openImportCampaignModal() {
  showCampaignJsonModal("import", "");
}

function showCampaignJsonModal(mode, initialText) {
  const existing = $("campaignJsonModal");
  if (existing) existing.remove();

  const isExport = mode === "export";
  const byteSize = initialText ? new Blob([initialText]).size : 0;
  const kbLabel = (byteSize / 1024).toFixed(1);

  const modal = document.createElement("div");
  modal.id = "campaignJsonModal";
  modal.style.cssText = `
    position: fixed; inset: 0; z-index: 9999;
    background: rgba(0, 0, 0, 0.72);
    display: flex; align-items: center; justify-content: center;
    padding: 12px;
  `;

  modal.innerHTML = `
    <div style="
      background: var(--surface); border: 1.5px solid var(--border-accent);
      border-radius: 12px; width: 100%; max-width: 780px; max-height: 92dvh;
      display: flex; flex-direction: column; overflow: hidden;
      box-shadow: 0 20px 50px rgba(0,0,0,0.5);
    ">
      <div style="
        padding: 12px 14px; background: var(--surface-elevated);
        border-bottom: 1px solid var(--border);
        display: flex; justify-content: space-between; align-items: center; gap: 10px;
      ">
        <strong style="font-size: 15.5px;">
          ${isExport ? `Exportar Campanha (${kbLabel} KB)` : "Importar Campanha"}
        </strong>
        <button class="icon-btn" onclick="$('campaignJsonModal').remove()" aria-label="Fechar janela">✕</button>
      </div>

      <div style="padding: 12px 14px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px;">
        <p style="font-size: 13px; color: var(--text-muted); line-height: 1.45;">
          ${isExport
            ? "A cópia completa da campanha (cenas, etapas, pontos, testes, pistas, personagens, NPCs, combates, notas e tabuleiro) já foi baixada."
            : "Selecione um arquivo JSON de campanha salvo no seu computador ou cole o conteúdo abaixo para importar tudo na sua mesa."}
        </p>

        ${!isExport ? `
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <input type="file" id="campaignJsonFileInput" accept=".json,application/json" style="width:100%; flex:1; min-width:0;" onchange="handleCampaignJsonFileSelect(event)" />
          </div>
        ` : ""}

        <textarea
          id="campaignJsonTextarea"
          rows="12"
          class="mono"
          style="font-size: 12px; line-height: 1.45; resize: vertical;"
          placeholder="Cole aqui o conteúdo JSON da campanha para importar..."
        >${esc(initialText)}</textarea>
      </div>

      <div style="
        padding: 12px 18px; background: var(--surface-elevated);
        border-top: 1px solid var(--border);
        display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap;
      ">
        ${isExport ? `
          <button onclick="downloadCampaignJsonFile()">↓ Baixar novamente</button>
          <button class="primary" onclick="copyExportedCampaignJson()">Copiar conteúdo</button>
          <button onclick="$('campaignJsonModal').remove()">Fechar</button>
        ` : `
          <button onclick="$('campaignJsonModal').remove()">Cancelar</button>
          <button class="primary" onclick="submitImportCampaignJson()">Importar Campanha</button>
        `}
      </div>
    </div>
  `;

  document.body.appendChild(modal);
}

function copyExportedCampaignJson() {
  const ta = $("campaignJsonTextarea");
  if (!ta) return;
  ta.select();
  navigator.clipboard.writeText(ta.value).then(() => {
    notifyUser?.("Arquivo da campanha copiado.", "success");
  }).catch(() => {
    notifyUser?.("Não foi possível copiar automaticamente.", "warning");
  });
}

function handleCampaignJsonFileSelect(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    const ta = $("campaignJsonTextarea");
    if (ta) ta.value = e.target.result || "";
  };
  reader.readAsText(file, "utf-8");
}

function validateImportedRuntimeState(campaign) {
  const combatState = campaign.combat_state;
  if (
    combatState !== undefined &&
    combatState !== null &&
    (
      typeof combatState !== "object" ||
      Array.isArray(combatState) ||
      (
        combatState.participants !== undefined &&
        (
          !Array.isArray(combatState.participants) ||
          combatState.participants.some((participant) =>
            !participant ||
            typeof participant !== "object" ||
            Array.isArray(participant) ||
            (
              participant.conditions !== undefined &&
              (
                !Array.isArray(participant.conditions) ||
                participant.conditions.some((condition) => typeof condition !== "string")
              )
            )
          )
        )
      )
    )
  ) {
    throw new Error("O estado importado do combate é inválido.");
  }

  const termoGames = campaign.termo_games;
  if (termoGames === undefined || termoGames === null) return;
  if (typeof termoGames !== "object" || Array.isArray(termoGames)) {
    throw new Error("Os estados importados do Termo são inválidos.");
  }

  const testIds = new Set();
  (campaign.scenes || []).forEach((scene) => {
    (scene.tests || []).forEach((test) => {
      if (test && test.id !== undefined) testIds.add(String(test.id));
    });
    (scene.pois || []).forEach((poi) => {
      (poi.tests || []).forEach((test) => {
        if (test && test.id !== undefined) testIds.add(String(test.id));
      });
    });
  });
  Object.entries(termoGames).forEach(([testId, game]) => {
    if (!testIds.has(testId)) {
      throw new Error(`O progresso do Termo referencia o teste inexistente ${testId}.`);
    }
    normalizeTermoGame(game);
  });
}

function remapImportedCombatState(combatState, idMaps) {
  if (!combatState) return null;
  const stateCopy = JSON.parse(JSON.stringify(combatState));
  if (!Array.isArray(stateCopy.participants)) stateCopy.participants = [];
  const uidMap = new Map();
  const usedUids = new Set();

  stateCopy.participants = stateCopy.participants.map((participant, index) => {
    const oldUid = participant.uid;
    const sourceType = participant.sourceType;
    if (sourceType === "agent" || sourceType === "npc") {
      const sourceMap = idMaps[sourceType === "agent" ? "agents" : "npcs"] || {};
      const mappedId = sourceMap[String(participant.sourceId)];
      if (mappedId === undefined || mappedId === null) {
        participant.sourceType = "custom";
        participant.sourceId = null;
        participant.uid = `custom_import_${index}`;
      } else {
        participant.sourceId = mappedId;
        participant.uid = `${sourceType}_${mappedId}`;
      }
    }
    if (typeof participant.uid !== "string" || !participant.uid) {
      participant.uid = `custom_import_${index}`;
    }
    if (!Array.isArray(participant.conditions)) participant.conditions = [];
    if (usedUids.has(participant.uid)) {
      throw new Error("O combate importado contém participantes com identificadores repetidos.");
    }
    usedUids.add(participant.uid);
    if (typeof oldUid === "string") uidMap.set(oldUid, participant.uid);
    return participant;
  });
  stateCopy.activeUid =
    typeof stateCopy.activeUid === "string"
      ? uidMap.get(stateCopy.activeUid) || null
      : null;
  return stateCopy;
}

function remapImportedTermoGames(termoGames, testIdMap) {
  if (!termoGames) return {};
  const remapped = {};
  Object.entries(termoGames).forEach(([oldTestId, game]) => {
    const newTestId = testIdMap[String(oldTestId)];
    if (newTestId === undefined || newTestId === null) {
      throw new Error(`Não foi possível remapear o progresso do teste ${oldTestId}.`);
    }
    remapped[newTestId] = normalizeTermoGame(game);
  });
  return remapped;
}

async function submitImportCampaignJson() {
  const ta = $("campaignJsonTextarea");
  if (!ta || !ta.value.trim()) {
    notifyUser("Selecione um arquivo ou cole o conteúdo da campanha antes de importar.");
    return;
  }

  let parsed;
  try {
    parsed = JSON.parse(ta.value.trim());
  } catch {
    notifyUser("Não foi possível ler este arquivo. Verifique se o conteúdo está completo e no formato correto.");
    return;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    notifyUser("O arquivo da campanha parece incompleto ou em formato inválido.");
    return;
  }
  const importCampaign =
    parsed.campaign && typeof parsed.campaign === "object"
      ? parsed.campaign
      : parsed;
  if (Array.isArray(importCampaign)) {
    notifyUser("Os dados da campanha precisam estar em um formato válido.");
    return;
  }
  try {
    validateImportedRuntimeState(importCampaign);
  } catch (error) {
    notifyUser("Não foi possível restaurar o andamento da campanha: " + error.message);
    return;
  }

  const res = await api("/api/campaigns/import", "POST", parsed);
  if (res && res.error) {
    notifyUser("Erro ao importar: " + res.error);
    return;
  }

  const modal = $("campaignJsonModal");
  if (modal) modal.remove();

  let runtimeRestoreError = null;
  if (res && res.id) {
    state.activeCampaignId = res.id;
    state.activeSceneId = null;
    state.activeStepId = null;
    try {
      const idMaps = res.id_maps || {};
      if (!Array.isArray(importCampaign.campaign_combats) && importCampaign.combat_state) {
        const combatState = remapImportedCombatState(
          importCampaign.combat_state,
          idMaps
        );
        if (combatState) {
          state.combatByCampaign[res.id] = combatState;
        }
      }

      const termoGames = remapImportedTermoGames(
        importCampaign.termo_games,
        idMaps.tests || {}
      );
      if (Object.keys(termoGames).length) {
        Object.assign(state.termoGames, termoGames);
        localStorage.setItem(`em_termo_${res.id}`, JSON.stringify(termoGames));
      }
    } catch (error) {
      console.error("Falha ao restaurar o estado de sessão importado:", error);
      runtimeRestoreError = error;
    }
  }
  await loadAllData();
  notifyUser(
    runtimeRestoreError
      ? `Campanha importada, mas parte do andamento não pôde ser restaurada: ${runtimeRestoreError.message}`
      : "Campanha importada com sucesso!"
  );
}

// =========================================================================
// AUTENTICAÇÃO MESTRE / JOGADOR & CONVITES
// =========================================================================
function setAuthChecking(checking) {
  const checkingBox = $("authSessionChecking");
  const tabs = document.querySelector(".auth-mode-tabs");
  const form = $("authPortalForm");
  const lead = document.querySelector(".auth-gate-lead");
  if (checkingBox) checkingBox.classList.toggle("hidden", !checking);
  if (tabs) tabs.classList.toggle("hidden", checking);
  if (form) form.classList.toggle("hidden", checking);
  if (lead) lead.classList.toggle("hidden", checking);
}

function finishAuthBoot() {
  if (typeof document !== "undefined" && document.body) {
    document.body.removeAttribute("data-auth-checking");
  }
}

function showAuthGate(visible, errorMessage = "") {
  const overlay = $("authGateOverlay");
  if (overlay) {
    overlay.classList.toggle("hidden", !visible);
    overlay.setAttribute("aria-hidden", String(!visible));
  }
  if (visible) {
    setAuthChecking(false);
    finishAuthBoot();
  }
  const errBox = $("authGateError");
  if (errBox) {
    if (errorMessage) {
      errBox.textContent = errorMessage;
      errBox.classList.remove("hidden");
    } else {
      errBox.textContent = "";
      errBox.classList.add("hidden");
    }
  }
}

function updateAuthSubmitLabel() {
  const submitBtn = $("authSubmitBtn");
  if (!submitBtn || submitBtn.disabled) return;
  submitBtn.textContent = state.authMode === "register" ? "Criar conta" : "Entrar";
}

function setAuthMode(mode, options = {}) {
  const normalized = mode === "register" ? "register" : "login";
  state.authMode = normalized;
  const loginBtn = $("authModeLoginBtn");
  const registerBtn = $("authModeRegisterBtn");
  if (loginBtn) {
    loginBtn.classList.toggle("active", normalized === "login");
    loginBtn.setAttribute("aria-selected", String(normalized === "login"));
  }
  if (registerBtn) {
    registerBtn.classList.toggle("active", normalized === "register");
    registerBtn.setAttribute("aria-selected", String(normalized === "register"));
  }
  const displayField = $("authDisplayNameField");
  if (displayField) {
    displayField.classList.toggle("hidden", normalized !== "register");
  }
  const passwordInput = $("authPasswordInput");
  if (passwordInput) {
    passwordInput.setAttribute(
      "autocomplete",
      normalized === "register" ? "new-password" : "current-password"
    );
  }
  if (options.showGate !== false) {
    showAuthGate(true, "");
  }
  updateAuthSubmitLabel();
}

async function submitAuthForm(event) {
  if (event) event.preventDefault();
  const submitBtn = $("authSubmitBtn");
  const usernameInput = $("authUsernameInput");
  const displayNameInput = $("authDisplayNameInput");
  const passwordInput = $("authPasswordInput");
  const username = String(usernameInput ? usernameInput.value : "").trim();
  const displayName = String(displayNameInput ? displayNameInput.value : "").trim();
  const password = String(passwordInput ? passwordInput.value : "");
  const rememberInput = $("authRememberInput");
  const remember = rememberInput ? Boolean(rememberInput.checked) : true;
  const isRegister = state.authMode === "register";

  if (!username) {
    showAuthGate(true, "Informe seu nome de usuário.");
    if (usernameInput) usernameInput.focus();
    return;
  }
  if (!password) {
    showAuthGate(true, "Informe sua senha.");
    if (passwordInput) passwordInput.focus();
    return;
  }
  if (isRegister && password.length < 6) {
    showAuthGate(true, "A senha deve ter pelo menos 6 caracteres.");
    if (passwordInput) passwordInput.focus();
    return;
  }

  showAuthGate(true, "");
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = isRegister ? "Criando conta..." : "Entrando...";
  }
  try {
    if (isRegister) {
      await EscudoAuth.registerWithPassword({
        username,
        password,
        displayName,
        remember
      });
    } else {
      await EscudoAuth.loginWithPassword({
        username,
        password,
        remember
      });
    }
    if (passwordInput) passwordInput.value = "";
  } catch (error) {
    showAuthGate(true, error?.message || "Não foi possível autenticar. Tente novamente.");
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      updateAuthSubmitLabel();
    }
  }
}

function resetClientDataOnSignOut() {
  state.authUser = null;
  state.viewAsPlayer = false;
  state.campaigns = [];
  state.scenes = [];
  state.scene_links = [];
  state.scene_branches = [];
  state.scene_media = [];
  state.media_folders = [];
  state.campaign_sounds = [];
  state.scene_steps = [];
  state.pois = [];
  state.tests = [];
  state.npcs = [];
  state.npc_step_appearances = [];
  state.items = [];
  state.item_tests = [];
  state.agents = [];
  state.board_tokens = [];
  state.board_markers = [];
  state.board_props = [];
  state.campaign_note_items = [];
  state.campaign_combats = [];
  state.library_entries = [];
  state.libraryPickerModal = null;
  state.libraryAssignModal = null;
  state.libraryCreateModal = null;
  state.activeCombatIdByCampaign = {};
  state.npcCatalogEditorMode = null;
  state.npcCatalogSelectedId = null;
  state.npcFormImageDraft = { dataUrl: null, removed: false, position: "center" };
  state.rulesSystemOverride = null;
  state.rulesCategoryFilter = "Todas";
  state.sheetWizardDraft = null;
  state.sheetRoute = { mode: "list", agentId: null, step: null };
  state.boardSceneAssets = {};
  state.activeCampaignId = null;
  state.activeSceneId = null;
  state.activeStepId = null;
  cancelAllInlineForms(true);
}

function handleUnauthorizedSession(message = "") {
  resetClientDataOnSignOut();
  renderAll();
  showAuthGate(true, message || "Sessão expirada. Entre novamente para continuar.");
}

async function logoutPortal() {
  await EscudoAuth.signOutUser();
  if ($("authPasswordInput")) $("authPasswordInput").value = "";
  if ($("authDisplayNameInput")) $("authDisplayNameInput").value = "";
  resetClientDataOnSignOut();
  renderAll();
  showAuthGate(true, "");
}

async function joinCampaignByCode(inputId = "joinCampaignCodeInput") {
  const input = $(inputId);
  const raw = input ? input.value : "";
  const drawer = $("playerJoinDrawer");
  if (drawer) drawer.classList.add("hidden");
  const joinBtn = $("toggleJoinCampaignBtn");
  if (joinBtn) joinBtn.classList.remove("active");
  if (typeof openInvitePreviewModal === "function") {
    await openInvitePreviewModal(raw, "");
    return;
  }
  const code = String(raw || "").trim().toUpperCase();
  if (!code) {
    notifyUser("Informe o código de convite da campanha.");
    return;
  }
  try {
    const res = await api("/api/campaigns/join", "POST", { invite_code: code });
    if (input) input.value = "";
    if (res && res.campaign_id) {
      state.activeCampaignId = res.campaign_id;
    }
    await loadAllData();
  } catch (error) {
    notifyUser(error.message || "Não foi possível entrar na campanha.");
  }
}

async function copyCampaignInviteCode() {
  const camp = getActiveCampaign();
  if (!camp || !camp.invite_code) return;
  try {
    await navigator.clipboard.writeText(camp.invite_code);
    const btn = $("copyInviteCodeBtn");
    if (btn) {
      btn.textContent = "Copiado!";
      window.setTimeout(() => {
        if ($("copyInviteCodeBtn")) $("copyInviteCodeBtn").textContent = "Copiar";
      }, 1500);
    }
  } catch {
    notifyUser(`Código de convite: ${camp.invite_code}`);
  }
}

async function rotateCampaignInviteCode() {
  const camp = getActiveCampaign();
  if (!camp) return;
  if (!(await confirmAction("Gerar um novo código de convite invalidará o código anterior para novos acessos. Continuar?"))) {
    return;
  }
  const res = await api(`/api/campaigns/${camp.id}/rotate_invite`, "POST", {});
  if (res && res.invite_code) {
    camp.invite_code = res.invite_code;
    renderSidebar();
  }
}

async function saveAgentPlayerEmail(agentId, rawEmail) {
  const cleanEmail = String(rawEmail || "").trim().toLowerCase();
  await api(`/api/agents/${agentId}`, "PUT", { player_email: cleanEmail });
  await loadAllData();
}

// =========================================================================
// LISTENERS INICIAIS
// =========================================================================
function normalizeSiteTheme(rawTheme) {
  return String(rawTheme || "").trim() === "theme-medo" ? "theme-medo" : "theme-morte";
}

function applySiteTheme(rawTheme, persist = true) {
  const next = normalizeSiteTheme(rawTheme);
  if (typeof document !== "undefined" && document.body) {
    document.body.classList.remove("theme-morte", "theme-medo", "theme-sangue", "theme-conhecimento", "theme-energia");
    document.body.classList.add(next);
  }
  const select = $("themeSelect");
  if (select && select.value !== next) {
    select.value = next;
  }
  if (persist) {
    try {
      localStorage.setItem("escudo_theme", next);
    } catch {
      // Ignora bloqueio de armazenamento local
    }
  }
  return next;
}

try {
  applySiteTheme(localStorage.getItem("escudo_theme"), false);
} catch {
  applySiteTheme("theme-morte", false);
}

$("themeSelect").onchange = (e) => {
  applySiteTheme(e.target.value, true);
};

$("campaignFilterInput").oninput = (e) => {
  state.campaignFilter = e.target.value;
  renderAll();
};
$("campaignSortSelect").onchange = (e) => {
  state.campaignSort = e.target.value;
  renderAll();
};
$("campaignSelect").onchange = (e) => {
  state.activeCampaignId = Number(e.target.value) || null;
  const scenes = getFilteredCampaignScenes();
  state.activeSceneId = scenes.length ? scenes[0].id : null;
  state.activeStepId = null;
  state.selectedSheetFilter = "all";
  state.rulesSystemOverride = null;
  state.rulesCategoryFilter = "Todas";
  state.sheetWizardDraft = null;
  state.notesAddingCategory = null;
  state.notesEditingItemId = null;
  if (state.viewMode === "sheets" && state.sheetRoute?.mode !== "list") {
    state.sheetRoute = { mode: "list", agentId: null, step: null };
    try { window.history.replaceState(null, "", "#fichas"); } catch {}
  }
  renderAll();
};

$("sceneFilterInput").oninput = (e) => {
  state.sceneFilter = e.target.value;
  renderSidebar();
};
$("sceneSortSelect").onchange = (e) => {
  state.sceneSort = e.target.value;
  renderSidebar();
};

$("newCampaignBtn").onclick = createCampaign;
$("renameCampaignBtn").onclick = renameCampaign;
$("deleteCampaignBtn").onclick = deleteCampaign;
$("newSceneBtn").onclick = createScene;
$("toggleDiceBtn").onclick = toggleDiceSidebar;

function initAuthPortal() {
  if (typeof capturePendingInviteFromUrl === "function") {
    capturePendingInviteFromUrl();
  }
  setAuthMode(state.authMode || "login", { showGate: false });
  if (typeof syncAuthInviteBanner === "function") {
    syncAuthInviteBanner();
  }
  if (typeof EscudoAuth === "undefined") {
    showAuthGate(true, "Serviço de autenticação não carregado.");
    return;
  }

  let syncGeneration = 0;
  let handledSessionCheck = false;
  const syncAuthenticatedUser = async (authUser, token) => {
    const gen = ++syncGeneration;
    if (!authUser || !token) {
      resetClientDataOnSignOut();
      state.authReady = true;
      renderAll();
      if (handledSessionCheck) {
        showAuthGate(true, "");
      }
      return;
    }

    handledSessionCheck = true;
    try {
      state.authUser = authUser;
      if (authUser.diceColor && /^#[0-9a-f]{6}$/i.test(authUser.diceColor)) {
        state.diceColor = authUser.diceColor.toLowerCase();
        try {
          localStorage.setItem("escudo_dice_color", state.diceColor);
        } catch {
          // Ignorar se armazenamento local estiver bloqueado
        }
      }
      state.authReady = true;
      state.viewAsPlayer = false;
      showAuthGate(false, "");
      await loadAllData();
      if (gen !== syncGeneration) return;
      finishAuthBoot();
      const pendingCode = typeof readPendingInviteCode === "function" ? readPendingInviteCode() : "";
      if (pendingCode && typeof openInvitePreviewModal === "function") {
        window.setTimeout(() => {
          void openInvitePreviewModal(pendingCode, "");
        }, 80);
      }
    } catch (error) {
      if (gen !== syncGeneration) return;
      showAuthGate(true, error.message || "Não foi possível entrar. Tente novamente.");
    }
  };

  EscudoAuth.onAuthChange(syncAuthenticatedUser, false);

  const existingUser = typeof EscudoAuth.getCurrentUser === "function" ? EscudoAuth.getCurrentUser() : null;
  const existingToken = typeof EscudoAuth.getCachedToken === "function" ? EscudoAuth.getCachedToken() : "";
  if (existingUser && existingToken) {
    void syncAuthenticatedUser(existingUser, existingToken);
    return;
  }

  if (typeof EscudoAuth.restoreSession === "function") {
    EscudoAuth.restoreSession().then((restored) => {
      handledSessionCheck = true;
      if (!restored && !EscudoAuth.getCurrentUser()) {
        state.authReady = true;
        renderAll();
        showAuthGate(true, "");
      } else if (restored && !state.authUser) {
        void syncAuthenticatedUser(restored.user, restored.token);
      }
    }).catch(() => {
      handledSessionCheck = true;
      state.authReady = true;
      renderAll();
      showAuthGate(true, "");
    });
  } else {
    handledSessionCheck = true;
    showAuthGate(true, "");
  }
}

initAuthPortal();
