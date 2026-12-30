# Escudo do Mestre

Aplicação web em **Node.js + TypeScript + Express + PostgreSQL (Drizzle ORM)** para Mestres e Jogadores conduzirem campanhas de RPG de mesa com foco em investigação, mapas interativos e agilidade na mesa — no computador e no celular.

## Conta única e papéis por campanha

O acesso é feito por **usuário e senha** em uma conta única:

- **Mestre**: em toda campanha que você criar, você tem controle completo de cenas, etapas, pontos de interesse, testes (DTs e resultados), pistas/itens, NPCs, combate, notas secretas, código de convite e tabuleiro (incluindo o **Modo jogo**).
- **Jogador**: ao entrar em uma campanha usando o **código de convite** (`+ Código`) compartilhado pelo Mestre, você participa daquela mesa visualizando apenas o que foi revelado, editando a ficha do agente atribuída ao seu usuário e, quando o Mestre ativar o **Modo jogo**, posicionando e movendo exclusivamente o token do seu próprio agente no tabuleiro.

## Recursos principais

- **Investigação**: organização em árvore `Campanha → Cena → Etapa → Ponto de Interesse → Testes → Itens/pistas`, suporte a achados diretos, múltiplos testes por pista, painel lateral contextual e catálogo de NPCs da cena/etapa com rolagem rápida.
- **Tabuleiro**:
  - **Visão Geral**: quadro investigativo da campanha com nós, ligações e **Mesa de som** com trilhas de ambiente.
  - **Mapa da Cena**: modos **2D** e **Maquete 2.5D**, grade configurável com escala em metros, **Imagens de impacto** em tela cheia, biblioteca de camadas/objetos pelo dock inferior, controle de opacidade/visibilidade, travamento de tokens, enquadramento de retrato (`image_position`), **marcadores sem corte com card flutuante** ao passar o mouse ou clicar, **Desenho livre e formas geométricas**, **Névoa de guerra (Fog)** com **Lanterna dinâmica** (raio circular ou cone por personagem), **Régua** de distância, **Ponteiro/Ping temporário**, **dados 3D coloridos por usuário** e **transmissão isolada (`/jogo/:sceneId`)** para jogadores.
- **Combate**: rastreador de iniciativa por cena com edição rápida de PV, PE, SAN, condições e ordem de turnos.
- **Regras**: guia pesquisável de perícias, ações, condições e mecânicas do sistema.
- **Notas do Caso**: caderno limpo para resumo, segredos, hipóteses e anotações de sessão.
- **Personagens e PDF A4**: criação guiada passo a passo (para **Ordem Paranormal II** com equipamento/rituais e **D&D 2024** com arranjo padrão, compra de pontos e sugestões automáticas de PV/CA/Percepção Passiva), fichas pessoais independentes de campanha (`#meus-personagens`), atribuição para jogadores e impressão/PDF A4 em 2 páginas (ou 3 páginas com Compêndio automático quando houver muitas magias, rituais ou itens) e opção de retrato colorido ou P&B.
- **Central de Dados, Conta e Temas**: gaveta de rolagem dupla/única com modificadores, menu global de conta na barra superior (acessível em qualquer tela) e 2 paletas visuais (**Escuro** e **Claro**).
- **Interface responsiva (Desktop e Mobile)**: no celular, o painel lateral de cenas e a central de dados funcionam como gavetas sobrepostas retráteis, diálogos de confirmação e edição são não bloqueantes, as barras de abas rolam horizontalmente sem cortes e as fichas se ajustam automaticamente à largura da tela.

## Requisitos

- Node.js 20 ou superior
- Banco de dados PostgreSQL (local, Neon Console ou Cloud SQL)

## Variáveis de ambiente

Configure `.env` localmente (use `.env.example` como referência) ou as variáveis no provedor de hospedagem:

- `DATABASE_URL`: string de conexão PostgreSQL (ex.: `postgresql://usuario:senha@host:5432/banco?sslmode=require`)
- `SESSION_SECRET`: chave aleatória forte para assinatura das sessões *(recomendado em produção)*
- `PORT`: porta HTTP do servidor (padrão `3000`)
- `HOST`: endereço de escuta (padrão `0.0.0.0`)

## Instalação, build e execução

1. Instale as dependências:

   ```bash
   npm install
   ```

2. Aplique o schema no PostgreSQL:

   ```bash
   npm run db:push
   ```

3. Compile o bundle do cliente e valide os tipos TypeScript:

   ```bash
   npm run build
   ```

4. Inicie o servidor:

   ```bash
   npm start
   ```

Para desenvolvimento local, você também pode executar `npm run dev`.

### Publicação no Render + Neon

- **Build Command**: `npm install && npm run build && npm run db:push` *(ou `npm install && npm run build` após aplicar o schema pela primeira vez)*
- **Start Command**: `npm start`
- **Environment Variables**: `DATABASE_URL` e `SESSION_SECRET`

## Testes e validação

```bash
npm test && node --test tests/test_workspace_helpers.cjs
npm run lint
```

## Estrutura do projeto

```text
├── server.ts                    # Servidor Express e entrega estática segura de web/
├── src/
│   ├── client/auth.ts           # Cliente de autenticação empacotado para web/js/auth.js
│   ├── db/                      # Conexão PostgreSQL, schema Drizzle e repositório
│   ├── lib/password-auth.ts     # Hashing scrypt e assinatura HMAC-SHA256 de sessão
│   ├── middleware/auth.ts       # Proteção das rotas /api/*
│   ├── routes.ts                # Endpoints de auth, convite, streaming e CRUD
│   └── validation.ts            # Validação de payloads, coordenadas, grade e mídias
├── web/
│   ├── index.html               # Shell principal, gavetas laterais e portal de acesso
│   ├── jogo.html                # Página isolada de transmissão (/jogo e /jogo/:sceneId)
│   ├── css/                     # Folhas de estilo temáticas, responsivas e A4 (@media print)
│   └── js/                      # Módulos de UI, estado, tabuleiro, camadas (board_layers.js), jogo.js e helpers puros
└── tests/                       # Testes automatizados do backend, tabuleiro e helpers
```
