// =========================================================================
// PAINEL COMPACTO DE CAMPANHAS, CONVITES (LINK/CÓDIGO) & VÍNCULO DE FICHAS
// =========================================================================
const PENDING_INVITE_STORAGE_KEY = "escudo_pending_invite_code";

function readPendingInviteCode() {
  try {
    return String(sessionStorage.getItem(PENDING_INVITE_STORAGE_KEY) || "").trim().toUpperCase();
  } catch {
    return String(state.pendingInviteCode || "").trim().toUpperCase();
  }
}

function savePendingInviteCode(raw) {
  const clean = typeof extractInviteCodeClient === "function"
    ? extractInviteCodeClient(raw)
    : String(raw || "").trim().toUpperCase();
  state.pendingInviteCode = clean;
  try {
    if (clean) sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, clean);
    else sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
  } catch {
    // ignora storage bloqueado
  }
  syncAuthInviteBanner();
  return clean;
}

function clearPendingInviteCode() {
  savePendingInviteCode("");
}

function capturePendingInviteFromUrl() {
  if (typeof window === "undefined") return "";
  try {
    const url = new URL(window.location.href);
    const raw =
      url.searchParams.get("convite") ||
      url.searchParams.get("invite") ||
      "";
    if (!raw) return readPendingInviteCode();
    const code = savePendingInviteCode(raw);
    url.searchParams.delete("convite");
    url.searchParams.delete("invite");
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(null, "", nextUrl || "/");
    return code;
  } catch {
    return readPendingInviteCode();
  }
}

function syncAuthInviteBanner() {
  const el = $("authInviteNotice");
  if (!el) return;
  const code = readPendingInviteCode();
  if (code) {
    el.classList.remove("hidden");
    el.textContent = `Você foi convidado para uma mesa (código ${code}). Entre ou crie sua conta para aceitar.`;
  } else {
    el.classList.add("hidden");
    el.textContent = "";
  }
}

function getPersonalAgents() {
  return (state.agents || []).filter((a) => Boolean(a && a.is_mine));
}

function openCampaignWorkspace(campaignId, subView = "scene") {
  const target = (state.campaigns || []).find((c) => c.id === Number(campaignId));
  if (!target) return;
  state.activeCampaignId = target.id;
  const campScenes = state.scenes.filter((s) => s.campaign_id === target.id);
  if (!campScenes.some((s) => s.id === state.activeSceneId)) {
    state.activeSceneId = campScenes.length ? campScenes[0].id : null;
  }
  state.activeStepId = null;
  state.rulesSystemOverride = null;
  state.notesAddingCategory = null;
  state.notesEditingItemId = null;
  state.boardMode = "overview";
  state.boardSelection = null;
  if (subView === "sheets") {
    state.sheetContextMode = "campaign";
    state.sheetRoute = { mode: "list", agentId: null, step: null };
  }
  setMainView(subView);
}

function renameCampaignFromHub(campaignId) {
  state.activeCampaignId = Number(campaignId);
  if ($("renameCampaignBtn")) {
    $("renameCampaignBtn").click();
  }
}

function exportCampaignFromHub(campaignId) {
  state.activeCampaignId = Number(campaignId);
  if (typeof exportCampaignJson === "function") {
    exportCampaignJson();
  }
}

function deleteCampaignFromHub(campaignId) {
  state.activeCampaignId = Number(campaignId);
  if ($("deleteCampaignBtn")) {
    $("deleteCampaignBtn").click();
  }
}

function showHubMessage(message, tone = "info") {
  const el = $("hubJoinFeedback");
  if (!el) return;
  if (!message) {
    el.classList.add("hidden");
    el.textContent = "";
    return;
  }
  el.className = `hub-inline-feedback is-${tone}`;
  el.textContent = message;
}

function renderCampaignsHubWorkspace() {
  const main = $("mainWorkspace");
  if (!main) return;
  const activeEl = typeof document !== "undefined" ? document.activeElement : null;
  const restoreFilterFocus = activeEl && activeEl.classList?.contains("hub-search-input")
    ? { start: activeEl.selectionStart, end: activeEl.selectionEnd }
    : null;

  preserveScrollAround(() => {
    const campaigns = getFilteredCampaigns();
    const myChars = getPersonalAgents();
    const campNameById = new Map((state.campaigns || []).map((c) => [c.id, c.name]));

    const renderCampCard = (camp) => {
      const sysLabel = getCampaignSystemLabel(camp.system);
      const sceneCount = (state.scenes || []).filter((s) => s.campaign_id === camp.id).length;
      const roleLabel = camp.is_owner ? "Mestre" : "Jogador";
      const isActive = camp.id === state.activeCampaignId;
      return `
        <article class="hub-camp-card ${isActive ? "is-active" : ""}">
          <div class="hub-camp-head">
            <div class="hub-camp-title-wrap">
              <h3 class="hub-camp-title">${esc(camp.name)}</h3>
              <div class="hub-camp-meta">
                <span class="mono">${esc(sysLabel)}</span>
                <span aria-hidden="true">·</span>
                <span>${esc(roleLabel)}</span>
                <span aria-hidden="true">·</span>
                <span class="mono tabular">${sceneCount} ${sceneCount === 1 ? "cena" : "cenas"}</span>
              </div>
            </div>
            ${camp.is_owner ? `
              <button
                type="button"
                class="icon-btn"
                title="Link e código de convite"
                onclick="event.stopPropagation(); openCampaignShareModal(${camp.id})"
              >Convite</button>
            ` : ""}
          </div>
          <div class="hub-camp-actions">
            <button type="button" class="primary" onclick="openCampaignWorkspace(${camp.id}, 'scene')">Abrir campanha</button>
            <button type="button" class="icon-btn" onclick="openCampaignWorkspace(${camp.id}, 'board')">Tabuleiro</button>
            ${camp.is_owner ? `
              <button type="button" class="icon-btn" onclick="openCampaignWorkspace(${camp.id}, 'npcs')">NPCs</button>
              <button type="button" class="icon-btn" title="Renomear campanha" onclick="event.stopPropagation(); renameCampaignFromHub(${camp.id})">Renomear</button>
              <button type="button" class="icon-btn" title="Exportar cópia da campanha" onclick="event.stopPropagation(); exportCampaignFromHub(${camp.id})">Exportar</button>
              <button type="button" class="icon-btn danger" title="Excluir campanha" onclick="event.stopPropagation(); deleteCampaignFromHub(${camp.id})">Excluir</button>
            ` : ""}
          </div>
        </article>
      `;
    };

    const renderCharMini = (ag) => {
      const sys = typeof getAgentSystemClient === "function"
        ? getAgentSystemClient(ag, "ordem_v2")
        : "ordem_v2";
      const sysLabel = sys === "dnd_2024" ? "D&D 2024" : "Ordem II";
      const campName = ag.campaign_id ? (campNameById.get(ag.campaign_id) || "Campanha") : "Sem campanha";
      return `
        <div class="hub-char-row" role="button" tabindex="0" onclick="openPersonalCharacterSheet(${ag.id})" onkeydown="if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openPersonalCharacterSheet(${ag.id}); }">
          <div class="hub-char-avatar" style="border-color:${esc(ag.accent_color || "var(--primary)")}">
            ${ag.portrait_data
              ? `<img src="${esc(ag.portrait_data)}" alt="${esc(ag.name)}" />`
              : `<span class="mono">${esc(getAgentInitials(ag.name))}</span>`}
          </div>
          <div class="hub-char-info">
            <strong>${esc(ag.name)}</strong>
            <span class="mono">${esc(sysLabel)} · ${esc(campName)}</span>
          </div>
          <span class="hub-char-arrow" aria-hidden="true">→</span>
        </div>
      `;
    };

    main.innerHTML = `
      <div class="hub-shell">
        <header class="hub-topbar">
          <div>
            <h2 class="hub-heading">Campanhas</h2>
            <p class="hub-subheading">Escolha uma mesa, entre com código ou link de convite ou prepare seus personagens.</p>
          </div>
          <div class="hub-top-actions">
            <button type="button" class="icon-btn" onclick="openImportCampaignModal()">↓ Importar campanha</button>
            <button type="button" class="primary" onclick="createCampaign()">+ Nova campanha</button>
          </div>
        </header>

        <div class="hub-grid">
          <section class="hub-main-col" aria-label="Minhas campanhas">
            <div class="hub-section-head">
              <h3>Suas mesas <span class="mono tabular">${campaigns.length}</span></h3>
              ${state.campaigns.length > 3 ? `
                <input
                  type="search"
                  class="hub-search-input"
                  placeholder="Filtrar mesas..."
                  aria-label="Filtrar mesas"
                  value="${esc(state.campaignFilter || "")}"
                  oninput="state.campaignFilter = this.value; renderCampaignsHubWorkspace();"
                />
              ` : ""}
            </div>

            ${campaigns.length === 0 ? `
              <div class="hub-empty-card">
                <strong>Nenhuma campanha ainda</strong>
                <p>Crie sua primeira mesa como Mestre ou cole um código/link de convite ao lado para entrar como Jogador.</p>
                <button type="button" class="primary" onclick="createCampaign()">+ Criar campanha</button>
              </div>
            ` : `
              <div class="hub-camp-grid">
                ${campaigns.map(renderCampCard).join("")}
              </div>
            `}
          </section>

          <aside class="hub-side-col" aria-label="Entrar e Personagens">
            <section class="hub-card hub-join-card">
              <div class="hub-card-head">
                <h3>Entrar por convite</h3>
                <span class="hub-card-hint">Código ou link</span>
              </div>
              <p class="hub-card-desc">Cole o código de 8 caracteres ou o link completo enviado pelo Mestre.</p>
              <form class="hub-join-form" onsubmit="submitHubInvitePreview(event)">
                <input
                  id="hubInviteCodeInput"
                  type="text"
                  class="mono"
                  placeholder="AB12CD34 ou https://..."
                  aria-label="Código ou link de convite da campanha"
                  value="${esc(readPendingInviteCode())}"
                />
                <button type="submit" class="primary">Entrar</button>
              </form>
              <div id="hubJoinFeedback" class="hub-inline-feedback hidden" role="alert"></div>
            </section>

            <section class="hub-card hub-chars-card">
              <div class="hub-card-head">
                <h3>Meus personagens <span class="mono tabular">${myChars.length}</span></h3>
                <button type="button" class="icon-btn" onclick="setMainView('characters')">Ver todos</button>
              </div>
              ${myChars.length === 0 ? `
                <p class="hub-card-desc">Crie um personagem avulso antes de entrar em uma mesa e vincule quando aceitar o convite.</p>
              ` : `
                <div class="hub-char-list">
                  ${myChars.slice(0, 4).map(renderCharMini).join("")}
                </div>
              `}
              <div class="hub-chars-footer">
                <button type="button" class="icon-btn" onclick="startPersonalCharacterWizard('ordem_v2')">+ Ordem II</button>
                <button type="button" class="icon-btn" onclick="startPersonalCharacterWizard('dnd_2024')">+ D&amp;D 2024</button>
              </div>
            </section>
          </aside>
        </div>
      </div>
    `;
    if (restoreFilterFocus) {
      const nextInput = main.querySelector(".hub-search-input");
      if (nextInput) {
        nextInput.focus();
        try {
          nextInput.setSelectionRange(restoreFilterFocus.start ?? nextInput.value.length, restoreFilterFocus.end ?? nextInput.value.length);
        } catch {}
      }
    }
  }, { keepSceneScroll: true, keepSheetsScroll: true, keepSidebarScroll: false, keepDiceScroll: false });
}

async function submitHubInvitePreview(event) {
  if (event) event.preventDefault();
  const input = $("hubInviteCodeInput");
  const raw = input ? input.value : "";
  await openInvitePreviewModal(raw, "hubJoinFeedback");
}

async function openInvitePreviewModal(rawCodeOrUrl, feedbackElId = "") {
  const code = typeof extractInviteCodeClient === "function"
    ? extractInviteCodeClient(rawCodeOrUrl)
    : String(rawCodeOrUrl || "").trim().toUpperCase();
  if (!code) {
    if (feedbackElId && $(feedbackElId)) {
      showHubMessage("Informe um código ou link de convite válido.", "error");
    } else {
      renderInviteModalError("Informe um código ou link de convite válido.");
    }
    return;
  }

  try {
    showHubMessage("", "info");
    const preview = await api("/api/campaigns/preview_invite", "POST", { invite_code: code });
    state.inviteModalData = {
      ...preview,
      selectedAgentId: "",
      error: "",
      submitting: false
    };
    renderInviteJoinModal();
  } catch (error) {
    const msg = error?.message || "Não foi possível validar o convite.";
    if (feedbackElId && $(feedbackElId)) {
      showHubMessage(msg, "error");
    } else {
      renderInviteModalError(msg);
    }
  }
}

function renderInviteModalError(message) {
  const modal = $("inviteJoinModal");
  if (!modal) return;
  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");
  modal.innerHTML = `
    <div class="hub-modal-card" role="dialog" aria-modal="true" aria-labelledby="inviteModalTitle">
      <div class="hub-modal-head">
        <h3 id="inviteModalTitle">Convite não encontrado</h3>
        <button type="button" class="icon-btn" onclick="closeInviteJoinModal()" aria-label="Fechar">✕</button>
      </div>
      <p class="hub-inline-feedback is-error">${esc(message)}</p>
      <div class="hub-modal-actions">
        <button type="button" class="primary" onclick="closeInviteJoinModal()">Fechar</button>
      </div>
    </div>
  `;
}

function renderInviteJoinModal() {
  const modal = $("inviteJoinModal");
  const info = state.inviteModalData;
  if (!modal || !info) return;

  const sysLabel = getCampaignSystemLabel(info.system);
  const compatibleChars = typeof filterDetachedCompatibleAgents === "function"
    ? filterDetachedCompatibleAgents(state.agents || [], info.system)
    : [];

  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");
  modal.innerHTML = `
    <div class="hub-modal-card" role="dialog" aria-modal="true" aria-labelledby="inviteModalTitle">
      <div class="hub-modal-head">
        <div>
          <span class="hub-modal-kicker mono">Convite para Mesa</span>
          <h3 id="inviteModalTitle">${esc(info.campaign_name)}</h3>
        </div>
        <button type="button" class="icon-btn" onclick="closeInviteJoinModal()" aria-label="Fechar">✕</button>
      </div>

      <div class="hub-invite-summary">
        <div class="hub-summary-row">
          <span>Sistema</span>
          <strong class="mono">${esc(sysLabel)}</strong>
        </div>
        <div class="hub-summary-row">
          <span>Código</span>
          <strong class="mono">${esc(info.invite_code)}</strong>
        </div>
        <div class="hub-summary-row">
          <span>Seu papel</span>
          <strong>${info.is_owner ? "Mestre (sua mesa)" : info.already_member ? "Já participa" : "Jogador convidado"}</strong>
        </div>
      </div>

      ${!info.is_owner ? `
        <div class="hub-modal-field">
          <label for="inviteAgentSelect">Vincular personagem avulso de ${esc(sysLabel)} (opcional)</label>
          <select
            id="inviteAgentSelect"
            onchange="if (state.inviteModalData) state.inviteModalData.selectedAgentId = this.value"
          >
            <option value="">Entrar sem vincular agora</option>
            ${compatibleChars.map((ag) => `
              <option value="${ag.id}" ${String(info.selectedAgentId) === String(ag.id) ? "selected" : ""}>
                ${esc(ag.name)}
              </option>
            `).join("")}
          </select>
          <p class="hub-field-hint">
            ${compatibleChars.length === 0
              ? `Você ainda não tem personagens avulsos de ${esc(sysLabel)}. Pode criar um na aba Personagens e vincular depois.`
              : "Cada personagem fica vinculado a uma campanha por vez."}
          </p>
        </div>
      ` : ""}

      ${info.error ? `<div class="hub-inline-feedback is-error" role="alert">${esc(info.error)}</div>` : ""}

      <div class="hub-modal-actions">
        <button type="button" class="icon-btn" onclick="closeInviteJoinModal()">Cancelar</button>
        ${info.is_owner ? `
          <button type="button" class="primary" onclick="closeInviteJoinModal(); openCampaignWorkspace(${info.campaign_id}, 'scene')">Abrir minha mesa</button>
        ` : `
          <button
            type="button"
            class="primary"
            ${info.submitting ? "disabled" : ""}
            onclick="confirmJoinCampaignFromModal()"
          >${info.submitting ? "Entrando..." : info.already_member ? "Confirmar e abrir" : "Entrar na campanha"}</button>
        `}
      </div>
    </div>
  `;
}

function closeInviteJoinModal() {
  state.inviteModalData = null;
  const modal = $("inviteJoinModal");
  if (modal) {
    modal.classList.add("hidden");
    modal.setAttribute("aria-hidden", "true");
    modal.innerHTML = "";
  }
}

async function confirmJoinCampaignFromModal() {
  const info = state.inviteModalData;
  if (!info || info.submitting) return;
  info.submitting = true;
  info.error = "";
  renderInviteJoinModal();
  try {
    const payload = { invite_code: info.invite_code };
    if (info.selectedAgentId) {
      payload.agent_id = Number(info.selectedAgentId);
    }
    const res = await api("/api/campaigns/join", "POST", payload);
    clearPendingInviteCode();
    closeInviteJoinModal();
    await loadAllData();
    if (res && res.campaign_id) {
      openCampaignWorkspace(res.campaign_id, res.linked_agent_id ? "sheets" : "scene");
    }
  } catch (error) {
    info.submitting = false;
    info.error = error?.message || "Não foi possível entrar na campanha.";
    renderInviteJoinModal();
  }
}

function openCampaignShareModal(campaignId) {
  const camp = (state.campaigns || []).find((c) => c.id === Number(campaignId));
  if (!camp || !camp.is_owner || !camp.invite_code) return;
  state.shareModalCampaignId = camp.id;
  const modal = $("inviteJoinModal");
  if (!modal) return;
  const link = typeof buildCampaignInviteUrl === "function"
    ? buildCampaignInviteUrl(window.location.origin, camp.invite_code)
    : `${window.location.origin}/?convite=${camp.invite_code}`;

  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");
  modal.innerHTML = `
    <div class="hub-modal-card" role="dialog" aria-modal="true" aria-labelledby="shareModalTitle">
      <div class="hub-modal-head">
        <div>
          <span class="hub-modal-kicker mono">Convidar Jogadores</span>
          <h3 id="shareModalTitle">${esc(camp.name)}</h3>
        </div>
        <button type="button" class="icon-btn" onclick="closeInviteJoinModal()" aria-label="Fechar">✕</button>
      </div>

      <p class="hub-card-desc">Envie o link ou o código para seus jogadores. Eles entram com a própria conta e podem vincular um personagem de <strong>${esc(getCampaignSystemLabel(camp.system))}</strong>.</p>

      <div class="hub-modal-field">
        <label>Link direto de convite</label>
        <div class="hub-copy-row">
          <input id="shareModalLinkInput" type="text" class="mono" readonly value="${esc(link)}" onclick="this.select()" />
          <button id="shareCopyLinkBtn" type="button" class="primary" onclick="copyTextWithButtonFeedback('${esc(link)}', 'shareCopyLinkBtn', 'Copiar link')">Copiar link</button>
        </div>
      </div>

      <div class="hub-modal-field">
        <label>Código curto</label>
        <div class="hub-copy-row">
          <input id="shareModalCodeInput" type="text" class="mono" readonly value="${esc(camp.invite_code)}" onclick="this.select()" />
          <button id="shareCopyCodeBtn" type="button" class="icon-btn" onclick="copyTextWithButtonFeedback('${esc(camp.invite_code)}', 'shareCopyCodeBtn', 'Copiar código')">Copiar código</button>
        </div>
      </div>

      <div class="hub-modal-actions hub-modal-actions-split">
        <button type="button" class="icon-btn danger" onclick="rotateShareModalInvite(${camp.id})">↻ Gerar novo código</button>
        <button type="button" class="icon-btn" onclick="closeInviteJoinModal()">Fechar</button>
      </div>
    </div>
  `;
}

async function copyTextWithButtonFeedback(text, btnId, defaultLabel) {
  const btn = btnId ? $(btnId) : null;
  try {
    await navigator.clipboard.writeText(text);
    if (btn) {
      btn.textContent = "Copiado!";
      window.setTimeout(() => {
        if ($(btnId)) $(btnId).textContent = defaultLabel;
      }, 1600);
    }
  } catch {
    const temp = document.createElement("input");
    temp.value = text;
    document.body.appendChild(temp);
    temp.select();
    try { document.execCommand("copy"); } catch {}
    document.body.removeChild(temp);
    if (btn) {
      btn.textContent = "Copiado!";
      window.setTimeout(() => {
        if ($(btnId)) $(btnId).textContent = defaultLabel;
      }, 1600);
    }
  }
}

async function copyCampaignInviteLink(campaignId) {
  const camp = campaignId
    ? (state.campaigns || []).find((c) => c.id === Number(campaignId))
    : getActiveCampaign();
  if (!camp || !camp.invite_code) return;
  const link = typeof buildCampaignInviteUrl === "function"
    ? buildCampaignInviteUrl(window.location.origin, camp.invite_code)
    : `${window.location.origin}/?convite=${camp.invite_code}`;
  await copyTextWithButtonFeedback(link, "copyInviteLinkBtn", "Link");
}

async function rotateShareModalInvite(campaignId) {
  const camp = (state.campaigns || []).find((c) => c.id === Number(campaignId));
  if (!camp) return;
  if (!(await confirmAction("Gerar um novo código invalidará o link e o código anteriores para novos acessos. Continuar?"))) {
    return;
  }
  const res = await api(`/api/campaigns/${camp.id}/rotate_invite`, "POST", {});
  if (res && res.invite_code) {
    camp.invite_code = res.invite_code;
    renderSidebar();
    openCampaignShareModal(camp.id);
  }
}

async function linkCharacterToCampaign(agentId, campaignId) {
  const numericCampId = Number(campaignId);
  if (!numericCampId) return;
  try {
    await api(`/api/agents/${agentId}/link_campaign`, "POST", { campaign_id: numericCampId });
    await loadAllData();
  } catch (error) {
    notifyUser?.(error?.message || "Não foi possível vincular o personagem.", "error");
  }
}

async function unlinkCharacterFromCampaign(agentId) {
  const ag = (state.agents || []).find((a) => a.id === agentId);
  if (!ag) return;
  if (!(await confirmAction(`Desvincular "${ag.name}" da campanha atual? A ficha continuará salva em Meus Personagens e o token desta cena será removido.`))) {
    return;
  }
  try {
    await api(`/api/agents/${agentId}/unlink_campaign`, "POST", {});
    await loadAllData();
  } catch (error) {
    notifyUser?.(error?.message || "Não foi possível desvincular o personagem.", "error");
  }
}

function openPersonalCharacterSheet(agentId) {
  state.sheetContextMode = "personal";
  state.viewMode = "characters";
  navigateSheetHash(`#meus-personagens/${agentId}`);
}

function startPersonalCharacterWizard(system) {
  state.sheetContextMode = "personal";
  state.newCharacterSystem = system === "dnd_2024" ? "dnd_2024" : "ordem_v2";
  state.viewMode = "characters";
  resetSheetWizardDraft(state.newCharacterSystem, true);
  navigateSheetHash("#meus-personagens/nova/conceito");
}

function openNewCharacterModal(defaultSystem = null) {
  if (typeof document === "undefined" || !document.body) return;
  const existing = document.getElementById("newCharacterModalOverlay");
  if (existing) existing.remove();
  const sys = defaultSystem === "dnd_2024" ? "dnd_2024" : "ordem_v2";

  const overlay = document.createElement("div");
  overlay.id = "newCharacterModalOverlay";
  overlay.className = "app-modal-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.innerHTML = `
    <div class="app-modal-card" style="max-width:480px;">
      <div class="app-modal-header">
        <div>
          <h3>Novo personagem</h3>
          <p class="app-modal-sub">Escolha o sistema e como deseja começar a ficha.</p>
        </div>
        <button type="button" class="icon-btn" id="closeNewCharModalBtn" aria-label="Fechar">✕</button>
      </div>
      <div class="app-modal-form">
        <div class="app-modal-field">
          <label>Sistema</label>
          <div class="system-option-grid">
            <button type="button" class="system-option-card ${sys === "ordem_v2" ? "is-selected" : ""}" data-char-sys="ordem_v2">
              <strong>Ordem Paranormal II</strong>
              <span>Atributos em dados (d4–d20), 20 perícias, PV/PD e rituais.</span>
            </button>
            <button type="button" class="system-option-card ${sys === "dnd_2024" ? "is-selected" : ""}" data-char-sys="dnd_2024">
              <strong>D&amp;D 2024</strong>
              <span>Classes, espécies, antecedentes, talentos de origem e magias.</span>
            </button>
          </div>
        </div>
        <div class="app-modal-actions" style="justify-content:space-between;flex-wrap:wrap;">
          <button type="button" class="icon-btn" id="createCharBlankBtn">Criar ficha em branco</button>
          <button type="button" class="primary" id="createCharWizardBtn">Criar com assistente guiado</button>
        </div>
      </div>
    </div>
  `;

  let selectedSystem = sys;
  const close = () => {
    document.removeEventListener("keydown", onKey);
    overlay.remove();
  };
  const onKey = (ev) => { if (ev.key === "Escape") close(); };

  overlay.addEventListener("click", (ev) => { if (ev.target === overlay) close(); });
  overlay.querySelector("#closeNewCharModalBtn")?.addEventListener("click", close);
  overlay.querySelectorAll("[data-char-sys]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedSystem = btn.getAttribute("data-char-sys") || "ordem_v2";
      overlay.querySelectorAll("[data-char-sys]").forEach((b) => {
        b.classList.toggle("is-selected", b === btn);
      });
    });
  });
  overlay.querySelector("#createCharBlankBtn")?.addEventListener("click", () => {
    close();
    createQuickPersonalBlankSheet(selectedSystem);
  });
  overlay.querySelector("#createCharWizardBtn")?.addEventListener("click", () => {
    close();
    startPersonalCharacterWizard(selectedSystem);
  });

  document.addEventListener("keydown", onKey);
  document.body.appendChild(overlay);
  overlay.querySelector("#createCharWizardBtn")?.focus();
}

function renderPersonalCharactersWorkspace() {
  const main = $("mainWorkspace");
  if (!main) return;
  state.sheetContextMode = "personal";

  preserveScrollAround(() => {
    const route = state.sheetRoute || { mode: "list", agentId: null, step: null };
    if (route.mode === "wizard") {
      renderSheetWizardView(main, route.step || "conceito");
      return;
    }
    if (route.mode === "print") {
      const agent = getPersonalAgents().find((a) => a.id === route.agentId)
        || (state.agents || []).find((a) => a.id === route.agentId);
      if (!agent) {
        renderSheetNotFound(main);
        return;
      }
      renderSheetPrintView(main, agent);
      return;
    }
    if (route.mode === "edit") {
      const agent = getPersonalAgents().find((a) => a.id === route.agentId)
        || (state.agents || []).find((a) => a.id === route.agentId);
      if (!agent) {
        renderSheetNotFound(main);
        return;
      }
      renderSheetEditorView(main, agent);
      return;
    }

    const myChars = getPersonalAgents();
    const campById = new Map((state.campaigns || []).map((c) => [c.id, c]));

    main.innerHTML = `
      <div class="sheets-shell hub-personal-chars">
        <header class="sheets-topbar">
          <div class="sheets-title-group">
            <h2 class="sheets-heading">Meus Personagens</h2>
            <span class="sheets-sys-meta mono"><span class="tabular">${myChars.length}</span> ${myChars.length === 1 ? "personagem" : "personagens"}</span>
          </div>
          <div class="sheets-top-actions">
            <button type="button" class="primary" onclick="openNewCharacterModal()">+ Novo personagem</button>
          </div>
        </header>

        <div class="sheets-scroll-body">
          ${myChars.length === 0 ? `
            <div class="empty-state sheets-empty-state">
              <h2>Nenhum personagem ainda</h2>
              <p>Crie fichas desassociadas de campanha para preparar seus personagens antes de aceitar um convite. Você pode vinculá-los a uma mesa por vez.</p>
              <div class="sheets-empty-actions">
                <button type="button" class="primary" onclick="openNewCharacterModal()">+ Novo personagem</button>
              </div>
            </div>
          ` : `
            <div class="sheets-roster-grid">
              ${myChars.map((agent) => {
                const d = parseAgentData(agent.data_json);
                const isDnd = d.system === "dnd_2024";
                const sysKey = isDnd ? "dnd_2024" : "ordem_v2";
                const cat = getDndCatalogObject();
                const dndDerived = isDnd ? computeDndSheetDerived(d, cat) : null;
                const stat1Val = isDnd
                  ? `${d.hpCurrent || d.hpMax || dndDerived.suggestedMaxHp}/${d.hpMax || dndDerived.suggestedMaxHp}`
                  : `${d.pvAtual || d.pvMax || "12"}/${d.pvMax || "12"}`;
                const stat2Label = isDnd ? "CA" : "PD";
                const stat2Val = isDnd
                  ? `${d.ac || dndDerived.suggestedAc}`
                  : `${d.pdAtual || d.pdMax || "10"}/${d.pdMax || "10"}`;
                const linkedCamp = agent.campaign_id ? campById.get(agent.campaign_id) : null;
                const compatibleCampaigns = (state.campaigns || []).filter(
                  (c) => normalizeClientCampaignSystem(c.system) === sysKey
                );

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
                        <div class="sheet-roster-owner mono">
                          ${linkedCamp ? `Mesa: ${esc(linkedCamp.name)}` : "Avulso (sem campanha)"}
                        </div>
                      </div>
                    </div>

                    <div class="sheet-roster-stats tabular">
                      <div class="sheet-roster-stat">
                        <span>PV</span>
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

                    <div class="char-link-bar">
                      ${linkedCamp ? `
                        <button type="button" class="icon-btn" onclick="openCampaignWorkspace(${linkedCamp.id}, 'sheets')">Abrir mesa</button>
                        <button type="button" class="icon-btn danger" onclick="unlinkCharacterFromCampaign(${agent.id})">Desvincular</button>
                      ` : compatibleCampaigns.length > 0 ? `
                        <select
                          class="char-link-select"
                          aria-label="Vincular ${esc(agent.name)} a uma campanha"
                          onchange="if (this.value) linkCharacterToCampaign(${agent.id}, this.value)"
                        >
                          <option value="">Vincular a uma campanha...</option>
                          ${compatibleCampaigns.map((c) => `
                            <option value="${c.id}">${esc(c.name)}</option>
                          `).join("")}
                        </select>
                      ` : `
                        <span class="char-link-hint">Entre em uma mesa de ${isDnd ? "D&amp;D 2024" : "Ordem II"} para vincular</span>
                      `}
                    </div>

                    <div class="sheet-roster-actions">
                      <button type="button" class="primary" onclick="openPersonalCharacterSheet(${agent.id})">Editar</button>
                      <button type="button" class="icon-btn" onclick="state.sheetContextMode='personal'; navigateSheetHash('#meus-personagens/${agent.id}/imprimir')">PDF A4</button>
                      <button type="button" class="icon-btn danger" onclick="deleteAgentSheet(${agent.id})">Excluir</button>
                    </div>
                  </article>
                `;
              }).join("")}
            </div>
          `}
        </div>
      </div>
    `;
  }, { keepSceneScroll: true, keepSheetsScroll: true, keepSidebarScroll: false, keepDiceScroll: false });
}

async function createQuickPersonalBlankSheet(system) {
  const sys = system === "dnd_2024" ? "dnd_2024" : "ordem_v2";
  const count = getPersonalAgents().length;
  const preset = SHEET_COLOR_PRESETS[count % SHEET_COLOR_PRESETS.length];
  const data = sys === "dnd_2024" ? createDefaultDndAgentData() : createDefaultAgentData();
  const res = await api("/api/agents", "POST", {
    campaign_id: null,
    name: sys === "dnd_2024" ? `Personagem ${count + 1}` : `Agente ${count + 1}`,
    accent_color: preset.accent,
    soft_color: preset.soft,
    portrait_data: "",
    data_json: data
  });
  await loadAllData();
  if (res && res.id) openPersonalCharacterSheet(res.id);
}
