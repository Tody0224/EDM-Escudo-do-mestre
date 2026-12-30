// =========================================================================
// RENDERIZAÇÃO PRINCIPAL E NAVEGAÇÃO ENTRE ABAS
// =========================================================================
function isCompactViewport() {
  if (typeof window === "undefined") return false;
  if (typeof isMobileDrawerViewport === "function") {
    return isMobileDrawerViewport(window.innerWidth);
  }
  return window.innerWidth <= 900;
}

function updateLeftSidebarToggleButton() {
  const sb = $("leftSidebar");
  const btn = $("toggleLeftSidebarBtn");
  if (!sb || !btn) return;
  const isCollapsed = sb.classList.contains("collapsed");
  btn.innerHTML = isCollapsed ? "&raquo; Cenas" : "&laquo; Cenas";
}

function closeTopAccountMenu() {
  const pop = $("topAccountPopover");
  const btn = $("topAccountBtn");
  if (pop) pop.classList.add("hidden");
  if (btn) btn.setAttribute("aria-expanded", "false");
}

function toggleTopAccountMenu(event) {
  if (event) event.stopPropagation();
  const pop = $("topAccountPopover");
  const btn = $("topAccountBtn");
  if (!pop || !btn) return;
  const willOpen = pop.classList.contains("hidden");
  pop.classList.toggle("hidden", !willOpen);
  btn.setAttribute("aria-expanded", String(willOpen));
}

function syncTopThemeToggleLabel() {
  const btn = $("topThemeToggleBtn");
  if (!btn) return;
  const isLight = typeof document !== "undefined" && document.body.classList.contains("theme-medo");
  btn.textContent = isLight ? "Tema: Claro (trocar para Escuro)" : "Tema: Escuro (trocar para Claro)";
}

function toggleSiteThemeFromMenu() {
  const isLight = typeof document !== "undefined" && document.body.classList.contains("theme-medo");
  const nextTheme = isLight ? "theme-morte" : "theme-medo";
  if (typeof applySiteTheme === "function") {
    applySiteTheme(nextTheme);
  } else if (typeof document !== "undefined") {
    document.body.classList.remove("theme-morte", "theme-medo");
    document.body.classList.add(nextTheme);
  }
  syncTopThemeToggleLabel();
  closeTopAccountMenu();
}

function syncMobileDrawerBackdrop() {
  const backdrop = $("mobileDrawerBackdrop");
  if (!backdrop) return;
  if (!isCompactViewport()) {
    backdrop.classList.add("hidden");
    return;
  }
  const leftOpen = Boolean($("leftSidebar") && !$("leftSidebar").classList.contains("collapsed"));
  const diceOpen = Boolean($("diceSidebar") && !$("diceSidebar").classList.contains("collapsed"));
  backdrop.classList.toggle("hidden", !(leftOpen || diceOpen));
}

function closeMobileDrawers() {
  const sb = $("leftSidebar");
  const dice = $("diceSidebar");
  if (sb && isCompactViewport()) sb.classList.add("collapsed");
  if (dice && isCompactViewport()) dice.classList.add("collapsed");
  updateLeftSidebarToggleButton();
  syncMobileDrawerBackdrop();
}

function isCampaignViewMode(mode) {
  return ["scene", "board", "combat", "npcs", "mechanics", "sheets"].includes(mode);
}

function navigateSheetHash(hash) {
  const cleanHash = String(hash || "#fichas").startsWith("#") ? String(hash) : `#${hash}`;
  const parsed = typeof parseSheetRouteHash === "function" ? parseSheetRouteHash(cleanHash) : null;
  if (parsed) {
    state.sheetRoute = parsed;
    if (parsed.context === "personal") {
      state.sheetContextMode = "personal";
    } else if (parsed.context === "campaign") {
      state.sheetContextMode = "campaign";
    }
    if (parsed.mode === "wizard" && !state.sheetWizardDraft) {
      if (typeof resetSheetWizardDraft === "function") {
        resetSheetWizardDraft(
          state.sheetContextMode === "personal" ? state.newCharacterSystem : getActiveCampaignSystem(),
          state.sheetContextMode === "personal"
        );
      }
    }
  }
  state.viewMode = state.sheetContextMode === "personal" ? "characters" : "sheets";
  if (typeof window !== "undefined" && window.location.hash !== cleanHash) {
    window.location.hash = cleanHash;
    return;
  }
  if (isCompactViewport()) {
    $("leftSidebar")?.classList.add("collapsed");
    updateLeftSidebarToggleButton();
  }
  renderAll();
  syncMobileDrawerBackdrop();
}

function syncSheetRouteFromHash(shouldRender = true) {
  if (typeof window === "undefined" || typeof parseSheetRouteHash !== "function") return false;
  const searchParams = new URLSearchParams(window.location.search);
  if (searchParams.has("board_game_scene")) return false;
  const parsed = parseSheetRouteHash(window.location.hash);
  if (!parsed) return false;
  state.sheetRoute = parsed;
  if (parsed.context === "personal") {
    state.sheetContextMode = "personal";
  } else if (parsed.context === "campaign") {
    state.sheetContextMode = "campaign";
  } else if (parsed.agentId && Array.isArray(state.agents) && state.agents.length) {
    const found = state.agents.find((a) => a.id === parsed.agentId);
    if (found && !found.campaign_id && found.is_mine) {
      state.sheetContextMode = "personal";
    }
  }
  if (parsed.mode === "wizard" && !state.sheetWizardDraft && typeof resetSheetWizardDraft === "function") {
    resetSheetWizardDraft(
      state.sheetContextMode === "personal" ? state.newCharacterSystem : getActiveCampaignSystem(),
      state.sheetContextMode === "personal"
    );
  }
  state.viewMode = state.sheetContextMode === "personal" ? "characters" : "sheets";
  if (shouldRender && state.authUser) {
    if (isCompactViewport()) {
      $("leftSidebar")?.classList.add("collapsed");
      updateLeftSidebarToggleButton();
    }
    renderAll();
    syncMobileDrawerBackdrop();
  }
  return true;
}

function setMainView(mode) {
  closeTopAccountMenu();
  if (isPlayerView() && (mode === "combat" || mode === "mechanics")) {
    mode = "scene";
  }
  if (mode === "board" && state.viewMode !== "board") {
    state.boardMode = "overview";
    state.boardSelection = null;
  }
  if (mode === "characters") {
    state.sheetContextMode = "personal";
    state.sheetRoute = { mode: "list", agentId: null, step: null, context: "personal" };
    if (typeof window !== "undefined" && window.location.hash !== "#meus-personagens") {
      try { window.history.replaceState(null, "", "#meus-personagens"); } catch {}
    }
  } else if (mode === "sheets") {
    state.sheetContextMode = "campaign";
    state.sheetRoute = { mode: "list", agentId: null, step: null, context: "campaign" };
    if (typeof window !== "undefined" && window.location.hash !== "#fichas") {
      try { window.history.replaceState(null, "", "#fichas"); } catch {}
    }
  } else if (typeof window !== "undefined" && /^#(fichas?|meus-personagens)(\/|$)/i.test(window.location.hash)) {
    try {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    } catch {
      // ignora em contextos sem history API
    }
  }
  state.viewMode = mode;
  if (isCompactViewport()) {
    $("leftSidebar")?.classList.add("collapsed");
    updateLeftSidebarToggleButton();
  }
  renderAll();
  syncMobileDrawerBackdrop();
}

function renderAccountStrip() {
  const nameEl = $("accountNameLabel");
  const badgeEl = $("accountRoleBadge");
  const logoutBtn = $("logoutBtn");
  const topMenu = $("topAccountMenu");
  const topName = $("topAccountName");
  const topPopName = $("topAccountPopoverName");
  const topRole = $("topAccountRole");
  const user = state.authUser;

  if (!user) {
    if (nameEl) nameEl.textContent = "Não conectado";
    if (badgeEl) {
      badgeEl.textContent = "Aguardando";
      badgeEl.className = "account-role-label";
    }
    if (logoutBtn) logoutBtn.classList.add("hidden");
    if (topMenu) topMenu.classList.add("hidden");
    closeTopAccountMenu();
    return;
  }

  const displayName = user.displayName || user.username || user.email;
  const activeCamp = getActiveCampaign();
  const isPlayer = isPlayerView();
  const label = !activeCamp
    ? "Conta"
    : state.viewAsPlayer
      ? "Visão Jogador"
      : activeCamp.is_owner
        ? "Mestre"
        : "Jogador";
  const badgeTone = !activeCamp ? "" : isPlayer ? "info" : "primary";

  if (nameEl) nameEl.textContent = displayName;
  if (badgeEl) {
    badgeEl.textContent = label;
    badgeEl.className = `account-role-label ${badgeTone}`.trim();
  }
  if (logoutBtn) logoutBtn.classList.remove("hidden");

  if (topMenu) topMenu.classList.remove("hidden");
  if (topName) topName.textContent = displayName;
  if (topPopName) topPopName.textContent = displayName;
  if (topRole) {
    topRole.textContent = label;
    topRole.className = `account-role-label ${badgeTone}`.trim();
  }
  syncTopThemeToggleLabel();
}

function renderAll() {
  if (isPlayerView() && (state.viewMode === "combat" || state.viewMode === "mechanics")) {
    state.viewMode = "scene";
  }
  if (state.viewMode !== "board") state.boardGameMode = false;
  const inCampaign = isCampaignViewMode(state.viewMode) && Boolean(state.activeCampaignId);
  document.body.classList.toggle("top-level-hub", !inCampaign);
  document.body.classList.toggle(
    "board-game-mode",
    state.viewMode === "board" && state.boardGameMode
  );
  renderAccountStrip();
  renderSidebar();
  syncBoardSounds();
  updateTopBreadcrumb();
  updateTopNavButtons();

  if (state.viewMode === "campaigns") {
    if (typeof renderCampaignsHubWorkspace === "function") renderCampaignsHubWorkspace();
  } else if (state.viewMode === "characters") {
    if (typeof renderPersonalCharactersWorkspace === "function") renderPersonalCharactersWorkspace();
  } else if (state.viewMode === "combat") {
    renderCombatWorkspace();
  } else if (state.viewMode === "npcs") {
    renderNpcsCatalogWorkspace();
  } else if (state.viewMode === "board") {
    renderBoardWorkspace();
  } else if (state.viewMode === "library") {
    if (typeof renderLibraryWorkspace === "function") renderLibraryWorkspace();
  } else if (state.viewMode === "rules") {
    renderRulesReferenceWorkspace();
  } else if (state.viewMode === "mechanics") {
    renderCampaignMechanicsWorkspace();
  } else if (state.viewMode === "sheets") {
    renderSheetsWorkspace();
  } else {
    renderWorkspace();
  }
  renderDicePanel();
}

function updateTopNavButtons() {
  const playerMode = isPlayerView();
  const camp = getActiveCampaign();
  const inCampaign = isCampaignViewMode(state.viewMode) && Boolean(camp);

  if ($("navCampaignsBtn")) {
    $("navCampaignsBtn").classList.toggle("primary", state.viewMode === "campaigns");
  }
  if ($("navCharactersBtn")) {
    $("navCharactersBtn").classList.toggle("primary", state.viewMode === "characters");
  }
  if ($("navLibraryBtn")) {
    $("navLibraryBtn").classList.toggle("primary", state.viewMode === "library");
  }
  if ($("navRulesBtn")) {
    $("navRulesBtn").classList.toggle("primary", state.viewMode === "rules");
  }
  if ($("toggleLeftSidebarBtn")) {
    $("toggleLeftSidebarBtn").classList.toggle("hidden", !inCampaign);
  }

  const subnav = $("campaignSubnavBar");
  if (subnav) {
    subnav.classList.toggle("hidden", !inCampaign);
    if (inCampaign && camp) {
      if ($("campaignSubnavTitle")) $("campaignSubnavTitle").textContent = camp.name;
      if ($("campaignSubnavSystem")) {
        $("campaignSubnavSystem").textContent = getCampaignSystemLabel(camp.system);
      }
      if ($("subnavShareBtn")) {
        $("subnavShareBtn").classList.toggle("hidden", !(camp.is_owner && !playerMode));
      }
    }
  }

  if ($("navSceneBtn")) $("navSceneBtn").classList.toggle("active", state.viewMode === "scene");
  if ($("navBoardBtn")) $("navBoardBtn").classList.toggle("active", state.viewMode === "board");
  if ($("navCombatBtn")) {
    $("navCombatBtn").classList.toggle("hidden", playerMode);
    $("navCombatBtn").classList.toggle("active", state.viewMode === "combat");
  }
  if ($("navNpcsBtn")) $("navNpcsBtn").classList.toggle("active", state.viewMode === "npcs");
  if ($("navMechanicsBtn")) {
    $("navMechanicsBtn").classList.toggle("hidden", playerMode);
    $("navMechanicsBtn").classList.toggle("active", state.viewMode === "mechanics");
  }
  if ($("navSheetsBtn")) $("navSheetsBtn").classList.toggle("active", state.viewMode === "sheets");
}

function updateTopBreadcrumb() {
  const el = $("topBreadcrumb");
  if (!el) return;
  if (state.viewMode === "campaigns") {
    el.textContent = "Escudo do Mestre · Campanhas";
    return;
  }
  if (state.viewMode === "characters") {
    el.textContent = "Meus Personagens";
    return;
  }
  if (state.viewMode === "library") {
    const activeLibSys = state.librarySystem || getActiveCampaignSystem();
    const sysLabel = typeof getCampaignSystemLabel === "function" ? getCampaignSystemLabel(activeLibSys) : "Ordem Paranormal II";
    el.textContent = `Biblioteca · ${sysLabel}`;
    return;
  }
  if (state.viewMode === "rules") {
    const activeRulesSys = state.rulesSystemOverride || getActiveCampaignSystem();
    const sysLabel = typeof getCampaignSystemLabel === "function" ? getCampaignSystemLabel(activeRulesSys) : "Ordem Paranormal II";
    el.textContent = `Regras · ${sysLabel}`;
    return;
  }
  const camp = getActiveCampaign();
  const scene = getActiveScene();
  if (!camp) {
    el.textContent = "Escudo do Mestre";
    return;
  }
  if (state.viewMode === "combat") {
    const activeCombat = typeof getActiveCampaignCombat === "function" ? getActiveCampaignCombat() : null;
    if (activeCombat) {
      const count = (activeCombat.participants || []).length;
      el.textContent = `${activeCombat.name} · Rodada ${activeCombat.round || 1} (${count})`;
    } else {
      el.textContent = "Combates da Campanha";
    }
    return;
  }
  if (state.viewMode === "npcs") {
    const count = getCampaignNpcs(camp.id).length;
    el.textContent = `NPCs & Criaturas (${count})`;
    return;
  }
  if (state.viewMode === "board") {
    const sceneName = state.boardMode === "map"
      ? state.scenes.find((candidate) => candidate.id === state.boardSceneId)?.title
      : null;
    el.textContent = `Tabuleiro${sceneName ? ` / ${sceneName}` : ""}`;
    return;
  }
  if (state.viewMode === "mechanics") {
    el.textContent = "Notas do Caso";
    return;
  }
  if (state.viewMode === "sheets") {
    const count = getCampaignAgents().length;
    const route = state.sheetRoute || { mode: "list" };
    if (route.mode === "wizard") {
      el.textContent = "Nova ficha assistida";
    } else if (route.mode === "print") {
      const ag = state.agents.find((a) => a.id === route.agentId);
      el.textContent = `Impressão A4${ag ? ` · ${ag.name}` : ""}`;
    } else if (route.mode === "edit") {
      const ag = state.agents.find((a) => a.id === route.agentId);
      el.textContent = `Ficha${ag ? ` · ${ag.name}` : ""}`;
    } else {
      el.textContent = `Personagens da Mesa (${count})`;
    }
    return;
  }
  el.textContent = scene ? scene.title : "Investigação";
}

function toggleSidebarSection(sectionKey) {
  const isCampaign = sectionKey === "campaign";
  const section = $(isCampaign ? "sidebarCampaignSection" : "sidebarScenesSection");
  const body = $(isCampaign ? "sidebarCampaignBody" : "sidebarScenesBody");
  const btn = $(isCampaign ? "toggleCampaignSectionBtn" : "toggleScenesSectionBtn");
  if (!section || !body) return;
  const willCollapse = !body.classList.contains("hidden");
  body.classList.toggle("hidden", willCollapse);
  section.classList.toggle("is-section-collapsed", willCollapse);
  if (btn) btn.setAttribute("aria-expanded", String(!willCollapse));
}

function toggleCampaignManagePanel(btnEl) {
  const panel = $("campaignManagePanel");
  const btn = btnEl || $("toggleCampaignManageBtn");
  if (!panel) return;
  const section = $("sidebarCampaignSection");
  const body = $("sidebarCampaignBody");
  const secBtn = $("toggleCampaignSectionBtn");
  if (body?.classList.contains("hidden")) {
    body.classList.remove("hidden");
    section?.classList.remove("is-section-collapsed");
    if (secBtn) secBtn.setAttribute("aria-expanded", "true");
  }
  const willOpen = panel.classList.contains("hidden");
  panel.classList.toggle("hidden", !willOpen);
  if (btn) {
    btn.classList.toggle("active", willOpen || Boolean(state.campaignFilter.trim()) || state.campaignSort !== "default");
    btn.setAttribute("aria-expanded", String(willOpen));
  }
}

function toggleSceneFilterPanel(btnEl) {
  const box = $("sceneFilterBox");
  const btn = btnEl || $("toggleSceneFilterBtn");
  if (!box) return;
  const section = $("sidebarScenesSection");
  const body = $("sidebarScenesBody");
  const secBtn = $("toggleScenesSectionBtn");
  if (body?.classList.contains("hidden")) {
    body.classList.remove("hidden");
    section?.classList.remove("is-section-collapsed");
    if (secBtn) secBtn.setAttribute("aria-expanded", "true");
  }
  const willOpen = box.classList.contains("hidden");
  box.classList.toggle("hidden", !willOpen);
  if (btn) {
    const hasFilter = Boolean(state.sceneFilter.trim()) || state.sceneSort !== "position";
    btn.classList.toggle("active", willOpen || hasFilter);
    btn.setAttribute("aria-expanded", String(willOpen));
  }
  if (willOpen) {
    $("sceneFilterInput")?.focus();
  }
}

function toggleSidebarDrawer(drawerId, btnEl) {
  const target = $(drawerId);
  if (!target) return;
  const managePanel = $("campaignManagePanel");
  if (managePanel?.classList.contains("hidden")) {
    managePanel.classList.remove("hidden");
    const manageBtn = $("toggleCampaignManageBtn");
    if (manageBtn) {
      manageBtn.classList.add("active");
      manageBtn.setAttribute("aria-expanded", "true");
    }
  }
  const allDrawers = ["campaignFilterDrawer", "campaignJsonDrawer", "playerJoinDrawer"];
  const willOpen = target.classList.contains("hidden");

  allDrawers.forEach((id) => {
    const d = $(id);
    if (d) d.classList.add("hidden");
  });
  if ($("toggleCampaignFilterBtn")) $("toggleCampaignFilterBtn").classList.remove("active");
  if ($("toggleCampaignJsonBtn")) $("toggleCampaignJsonBtn").classList.remove("active");
  if ($("toggleJoinCampaignBtn")) $("toggleJoinCampaignBtn").classList.remove("active");

  if (willOpen) {
    target.classList.remove("hidden");
    if (btnEl) btnEl.classList.add("active");
    const firstInput = target.querySelector("input");
    if (firstInput) firstInput.focus();
  }
}

function clearSceneFilter() {
  state.sceneFilter = "";
  const input = $("sceneFilterInput");
  if (input) input.value = "";
  renderSidebar();
}

function renderSidebar() {
  preserveScrollAround(() => {
    const select = $("campaignSelect");
    select.innerHTML = "";
    const filteredCamps = getFilteredCampaigns();
    const canCreateCampaign = !state.viewAsPlayer;

    const newCampBtn = $("newCampaignBtn");
    if (newCampBtn) {
      newCampBtn.classList.toggle("hidden", !canCreateCampaign);
    }

    const hasCampaignFilter = Boolean(state.campaignFilter.trim()) || state.campaignSort !== "default";
    const filterBtn = $("toggleCampaignFilterBtn");
    if (filterBtn) {
      filterBtn.classList.toggle("active", hasCampaignFilter || !($("campaignFilterDrawer")?.classList.contains("hidden")));
    }
    const manageBtn = $("toggleCampaignManageBtn");
    if (manageBtn) {
      const panelOpen = !($("campaignManagePanel")?.classList.contains("hidden"));
      manageBtn.classList.toggle("active", panelOpen || hasCampaignFilter);
      manageBtn.setAttribute("aria-expanded", String(panelOpen));
    }

    if (!filteredCamps.length) {
      select.innerHTML = `<option value="">${state.campaigns.length ? "Nenhuma no filtro" : "Nenhuma campanha"}</option>`;
    } else {
      if (!filteredCamps.some((c) => c.id === state.activeCampaignId)) {
        state.activeCampaignId = filteredCamps[0].id;
      }

      filteredCamps.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c.id;
        const sysShort = c.system === "dnd_2024" ? "D&D 2024" : "Ordem II";
        opt.textContent = `${c.name} · ${sysShort}${c.is_owner ? "" : " (Jogador)"}`;
        if (c.id === state.activeCampaignId) opt.selected = true;
        select.appendChild(opt);
      });
    }

    const activeCamp = getActiveCampaign();
    const canManageCamp = Boolean(activeCamp && activeCamp.is_owner && !isPlayerView());

    if ($("renameCampaignBtn")) {
      $("renameCampaignBtn").classList.toggle("hidden", !canManageCamp);
      $("renameCampaignBtn").disabled = !canManageCamp;
    }
    if ($("toggleCampaignJsonBtn")) {
      $("toggleCampaignJsonBtn").classList.toggle("hidden", !canManageCamp);
    }
    if ($("exportCampaignJsonBtn")) {
      $("exportCampaignJsonBtn").disabled = !canManageCamp;
    }
    if ($("deleteCampaignBtn")) {
      $("deleteCampaignBtn").classList.toggle("hidden", !canManageCamp);
      $("deleteCampaignBtn").disabled = !canManageCamp;
    }
    if ($("newSceneBtn")) {
      $("newSceneBtn").classList.toggle("hidden", !canManageCamp);
      $("newSceneBtn").disabled = !canManageCamp;
    }

    const inviteStrip = $("campaignInviteStrip");
    const inviteCodeText = $("campaignInviteCodeText");
    if (inviteStrip && inviteCodeText) {
      if (canManageCamp && activeCamp?.invite_code) {
        inviteStrip.classList.remove("hidden");
        inviteCodeText.textContent = activeCamp.invite_code;
      } else {
        inviteStrip.classList.add("hidden");
      }
    }

    const clearSceneBtn = $("clearSceneFilterBtn");
    if (clearSceneBtn) {
      clearSceneBtn.classList.toggle("hidden", !state.sceneFilter.trim());
    }
    const sceneFilterToggleBtn = $("toggleSceneFilterBtn");
    if (sceneFilterToggleBtn) {
      const hasSceneFilter = Boolean(state.sceneFilter.trim()) || state.sceneSort !== "position";
      const boxOpen = !($("sceneFilterBox")?.classList.contains("hidden"));
      sceneFilterToggleBtn.classList.toggle("active", boxOpen || hasSceneFilter);
      sceneFilterToggleBtn.setAttribute("aria-expanded", String(boxOpen));
    }

    const list = $("sceneList");
    list.innerHTML = "";
    const scenes = getFilteredCampaignScenes();
    const totalCampScenes = state.scenes.filter((s) => s.campaign_id === state.activeCampaignId).length;
    const countBadge = $("sceneCountBadge");
    if (countBadge) {
      countBadge.textContent = state.sceneFilter.trim()
        ? `${scenes.length}/${totalCampScenes}`
        : `${totalCampScenes}`;
    }

    const canReorder = canManageCamp && state.sceneSort === "position" && !state.sceneFilter.trim();

    if (!scenes.length) {
      list.innerHTML = `<div class="sidebar-empty-hint">
        ${state.activeCampaignId
          ? "Nenhuma cena nesta campanha."
          : "Crie uma campanha em + Nova ou entre por + Código."}
      </div>`;
      return;
    }

    scenes.forEach((s, index) => {
      const div = document.createElement("div");
      div.className = `scene-item ${s.id === state.activeSceneId ? "active" : ""}`;
      div.setAttribute("role", "button");
      div.setAttribute("tabindex", "0");
      const numLabel = String(index + 1).padStart(2, "0");
      div.innerHTML = `
        <span class="scene-index-badge mono">${numLabel}</span>
        <span class="scene-item-title" title="${esc(s.title)}">${esc(s.title)}</span>
        ${canManageCamp ? `
          <div class="scene-actions" onclick="event.stopPropagation()">
            ${canReorder ? `
              <button class="icon-btn" title="Subir cena" ${index === 0 ? "disabled" : ""} onclick="moveScene(${s.id}, -1)">↑</button>
              <button class="icon-btn" title="Descer cena" ${index === scenes.length - 1 ? "disabled" : ""} onclick="moveScene(${s.id}, 1)">↓</button>
            ` : ""}
            <button class="icon-btn danger" title="Excluir cena" onclick="deleteScene(${s.id})">✕</button>
          </div>
        ` : ""}
      `;
      const selectScene = () => {
        state.activeSceneId = s.id;
        state.activeStepId = null;
        if (state.viewMode !== "board") {
          state.viewMode = "scene";
        } else {
          state.boardSceneId = s.id;
        }
        cancelAllInlineForms(true);
        if (isCompactViewport()) {
          $("leftSidebar")?.classList.add("collapsed");
          updateLeftSidebarToggleButton();
        }
        renderAll();
        syncMobileDrawerBackdrop();
      };
      div.onclick = selectScene;
      div.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectScene();
        }
      };
      list.appendChild(div);
    });
  }, { keepSidebarScroll: true, keepSceneScroll: false, keepSheetsScroll: false, keepDiceScroll: false });
}

function toggleLeftSidebar() {
  const sb = $("leftSidebar");
  if (!sb) return;
  const isCollapsed = sb.classList.toggle("collapsed");
  if (!isCollapsed && isCompactViewport()) {
    $("diceSidebar")?.classList.add("collapsed");
  }
  updateLeftSidebarToggleButton();
  syncMobileDrawerBackdrop();
}

if (typeof window !== "undefined") {
  if (isCompactViewport()) {
    $("leftSidebar")?.classList.add("collapsed");
  }
  updateLeftSidebarToggleButton();
  syncMobileDrawerBackdrop();
  syncSheetRouteFromHash(false);
  window.addEventListener("hashchange", () => {
    syncSheetRouteFromHash(true);
  });
  document.addEventListener("click", (ev) => {
    const menu = $("topAccountMenu");
    if (menu && !menu.contains(ev.target)) {
      closeTopAccountMenu();
    }
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") closeTopAccountMenu();
  });
  let wasCompactViewport = isCompactViewport();
  window.addEventListener("resize", () => {
    const nowCompact = isCompactViewport();
    if (nowCompact && !wasCompactViewport) {
      $("leftSidebar")?.classList.add("collapsed");
      $("diceSidebar")?.classList.add("collapsed");
    }
    wasCompactViewport = nowCompact;
    syncMobileDrawerBackdrop();
    updateLeftSidebarToggleButton();
  });
}
