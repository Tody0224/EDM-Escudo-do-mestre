// =========================================================================
// ABA: NPCS & CRIATURAS (BESTIÁRIO DA CAMPANHA + FICHA DE MONSTRO)
// =========================================================================
const NPC_IMAGE_POSITIONS = [
  { value: "center", label: "Centro" },
  { value: "top", label: "Topo" },
  { value: "bottom", label: "Base" },
  { value: "left", label: "Esquerda" },
  { value: "right", label: "Direita" }
];

const NPC_ROLE_FILTERS = [
  { key: "all", label: "Todos" },
  { key: "Criatura", label: "Criaturas" },
  { key: "Inimigo", label: "Inimigos" },
  { key: "Neutro", label: "Neutros" },
  { key: "Aliado", label: "Aliados" }
];

function getNpcImageSrc(npc) {
  if (!npc || !npc.image_url) return "";
  return authMediaUrl(npc.image_url);
}

function getNpcInitials(name) {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .map((p) => p.replace(/^[^A-Za-zÀ-ÿ0-9]+/, ""))
    .filter(Boolean);
  if (!parts.length) return "?";
  return parts
    .slice(0, 2)
    .map((p) => p[0] || "")
    .join("")
    .toUpperCase();
}

function getNpcSceneTitle(npc) {
  if (!npc || npc.scene_id === null || npc.scene_id === undefined) {
    return "Geral da campanha";
  }
  const sc = state.scenes.find((s) => s.id === npc.scene_id);
  return sc ? sc.title : "Cena";
}

function getNpcRoleTone(role) {
  if (role === "Criatura" || role === "Inimigo") return "danger";
  if (role === "Aliado") return "success";
  return "warning";
}

function openNewCatalogNpcSheet(defaultSceneId = null) {
  if (isPlayerView()) return;
  state.npcCatalogEditorMode = "new";
  state.npcCatalogSelectedId = defaultSceneId !== null ? Number(defaultSceneId) : null;
  state.npcFormImageDraft = { dataUrl: null, removed: false, position: "center" };
  if (state.viewMode !== "npcs") {
    state.viewMode = "npcs";
    renderAll();
  } else {
    renderNpcsCatalogWorkspace();
  }
  requestAnimationFrame(() => {
    $("catNpcName")?.focus();
  });
}

function openEditCatalogNpcSheet(npcId) {
  if (isPlayerView()) return;
  const npc = state.npcs.find((n) => n.id === npcId);
  if (!npc) return;
  state.npcCatalogEditorMode = "edit";
  state.npcCatalogSelectedId = npc.id;
  state.npcFormImageDraft = {
    dataUrl: null,
    removed: false,
    position: npc.image_position || "center"
  };
  if (state.viewMode !== "npcs") {
    state.viewMode = "npcs";
    renderAll();
  } else {
    renderNpcsCatalogWorkspace();
  }
}

function closeCatalogNpcSheet() {
  state.npcCatalogEditorMode = null;
  state.npcCatalogSelectedId = null;
  state.npcFormImageDraft = { dataUrl: null, removed: false, position: "center" };
  renderNpcsCatalogWorkspace();
}

function setNpcCatalogFilter(patch) {
  state.npcCatalogFilter = {
    ...(state.npcCatalogFilter || { query: "", role: "all", sceneId: "all" }),
    ...patch
  };
  const activeEl = document.activeElement;
  const keepSearchFocus = activeEl && activeEl.id === "npcCatalogSearchInput";
  const caretPos = keepSearchFocus ? activeEl.selectionStart : null;
  renderNpcsCatalogWorkspace();
  if (keepSearchFocus) {
    const nextInput = $("npcCatalogSearchInput");
    if (nextInput) {
      nextInput.focus();
      if (caretPos !== null) {
        try {
          nextInput.setSelectionRange(caretPos, caretPos);
        } catch {}
      }
    }
  }
}

function showNpcSheetError(message) {
  const errEl = $("catNpcFormError");
  if (!errEl) return;
  if (!message) {
    errEl.textContent = "";
    errEl.classList.add("hidden");
  } else {
    errEl.textContent = message;
    errEl.classList.remove("hidden");
  }
}

function updateNpcPortraitSlotDom() {
  const stage = $("catNpcPortraitPreviewStage");
  if (!stage) return;
  const editingNpc = state.npcCatalogEditorMode === "edit"
    ? state.npcs.find((n) => n.id === state.npcCatalogSelectedId) || null
    : null;
  const draft = state.npcFormImageDraft || { dataUrl: null, removed: false, position: "center" };
  const previewSrc = draft.removed
    ? ""
    : draft.dataUrl || (editingNpc ? getNpcImageSrc(editingNpc) : "");
  const pos = draft.position || "center";

  if (previewSrc) {
    stage.innerHTML = `
      <img
        src="${esc(previewSrc)}"
        alt="Retrato da criatura"
        class="monster-portrait-img"
        style="object-position:${esc(pos)};"
      />
    `;
    stage.classList.add("has-image");
  } else {
    stage.innerHTML = `
      <div class="monster-portrait-placeholder">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2"/>
          <circle cx="8.5" cy="9.5" r="1.5"/>
          <path d="m21 15-5-5L5 20"/>
        </svg>
        <strong>Imagem do Monstro / NPC</strong>
        <span>Clique ou arraste PNG, JPG ou WebP</span>
      </div>
    `;
    stage.classList.remove("has-image");
  }

  const removeBtn = $("catNpcPortraitRemoveBtn");
  if (removeBtn) {
    removeBtn.classList.toggle("hidden", !previewSrc);
  }
  const posSelect = $("catNpcPortraitPosition");
  if (posSelect) {
    posSelect.value = pos;
  }
}

function triggerNpcPortraitFilePicker() {
  $("catNpcPortraitFileInput")?.click();
}

function handleNpcPortraitFile(file) {
  if (!file) return;
  showNpcSheetError("");
  const allowedTypes = new Set(["image/png", "image/jpeg", "image/webp"]);
  if (!allowedTypes.has(String(file.type || "").toLowerCase())) {
    showNpcSheetError("Use uma imagem PNG, JPEG ou WebP para o retrato.");
    return;
  }
  if (file.size > 32 * 1024 * 1024) {
    showNpcSheetError("A imagem deve ter no máximo 32 MB.");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const result = typeof reader.result === "string" ? reader.result : "";
    if (!result.startsWith("data:image/")) {
      showNpcSheetError("Não foi possível ler a imagem selecionada.");
      return;
    }
    state.npcFormImageDraft = {
      ...(state.npcFormImageDraft || { position: "center" }),
      dataUrl: result,
      removed: false
    };
    updateNpcPortraitSlotDom();
  };
  reader.onerror = () => {
    showNpcSheetError("Falha ao carregar o arquivo de imagem.");
  };
  reader.readAsDataURL(file);
}

function onNpcPortraitInputChange(event) {
  const file = event?.target?.files?.[0];
  if (file) handleNpcPortraitFile(file);
  if (event?.target) event.target.value = "";
}

function onNpcPortraitDragOver(event) {
  event.preventDefault();
  event.currentTarget?.classList.add("is-dragover");
}

function onNpcPortraitDragLeave(event) {
  event.currentTarget?.classList.remove("is-dragover");
}

function onNpcPortraitDrop(event) {
  event.preventDefault();
  event.currentTarget?.classList.remove("is-dragover");
  const file = event.dataTransfer?.files?.[0];
  if (file) handleNpcPortraitFile(file);
}

function clearNpcPortraitDraft() {
  state.npcFormImageDraft = {
    ...(state.npcFormImageDraft || { position: "center" }),
    dataUrl: null,
    removed: true
  };
  updateNpcPortraitSlotDom();
}

function setNpcPortraitPosition(pos) {
  const valid = NPC_IMAGE_POSITIONS.some((p) => p.value === pos) ? pos : "center";
  state.npcFormImageDraft = {
    ...(state.npcFormImageDraft || { dataUrl: null, removed: false }),
    position: valid
  };
  updateNpcPortraitSlotDom();
}

const DND_NPC_ABILITY_FIELDS = [
  { key: "str", label: "FOR", full: "Força" },
  { key: "dex", label: "DES", full: "Destreza" },
  { key: "con", label: "CON", full: "Constituição" },
  { key: "int", label: "INT", full: "Inteligência" },
  { key: "wis", label: "SAB", full: "Sabedoria" },
  { key: "cha", label: "CAR", full: "Carisma" }
];

const DND_NPC_CREATURE_TYPES = [
  "Humanoide",
  "Fera",
  "Morto-Vivo",
  "Monstruosidade",
  "Aberração",
  "Celestial",
  "Constructo",
  "Dragão",
  "Elemental",
  "Fada",
  "Demônio (Corruptor)",
  "Gigante",
  "Limo",
  "Planta"
];

const DND_NPC_SIZES = ["Miúdo", "Pequeno", "Médio", "Grande", "Enorme", "Imenso"];

function updateDndNpcModPreview(key, val) {
  const el = $(`catNpcDndMod_${key}`);
  if (!el) return;
  const mod = computeNpcAbilityMod(val);
  el.textContent = formatNpcSignedMod(mod);
}

function resetCatalogNpcSkillsToD4() {
  ORDEM_SKILLS_META.forEach((s) => {
    const sel = $(`catNpcSkill_${s.key}`);
    if (sel) sel.value = "4";
  });
}

async function saveCatalogNpcSheet(event) {
  if (event) event.preventDefault();
  if (isPlayerView() || !state.activeCampaignId) return;
  showNpcSheetError("");

  const name = ($("catNpcName")?.value || "").trim();
  if (!name) {
    showNpcSheetError("Informe o nome do monstro ou NPC.");
    $("catNpcName")?.focus();
    return;
  }

  const isEdit = state.npcCatalogEditorMode === "edit";
  const existing = isEdit
    ? state.npcs.find((n) => n.id === state.npcCatalogSelectedId) || null
    : null;

  const campSys = getActiveCampaignSystem();
  const isDnd = isEdit ? isDndNpc(existing, campSys) : campSys === "dnd_2024";

  const rawScene = $("catNpcSceneId")?.value ?? "";
  const sceneId = rawScene === "" ? null : Number(rawScene);
  const hpMax = Math.max(1, parseInt($("catNpcHpMax")?.value, 10) || 20);
  const rawHpCur = parseInt($("catNpcHpCur")?.value, 10);
  const hpCurrent = isEdit && !Number.isNaN(rawHpCur)
    ? Math.max(0, Math.min(hpMax, rawHpCur))
    : hpMax;

  let payload;
  if (isDnd) {
    const clampDndScore = (id) => {
      const n = parseInt($(id)?.value, 10);
      return Number.isFinite(n) ? Math.max(1, Math.min(30, n)) : 10;
    };
    const sheetData = {
      system: "dnd_2024",
      vd: ($("catNpcVd")?.value || "").trim(),
      defesa: ($("catNpcDefesa")?.value || "").trim(),
      deslocamento: ($("catNpcDeslocamento")?.value || "").trim(),
      tamanho: ($("catNpcTamanho")?.value || "").trim(),
      sentidos: ($("catNpcSentidos")?.value || "").trim(),
      imunidades: ($("catNpcImunidades")?.value || "").trim(),
      resistencias: ($("catNpcResistencias")?.value || "").trim(),
      vulnerabilidades: ($("catNpcVulnerabilidades")?.value || "").trim(),
      enigma_medo: "",
      ataques: ($("catNpcAtaques")?.value || "").trim(),
      habilidades: ($("catNpcHabilidades")?.value || "").trim(),
      notas: ($("catNpcNotas")?.value || "").trim(),
      creature_type: ($("catNpcCreatureType")?.value || "").trim(),
      alignment: ($("catNpcAlignment")?.value || "").trim(),
      xp: ($("catNpcXp")?.value || "").trim(),
      prof_bonus: ($("catNpcProfBonus")?.value || "").trim(),
      init_bonus: ($("catNpcInitBonus")?.value || "").trim(),
      passive_perception: ($("catNpcPassivePerc")?.value || "").trim(),
      languages: ($("catNpcLanguages")?.value || "").trim(),
      saves: ($("catNpcSaves")?.value || "").trim(),
      skills_dnd: ($("catNpcSkillsDnd")?.value || "").trim(),
      bonus_actions: ($("catNpcBonusActions")?.value || "").trim(),
      reactions: ($("catNpcReactions")?.value || "").trim(),
      legendary_actions: ($("catNpcLegendaryActions")?.value || "").trim(),
      dnd_stats: {
        str: clampDndScore("catNpcDnd_str"),
        dex: clampDndScore("catNpcDnd_dex"),
        con: clampDndScore("catNpcDnd_con"),
        int: clampDndScore("catNpcDnd_int"),
        wis: clampDndScore("catNpcDnd_wis"),
        cha: clampDndScore("catNpcDnd_cha")
      }
    };
    const combinedActions = [
      sheetData.habilidades ? `Traços:\n${sheetData.habilidades}` : "",
      sheetData.ataques ? `Ações:\n${sheetData.ataques}` : "",
      sheetData.bonus_actions ? `Ações Bônus:\n${sheetData.bonus_actions}` : "",
      sheetData.reactions ? `Reações:\n${sheetData.reactions}` : "",
      sheetData.legendary_actions ? `Ações Lendárias:\n${sheetData.legendary_actions}` : ""
    ].filter(Boolean).join("\n\n");

    payload = {
      campaign_id: state.activeCampaignId,
      scene_id: sceneId,
      name,
      role: $("catNpcRole")?.value || "Criatura",
      element: "Nenhum",
      location: ($("catNpcLocation")?.value || "").trim(),
      description: ($("catNpcDescription")?.value || "").trim(),
      hp_max: hpMax,
      hp_current: hpCurrent,
      pd_max: 0,
      pd_current: 0,
      rd: 0,
      attr_fisico: 4,
      attr_mente: 4,
      attr_emocao: 4,
      skills_json: {},
      actions: combinedActions,
      sheet_json: sheetData,
      image_position: state.npcFormImageDraft?.position || "center"
    };
  } else {
    const rawPdMax = parseInt($("catNpcPdMax")?.value, 10);
    const pdMax = Number.isNaN(rawPdMax) ? 10 : Math.max(0, rawPdMax);
    const rawPdCur = parseInt($("catNpcPdCur")?.value, 10);
    const pdCurrent = isEdit && !Number.isNaN(rawPdCur)
      ? Math.max(0, Math.min(pdMax, rawPdCur))
      : pdMax;

    const skillsObj = {};
    ORDEM_SKILLS_META.forEach((s) => {
      skillsObj[s.key] = Number($(`catNpcSkill_${s.key}`)?.value) || 4;
    });

    const sheetData = {
      system: "ordem_v2",
      vd: ($("catNpcVd")?.value || "").trim(),
      defesa: ($("catNpcDefesa")?.value || "").trim(),
      deslocamento: ($("catNpcDeslocamento")?.value || "").trim(),
      tamanho: ($("catNpcTamanho")?.value || "").trim(),
      sentidos: ($("catNpcSentidos")?.value || "").trim(),
      imunidades: ($("catNpcImunidades")?.value || "").trim(),
      resistencias: ($("catNpcResistencias")?.value || "").trim(),
      vulnerabilidades: ($("catNpcVulnerabilidades")?.value || "").trim(),
      enigma_medo: ($("catNpcEnigma")?.value || "").trim(),
      ataques: ($("catNpcAtaques")?.value || "").trim(),
      habilidades: ($("catNpcHabilidades")?.value || "").trim(),
      notas: ($("catNpcNotas")?.value || "").trim()
    };

    const combinedActions = [
      sheetData.ataques ? `Ataques:\n${sheetData.ataques}` : "",
      sheetData.habilidades ? `Habilidades:\n${sheetData.habilidades}` : "",
      sheetData.enigma_medo ? `Enigma de Medo:\n${sheetData.enigma_medo}` : ""
    ].filter(Boolean).join("\n\n");

    payload = {
      campaign_id: state.activeCampaignId,
      scene_id: sceneId,
      name,
      role: $("catNpcRole")?.value || "Criatura",
      element: $("catNpcElement")?.value || "Nenhum",
      location: ($("catNpcLocation")?.value || "").trim(),
      description: ($("catNpcDescription")?.value || "").trim(),
      hp_max: hpMax,
      hp_current: hpCurrent,
      pd_max: pdMax,
      pd_current: pdCurrent,
      rd: Number($("catNpcRd")?.value) || 0,
      attr_fisico: Number($("catNpcAttrFisico")?.value) || 4,
      attr_mente: Number($("catNpcAttrMente")?.value) || 4,
      attr_emocao: Number($("catNpcAttrEmocao")?.value) || 4,
      skills_json: skillsObj,
      actions: combinedActions,
      sheet_json: sheetData,
      image_position: state.npcFormImageDraft?.position || "center"
    };
  }

  if (state.npcFormImageDraft?.removed) {
    payload.image_data = "";
  } else if (state.npcFormImageDraft?.dataUrl) {
    payload.image_data = state.npcFormImageDraft.dataUrl;
  }

  const saveBtn = $("catNpcSaveBtn");
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = "Salvando...";
  }

  try {
    if (isEdit && existing) {
      await api(`/api/npcs/${existing.id}`, "PUT", payload);
    } else {
      await api("/api/npcs", "POST", payload);
    }
    state.npcCatalogEditorMode = null;
    state.npcCatalogSelectedId = null;
    state.npcFormImageDraft = { dataUrl: null, removed: false, position: "center" };
    await loadAllData();
  } catch (error) {
    showNpcSheetError(error?.message || "Não foi possível salvar a ficha.");
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = isEdit ? "Salvar alterações" : "Criar ficha";
    }
  }
}

async function duplicateCatalogNpc(npcId) {
  if (isPlayerView()) return;
  const npc = state.npcs.find((n) => n.id === npcId);
  if (!npc) return;

  let imageData = "";
  if (npc.has_image && npc.image_url) {
    try {
      const resp = await fetch(authMediaUrl(npc.image_url), { credentials: "same-origin" });
      if (resp.ok) {
        const blob = await resp.blob();
        imageData = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
          reader.onerror = () => resolve("");
          reader.readAsDataURL(blob);
        });
      }
    } catch {}
  }

  const payload = {
    campaign_id: npc.campaign_id || state.activeCampaignId,
    scene_id: npc.scene_id ?? null,
    name: `${npc.name} (Cópia)`,
    role: npc.role || "Criatura",
    element: npc.element || "Nenhum",
    location: npc.location || "",
    description: npc.description || "",
    hp_current: npc.hp_max || 10,
    hp_max: npc.hp_max || 10,
    pd_current: npc.pd_max ?? 10,
    pd_max: npc.pd_max ?? 10,
    rd: npc.rd || 0,
    attr_fisico: npc.attr_fisico || 4,
    attr_mente: npc.attr_mente || 4,
    attr_emocao: npc.attr_emocao || 4,
    skills_json: parseSkills(npc.skills_json),
    actions: npc.actions || "",
    sheet_json: parseNpcSheetData(npc.sheet_json),
    image_position: npc.image_position || "center",
    ...(imageData ? { image_data: imageData } : {})
  };

  await api("/api/npcs", "POST", payload);
  await loadAllData();
}

async function deleteCatalogNpc(npcId) {
  if (isPlayerView()) return;
  const npc = state.npcs.find((n) => n.id === npcId);
  if (!npc) return;
  if (!(await confirmAction(`Excluir "${npc.name}" da campanha?`))) return;
  await api(`/api/npcs/${npcId}`, "DELETE");
  if (state.npcCatalogSelectedId === npcId) {
    state.npcCatalogEditorMode = null;
    state.npcCatalogSelectedId = null;
  }
  await loadAllData();
}

async function adjustCatalogNpcVital(npcId, field, delta) {
  if (isPlayerView()) return;
  const npc = state.npcs.find((n) => n.id === npcId);
  if (!npc) return;
  const maxField = field === "hp_current" ? "hp_max" : "pd_max";
  const maxVal = Math.max(0, Number(npc[maxField] ?? 0));
  const next = Math.max(0, Math.min(maxVal, (Number(npc[field]) || 0) + delta));
  npc[field] = next;
  renderNpcsCatalogWorkspace();
  await api(`/api/npcs/${npcId}`, "PUT", { [field]: next });
}

function renderNpcSheetEditorHtml(npc, campScenes) {
  const isEdit = Boolean(npc);
  const campSys = getActiveCampaignSystem();
  const isDnd = isEdit ? isDndNpc(npc, campSys) : campSys === "dnd_2024";
  const sheet = isEdit ? parseNpcSheetData(npc.sheet_json) : parseNpcSheetData(null);
  const skills = isEdit ? parseSkills(npc.skills_json) : parseSkills(null);
  const draft = state.npcFormImageDraft || { dataUrl: null, removed: false, position: npc?.image_position || "center" };
  const previewSrc = draft.removed
    ? ""
    : draft.dataUrl || (isEdit ? getNpcImageSrc(npc) : "");
  const selectedSceneId = isEdit
    ? (npc.scene_id !== null && npc.scene_id !== undefined ? String(npc.scene_id) : "")
    : (state.npcCatalogSelectedId ? String(state.npcCatalogSelectedId) : "");

  // Fallback para NPCs antigos que só tinham texto em `actions`
  const fallbackHabilidades = !sheet.ataques && !sheet.habilidades && isEdit && npc.actions
    ? npc.actions
    : sheet.habilidades;

  const dndStats = sheet.dnd_stats || { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };

  return `
    <form class="monster-sheet-editor" onsubmit="saveCatalogNpcSheet(event)">
      <div class="monster-sheet-bar">
        <div class="monster-sheet-bar-left">
          <button type="button" class="icon-btn" onclick="closeCatalogNpcSheet()">&larr; Voltar</button>
          <div>
            <h2 class="monster-sheet-heading">${isEdit ? `Editar: ${esc(npc.name)}` : (isDnd ? "Nova Ficha de Criatura / NPC (D&amp;D 2024)" : "Nova Ficha de Monstro / NPC")}</h2>
            <p class="monster-sheet-sub">${isDnd ? "Bloco de estatísticas D&amp;D 2024 com CA, PV, FOR/DES/CON/INT/SAB/CAR, salvaguardas, ações e reações." : "Preencha imagem, atributos, defesas, ataques e habilidades para usar em cenas, tabuleiro e combates."}</p>
          </div>
        </div>
        <div class="monster-sheet-bar-actions">
          <button type="button" class="icon-btn" onclick="closeCatalogNpcSheet()">Cancelar</button>
          <button type="submit" id="catNpcSaveBtn" class="primary">${isEdit ? "Salvar alterações" : "Criar ficha"}</button>
        </div>
      </div>

      <div id="catNpcFormError" class="app-modal-error hidden" role="alert"></div>

      <div class="monster-sheet-top-grid">
        <!-- SLOT DE IMAGEM DO MONSTRO / NPC -->
        <div class="monster-portrait-column">
          <input
            id="catNpcPortraitFileInput"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            class="hidden"
            onchange="onNpcPortraitInputChange(event)"
          />
          <div
            id="catNpcPortraitPreviewStage"
            class="monster-portrait-slot ${previewSrc ? "has-image" : ""}"
            role="button"
            tabindex="0"
            onclick="triggerNpcPortraitFilePicker()"
            onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();triggerNpcPortraitFilePicker();}"
            ondragover="onNpcPortraitDragOver(event)"
            ondragleave="onNpcPortraitDragLeave(event)"
            ondrop="onNpcPortraitDrop(event)"
            title="Clique ou arraste uma imagem PNG, JPG ou WebP"
          >
            ${previewSrc ? `
              <img
                src="${esc(previewSrc)}"
                alt="Retrato da criatura"
                class="monster-portrait-img"
                style="object-position:${esc(draft.position || "center")};"
              />
            ` : `
              <div class="monster-portrait-placeholder">
                <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="16" rx="2"/>
                  <circle cx="8.5" cy="9.5" r="1.5"/>
                  <path d="m21 15-5-5L5 20"/>
                </svg>
                <strong>Imagem do Monstro / NPC</strong>
                <span>Clique ou arraste PNG, JPG ou WebP</span>
              </div>
            `}
          </div>

          <div class="monster-portrait-controls">
            <button type="button" class="icon-btn" onclick="triggerNpcPortraitFilePicker()">Escolher imagem</button>
            <button
              type="button"
              id="catNpcPortraitRemoveBtn"
              class="icon-btn danger ${previewSrc ? "" : "hidden"}"
              onclick="clearNpcPortraitDraft()"
            >Remover</button>
          </div>

          <label class="monster-portrait-pos-label">
            <span>Enquadramento</span>
            <select id="catNpcPortraitPosition" onchange="setNpcPortraitPosition(this.value)">
              ${NPC_IMAGE_POSITIONS.map((p) => `
                <option value="${p.value}" ${(draft.position || "center") === p.value ? "selected" : ""}>${p.label}</option>
              `).join("")}
            </select>
          </label>
        </div>

        <!-- IDENTIDADE & COMBATE -->
        <div class="monster-identity-column">
          ${isDnd ? `
            <section class="monster-section">
              <h3 class="monster-section-title">Identidade &amp; Origem (D&amp;D 2024)</h3>
              <div class="monster-grid-4">
                <div class="monster-field monster-span-2">
                  <label for="catNpcName">Nome *</label>
                  <input id="catNpcName" value="${esc(isEdit ? npc.name : "")}" placeholder="Ex: Goblin Saqueador, Dragão Vermelho Jovem..." required />
                </div>
                <div class="monster-field">
                  <label for="catNpcVd">Nível de Desafio (ND)</label>
                  <input id="catNpcVd" value="${esc(sheet.vd)}" placeholder="Ex: ND 1/4, ND 5..." />
                </div>
                <div class="monster-field">
                  <label for="catNpcXp">XP</label>
                  <input id="catNpcXp" value="${esc(sheet.xp)}" placeholder="Ex: 50 XP, 1.800 XP..." />
                </div>
              </div>

              <div class="monster-grid-4">
                <div class="monster-field">
                  <label for="catNpcRole">Categoria</label>
                  <select id="catNpcRole">
                    <option value="Criatura" ${(!isEdit || npc.role === "Criatura") ? "selected" : ""}>Criatura</option>
                    <option value="Inimigo" ${(isEdit && npc.role === "Inimigo") ? "selected" : ""}>Inimigo</option>
                    <option value="Neutro" ${(isEdit && npc.role === "Neutro") ? "selected" : ""}>Neutro</option>
                    <option value="Aliado" ${(isEdit && npc.role === "Aliado") ? "selected" : ""}>Aliado</option>
                  </select>
                </div>
                <div class="monster-field">
                  <label for="catNpcCreatureType">Tipo de Criatura</label>
                  <select id="catNpcCreatureType">
                    <option value="">Selecionar...</option>
                    ${DND_NPC_CREATURE_TYPES.map((t) => `<option value="${esc(t)}" ${sheet.creature_type === t ? "selected" : ""}>${esc(t)}</option>`).join("")}
                  </select>
                </div>
                <div class="monster-field">
                  <label for="catNpcTamanho">Tamanho</label>
                  <select id="catNpcTamanho">
                    <option value="">Selecionar...</option>
                    ${DND_NPC_SIZES.map((sz) => `<option value="${esc(sz)}" ${(sheet.tamanho || (isEdit ? "" : "Médio")) === sz ? "selected" : ""}>${esc(sz)}</option>`).join("")}
                  </select>
                </div>
                <div class="monster-field">
                  <label for="catNpcAlignment">Alinhamento</label>
                  <input id="catNpcAlignment" value="${esc(sheet.alignment)}" placeholder="Ex: Neutro e Mau" />
                </div>
              </div>

              <div class="monster-grid-3">
                <div class="monster-field">
                  <label for="catNpcSceneId">Vínculo</label>
                  <select id="catNpcSceneId">
                    <option value="" ${selectedSceneId === "" ? "selected" : ""}>Geral da campanha</option>
                    ${campScenes.map((sc, idx) => `
                      <option value="${sc.id}" ${selectedSceneId === String(sc.id) ? "selected" : ""}>
                        ${String(idx + 1).padStart(2, "0")} — ${esc(sc.title)}
                      </option>
                    `).join("")}
                  </select>
                </div>
                <div class="monster-field">
                  <label for="catNpcLocation">Localização / Habitat</label>
                  <input id="catNpcLocation" value="${esc(isEdit ? (npc.location || "") : "")}" placeholder="Ex: Floresta, Masmorra, Taverna..." />
                </div>
                <div class="monster-field">
                  <label for="catNpcLanguages">Idiomas</label>
                  <input id="catNpcLanguages" value="${esc(sheet.languages)}" placeholder="Ex: Comum, Goblin..." />
                </div>
              </div>

              <div class="monster-grid-2">
                <div class="monster-field">
                  <label for="catNpcSentidos">Sentidos</label>
                  <input id="catNpcSentidos" value="${esc(sheet.sentidos)}" placeholder="Ex: Visão no escuro 18 m..." />
                </div>
                <div class="monster-field">
                  <label for="catNpcPassivePerc">Percepção Passiva</label>
                  <input id="catNpcPassivePerc" class="mono" value="${esc(sheet.passive_perception)}" placeholder="Ex: 12" />
                </div>
              </div>
            </section>

            <section class="monster-section">
              <h3 class="monster-section-title">Combate, Vida &amp; Defesas</h3>
              <div class="monster-grid-stats">
                <div class="monster-field">
                  <label for="catNpcHpMax">PV Máximo</label>
                  <input id="catNpcHpMax" class="mono" type="number" min="1" value="${isEdit ? (npc.hp_max || 10) : 20}" />
                </div>
                ${isEdit ? `
                  <div class="monster-field">
                    <label for="catNpcHpCur">PV Atual</label>
                    <input id="catNpcHpCur" class="mono" type="number" min="0" value="${npc.hp_current ?? npc.hp_max ?? 10}" />
                  </div>
                ` : ""}
                <div class="monster-field">
                  <label for="catNpcDefesa">CA (Armadura)</label>
                  <input id="catNpcDefesa" class="mono" value="${esc(sheet.defesa)}" placeholder="Ex: 15" />
                </div>
                <div class="monster-field">
                  <label for="catNpcDeslocamento">Deslocamento</label>
                  <input id="catNpcDeslocamento" value="${esc(sheet.deslocamento)}" placeholder="Ex: 9 m, voo 18 m" />
                </div>
                <div class="monster-field">
                  <label for="catNpcProfBonus">Bônus de Prof.</label>
                  <input id="catNpcProfBonus" class="mono" value="${esc(sheet.prof_bonus)}" placeholder="Ex: +2" />
                </div>
                <div class="monster-field">
                  <label for="catNpcInitBonus">Iniciativa</label>
                  <input id="catNpcInitBonus" class="mono" value="${esc(sheet.init_bonus)}" placeholder="Ex: +2" />
                </div>
              </div>

              <div class="monster-grid-3" style="margin-top:10px;">
                <div class="monster-field">
                  <label for="catNpcImunidades">Imunidades</label>
                  <input id="catNpcImunidades" value="${esc(sheet.imunidades)}" placeholder="Ex: Veneno, Amedrontado..." />
                </div>
                <div class="monster-field">
                  <label for="catNpcResistencias">Resistências</label>
                  <input id="catNpcResistencias" value="${esc(sheet.resistencias)}" placeholder="Ex: Fogo, Frio..." />
                </div>
                <div class="monster-field">
                  <label for="catNpcVulnerabilidades">Vulnerabilidades</label>
                  <input id="catNpcVulnerabilidades" value="${esc(sheet.vulnerabilidades)}" placeholder="Ex: Radiante, Contundente..." />
                </div>
              </div>
            </section>
          ` : `
            <section class="monster-section">
              <h3 class="monster-section-title">Identidade &amp; Origem</h3>
              <div class="monster-grid-3">
                <div class="monster-field monster-span-2">
                  <label for="catNpcName">Nome *</label>
                  <input id="catNpcName" value="${esc(isEdit ? npc.name : "")}" placeholder="Ex: Zumbi de Sangue Bestial, Cultista Líder..." required />
                </div>
                <div class="monster-field">
                  <label for="catNpcVd">VD / Nível de Ameaça</label>
                  <input id="catNpcVd" value="${esc(sheet.vd)}" placeholder="Ex: VD 40, ND 3..." />
                </div>
              </div>

              <div class="monster-grid-4">
                <div class="monster-field">
                  <label for="catNpcRole">Categoria</label>
                  <select id="catNpcRole">
                    <option value="Criatura" ${(!isEdit || npc.role === "Criatura") ? "selected" : ""}>Criatura</option>
                    <option value="Inimigo" ${(isEdit && npc.role === "Inimigo") ? "selected" : ""}>Inimigo</option>
                    <option value="Neutro" ${(isEdit && npc.role === "Neutro") ? "selected" : ""}>Neutro</option>
                    <option value="Aliado" ${(isEdit && npc.role === "Aliado") ? "selected" : ""}>Aliado</option>
                  </select>
                </div>
                <div class="monster-field">
                  <label for="catNpcElement">Elemento</label>
                  <select id="catNpcElement">
                    ${ELEMENTOS.map((el) => `<option value="${el}" ${el === (isEdit ? (npc.element || "Nenhum") : "Nenhum") ? "selected" : ""}>${el}</option>`).join("")}
                  </select>
                </div>
                <div class="monster-field">
                  <label for="catNpcTamanho">Tamanho</label>
                  <input id="catNpcTamanho" value="${esc(sheet.tamanho)}" placeholder="Ex: Médio, Grande..." />
                </div>
                <div class="monster-field">
                  <label for="catNpcSceneId">Vínculo</label>
                  <select id="catNpcSceneId">
                    <option value="" ${selectedSceneId === "" ? "selected" : ""}>Geral da campanha</option>
                    ${campScenes.map((sc, idx) => `
                      <option value="${sc.id}" ${selectedSceneId === String(sc.id) ? "selected" : ""}>
                        ${String(idx + 1).padStart(2, "0")} — ${esc(sc.title)}
                      </option>
                    `).join("")}
                  </select>
                </div>
              </div>

              <div class="monster-grid-2">
                <div class="monster-field">
                  <label for="catNpcLocation">Localização / Habitat</label>
                  <input id="catNpcLocation" value="${esc(isEdit ? (npc.location || "") : "")}" placeholder="Ex: Celeiro, Porão, Fazenda Picadilho..." />
                </div>
                <div class="monster-field">
                  <label for="catNpcSentidos">Sentidos &amp; Percepção</label>
                  <input id="catNpcSentidos" value="${esc(sheet.sentidos)}" placeholder="Ex: Percepção às cegas, Visão no escuro..." />
                </div>
              </div>
            </section>

            <section class="monster-section">
              <h3 class="monster-section-title">Combate, Vida &amp; Defesas</h3>
              <div class="monster-grid-stats">
                <div class="monster-field">
                  <label for="catNpcHpMax">PV Máximo</label>
                  <input id="catNpcHpMax" class="mono" type="number" min="1" value="${isEdit ? (npc.hp_max || 20) : 40}" />
                </div>
                ${isEdit ? `
                  <div class="monster-field">
                    <label for="catNpcHpCur">PV Atual</label>
                    <input id="catNpcHpCur" class="mono" type="number" min="0" value="${npc.hp_current ?? npc.hp_max ?? 20}" />
                  </div>
                ` : ""}
                <div class="monster-field">
                  <label for="catNpcPdMax">PD / Determinação</label>
                  <input id="catNpcPdMax" class="mono" type="number" min="0" value="${isEdit ? (npc.pd_max ?? 10) : 10}" />
                </div>
                ${isEdit ? `
                  <div class="monster-field">
                    <label for="catNpcPdCur">PD Atual</label>
                    <input id="catNpcPdCur" class="mono" type="number" min="0" value="${npc.pd_current ?? npc.pd_max ?? 10}" />
                  </div>
                ` : ""}
                <div class="monster-field">
                  <label for="catNpcDefesa">Defesa / CA</label>
                  <input id="catNpcDefesa" class="mono" value="${esc(sheet.defesa)}" placeholder="Ex: 18" />
                </div>
                <div class="monster-field">
                  <label for="catNpcRd">RD</label>
                  <input id="catNpcRd" class="mono" type="number" min="0" value="${isEdit ? (npc.rd || 0) : 0}" />
                </div>
                <div class="monster-field">
                  <label for="catNpcDeslocamento">Deslocamento</label>
                  <input id="catNpcDeslocamento" value="${esc(sheet.deslocamento)}" placeholder="Ex: 9 m / 6 q" />
                </div>
              </div>

              <div class="monster-grid-3" style="margin-top:10px;">
                <div class="monster-field">
                  <label for="catNpcImunidades">Imunidades</label>
                  <input id="catNpcImunidades" value="${esc(sheet.imunidades)}" placeholder="Ex: Dano de Sangue, Condições mentais..." />
                </div>
                <div class="monster-field">
                  <label for="catNpcResistencias">Resistências</label>
                  <input id="catNpcResistencias" value="${esc(sheet.resistencias)}" placeholder="Ex: Balístico 5, Corte 5..." />
                </div>
                <div class="monster-field">
                  <label for="catNpcVulnerabilidades">Vulnerabilidades</label>
                  <input id="catNpcVulnerabilidades" value="${esc(sheet.vulnerabilidades)}" placeholder="Ex: Morte, Fogo..." />
                </div>
              </div>
            </section>
          `}
        </div>
      </div>

      ${isDnd ? `
        <!-- ATRIBUTOS D&D 2024 -->
        <section class="monster-section">
          <h3 class="monster-section-title">Atributos, Salvaguardas &amp; Perícias</h3>
          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap:10px; margin-bottom:12px;">
            ${DND_NPC_ABILITY_FIELDS.map((ab) => {
              const score = dndStats[ab.key] ?? 10;
              const modStr = formatNpcSignedMod(computeNpcAbilityMod(score));
              return `
                <div class="monster-field">
                  <label for="catNpcDnd_${ab.key}">${ab.label} <span id="catNpcDndMod_${ab.key}" class="mono" style="opacity:0.85;">${modStr}</span></label>
                  <input id="catNpcDnd_${ab.key}" class="mono" type="number" min="1" max="30" value="${score}" oninput="updateDndNpcModPreview('${ab.key}', this.value)" />
                </div>
              `;
            }).join("")}
          </div>
          <div class="monster-grid-2">
            <div class="monster-field">
              <label for="catNpcSaves">Testes de Resistência (Salvaguardas)</label>
              <input id="catNpcSaves" value="${esc(sheet.saves)}" placeholder="Ex: Des +4, Con +3" />
            </div>
            <div class="monster-field">
              <label for="catNpcSkillsDnd">Perícias</label>
              <input id="catNpcSkillsDnd" value="${esc(sheet.skills_dnd)}" placeholder="Ex: Furtividade +6, Percepção +3" />
            </div>
          </div>
        </section>

        <!-- AÇÕES & BLOCO D&D -->
        <div class="monster-grid-2">
          <section class="monster-section">
            <h3 class="monster-section-title">Traços &amp; Ações</h3>
            <div class="monster-field">
              <label for="catNpcHabilidades">Traços &amp; Habilidades Passivas</label>
              <textarea id="catNpcHabilidades" rows="4" placeholder="Ex: Escapatória Ágil, Tática de Matilha...">${esc(fallbackHabilidades)}</textarea>
            </div>
            <div class="monster-field" style="margin-top:10px;">
              <label for="catNpcAtaques">Ações / Ataques</label>
              <textarea id="catNpcAtaques" rows="5" placeholder="Ex: Cimitarra. Ataque Corpo a Corpo: +4, 1d6+2 cortante.&#10;Arco Curto. Ataque à Distância: +4, 1d6+2 perfurante.">${esc(sheet.ataques)}</textarea>
            </div>
            <div class="monster-field" style="margin-top:10px;">
              <label for="catNpcBonusActions">Ações Bônus</label>
              <textarea id="catNpcBonusActions" rows="2" placeholder="Ex: Desengajar ou Esconder-se com ação bônus...">${esc(sheet.bonus_actions)}</textarea>
            </div>
          </section>

          <section class="monster-section">
            <h3 class="monster-section-title">Reações, Lendárias &amp; Notas</h3>
            <div class="monster-field">
              <label for="catNpcReactions">Reações</label>
              <textarea id="catNpcReactions" rows="3" placeholder="Ex: Aparar (+2 na CA contra um ataque corpo a corpo)...">${esc(sheet.reactions)}</textarea>
            </div>
            <div class="monster-field" style="margin-top:10px;">
              <label for="catNpcLegendaryActions">Ações Lendárias</label>
              <textarea id="catNpcLegendaryActions" rows="3" placeholder="Opcional — para chefes e criaturas lendárias...">${esc(sheet.legendary_actions)}</textarea>
            </div>
            <div class="monster-field" style="margin-top:10px;">
              <label for="catNpcDescription">Aparência &amp; Comportamento</label>
              <textarea id="catNpcDescription" rows="2" placeholder="Como os personagens percebem a criatura ou o NPC...">${esc(isEdit ? (npc.description || "") : "")}</textarea>
            </div>
            <div class="monster-field" style="margin-top:10px;">
              <label for="catNpcNotas">Notas do Mestre</label>
              <textarea id="catNpcNotas" rows="2" placeholder="Táticas, tesouros, ganchos narrativos...">${esc(sheet.notas)}</textarea>
            </div>
          </section>
        </div>
      ` : `
        <!-- ATRIBUTOS & PERÍCIAS -->
        <section class="monster-section">
          <div class="monster-section-head">
            <h3 class="monster-section-title">Atributos &amp; Perícias</h3>
            <button type="button" class="icon-btn" onclick="resetCatalogNpcSkillsToD4()">Resetar perícias para d4</button>
          </div>

          <div class="monster-grid-3" style="margin-bottom:12px;">
            <div class="monster-field">
              <label for="catNpcAttrFisico">Físico</label>
              <select id="catNpcAttrFisico">
                ${DIE_LEVELS.map((d) => `<option value="${d.value}" ${d.value === (isEdit ? (npc.attr_fisico || 4) : 6) ? "selected" : ""}>${d.label}</option>`).join("")}
              </select>
            </div>
            <div class="monster-field">
              <label for="catNpcAttrMente">Mente</label>
              <select id="catNpcAttrMente">
                ${DIE_LEVELS.map((d) => `<option value="${d.value}" ${d.value === (isEdit ? (npc.attr_mente || 4) : 4) ? "selected" : ""}>${d.label}</option>`).join("")}
              </select>
            </div>
            <div class="monster-field">
              <label for="catNpcAttrEmocao">Emoção</label>
              <select id="catNpcAttrEmocao">
                ${DIE_LEVELS.map((d) => `<option value="${d.value}" ${d.value === (isEdit ? (npc.attr_emocao || 4) : 4) ? "selected" : ""}>${d.label}</option>`).join("")}
              </select>
            </div>
          </div>

          <div class="skills-grid">
            ${ORDEM_SKILLS_META.map((s) => `
              <div class="skill-field">
                <label for="catNpcSkill_${s.key}">${s.key} <span style="opacity:0.7;">(${s.attr.slice(0, 3)})</span></label>
                <select id="catNpcSkill_${s.key}">
                  ${DIE_LEVELS.map((d) => `<option value="${d.value}" ${d.value === (skills[s.key] || 4) ? "selected" : ""}>${d.label}</option>`).join("")}
                </select>
              </div>
            `).join("")}
          </div>
        </section>

        <!-- ATAQUES, HABILIDADES, ENIGMA & DESCRIÇÃO -->
        <div class="monster-grid-2">
          <section class="monster-section">
            <h3 class="monster-section-title">Ataques &amp; Ações</h3>
            <div class="monster-field">
              <label for="catNpcAtaques">Ataques (padrão / completos / reações)</label>
              <textarea id="catNpcAtaques" rows="5" placeholder="Ex: Garras (Ação Padrão) — Luta d10+d8 · Dano 2d8+4 corte&#10;Mordida Voraz — Agarre + 2d6 Sangue...">${esc(sheet.ataques)}</textarea>
            </div>
            <div class="monster-field" style="margin-top:10px;">
              <label for="catNpcHabilidades">Habilidades &amp; Poderes Paranormais</label>
              <textarea id="catNpcHabilidades" rows="5" placeholder="Ex: Presença Perturbadora (DT 16), Regeneração, Fúria Sanguinária...">${esc(fallbackHabilidades)}</textarea>
            </div>
          </section>

          <section class="monster-section">
            <h3 class="monster-section-title">Aparência, Enigma de Medo &amp; Notas</h3>
            <div class="monster-field">
              <label for="catNpcDescription">Descrição / Aparência &amp; Comportamento</label>
              <textarea id="catNpcDescription" rows="3" placeholder="Como os agentes percebem a criatura ou o NPC ao encontrá-lo...">${esc(isEdit ? (npc.description || "") : "")}</textarea>
            </div>
            <div class="monster-field" style="margin-top:10px;">
              <label for="catNpcEnigma">Enigma de Medo / Fraqueza Narrativa</label>
              <textarea id="catNpcEnigma" rows="3" placeholder="Condição especial para enfraquecer ou encerrar a criatura...">${esc(sheet.enigma_medo)}</textarea>
            </div>
            <div class="monster-field" style="margin-top:10px;">
              <label for="catNpcNotas">Notas do Mestre</label>
              <textarea id="catNpcNotas" rows="2" placeholder="Segredos, táticas, recompensas ou pistas associadas...">${esc(sheet.notas)}</textarea>
            </div>
          </section>
        </div>
      `}
    </form>
  `;
}

function renderCatalogNpcCardHtml(npc, playerView) {
  const sheet = parseNpcSheetData(npc.sheet_json);
  const isDnd = isDndNpc(npc, getActiveCampaignSystem());
  const skills = parseSkills(npc.skills_json);
  const trainedSkills = isDnd ? [] : ORDEM_SKILLS_META.filter((s) => (skills[s.key] || 4) > 4);
  const imgSrc = getNpcImageSrc(npc);
  const roleTone = getNpcRoleTone(npc.role);
  const originLabel = getNpcSceneTitle(npc);
  const hpPct = npc.hp_max > 0 ? Math.max(0, Math.min(100, Math.round((npc.hp_current / npc.hp_max) * 100))) : 0;
  const pdPct = npc.pd_max > 0 ? Math.max(0, Math.min(100, Math.round((npc.pd_current / npc.pd_max) * 100))) : 0;

  const metaParts = isDnd
    ? [
        npc.role || "NPC",
        sheet.creature_type || "",
        !playerView && sheet.vd ? sheet.vd : "",
        originLabel
      ].filter(Boolean)
    : [
        npc.role || "NPC",
        npc.element && npc.element !== "Nenhum" ? npc.element : "",
        !playerView && sheet.vd ? sheet.vd : "",
        originLabel
      ].filter(Boolean);

  const defenseBits = isDnd
    ? [
        sheet.defesa ? `CA ${sheet.defesa}` : "",
        sheet.deslocamento ? sheet.deslocamento : "",
        sheet.tamanho ? sheet.tamanho : "",
        sheet.xp ? sheet.xp : ""
      ].filter(Boolean)
    : [
        sheet.defesa ? `Def ${sheet.defesa}` : "",
        `RD ${Number(npc.rd) || 0}`,
        sheet.deslocamento ? sheet.deslocamento : "",
        sheet.tamanho ? sheet.tamanho : ""
      ].filter(Boolean);

  const dndStats = sheet.dnd_stats || { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const attackPreview = sheet.ataques || sheet.habilidades || npc.actions || "";

  return `
    <article class="monster-card" id="catalog-npc-${npc.id}">
      <div class="monster-card-head">
        <div class="monster-card-avatar ${imgSrc ? "has-image" : `tone-${roleTone}`}">
          ${imgSrc
            ? `<img src="${esc(imgSrc)}" alt="${esc(npc.name)}" style="object-position:${esc(npc.image_position || "center")};" loading="lazy" />`
            : `<span class="mono">${esc(getNpcInitials(npc.name))}</span>`}
        </div>

        <div class="monster-card-title-block">
          <div class="monster-card-name-row">
            <h3 class="monster-card-name" title="${esc(npc.name)}">${esc(npc.name)}</h3>
          </div>
          <div class="monster-card-meta">${esc(metaParts.join(" · "))}</div>
          ${npc.location ? `<div class="monster-card-location">${esc(npc.location)}</div>` : ""}
        </div>
      </div>

      ${npc.description ? `<p class="monster-card-desc">${esc(npc.description)}</p>` : ""}

      ${!playerView ? `
        <div class="monster-card-vitals">
          <div class="monster-vital-row">
            <div class="monster-vital-top">
              <span class="mono monster-vital-label hp">PV ${npc.hp_current}/${npc.hp_max}</span>
              <div class="monster-vital-step">
                <button type="button" class="icon-btn danger" onclick="adjustCatalogNpcVital(${npc.id}, 'hp_current', -5)" title="-5 PV">-5</button>
                <button type="button" class="icon-btn danger" onclick="adjustCatalogNpcVital(${npc.id}, 'hp_current', -1)" title="-1 PV">-1</button>
                <button type="button" class="icon-btn" onclick="adjustCatalogNpcVital(${npc.id}, 'hp_current', 1)" title="+1 PV">+1</button>
              </div>
            </div>
            <div class="npc-vital-bar-track"><div class="npc-vital-bar-fill hp" style="width:${hpPct}%;"></div></div>
          </div>

          ${!isDnd ? `
            <div class="monster-vital-row">
              <div class="monster-vital-top">
                <span class="mono monster-vital-label pd">PD ${npc.pd_current}/${npc.pd_max}</span>
                <div class="monster-vital-step">
                  <button type="button" class="icon-btn danger" onclick="adjustCatalogNpcVital(${npc.id}, 'pd_current', -1)" title="-1 PD">-1</button>
                  <button type="button" class="icon-btn" onclick="adjustCatalogNpcVital(${npc.id}, 'pd_current', 1)" title="+1 PD">+1</button>
                </div>
              </div>
              <div class="npc-vital-bar-track"><div class="npc-vital-bar-fill pd" style="width:${pdPct}%;"></div></div>
            </div>
          ` : ""}
        </div>

        ${isDnd ? `
          <div class="monster-card-stats mono">
            ${defenseBits.map((b, idx) => `<span${idx > 0 ? ' class="monster-stat-sep"' : ""}>${idx > 0 ? "· " : ""}${esc(b)}</span>`).join("")}
          </div>
          <div class="monster-card-skills">
            ${DND_NPC_ABILITY_FIELDS.map((ab) => {
              const score = dndStats[ab.key] ?? 10;
              const mod = computeNpcAbilityMod(score);
              return `<button type="button" class="icon-btn mono monster-skill-btn" onclick="rollNpcDndCheck(${npc.id}, '${ab.label}', ${mod})" title="Rolar ${esc(npc.name)}: ${ab.full} (1d20${formatNpcSignedMod(mod)})">${ab.label} ${score} (${formatNpcSignedMod(mod)})</button>`;
            }).join("")}
          </div>
        ` : `
          <div class="monster-card-stats mono">
            <span>FÍS d${npc.attr_fisico || 4}</span>
            <span>MEN d${npc.attr_mente || 4}</span>
            <span>EMO d${npc.attr_emocao || 4}</span>
            ${defenseBits.map((b) => `<span class="monster-stat-sep">· ${esc(b)}</span>`).join("")}
          </div>

          ${trainedSkills.length ? `
            <div class="monster-card-skills">
              ${trainedSkills.slice(0, 6).map((s) => {
                const attrVal = s.attr === "Físico" ? (npc.attr_fisico || 4) : s.attr === "Mente" ? (npc.attr_mente || 4) : (npc.attr_emocao || 4);
                const skillVal = skills[s.key];
                return `<button type="button" class="icon-btn mono monster-skill-btn" onclick="rollNpcSkillById(${npc.id}, '${s.key}', ${attrVal}, ${skillVal})" title="Rolar ${esc(npc.name)}: ${s.key} (d${attrVal}+d${skillVal})">${s.key} d${skillVal}</button>`;
              }).join("")}
              ${trainedSkills.length > 6 ? `<span class="monster-skills-more mono">+${trainedSkills.length - 6}</span>` : ""}
            </div>
          ` : ""}
        `}

        ${attackPreview ? `
          <div class="monster-card-preview">${esc(attackPreview)}</div>
        ` : ""}

        <div class="monster-card-footer">
          <button type="button" class="icon-btn primary" onclick="sendNpcToActiveCombat(${npc.id}, false)" title="Adicionar este monstro/NPC ao combate ativo da campanha">+ Combate</button>
          <button type="button" class="icon-btn" onclick="openEditCatalogNpcSheet(${npc.id})">Editar Ficha</button>
          <button type="button" class="icon-btn" onclick="duplicateCatalogNpc(${npc.id})" title="Duplicar ficha">Duplicar</button>
          <button type="button" class="icon-btn danger" onclick="deleteCatalogNpc(${npc.id})" title="Excluir ficha">✕</button>
        </div>
      ` : ""}
    </article>
  `;
}

function renderNpcsCatalogWorkspace() {
  const main = $("mainWorkspace");
  if (!main) return;

  if (!state.activeCampaignId) {
    main.innerHTML = `
      <div class="empty-state">
        <h2>Nenhuma campanha ativa</h2>
        <p>Abra uma campanha na aba Campanhas para gerenciar NPCs e criaturas.</p>
        ${!isPlayerView() ? `<button class="primary" onclick="createCampaign()">+ Criar Primeira Campanha</button>` : ""}
      </div>
    `;
    return;
  }

  const playerView = isPlayerView();
  const campNpcs = getCampaignNpcs(state.activeCampaignId);
  const campScenes = state.scenes
    .filter((s) => s.campaign_id === state.activeCampaignId)
    .sort((a, b) => (a.position - b.position) || (a.id - b.id));

  const isEditing = !playerView && (state.npcCatalogEditorMode === "new" || state.npcCatalogEditorMode === "edit");
  const editingNpc = state.npcCatalogEditorMode === "edit"
    ? campNpcs.find((n) => n.id === state.npcCatalogSelectedId) || null
    : null;

  if (state.npcCatalogEditorMode === "edit" && !editingNpc) {
    state.npcCatalogEditorMode = null;
    state.npcCatalogSelectedId = null;
  }

  const filter = state.npcCatalogFilter || { query: "", role: "all", sceneId: "all" };
  const filteredNpcs = typeof filterCampaignNpcs === "function"
    ? filterCampaignNpcs(campNpcs, filter)
    : campNpcs;

  _lastRenderContext = {
    viewMode: "npcs",
    campaignId: state.activeCampaignId,
    sceneId: null,
    stepId: null,
    sectionFilter: null,
    sheetFilter: null
  };

  preserveScrollAround(() => {
    main.innerHTML = `
      <div class="scene-topbar npc-catalog-topbar" style="flex-shrink:0;">
        <div class="scene-title-row" style="justify-content:space-between; flex-wrap:wrap; gap:10px;">
          <div style="display:flex; align-items:baseline; gap:10px; flex-wrap:wrap;">
            <strong class="combat-title">NPCs &amp; Criaturas</strong>
            <span class="mono" style="font-size:12.5px; color:var(--text-muted);">${campNpcs.length} ${campNpcs.length === 1 ? "registro" : "registros"} na campanha</span>
          </div>
          ${!playerView ? `
            <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
              ${!isEditing ? `
                <button type="button" class="icon-btn" onclick="setMainView('combat')">Ir para Combates</button>
                <button type="button" class="primary" onclick="openNewCatalogNpcSheet()">+ Novo Monstro / NPC</button>
              ` : ""}
            </div>
          ` : ""}
        </div>

        ${!isEditing ? `
          <div class="npc-catalog-filters">
            <input
              id="npcCatalogSearchInput"
              type="search"
              class="npc-catalog-search"
              value="${esc(filter.query || "")}"
              placeholder="${getActiveCampaignSystem() === "dnd_2024" ? "Buscar por nome, tipo, ND ou ataque..." : "Buscar por nome, elemento, VD ou ataque..."}"
              oninput="setNpcCatalogFilter({ query: this.value })"
              aria-label="Buscar NPCs e criaturas"
            />
            <div class="npc-role-segments" role="group" aria-label="Filtrar por categoria">
              ${NPC_ROLE_FILTERS.map((rf) => `
                <button
                  type="button"
                  class="icon-btn ${filter.role === rf.key ? "primary" : ""}"
                  onclick="setNpcCatalogFilter({ role: '${rf.key}' })"
                >${rf.label}</button>
              `).join("")}
            </div>
            <select
              class="npc-origin-select"
              onchange="setNpcCatalogFilter({ sceneId: this.value })"
              aria-label="Filtrar por origem"
            >
              <option value="all" ${filter.sceneId === "all" ? "selected" : ""}>Todas as origens</option>
              <option value="__general__" ${filter.sceneId === "__general__" ? "selected" : ""}>Geral da campanha</option>
              ${campScenes.map((sc, idx) => `
                <option value="${sc.id}" ${String(filter.sceneId) === String(sc.id) ? "selected" : ""}>
                  ${String(idx + 1).padStart(2, "0")} — ${esc(sc.title)}
                </option>
              `).join("")}
            </select>
          </div>
        ` : ""}
      </div>

      <div class="scene-scroll-body">
        ${isEditing
          ? renderNpcSheetEditorHtml(editingNpc, campScenes)
          : filteredNpcs.length
            ? `<div class="npc-catalog-grid">${filteredNpcs.map((n) => renderCatalogNpcCardHtml(n, playerView)).join("")}</div>`
            : `
              <div class="empty-state" style="min-height: 280px;">
                <h2>${campNpcs.length ? "Nenhum resultado no filtro" : "Nenhum NPC ou criatura ainda"}</h2>
                <p>
                  ${campNpcs.length
                    ? "Limpe a busca ou ajuste os filtros de categoria e cena para ver os registros."
                    : "Crie monstros, ameaças e NPCs com ficha completa e retrato para usar nas cenas, no tabuleiro e nos combates da campanha."}
                </p>
                ${campNpcs.length
                  ? `<button type="button" class="icon-btn" onclick="setNpcCatalogFilter({ query: '', role: 'all', sceneId: 'all' })">Limpar filtros</button>`
                  : (!playerView ? `<button type="button" class="primary" onclick="openNewCatalogNpcSheet()">+ Criar Primeiro Monstro / NPC</button>` : "")}
              </div>
            `}
      </div>
    `;
  }, { keepSceneScroll: !isEditing, keepSheetsScroll: false, keepSidebarScroll: false, keepDiceScroll: false });
}
