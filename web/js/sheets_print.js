// =========================================================================
// VISUALIZAÇÃO INDEPENDENTE DE IMPRESSÃO / PDF A4
// Frente: Ficha completa · Verso: Anotações · Página 3 (automática): Compêndio
// =========================================================================
function toggleA4PortraitColorMode() {
  state.sheetPrintColorPortrait = !state.sheetPrintColorPortrait;
  const root = document.querySelector(".a4-print-sheet-root");
  if (root) {
    root.classList.toggle("is-color-portrait", Boolean(state.sheetPrintColorPortrait));
  }
  const btn = document.getElementById("a4ColorToggleBtn");
  if (btn) {
    btn.textContent = state.sheetPrintColorPortrait ? "Retrato: Colorido" : "Retrato: P&B";
    btn.setAttribute("aria-pressed", String(Boolean(state.sheetPrintColorPortrait)));
  }
}

function renderSheetPrintView(main, agent) {
  const d = parseAgentData(agent.data_json);
  const isDnd = d.system === "dnd_2024";
  const sysLabel = isDnd ? "D&D 2024" : "Ordem Paranormal II";
  const plan = typeof planA4PrintPages === "function"
    ? planA4PrintPages(d, isDnd)
    : { totalPages: 2, needsCompendiumPage: false };
  const totalPages = plan.totalPages || 2;
  const backHash = state.sheetContextMode === "personal"
    ? `#meus-personagens/${agent.id}`
    : `#ficha/${agent.id}`;

  const frontHtml = isDnd
    ? renderA4FrontDnd(agent, d, totalPages, plan.needsCompendiumPage)
    : renderA4FrontOrdem(agent, d, totalPages, plan.needsCompendiumPage);
  const backHtml = renderA4BackNotes(agent, d, sysLabel, totalPages);
  const compendiumHtml = plan.needsCompendiumPage
    ? renderA4CompendiumPage(agent, d, isDnd, sysLabel, totalPages)
    : "";

  main.innerHTML = `
    <div class="a4-print-workspace">
      <div class="a4-print-toolbar no-print">
        <div class="a4-print-toolbar-left">
          <button type="button" class="icon-btn" onclick="navigateSheetHash('${backHash}')">← Voltar para edição</button>
          <span class="a4-print-title"><strong>${esc(agent.name)}</strong> · ${esc(sysLabel)} · ${totalPages} páginas A4</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <button
            id="a4ColorToggleBtn"
            type="button"
            class="icon-btn"
            aria-pressed="${Boolean(state.sheetPrintColorPortrait)}"
            onclick="toggleA4PortraitColorMode()"
            title="Alternar retrato entre preto e branco (economia de tinta) ou colorido (PDF digital)"
          >${state.sheetPrintColorPortrait ? "Retrato: Colorido" : "Retrato: P&amp;B"}</button>
          <button type="button" class="primary" onclick="window.print()">Imprimir / Salvar PDF A4</button>
        </div>
      </div>

      <div class="a4-print-scroll">
        <div class="a4-print-sheet-root ${state.sheetPrintColorPortrait ? "is-color-portrait" : ""}">
          <article class="a4-page a4-page-front">
            ${frontHtml}
          </article>
          <article class="a4-page a4-page-back">
            ${backHtml}
          </article>
          ${compendiumHtml ? `
            <article class="a4-page a4-page-compendium">
              ${compendiumHtml}
            </article>
          ` : ""}
        </div>
      </div>
    </div>
  `;
}

function renderA4DeathSavesIcons(count) {
  const n = Math.max(0, Math.min(3, Number(count) || 0));
  return `${"●".repeat(n)}${"○".repeat(3 - n)}`;
}

function renderA4FrontDnd(agent, d, totalPages = 2, hasCompendium = false) {
  const cat = getDndCatalogObject();
  const derived = computeDndSheetDerived(d, cat);
  const cls = cat.classes.find((c) => c.id === d.classId);
  const sp = cat.species.find((s) => s.id === d.speciesId);
  const bg = cat.backgrounds.find((b) => b.id === d.backgroundId);
  const feat = cat.originFeats.find((f) => f.id === d.originFeatId);
  const spells = Array.isArray(d.spells) ? d.spells : [];
  const richItems = typeof getSheetEquipmentItems === "function" ? getSheetEquipmentItems(d, "dnd_2024") : [];
  const visibleSpells = hasCompendium ? spells.slice(0, 5) : spells;
  const visibleItems = hasCompendium ? richItems.slice(0, 6) : richItems;

  return `
    <header class="a4-head">
      <div class="a4-head-main">
        <div class="a4-kicker">D&amp;D 2024 · FICHA DE PERSONAGEM</div>
        <h1 class="a4-char-name display-heading">${esc(agent.name)}</h1>
        <div class="a4-subline">${esc([cls?.name || "Aventureiro", d.subclass || "", `Nível ${derived.level}`, sp?.name || "", bg?.name || "", d.alignment || ""].filter(Boolean).join(" · "))}</div>
      </div>
      ${agent.portrait_data ? `<div class="a4-portrait"><img src="${esc(agent.portrait_data)}" alt="" /></div>` : `<div class="a4-portrait a4-portrait-empty">RETRATO</div>`}
    </header>

    <div class="a4-dnd-vitals tabular">
      <div class="a4-stat-box"><span>CA</span><strong>${esc(d.ac || derived.suggestedAc)}</strong></div>
      <div class="a4-stat-box"><span>INICIATIVA</span><strong>${formatSignedMod(derived.initiative)}</strong></div>
      <div class="a4-stat-box"><span>DESLOC.</span><strong>${esc(d.speed || sp?.speed || "9 m")}</strong></div>
      <div class="a4-stat-box"><span>PROFIC.</span><strong>${formatSignedMod(derived.profBonus)}</strong></div>
      <div class="a4-stat-box"><span>PERC. PASS.</span><strong>${derived.passivePerception}</strong></div>
      <div class="a4-stat-box a4-stat-wide"><span>PV (ATUAL / MÁX. / TEMP.)</span><strong>${esc(d.hpCurrent || "___")} / ${esc(d.hpMax || derived.suggestedMaxHp)}${d.hpTemp && d.hpTemp !== "0" ? ` (+${esc(d.hpTemp)})` : ""}</strong></div>
      <div class="a4-stat-box"><span>DADO VIDA</span><strong>${derived.level}d${derived.hitDie}</strong></div>
    </div>

    <div class="a4-status-ribbon tabular">
      <span><strong>Inspiração Heroica:</strong> ${d.heroicInspiration ? "☑ Sim" : "☐ Não"}</span>
      <span><strong>Testes contra a Morte:</strong> Sucessos ${renderA4DeathSavesIcons(d.deathSaves?.success)} · Falhas ${renderA4DeathSavesIcons(d.deathSaves?.failure)}</span>
      <span><strong>Idiomas:</strong> ${esc(d.languages || "Comum")}</span>
    </div>

    <div class="a4-dnd-body">
      <div class="a4-dnd-col-left">
        <div class="a4-box">
          <div class="a4-box-title">ATRIBUTOS &amp; SALVAGUARDAS</div>
          <div class="a4-attr-list tabular">
            ${cat.abilities.map((ab) => {
              const score = derived.finalScores[ab.key];
              const mod = derived.mods[ab.key];
              const isProf = derived.saveProfs.includes(ab.key);
              const saveVal = mod + (isProf ? derived.profBonus : 0);
              return `
                <div class="a4-attr-row">
                  <div class="a4-attr-label">${ab.key}</div>
                  <div class="a4-attr-val"><strong>${score}</strong> (${formatSignedMod(mod)})</div>
                  <div class="a4-attr-save">${isProf ? "●" : "○"} Salv. ${formatSignedMod(saveVal)}</div>
                </div>
              `;
            }).join("")}
          </div>
        </div>

        <div class="a4-box">
          <div class="a4-box-title">PERÍCIAS</div>
          <div class="a4-skills-list tabular">
            ${cat.skills.map((sk) => {
              const isProf = (d.skillProfs || []).includes(sk.key);
              const isExp = isProf && (d.skillExpertise || []).includes(sk.key);
              return `
                <div class="a4-skill-row ${isProf ? "is-trained" : ""}">
                  <span>${isExp ? "◆" : isProf ? "●" : "○"} ${esc(sk.key)} <small>(${sk.attr})</small></span>
                  <strong>${formatSignedMod(derived.skillBonuses[sk.key])}</strong>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      </div>

      <div class="a4-dnd-col-right">
        <div class="a4-box">
          <div class="a4-box-title">ATAQUES E AÇÕES</div>
          <table class="a4-table tabular">
            <thead><tr><th>Ataque</th><th>Bônus</th><th>Dano / Tipo</th></tr></thead>
            <tbody>
              ${(d.attacks || []).map((atk) => `
                <tr><td>${esc(atk.name)}</td><td>${esc(atk.bonus)}</td><td>${esc(atk.damage)}</td></tr>
              `).join("")}
              ${Array(Math.max(0, 3 - (d.attacks || []).length)).fill("<tr><td>&nbsp;</td><td></td><td></td></tr>").join("")}
            </tbody>
          </table>
        </div>

        <div class="a4-box">
          <div class="a4-box-title">CARACTERÍSTICAS &amp; TALENTO DE ORIGEM</div>
          <div class="a4-text-block">
            ${feat ? `<p><strong>${esc(feat.name)}:</strong> ${esc(feat.summary)}</p>` : ""}
            ${(d.features || []).map((f) => `<p>• ${esc(f)}</p>`).join("")}
            ${sp ? `<p><strong>${esc(sp.name)}:</strong> ${esc(sp.traits)}</p>` : ""}
            ${d.tools ? `<p><strong>Ferramentas:</strong> ${esc(d.tools)}</p>` : ""}
          </div>
        </div>

        <div class="a4-box">
          <div class="a4-box-title">MAGIAS ${derived.spellAbility ? `(${derived.spellAbility} · CD ${derived.spellSaveDc} · Atq. ${formatSignedMod(derived.spellAttackBonus)})` : ""}</div>
          <div class="a4-text-block">
            ${visibleSpells.length
              ? visibleSpells.map((s) => `<p>• <strong>${esc(s.name)}</strong>${s.level !== undefined ? ` (${s.level === 0 ? "Truque" : `${s.level}º nível`})` : ""}${!hasCompendium && s.summary ? ` — ${esc(s.summary)}` : ""}</p>`).join("")
              : `<div class="a4-mini-lines"><div></div><div></div></div>`}
            ${hasCompendium && spells.length > visibleSpells.length ? `<p><em>+ ${spells.length - visibleSpells.length} magia(s) detalhada(s) na página 3.</em></p>` : ""}
          </div>
        </div>

        <div class="a4-box">
          <div class="a4-box-title">EQUIPAMENTO &amp; MOEDAS</div>
          <div class="a4-text-block">
            ${visibleItems.length
              ? visibleItems.map((it) => {
                  const qtyText = it.qty > 1 ? ` (${it.qty}x)` : "";
                  const detail = hasCompendium ? (it.meta || "") : [it.meta, it.summary].filter(Boolean).join(" — ");
                  return `<p>• <strong>${esc(it.name)}${qtyText}</strong>${detail ? ` — ${esc(detail)}` : ""}</p>`;
                }).join("")
              : ((d.equipment || []).length
                  ? `<p>${esc((d.equipment || []).join(" · "))}</p>`
                  : `<div class="a4-mini-lines"><div></div><div></div></div>`)}
            ${hasCompendium && richItems.length > visibleItems.length ? `<p><em>+ ${richItems.length - visibleItems.length} item(ns) detalhado(s) na página 3.</em></p>` : ""}
            <div class="a4-coins-bar tabular">
              <span>PC: ${Number(d.coins?.pc) || 0}</span>
              <span>PP: ${Number(d.coins?.pp) || 0}</span>
              <span>PO: ${Number(d.coins?.po) || 0}</span>
              <span>PL: ${Number(d.coins?.pl) || 0}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <footer class="a4-footer">
      <span>Escudo do Mestre · ${esc(agent.name)}</span>
      <span>Página 1 de ${totalPages} · Frente</span>
    </footer>
  `;
}

function getPrintOrdemSkillAttr(skillName) {
  if (typeof ORDEM_SKILLS_META !== "undefined" && Array.isArray(ORDEM_SKILLS_META)) {
    const found = ORDEM_SKILLS_META.find((m) => m.name === skillName);
    if (found && found.attr) {
      if (found.attr.startsWith("F")) return "FÍS";
      if (found.attr.startsWith("M")) return "MEN";
      if (found.attr.startsWith("E")) return "EMO";
    }
  }
  return "";
}

function renderA4FrontOrdem(agent, d, totalPages = 2, hasCompendium = false) {
  const rituals = typeof getSheetRitualsOrSpells === "function" ? getSheetRitualsOrSpells(d, "ordem_v2") : [];
  const richInv = typeof getSheetEquipmentItems === "function" ? getSheetEquipmentItems(d, "ordem_v2") : [];
  const visibleRituals = hasCompendium ? rituals.slice(0, 4) : rituals;
  const visibleInv = hasCompendium ? richInv.slice(0, 6) : richInv;

  return `
    <header class="a4-head">
      <div class="a4-head-main">
        <div class="a4-kicker">ORDEM PARANORMAL II · FICHA DE PERSONAGEM</div>
        <h1 class="a4-char-name display-heading">${esc(agent.name)}</h1>
        <div class="a4-subline">${esc([d.perfil, d.ocupacao, d.nivelNex ? `Nív./NEX ${d.nivelNex}` : ""].filter(Boolean).join(" · "))}</div>
      </div>
      ${agent.portrait_data ? `<div class="a4-portrait"><img src="${esc(agent.portrait_data)}" alt="" /></div>` : `<div class="a4-portrait a4-portrait-empty">RETRATO</div>`}
    </header>

    <div class="a4-ordem-vitals tabular">
      <div class="a4-stat-box"><span>PV (ATUAL / MÁX.)</span><strong>${esc(d.pvAtual || "___")} / ${esc(d.pvMax || "12")}</strong></div>
      <div class="a4-stat-box"><span>PD (ATUAL / MÁX.)</span><strong>${esc(d.pdAtual || "___")} / ${esc(d.pdMax || "10")}</strong></div>
      <div class="a4-stat-box"><span>DEFESA / PA</span><strong>${esc(d.protecaoPa || d.defesa || "—")}</strong></div>
      <div class="a4-stat-box"><span>FÍSICO</span><strong>${esc(d.attrFisico || "d4")}</strong></div>
      <div class="a4-stat-box"><span>MENTE</span><strong>${esc(d.attrMente || "d4")}</strong></div>
      <div class="a4-stat-box"><span>EMOÇÃO</span><strong>${esc(d.attrEmocao || "d4")}</strong></div>
    </div>

    <div class="a4-dnd-body">
      <div class="a4-dnd-col-left">
        <div class="a4-box">
          <div class="a4-box-title">PERÍCIAS (20)</div>
          <div class="a4-skills-list tabular">
            ${SHEET_SKILLS_LIST.map((sk) => {
              const die = d.skills[sk] || "d4";
              const trained = die !== "d4";
              const attrTag = getPrintOrdemSkillAttr(sk);
              return `
                <div class="a4-skill-row ${trained ? "is-trained" : ""}">
                  <span>${trained ? "●" : "○"} ${esc(sk)}${attrTag ? ` <small>(${attrTag})</small>` : ""}</span>
                  <strong>${esc(die)}</strong>
                </div>
              `;
            }).join("")}
          </div>
          <div class="a4-apt-row"><strong>Aptidão:</strong> ${esc(d.aptidao || "")}</div>
        </div>

        <div class="a4-box">
          <div class="a4-box-title">${esc((d.dejavuTitle || "MECÂNICA").toUpperCase())}</div>
          <div class="a4-text-block">
            <p>${esc(String(d.dejavuDesc || "").replace(/<[^>]+>/g, ""))}</p>
            <p style="margin-top:4px;"><strong>Pontos:</strong> ${esc((d.dejavuPoints || ["○", "○", "○"]).join("  "))}</p>
          </div>
        </div>
      </div>

      <div class="a4-dnd-col-right">
        <div class="a4-box">
          <div class="a4-box-title">ATAQUES &amp; ARMAS</div>
          <table class="a4-table tabular">
            <thead><tr><th>Arma / Ataque</th><th>Teste</th><th>Dano / Crítico</th></tr></thead>
            <tbody>
              ${(d.attacks || []).map((atk) => `
                <tr><td>${esc(atk.name)}</td><td>${esc(atk.bonus)}</td><td>${esc(atk.damage)}</td></tr>
              `).join("")}
              ${Array(Math.max(0, 3 - (d.attacks || []).length)).fill("<tr><td>&nbsp;</td><td></td><td></td></tr>").join("")}
            </tbody>
          </table>
        </div>

        <div class="a4-box">
          <div class="a4-box-title">PERSONALIDADE &amp; CONCEITO</div>
          <div class="a4-text-block"><p>${esc(d.personalidade || "")}</p></div>
        </div>

        <div class="a4-box">
          <div class="a4-box-title">HABILIDADES ESPECIAIS</div>
          <div class="a4-text-block">
            ${(d.abilities || []).length
              ? (d.abilities || []).map((ab) => `<p><strong>${esc(ab.title)}:</strong> ${esc(ab.desc)}</p>`).join("")
              : `<div class="a4-mini-lines"><div></div><div></div></div>`}
          </div>
        </div>

        ${visibleRituals.length ? `
          <div class="a4-box">
            <div class="a4-box-title">RITUAIS (${rituals.length})</div>
            <div class="a4-text-block">
              ${visibleRituals.map((rt) => {
                const meta = [rt.circle ? `${rt.circle}º C.` : "", rt.element, rt.cost].filter(Boolean).join(" · ");
                return `<p>• <strong>${esc(rt.name)}</strong>${meta ? ` (${esc(meta)})` : ""}${!hasCompendium && rt.summary ? ` — ${esc(rt.summary)}` : ""}</p>`;
              }).join("")}
              ${hasCompendium && rituals.length > visibleRituals.length ? `<p><em>+ ${rituals.length - visibleRituals.length} ritual(is) detalhado(s) na página 3.</em></p>` : ""}
            </div>
          </div>
        ` : ""}

        <div class="a4-box a4-box-grow">
          <div class="a4-box-title">INVENTÁRIO &amp; EQUIPAMENTO (${richInv.length || (d.inventoryLines || []).filter(Boolean).length})</div>
          ${visibleInv.length ? `
            <div class="a4-text-block">
              ${visibleInv.map((it) => {
                const qtyText = it.qty > 1 ? ` (${it.qty}x)` : "";
                const detail = hasCompendium ? [it.meta, it.weight].filter(Boolean).join(" · ") : [it.meta, it.weight, it.summary].filter(Boolean).join(" — ");
                return `<p>• <strong>${esc(it.name)}${qtyText}</strong>${detail ? ` — ${esc(detail)}` : ""}</p>`;
              }).join("")}
              ${hasCompendium && richInv.length > visibleInv.length ? `<p><em>+ ${richInv.length - visibleInv.length} item(ns) detalhado(s) na página 3.</em></p>` : ""}
            </div>
          ` : `
            <div class="a4-ruled-block">
              ${Array.from({ length: 8 }, (_, i) => `<div class="a4-ruled-line">${esc((d.inventoryLines || [])[i] || "")}</div>`).join("")}
            </div>
          `}
        </div>
      </div>
    </div>

    <footer class="a4-footer">
      <span>Escudo do Mestre · ${esc(agent.name)}</span>
      <span>Página 1 de ${totalPages} · Frente</span>
    </footer>
  `;
}

function renderA4BackNotes(agent, d, sysLabel, totalPages = 2) {
  const rawNotes = String(d.playerNotes || "").trim();
  return `
    <header class="a4-head a4-head-back">
      <div class="a4-head-main">
        <div class="a4-kicker">VERSO DA FICHA · ${esc(sysLabel.toUpperCase())}</div>
        <h2 class="a4-char-name display-heading">ANOTAÇÕES — ${esc(agent.name)}</h2>
      </div>
    </header>

    <section class="a4-box a4-notes-main">
      <div class="a4-box-title">ANOTAÇÕES DE SESSÃO &amp; LEMBRETES</div>
      ${rawNotes
        ? `<div class="a4-back-text a4-back-prose">${esc(rawNotes).replace(/\n/g, "<br>")}</div>`
        : `<div class="a4-ruled-block a4-ruled-compact">${Array.from({ length: 11 }, () => `<div class="a4-ruled-line"></div>`).join("")}</div>`}
    </section>

    <div class="a4-back-two-col">
      <section class="a4-box">
        <div class="a4-box-title">ALIADOS &amp; CONTATOS</div>
        <div class="a4-back-text">${d.allies ? esc(d.allies).replace(/\n/g, "<br>") : Array(5).fill(`<div class="a4-ruled-line"></div>`).join("")}</div>
      </section>
      <section class="a4-box">
        <div class="a4-box-title">PISTAS &amp; SEGREDOS</div>
        <div class="a4-back-text">${d.clues ? esc(d.clues).replace(/\n/g, "<br>") : Array(5).fill(`<div class="a4-ruled-line"></div>`).join("")}</div>
      </section>
    </div>

    <section class="a4-box">
      <div class="a4-box-title">HISTÓRICO &amp; OBJETIVOS</div>
      <div class="a4-back-text a4-back-history">${d.history ? esc(d.history).replace(/\n/g, "<br>") : Array(4).fill(`<div class="a4-ruled-line"></div>`).join("")}</div>
    </section>

    <footer class="a4-footer">
      <span>Escudo do Mestre · ${esc(agent.name)}</span>
      <span>Página 2 de ${totalPages} · Verso (Anotações)</span>
    </footer>
  `;
}

function renderA4CompendiumPage(agent, d, isDnd, sysLabel, totalPages = 3) {
  const spells = isDnd
    ? (Array.isArray(d.spells) ? d.spells : [])
    : (typeof getSheetRitualsOrSpells === "function" ? getSheetRitualsOrSpells(d, "ordem_v2") : []);
  const items = typeof getSheetEquipmentItems === "function"
    ? getSheetEquipmentItems(d, isDnd ? "dnd_2024" : "ordem_v2")
    : [];

  return `
    <header class="a4-head a4-head-back">
      <div class="a4-head-main">
        <div class="a4-kicker">COMPÊNDIO DO PERSONAGEM · ${esc(sysLabel.toUpperCase())}</div>
        <h2 class="a4-char-name display-heading">${isDnd ? "MAGIAS &amp; EQUIPAMENTOS" : "RITUAIS &amp; INVENTÁRIO"} — ${esc(agent.name)}</h2>
      </div>
    </header>

    ${spells.length ? `
      <section class="a4-box">
        <div class="a4-box-title">${isDnd ? `GRIMÓRIO (${spells.length})` : `RITUAIS (${spells.length})`}</div>
        <div class="a4-compendium-grid">
          ${spells.map((s) => {
            const meta = isDnd
              ? [s.level === 0 ? "Truque" : `${s.level}º nível`, s.school, s.time, s.range, s.duration, s.conc ? "Conc." : ""].filter(Boolean).join(" · ")
              : [s.circle ? `${s.circle}º Círculo` : "", s.element, s.cost, s.exec, s.range, s.duration].filter(Boolean).join(" · ");
            return `
              <div class="a4-compendium-card">
                <strong>${esc(s.name)}</strong>
                ${meta ? `<div class="a4-compendium-meta">${esc(meta)}</div>` : ""}
                ${s.summary ? `<p>${esc(s.summary)}</p>` : ""}
              </div>
            `;
          }).join("")}
        </div>
      </section>
    ` : ""}

    ${items.length ? `
      <section class="a4-box">
        <div class="a4-box-title">EQUIPAMENTO COMPLETO (${items.length})</div>
        <div class="a4-compendium-grid">
          ${items.map((it) => {
            const qtyText = it.qty > 1 ? ` (${it.qty}x)` : "";
            const meta = [it.category, it.meta, it.cost, it.weight].filter(Boolean).join(" · ");
            return `
              <div class="a4-compendium-card">
                <strong>${esc(it.name)}${qtyText}</strong>
                ${meta ? `<div class="a4-compendium-meta">${esc(meta)}</div>` : ""}
                ${it.summary ? `<p>${esc(it.summary)}</p>` : ""}
              </div>
            `;
          }).join("")}
        </div>
      </section>
    ` : ""}

    <footer class="a4-footer">
      <span>Escudo do Mestre · ${esc(agent.name)}</span>
      <span>Página 3 de ${totalPages} · Compêndio</span>
    </footer>
  `;
}
