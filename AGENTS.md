# Instruções para agentes

## Contexto do projeto

- Aplicação web full-stack em **Node.js (>=20) + TypeScript + Express 5 + PostgreSQL (Drizzle ORM)** e interface **HTML/CSS/JavaScript sem framework** em `web/`.
- `server.ts` inicializa o servidor Express (porta padrão `PORT=3000`, `HOST=0.0.0.0`), monta `/api`, entrega a transmissão isolada em `/jogo` e `/jogo/:sceneId` (`web/jogo.html`) e serve exclusivamente os arquivos estáticos de `web/` (`index.html`, `jogo.html`, `css/`, `js/`, `assets/`).
- O backend em `src/` é composto por:
  - `src/routes.ts`: rotas de autenticação (`/api/auth/*`, incluindo `dice_color`), convite de campanha, `/api/game/scene/:id`, pings efêmeros (`/api/campaigns/:id/pings`), rolagem de dados (`/api/campaigns/:id/rolls`), streaming de áudio/vídeo (`/api/board/stream-*`) e despacho CRUD (`/api/*`).
  - `src/validation.ts`: validação rigorosa de IDs, coordenadas, offsets, grade, textos, desenhos (`drawings_json`), névoa (`fog_json`), lanterna (`light_json`), pings e mídias (PNG/JPEG/WebP, MP4/WebM e áudios MP3/WAV/OGG/M4A).
  - `src/db/index.ts`, `src/db/schema.ts`, `src/db/users.ts`, `src/db/repository.ts`: conexão `pg`/Drizzle, schema PostgreSQL e regras de persistência.
  - `src/middleware/auth.ts` e `src/lib/password-auth.ts`: hashing `scrypt` e tokens HMAC-SHA256.
- `src/client/auth.ts` é empacotado via `esbuild` para `web/js/auth.js` (`EscudoAuth`) no comando `npm run build`.
- No frontend (`web/js/`), `state.js` concentra o estado global, `api()`, `esc()` e toasts (`notifyUser`); `workspace_helpers.js` reúne helpers puros compartilhados/testáveis; `board_layers.js` gerencia desenhos, névoa, lanterna dinâmica e pings; `jogo.js` conduz a página isolada `/jogo/:sceneId`.

## Regras para mudanças

- Preserve os dados existentes no PostgreSQL: alterações em `src/db/schema.ts` devem ser aditivas e idempotentes, aplicadas via `npm run db:push` sem destruir ou recriar tabelas com dados de campanhas.
- Use queries parametrizadas do Drizzle ORM e valide todos os inputs no servidor com `src/validation.ts` (`HttpError` com status HTTP apropriado; nunca converta falhas em `200`).
- Sirva apenas os recursos estáticos necessários de `web/`; nunca exponha `src/`, `.env`, configurações internas ou arquivos fora de `web/`.
- Autenticação unificada por usuário e senha: a conta não exige perfis separados de login — quem cria a campanha (`ownerUserId`) atua como **Mestre** nela, e quem ingressa por código (`campaign_members`) atua como **Jogador** naquela mesa.
- Use `esc()` ao interpolar qualquer conteúdo de usuário em HTML e canalize mutações pelo helper `api()`.
- Preserve o layout responsivo tanto no desktop (`1440x900`) quanto no celular (`<= 900px`): gavetas laterais (`#leftSidebar` e `#diceSidebar`) como overlays exclusivos em telas compactas, barras de abas roláveis sem corte, menus contextuais limitados à viewport e ausência de rolagem horizontal na página, sem quebrar a impressão A4 das fichas (`@media print`).
- Preserve o fluxo **Campanha → Cena → Etapa → Ponto de Interesse → Testes → Itens/pistas**; achados diretos continuam permitidos e cada teste vinculado ao item deve pertencer ao mesmo ponto e cena.
- Itens podem ser revelados por vários testes do mesmo ponto; excluir um teste remove apenas a associação (`item_tests`), sem apagar o item.
- NPCs sem etapas vinculadas pertencem à cena inteira; quando vinculados a etapas, mantenha a distinção explícita mesmo após remoção de etapas.
- Tokens de agentes devem pertencer à campanha do mapa; tokens de NPCs e marcadores de pontos/itens devem pertencer à cena; marcadores de transição de cena só podem apontar para outra cena da mesma campanha. Preserve visibilidade (`is_hidden`), travamento (`locked`), enquadramento (`image_position`), grade com metrificação (`grid_meters`), **Imagens de impacto**, **Desenho**, **Névoa com Lanterna (raio/cone)**, **Régua**, **Ping temporário**, **Maquete 2.5D** e **Modo jogo isolado em `/jogo/:sceneId`** (controle exclusivo do token do agente do jogador, régua, ping e dados coloridos).
- Não use `alert()`, `confirm()` ou `prompt()` bloqueantes na interface; use `notifyUser()` / `showAppToast()`, `confirmAction()` e `askText()`.
- Preserve mapas, grade, posições de tokens/marcadores, transições e mídia suportada na exportação/importação JSON completa da campanha; não reatribua silenciosamente conteúdo importado sem vínculo — mantenha-o visível para associação manual.
- Mantenha todos os textos da interface e da documentação em **português brasileiro**, sem jargão técnico ou menções internas de backend expostas ao usuário final.

## Verificação

- Testes automatizados: `npm test && node --test tests/test_workspace_helpers.cjs` (inclui `tests/test_ui_experience.cjs`, `tests/test_board_overview.cjs`, `tests/test_board_presentation.cjs` e `tests/test_backend.ts`)
- Checagem de tipos TypeScript: `npm run lint`
- Build completo (`web/js/auth.js` + `tsc --noEmit`): `npm run build`
- Sintaxe JavaScript do cliente: `node --check web/js/<arquivo>.js`

Não use bancos de produção ou dados reais locais como fixture de teste; `tests/test_backend.ts` utiliza dependências injetadas em `createApp()`.
