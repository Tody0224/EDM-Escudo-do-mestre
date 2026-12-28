// =========================================================================
// VISUALIZAÇÃO INDEPENDENTE DE IMPRESSÃO A4 P&B (FRENTE: FICHA · VERSO: ANOTAÇÕES)
// =========================================================================
function renderSheetPrintView(main, agent) {
  const d = parseAgentData(agent.data_json);
  const isDnd = d.system === "dnd_2024";
  const sysLabel = isDnd ? "D&D 2024 (SRD 5.2)" : "Ordem Paranormal II";

  const frontHtml = isDnd
    ? renderA4FrontDnd(agent, d)
    : renderA4FrontOrdem(agent, d);
  const backHtml = renderA4BackNotes(agent, d, sysLabel);

  main.innerHTML = `
    <div class="a4-print-workspace">
      <div class="a4-print-toolbar no-print">
        <div class="a4-print-toolbar-left">
          <button type="button" class="icon-btn" onclick="navigateSheetHash('#ficha/${agent.id}')">← Voltar para edição</button>
          <span class="a4-print-title"><strong>${esc(agent.name)}</strong> · ${esc(sysLabel)} · 2 páginas A4 (frente e verso)</span>
        </div>
        <button type="button" class="primary" onclick="window.print()">Imprimir / Salvar PDF A4</button>
      </div>

      <div class="a4-print-scroll">
        <div class="a4-print-sheet-root">
          <article class="a4-page a4-page-front">
            ${frontHtml}
          </article>
          <article class="a4-page a4-page-back">
            ${backHtml}
          </article>
        </div>
      </div>
    </div>
  `;
}

function renderA4FrontDnd(agent, d) {
  const cat = getDndCatalogObject();
  const derived = computeDndSheetDerived(d, cat);
  const cls = cat.classes.find((c) => c.id === d.classId);
  const sp = cat.species.find((s) => s.id === d.speciesId);
  const bg = cat.backgrounds.find((b) => b.id === d.backgroundId);
  const feat = cat.originFeats.find((f) => f.id === d.originFeatId);

  return `
    <header class="a4-head">
      <div class="a4-head-main">
        <div class="a4-kicker">D&amp;D 2024 · FICHA DE PERSONAGEM</div>
        <h1 class="a4-char-name">${esc(agent.name)}</h1>
        <div class="a4-subline">${esc([cls?.name || "Aventureiro", d.subclass || "", `Nível ${derived.level}`, sp?.name || "", bg?.name || "", d.alignment || ""].filter(Boolean).join(" · "))}</div>
      </div>
      ${agent.portrait_data ? `<div class="a4-portrait"><img src="${esc(agent.portrait_data)}" alt="" /></div>` : `<div class="a4-portrait a4-portrait-empty">RETRATO</div>`}
    </header>

    <div class="a4-dnd-vitals tabular">
      <div class="a4-stat-box"><span>CA</span><strong>${esc(d.ac || derived.suggestedAc)}</strong></div>
      <div class="a4-stat-box"><span>INICIATIVA</span><strong>${formatSignedMod(derived.initiative)}</strong></div>
      <div class="a4-stat-box"><span>DESLOC.</span><strong>${esc(d.speed || sp?.speed || "9 m")}</strong></div>
      <div class="a4-stat-box"><span>PROFIC.</span><strong>${formatSignedMod(derived.profBonus)}</strong></div>
      <div class="a4-stat-box a4-stat-wide"><span>PONTOS DE VIDA (ATUAL / MÁX.)</span><strong>${esc(d.hpCurrent || "___")} / ${esc(d.hpMax || derived.suggestedMaxHp)}</strong></div>
      <div class="a4-stat-box"><span>DADO DE VIDA</span><strong>${derived.level}d${derived.hitDie}</strong></div>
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
              return `
                <div class="a4-skill-row">
                  <span>${isProf ? "●" : "○"} ${esc(sk.key)} <small>(${sk.attr})</small></span>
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
              ${Array(Math.max(0, 4 - (d.attacks || []).length)).fill("<tr><td>&nbsp;</td><td></td><td></td></tr>").join("")}
            </tbody>
          </table>
        </div>

        <div class="a4-box">
          <div class="a4-box-title">CARACTERÍSTICAS &amp; TALENTO DE ORIGEM</div>
          <div class="a4-text-block">
            ${feat ? `<p><strong>${esc(feat.name)}:</strong> ${esc(feat.summary)}</p>` : ""}
            ${(d.features || []).map((f) => `<p>• ${esc(f)}</p>`).join("")}
            ${sp ? `<p><strong>${esc(sp.name)}:</strong> ${esc(sp.traits)}</p>` : ""}
          </div>
        </div>

        <div class="a4-box">
          <div class="a4-box-title">MAGIAS ${derived.spellAbility ? `(${derived.spellAbility} · CD ${derived.spellSaveDc} · Atq. ${formatSignedMod(derived.spellAttackBonus)})` : ""}</div>
          <div class="a4-text-block">
            ${(d.spells || []).length
              ? (d.spells || []).map((s) => `<p>• <strong>${esc(s.name)}</strong>${s.level !== undefined ? ` (${s.level === 0 ? "Truque" : `${s.level}º`})` : ""}${s.summary ? ` — ${esc(s.summary)}` : ""}</p>`).join("")
              : `<div class="a4-mini-lines"><div></div><div></div><div></div></div>`}
          </div>
        </div>

        <div class="a4-box">
          <div class="a4-box-title">EQUIPAMENTO &amp; MOEDAS</div>
          <div class="a4-text-block">
            ${(() => {
              const richItems = typeof getSheetEquipmentItems === "function" ? getSheetEquipmentItems(d, "dnd_2024") : [];
              if (richItems.length) {
                return richItems.map((it) => {
                  const qtyText = it.qty > 1 ? ` (${it.qty}x)` : "";
                  const detail = [it.meta, it.summary].filter(Boolean).join(" — ");
                  return `<p>• <strong>${esc(it.name)}${qtyText}</strong>${detail ? ` — ${esc(detail)}` : ""}</p>`;
                }).join("");
              }
              return (d.equipment || []).length
                ? `<p>${esc((d.equipment || []).join(" · "))}</p>`
                : `<div class="a4-mini-lines"><div></div><div></div><div></div></div>`;
            })()}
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
      <span>Página 1 de 2 · Frente</span>
    </footer>
  `;
}

function renderA4FrontOrdem(agent, d) {
  return `
    <header class="a4-head">
      <div class="a4-head-main">
        <div class="a4-kicker">ORDEM PARANORMAL II · FICHA DE AGENTE</div>
        <h1 class="a4-char-name">${esc(agent.name)}</h1>
        <div class="a4-subline">${esc([d.perfil, d.ocupacao, d.nivelNex ? `Nív./NEX ${d.nivelNex}` : ""].filter(Boolean).join(" · "))}</div>
      </div>
      ${agent.portrait_data ? `<div class="a4-portrait"><img src="${esc(agent.portrait_data)}" alt="" /></div>` : `<div class="a4-portrait a4-portrait-empty">RETRATO</div>`}
    </header>

    <div class="a4-ordem-vitals tabular">
      <div class="a4-stat-box"><span>PV (ATUAL / MÁX.)</span><strong>${esc(d.pvAtual || "___")} / ${esc(d.pvMax || "12")}</strong></div>
      <div class="a4-stat-box"><span>PD (ATUAL / MÁX.)</span><strong>${esc(d.pdAtual || "___")} / ${esc(d.pdMax || "10")}</strong></div>
      <div class="a4-stat-box"><span>FÍSICO</span><strong>${esc(d.attrFisico || "d4")}</strong></div>
      <div class="a4-stat-box"><span>MENTE</span><strong>${esc(d.attrMente || "d4")}</strong></div>
      <div class="a4-stat-box"><span>EMOÇÃO</span><strong>${esc(d.attrEmocao || "d4")}</strong></div>
    </div>

    <div class="a4-dnd-body">
      <div class="a4-dnd-col-left">
        <div class="a4-box">
          <div class="a4-box-title">PERÍCIAS (20)</div>
          <div class="a4-skills-list tabular">
            ${SHEET_SKILLS_LIST.map((sk) => `
              <div class="a4-skill-row">
                <span>${esc(sk)}</span>
                <strong>${esc(d.skills[sk] || "d4")}</strong>
              </div>
            `).join("")}
          </div>
          <div class="a4-apt-row"><strong>Aptidão:</strong> ${esc(d.aptidao || "")}</div>
        </div>

        <div class="a4-box">
          <div class="a4-box-title">${esc((d.dejavuTitle || "MECÂNICA").toUpperCase())}</div>
          <div class="a4-text-block">
            <p>${esc(String(d.dejavuDesc || "").replace(/<[^>]+>/g, ""))}</p>
            <p style="margin-top:6px;"><strong>Pontos:</strong> ${esc((d.dejavuPoints || ["○", "○", "○"]).join("  "))}</p>
          </div>
        </div>
      </div>

      <div class="a4-dnd-col-right">
        <div class="a4-box">
          <div class="a4-box-title">PERSONALIDADE &amp; CONCEITO</div>
          <div class="a4-text-block"><p>${esc(d.personalidade || "")}</p></div>
        </div>

        <div class="a4-box">
          <div class="a4-box-title">HABILIDADES ESPECIAIS</div>
          <div class="a4-text-block">
            ${(d.abilities || []).length
              ? (d.abilities || []).map((ab) => `<p><strong>${esc(ab.title)}:</strong> ${esc(ab.desc)}</p>`).join("")
              : `<div class="a4-mini-lines"><div></div><div></div><div></div></div>`}
          </div>
        </div>

        ${(() => {
          const rituals = typeof getSheetRitualsOrSpells === "function" ? getSheetRitualsOrSpells(d, "ordem_v2") : [];
          if (!rituals.length) return "";
          return `
            <div class="a4-box">
              <div class="a4-box-title">RITUAIS &amp; MAGIAS</div>
              <div class="a4-text-block">
                ${rituals.map((rt) => {
                  const meta = [rt.circle ? `${rt.circle}º C.` : "", rt.element, rt.cost].filter(Boolean).join(" · ");
                  return `<p>• <strong>${esc(rt.name)}</strong>${meta ? ` (${esc(meta)})` : ""}${rt.summary ? ` — ${esc(rt.summary)}` : ""}</p>`;
                }).join("")}
              </div>
            </div>
          `;
        })()}

        <div class="a4-box a4-box-grow">
          <div class="a4-box-title">INVENTÁRIO &amp; EQUIPAMENTO</div>
          ${(() => {
            const richInv = typeof getSheetEquipmentItems === "function" ? getSheetEquipmentItems(d, "ordem_v2") : [];
            if (richInv.some((it) => it.summary || it.meta)) {
              return `
                <div class="a4-text-block">
                  ${richInv.map((it) => {
                    const qtyText = it.qty > 1 ? ` (${it.qty}x)` : "";
                    const detail = [it.meta, it.summary].filter(Boolean).join(" — ");
                    return `<p>• <strong>${esc(it.name)}${qtyText}</strong>${detail ? ` — ${esc(detail)}` : ""}</p>`;
                  }).join("")}
                </div>
              `;
            }
            return `
              <div class="a4-ruled-block">
                ${Array.from({ length: 14 }, (_, i) => `<div class="a4-ruled-line">${esc((d.inventoryLines || [])[i] || "")}</div>`).join("")}
              </div>
            `;
          })()}
        </div>
      </div>
    </div>

    <footer class="a4-footer">
      <span>Escudo do Mestre · ${esc(agent.name)}</span>
      <span>Página 1 de 2 · Frente</span>
    </footer>
  `;
}

function renderA4BackNotes(agent, d, sysLabel) {
  const noteLines = String(d.playerNotes || "").split("\n");
  const totalLines = 18;
  return `
    <header class="a4-head a4-head-back">
      <div class="a4-head-main">
        <div class="a4-kicker">VERSO DA FICHA · ${esc(sysLabel.toUpperCase())}</div>
        <h2 class="a4-char-name">ANOTAÇÕES — ${esc(agent.name)}</h2>
      </div>
    </header>

    <section class="a4-box a4-notes-main">
      <div class="a4-box-title">ANOTAÇÕES DE SESSÃO &amp; LEMBRETES</div>
      <div class="a4-ruled-block a4-ruled-tall">
        ${Array.from({ length: totalLines }, (_, i) => `<div class="a4-ruled-line">${esc(noteLines[i] || "")}</div>`).join("")}
      </div>
    </section>

    <div class="a4-back-two-col">
      <section class="a4-box">
        <div class="a4-box-title">ALIADOS &amp; CONTATOS</div>
        <div class="a4-back-text">${d.allies ? esc(d.allies).replace(/\n/g, "<br>") : Array(6).fill(`<div class="a4-ruled-line"></div>`).join("")}</div>
      </section>
      <section class="a4-box">
        <div class="a4-box-title">PISTAS &amp; SEGREDOS</div>
        <div class="a4-back-text">${d.clues ? esc(d.clues).replace(/\n/g, "<br>") : Array(6).fill(`<div class="a4-ruled-line"></div>`).join("")}</div>
      </section>
    </div>

    <section class="a4-box">
      <div class="a4-box-title">HISTÓRICO &amp; OBJETIVOS</div>
      <div class="a4-back-text">${d.history ? esc(d.history).replace(/\n/g, "<br>") : Array(5).fill(`<div class="a4-ruled-line"></div>`).join("")}</div>
    </section>

    <footer class="a4-footer">
      <span>Escudo do Mestre · ${esc(agent.name)}</span>
      <span>Página 2 de 2 · Verso (Anotações)</span>
    </footer>
  `;
}
