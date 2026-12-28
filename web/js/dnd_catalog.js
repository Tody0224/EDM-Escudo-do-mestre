// =========================================================================
// CATÁLOGO RESUMIDO D&D 2024 (SRD 5.2) — FICHAS E COMPÊNDIO DE REGRAS
// Resumo original em português brasileiro baseado no SRD 5.2 aberto.
// =========================================================================
const DND_ABILITIES = [
  { key: "FOR", label: "Força" },
  { key: "DES", label: "Destreza" },
  { key: "CON", label: "Constituição" },
  { key: "INT", label: "Inteligência" },
  { key: "SAB", label: "Sabedoria" },
  { key: "CAR", label: "Carisma" }
];

const DND_SKILLS = [
  { key: "Acrobacia", attr: "DES" },
  { key: "Arcanismo", attr: "INT" },
  { key: "Atletismo", attr: "FOR" },
  { key: "Atuação", attr: "CAR" },
  { key: "Enganação", attr: "CAR" },
  { key: "Furtividade", attr: "DES" },
  { key: "História", attr: "INT" },
  { key: "Intimidação", attr: "CAR" },
  { key: "Intuição", attr: "SAB" },
  { key: "Investigação", attr: "INT" },
  { key: "Lidar com Animais", attr: "SAB" },
  { key: "Medicina", attr: "SAB" },
  { key: "Natureza", attr: "INT" },
  { key: "Percepção", attr: "SAB" },
  { key: "Persuasão", attr: "CAR" },
  { key: "Prestidigitação", attr: "DES" },
  { key: "Religião", attr: "INT" },
  { key: "Sobrevivência", attr: "SAB" }
];

const DND_CLASSES = [
  {
    id: "barbaro",
    name: "Bárbaro",
    hitDie: 12,
    primary: ["FOR"],
    saves: ["FOR", "CON"],
    skillChoices: 2,
    skillsPool: ["Atletismo", "Intimidação", "Lidar com Animais", "Natureza", "Percepção", "Sobrevivência"],
    armor: "Armaduras leves, médias e escudos",
    weapons: "Armas simples e marciais",
    spellcaster: null,
    equipment: "Machado grande (ou arma marcial), 4 machadinhas, pacote de explorador",
    summary: "Guerreiro feroz que canaliza Fúria para reduzir dano e golpear com força brutal.",
    features: ["Fúria (dano extra e resistência física)", "Defesa sem Armadura (CA 10 + DES + CON)", "Maestria em Armas (2 armas)"]
  },
  {
    id: "bardo",
    name: "Bardo",
    hitDie: 8,
    primary: ["CAR"],
    saves: ["DES", "CAR"],
    skillChoices: 3,
    skillsPool: DND_SKILLS.map((s) => s.key),
    armor: "Armaduras leves",
    weapons: "Armas simples",
    spellcaster: { ability: "CAR", cantrips: 2, level1Known: 4, slots: 2 },
    equipment: "Armadura de couro, 2 adagas, instrumento musical, pacote de artista",
    summary: "Artista e conjurador versátil que inspira aliados e domina perícias variadas.",
    features: ["Inspiração de Bardo (dado d6 de apoio)", "Conjuração arcana por Carisma", "3 perícias iniciais à escolha"]
  },
  {
    id: "bruxo",
    name: "Bruxo",
    hitDie: 8,
    primary: ["CAR"],
    saves: ["SAB", "CAR"],
    skillChoices: 2,
    skillsPool: ["Arcanismo", "Enganação", "História", "Intimidação", "Investigação", "Natureza", "Religião"],
    armor: "Armaduras leves",
    weapons: "Armas simples",
    spellcaster: { ability: "CAR", cantrips: 2, level1Known: 2, slots: 1, pact: true },
    equipment: "Armadura de couro, foice ou cajado, 2 adagas, pacote de estudioso, foco arcano",
    summary: "Conjurador de pacto cujos espaços de magia voltam após descanso curto.",
    features: ["Magia de Pacto (recupera em descanso curto)", "Invocações Místicas (1 no nível 1 em 2024)", "Truques ofensivos consistentes"]
  },
  {
    id: "clerigo",
    name: "Clérigo",
    hitDie: 8,
    primary: ["SAB"],
    saves: ["SAB", "CAR"],
    skillChoices: 2,
    skillsPool: ["História", "Intuição", "Medicina", "Persuasão", "Religião"],
    armor: "Armaduras leves, médias e escudos",
    weapons: "Armas simples",
    spellcaster: { ability: "SAB", cantrips: 3, level1Known: 4, slots: 2 },
    equipment: "Cota de escamas, escudo, maça, símbolo sagrado, pacote de sacerdote",
    summary: "Devoto que canaliza magia divina para curar, proteger e punir ameaças.",
    features: ["Conjuração divina preparada", "Ordem Divina (Protetor ou Taumaturgo)", "Acesso a curas e bênçãos"]
  },
  {
    id: "druida",
    name: "Druida",
    hitDie: 8,
    primary: ["SAB"],
    saves: ["INT", "SAB"],
    skillChoices: 2,
    skillsPool: ["Arcanismo", "Intuição", "Lidar com Animais", "Medicina", "Natureza", "Percepção", "Religião", "Sobrevivência"],
    armor: "Armaduras leves e escudos",
    weapons: "Armas simples",
    spellcaster: { ability: "SAB", cantrips: 2, level1Known: 4, slots: 2 },
    equipment: "Armadura de couro, escudo, foice, foco druídico, pacote de explorador",
    summary: "Guardião da natureza com magias elementais, cura e metamorfose animal.",
    features: ["Druídico (idioma secreto)", "Ordem Primal (Mago ou Guardião)", "Conjuração natural preparada"]
  },
  {
    id: "feiticeiro",
    name: "Feiticeiro",
    hitDie: 6,
    primary: ["CAR"],
    saves: ["CON", "CAR"],
    skillChoices: 2,
    skillsPool: ["Arcanismo", "Enganação", "Intimidação", "Intuição", "Persuasão", "Religião"],
    armor: "Nenhuma",
    weapons: "Armas simples",
    spellcaster: { ability: "CAR", cantrips: 4, level1Known: 2, slots: 2 },
    equipment: "Lança ou besta leve, 2 adagas, foco arcano, pacote de explorador",
    summary: "Conjurador de magia inata capaz de potencializar feitiços com Feitiçaria Inata.",
    features: ["Feitiçaria Inata (bônus em CD e vantagem)", "4 truques iniciais", "Acesso futuro a Metamagia"]
  },
  {
    id: "guardiao",
    name: "Guardião",
    hitDie: 10,
    primary: ["DES", "SAB"],
    saves: ["FOR", "DES"],
    skillChoices: 3,
    skillsPool: ["Atletismo", "Furtividade", "Intuição", "Investigação", "Lidar com Animais", "Natureza", "Percepção", "Sobrevivência"],
    armor: "Armaduras leves, médias e escudos",
    weapons: "Armas simples e marciais",
    spellcaster: { ability: "SAB", cantrips: 0, level1Known: 2, slots: 2 },
    equipment: "Armadura de couro batido, arco longo, 20 flechas, espada curta, pacote de explorador",
    summary: "Rastreador e caçador tático que combina combate ágil e magia natural.",
    features: ["Inimigo Favorito (Marca do Caçador preparada)", "Maestria em Armas (2 armas)", "Conjuração desde o nível 1"]
  },
  {
    id: "guerreiro",
    name: "Guerreiro",
    hitDie: 10,
    primary: ["FOR", "DES"],
    saves: ["FOR", "CON"],
    skillChoices: 2,
    skillsPool: ["Acrobacia", "Atletismo", "História", "Intimidação", "Intuição", "Lidar com Animais", "Percepção", "Persuasão", "Sobrevivência"],
    armor: "Todas as armaduras e escudos",
    weapons: "Armas simples e marciais",
    spellcaster: null,
    equipment: "Cota de malha ou couro batido, espada longa e escudo (ou arco), pacote de explorador",
    summary: "Especialista em armas e tática com alta resistência e recuperação rápida.",
    features: ["Estilo de Luta (talento de estilo)", "Retomar o Fôlego (cura bônus)", "Maestria em Armas (3 armas)"]
  },
  {
    id: "ladino",
    name: "Ladino",
    hitDie: 8,
    primary: ["DES"],
    saves: ["DES", "INT"],
    skillChoices: 4,
    skillsPool: ["Acrobacia", "Atletismo", "Atuação", "Enganação", "Furtividade", "Intimidação", "Intuição", "Investigação", "Percepção", "Persuasão", "Prestidigitação"],
    armor: "Armaduras leves",
    weapons: "Armas simples e marciais com Acuidade/Leve",
    spellcaster: null,
    equipment: "Armadura de couro, 2 adagas, espada curta, arco curto, ferramentas de ladrão, pacote de assaltante",
    summary: "Especialista furtivo focado em Ataque Furtivo, perícias e mobilidade.",
    features: ["Especialização (dobro de proficiência em 2 perícias)", "Ataque Furtivo (+1d6)", "Maestria em Armas e Gíria de Ladrão"]
  },
  {
    id: "mago",
    name: "Mago",
    hitDie: 6,
    primary: ["INT"],
    saves: ["INT", "SAB"],
    skillChoices: 2,
    skillsPool: ["Arcanismo", "História", "Intuição", "Investigação", "Medicina", "Natureza", "Religião"],
    armor: "Nenhuma",
    weapons: "Armas simples",
    spellcaster: { ability: "INT", cantrips: 3, level1Known: 6, slots: 2 },
    equipment: "Cajado, componente ou foco arcano, grimório, pacote de estudioso",
    summary: "Estudioso arcano com o maior repertório de magias e rituais.",
    features: ["Grimório com 6 magias de 1º círculo", "Recuperação Arcana (descanso curto)", "Adepto de Rituais no grimório"]
  },
  {
    id: "monge",
    name: "Monge",
    hitDie: 8,
    primary: ["DES", "SAB"],
    saves: ["FOR", "DES"],
    skillChoices: 2,
    skillsPool: ["Acrobacia", "Atletismo", "Furtividade", "História", "Intuição", "Religião"],
    armor: "Nenhuma",
    weapons: "Armas simples e marciais leves",
    spellcaster: null,
    equipment: "Lança ou espada curta, 5 dardos, pacote de explorador",
    summary: "Artista marcial veloz que combate desarmado com foco e disciplina.",
    features: ["Artes Marciais (golpe d6 + ataque bônus)", "Defesa sem Armadura (CA 10 + DES + SAB)", "Foco em mobilidade e controle"]
  },
  {
    id: "paladino",
    name: "Paladino",
    hitDie: 10,
    primary: ["FOR", "CAR"],
    saves: ["SAB", "CAR"],
    skillChoices: 2,
    skillsPool: ["Atletismo", "Intimidação", "Intuição", "Medicina", "Persuasão", "Religião"],
    armor: "Todas as armaduras e escudos",
    weapons: "Armas simples e marciais",
    spellcaster: { ability: "CAR", cantrips: 0, level1Known: 2, slots: 2 },
    equipment: "Cota de malha, escudo, espada longa, 6 azagaias, símbolo sagrado, pacote de sacerdote",
    summary: "Campeão juramentado que une armadura pesada, cura pelas mãos e magias divinas.",
    features: ["Cura pelas Mãos (reserva 5 × nível)", "Maestria em Armas (2 armas)", "Conjuração divina desde o nível 1"]
  }
];

const DND_SPECIES = [
  { id: "anao", name: "Anão", size: "Médio", speed: "9 m", traits: "Visão no Escuro 36 m · Resistência a veneno · +1 PV por nível · Sentido Sísmico breve." },
  { id: "draconato", name: "Draconato", size: "Médio", speed: "9 m", traits: "Ancestralidade dracônica · Arma de sopro em cone ou linha · Resistência elemental · Visão no Escuro 18 m." },
  { id: "elfo", name: "Elfo", size: "Médio", speed: "9 m", traits: "Visão no Escuro 18 m · Linhagem Élfica (Alta, Floresta ou Drow) · Transe (descanso em 4h) · Percepção/Intuição/Sobrevivência." },
  { id: "gnomo", name: "Gnomo", size: "Pequeno", speed: "9 m", traits: "Visão no Escuro 18 m · Astúcia Gnômica (vantagem em INT/SAB/CAR vs. magia) · Linhagem da Floresta ou Rocha." },
  { id: "golias", name: "Golias", size: "Médio", speed: "10,5 m", traits: "Ancestralidade Gigante (poder elementar/físico) · Porte Grande temporário · Capacidade de carga elevada." },
  { id: "humano", name: "Humano", size: "Médio/Pequeno", speed: "9 m", traits: "Versátil (1 talento de origem extra) · Habilidoso (1 perícia extra) · Inspiração Heroica a cada descanso longo." },
  { id: "orc", name: "Orc", size: "Médio", speed: "9 m", traits: "Impulso de Adrenalina (Disparada bônus + PV temp.) · Visão no Escuro 36 m · Resistência Implacável (1×/descanso longo)." },
  { id: "pequenino", name: "Pequenino", size: "Pequeno", speed: "9 m", traits: "Sortudo (rerrola 1 natural) · Bravura (vantagem contra medo) · Agilidade e Furtividade natural." },
  { id: "tiferino", name: "Tiferino", size: "Médio/Pequeno", speed: "9 m", traits: "Visão no Escuro 18 m · Legado Ínfero (Abissal, Ctônico ou Infernal) com resistência e truque próprio." }
];

const DND_ORIGIN_FEATS = [
  { id: "alerta", name: "Alerta", summary: "Soma Proficiência na Iniciativa e permite trocar sua iniciativa com um aliado voluntário." },
  { id: "artesao", name: "Artesão", summary: "Proficiência em 3 ferramentas de artesão, desconto de 20% em compras comuns e criação rápida." },
  { id: "atacante_selvagem", name: "Atacante Selvagem", summary: "Uma vez por turno, pode rolar novamente os dados de dano de uma arma e escolher o maior resultado." },
  { id: "briguento", name: "Briguento de Taverna", summary: "Dano desarmado melhorado (1d4 + FOR), rerrola 1s, empurrão em acerto e uso de armas improvisadas." },
  { id: "curandeiro", name: "Curandeiro", summary: "Usa kit médico para restaurar PV (dado de vida do alvo + Proficiência) e rerrola 1s em curas." },
  { id: "habilidoso", name: "Habilidoso", summary: "Concede proficiência em qualquer combinação de 3 perícias ou ferramentas." },
  { id: "iniciado_magia", name: "Iniciado em Magia", summary: "Aprende 2 truques e 1 magia de 1º círculo (Clérigo, Druida ou Mago) com 1 uso grátis/dia." },
  { id: "musico", name: "Músico", summary: "Proficiência em 3 instrumentos; ao tocar no descanso, concede Inspiração Heroica a aliados." },
  { id: "robusto", name: "Robusto", summary: "Aumenta seu PV máximo em +2 por nível (incluindo o nível atual)." },
  { id: "sortudo", name: "Sortudo", summary: "Pontos de Sorte iguais à Proficiência para ganhar vantagem ou impor desvantagem em d20." }
];

const DND_BACKGROUNDS = [
  { id: "acolito", name: "Acólito", abilities: ["INT", "SAB", "CAR"], skills: ["Intuição", "Religião"], tool: "Suprimentos de Calígrafo", featId: "iniciado_magia" },
  { id: "andarilho", name: "Andarilho", abilities: ["DES", "SAB", "CAR"], skills: ["Intuição", "Furtividade"], tool: "Ferramentas de Ladrão", featId: "sortudo" },
  { id: "artesao", name: "Artesão", abilities: ["FOR", "DES", "INT"], skills: ["Investigação", "Persuasão"], tool: "Ferramentas de Artesão", featId: "artesao" },
  { id: "artista", name: "Artista", abilities: ["FOR", "DES", "CAR"], skills: ["Acrobacia", "Atuação"], tool: "Instrumento Musical", featId: "musico" },
  { id: "charlatao", name: "Charlatão", abilities: ["DES", "CON", "CAR"], skills: ["Enganação", "Prestidigitação"], tool: "Kit de Falsificação", featId: "habilidoso" },
  { id: "criminoso", name: "Criminoso", abilities: ["DES", "CON", "INT"], skills: ["Prestidigitação", "Furtividade"], tool: "Ferramentas de Ladrão", featId: "alerta" },
  { id: "eremita", name: "Eremita", abilities: ["CON", "SAB", "CAR"], skills: ["Medicina", "Religião"], tool: "Kit de Herbalismo", featId: "curandeiro" },
  { id: "escriba", name: "Escriba", abilities: ["DES", "INT", "SAB"], skills: ["Investigação", "Percepção"], tool: "Suprimentos de Calígrafo", featId: "habilidoso" },
  { id: "fazendeiro", name: "Fazendeiro", abilities: ["FOR", "CON", "SAB"], skills: ["Lidar com Animais", "Natureza"], tool: "Ferramentas de Carpinteiro", featId: "robusto" },
  { id: "guarda", name: "Guarda", abilities: ["FOR", "INT", "SAB"], skills: ["Atletismo", "Percepção"], tool: "Kit de Jogos", featId: "alerta" },
  { id: "guia", name: "Guia", abilities: ["DES", "CON", "SAB"], skills: ["Furtividade", "Sobrevivência"], tool: "Ferramentas de Cartógrafo", featId: "iniciado_magia" },
  { id: "marinheiro", name: "Marinheiro", abilities: ["FOR", "DES", "SAB"], skills: ["Acrobacia", "Percepção"], tool: "Ferramentas de Navegador", featId: "briguento" },
  { id: "mercador", name: "Mercador", abilities: ["CON", "INT", "CAR"], skills: ["Lidar com Animais", "Persuasão"], tool: "Ferramentas de Navegador", featId: "sortudo" },
  { id: "nobre", name: "Nobre", abilities: ["FOR", "INT", "CAR"], skills: ["História", "Persuasão"], tool: "Kit de Jogos", featId: "habilidoso" },
  { id: "sabio", name: "Sábio", abilities: ["CON", "INT", "SAB"], skills: ["Arcanismo", "História"], tool: "Suprimentos de Calígrafo", featId: "iniciado_magia" },
  { id: "soldado", name: "Soldado", abilities: ["FOR", "DES", "CON"], skills: ["Atletismo", "Intimidação"], tool: "Kit de Jogos", featId: "atacante_selvagem" }
];

const DND_SPELLS = [
  { id: "chama_sagrada", name: "Chama Sagrada", level: 0, school: "Evocação", classes: ["Clérigo"], time: "1 Ação", range: "18 m", conc: false, ritual: false, summary: "Fogo radiante desce sobre um alvo (salvaguarda de DES, 1d8 dano radiante, ignora cobertura)." },
  { id: "luz", name: "Luz", level: 0, school: "Evocação", classes: ["Bardo", "Clérigo", "Feiticeiro", "Mago"], time: "1 Ação", range: "Toque", conc: false, ritual: false, summary: "Ilumina um objeto em 6 m de luz plena e mais 6 m de penumbra por 1 hora." },
  { id: "mao_magica", name: "Mão Mágica", level: 0, school: "Conjuração", classes: ["Bardo", "Bruxo", "Feiticeiro", "Mago"], time: "1 Ação", range: "9 m", conc: false, ritual: false, summary: "Cria uma mão espectral capaz de manipular objetos leves à distância." },
  { id: "orientacao", name: "Orientação", level: 0, school: "Adivinhação", classes: ["Clérigo", "Druida"], time: "1 Ação", range: "Toque", conc: true, ritual: false, summary: "Concede +1d4 no próximo teste da perícia escolhida dentro de 1 minuto." },
  { id: "prestidigitacao", name: "Prestidigitação Arcana", level: 0, school: "Transmutação", classes: ["Bardo", "Bruxo", "Feiticeiro", "Mago"], time: "1 Ação", range: "3 m", conc: false, ritual: false, summary: "Pequenos truques sensoriais, acender velas, limpar objetos ou resfriar comida." },
  { id: "raio_fogo", name: "Raio de Fogo", level: 0, school: "Evocação", classes: ["Feiticeiro", "Mago"], time: "1 Ação", range: "36 m", conc: false, ritual: false, summary: "Ataque mágico à distância que causa 1d10 de dano ígneo e incendeia objetos inflamáveis." },
  { id: "rajada_mistica", name: "Rajada Mística", level: 0, school: "Evocação", classes: ["Bruxo"], time: "1 Ação", range: "36 m", conc: false, ritual: false, summary: "Feixe de energia energética (1d10 de dano de força; ganha feixes extras em níveis altos)." },
  { id: "estabilizar", name: "Estabilizar", level: 0, school: "Necromancia", classes: ["Clérigo", "Druida"], time: "1 Ação", range: "Toque", conc: false, ritual: false, summary: "Estabiliza imediatamente uma criatura com 0 PV." },
  { id: "chicote_espinhos", name: "Chicote de Espinhos", level: 0, school: "Transmutação", classes: ["Druida"], time: "1 Ação", range: "9 m", conc: false, ritual: false, summary: "Ataque mágico que causa 1d6 perfurante e puxa o alvo 3 m em sua direção." },
  { id: "zombaria_cruel", name: "Zombaria Cruel", level: 0, school: "Encantamento", classes: ["Bardo"], time: "1 Ação", range: "18 m", conc: false, ritual: false, summary: "Salvaguarda de SAB; causa 1d6 psíquico e desvantagem no próximo ataque do alvo." },

  { id: "armadura_arcana", name: "Armadura Arcana", level: 1, school: "Abjuração", classes: ["Feiticeiro", "Mago"], time: "1 Ação", range: "Toque", conc: false, ritual: false, summary: "Define a CA de um alvo sem armadura como 13 + DES por 8 horas." },
  { id: "bencao", name: "Bênção", level: 1, school: "Encantamento", classes: ["Clérigo", "Paladino"], time: "1 Ação", range: "9 m", conc: true, ritual: false, summary: "Até 3 aliados adicionam +1d4 em ataques e salvaguardas por 1 minuto." },
  { id: "curar_ferimentos", name: "Curar Ferimentos", level: 1, school: "Abjuração", classes: ["Bardo", "Clérigo", "Druida", "Guardião", "Paladino"], time: "1 Ação", range: "Toque", conc: false, ritual: false, summary: "Em 2024 restaura 2d8 + mod. de conjuração PV (+2d8 por círculo acima)." },
  { id: "detectar_magia", name: "Detectar Magia", level: 1, school: "Adivinhação", classes: ["Bardo", "Clérigo", "Druida", "Feiticeiro", "Guardião", "Mago", "Paladino"], time: "1 Ação", range: "Pessoal", conc: true, ritual: true, summary: "Revela auras mágicas e escolas em até 9 m." },
  { id: "escudo_arcano", name: "Escudo Arcano", level: 1, school: "Abjuração", classes: ["Feiticeiro", "Mago"], time: "1 Reação", range: "Pessoal", conc: false, ritual: false, summary: "+5 na CA até seu próximo turno e anula Mísseis Mágicos." },
  { id: "marca_cacador", name: "Marca do Caçador", level: 1, school: "Adivinhação", classes: ["Guardião"], time: "1 Ação Bônus", range: "27 m", conc: true, ritual: false, summary: "Causa +1d6 de dano extra contra a presa e dá vantagem para rastreá-la." },
  { id: "misseis_magicos", name: "Mísseis Mágicos", level: 1, school: "Evocação", classes: ["Feiticeiro", "Mago"], time: "1 Ação", range: "36 m", conc: false, ritual: false, summary: "Dispara 3 dardos que acertam automaticamente (1d4 + 1 de força cada)." },
  { id: "onda_trovejante", name: "Onda Trovejante", level: 1, school: "Evocação", classes: ["Bardo", "Druida", "Feiticeiro", "Mago"], time: "1 Ação", range: "Cubo 4,5 m", conc: false, ritual: false, summary: "Salvaguarda de CON; 2d8 trovejante e empurra 3 m." },
  { id: "palavra_curativa", name: "Palavra Curativa", level: 1, school: "Abjuração", classes: ["Bardo", "Clérigo", "Druida"], time: "1 Ação Bônus", range: "18 m", conc: false, ritual: false, summary: "Em 2024 restaura 2d4 + mod. de conjuração PV à distância." },
  { id: "compreender_idiomas", name: "Compreender Idiomas", level: 1, school: "Adivinhação", classes: ["Bardo", "Bruxo", "Feiticeiro", "Mago"], time: "1 Ação", range: "Pessoal", conc: false, ritual: true, summary: "Entende qualquer idioma falado ou escrito por 1 hora." },
  { id: "bruxaria", name: "Bruxaria (Hex)", level: 1, school: "Encantamento", classes: ["Bruxo"], time: "1 Ação Bônus", range: "27 m", conc: true, ritual: false, summary: "+1d6 necrótico por acerto contra o alvo e desvantagem em testes de um atributo." },

  { id: "invisibilidade", name: "Invisibilidade", level: 2, school: "Ilusão", classes: ["Bardo", "Bruxo", "Feiticeiro", "Mago"], time: "1 Ação", range: "Toque", conc: true, ritual: false, summary: "Alvo fica invisível até atacar, causar dano ou conjurar outra magia." },
  { id: "passo_nebuloso", name: "Passo Nebuloso", level: 2, school: "Conjuração", classes: ["Bruxo", "Feiticeiro", "Mago"], time: "1 Ação Bônus", range: "Pessoal", conc: false, ritual: false, summary: "Teleporta até 9 m para um espaço desocupado visível." },
  { id: "restauracao_menor", name: "Restauração Menor", level: 2, school: "Abjuração", classes: ["Bardo", "Clérigo", "Druida", "Guardião", "Paladino"], time: "1 Ação Bônus", range: "Toque", conc: false, ritual: false, summary: "Encerra uma doença ou condição: Cego, Surdo, Paralisado ou Envenenado." },
  { id: "segurar_pessoa", name: "Imobilizar Pessoa", level: 2, school: "Encantamento", classes: ["Bardo", "Bruxo", "Clérigo", "Druida", "Feiticeiro", "Mago"], time: "1 Ação", range: "18 m", conc: true, ritual: false, summary: "Salvaguarda de SAB; paralisa um humanoide por até 1 minuto." },
  { id: "arma_espiritual", name: "Arma Espiritual", level: 2, school: "Evocação", classes: ["Clérigo"], time: "1 Ação Bônus", range: "18 m", conc: true, ritual: false, summary: "Em 2024 exige concentração; arma espectral ataca causando 1d8 + mod. de força." },
  { id: "passos_sem_pegadas", name: "Passos sem Pegadas", level: 2, school: "Abjuração", classes: ["Druida", "Guardião"], time: "1 Ação", range: "Pessoal", conc: true, ritual: false, summary: "Concede +10 em Furtividade a você e aliados em 9 m." },

  { id: "bola_fogo", name: "Bola de Fogo", level: 3, school: "Evocação", classes: ["Feiticeiro", "Mago"], time: "1 Ação", range: "45 m", conc: false, ritual: false, summary: "Explosão de 6 m de raio causando 8d6 de dano ígneo (salvaguarda de DES)." },
  { id: "contramagia", name: "Contramagia", level: 3, school: "Abjuração", classes: ["Bruxo", "Feiticeiro", "Mago"], time: "1 Reação", range: "18 m", conc: false, ritual: false, summary: "Em 2024 força o conjurador a fazer salvaguarda de CON para não perder a magia (sem gastar espaço dele)." },
  { id: "revivificar", name: "Revivificar", level: 3, school: "Necromancia", classes: ["Clérigo", "Druida", "Guardião", "Paladino"], time: "1 Ação", range: "Toque", conc: false, ritual: false, summary: "Devolve à vida com 1 PV uma criatura morta há até 1 minuto." },
  { id: "voar", name: "Voar", level: 3, school: "Transmutação", classes: ["Bruxo", "Feiticeiro", "Mago"], time: "1 Ação", range: "Toque", conc: true, ritual: false, summary: "Concede deslocamento de voo de 18 m por até 10 minutos." },
  { id: "dissipar_magia", name: "Dissipar Magia", level: 3, school: "Abjuração", classes: ["Bardo", "Bruxo", "Clérigo", "Druida", "Feiticeiro", "Guardião", "Mago", "Paladino"], time: "1 Ação", range: "36 m", conc: false, ritual: false, summary: "Encerra automaticamente magias de 3º círculo ou menor no alvo." },

  { id: "invisibilidade_maior", name: "Invisibilidade Maior", level: 4, school: "Ilusão", classes: ["Bardo", "Feiticeiro", "Mago"], time: "1 Ação", range: "Toque", conc: true, ritual: false, summary: "Permanece invisível mesmo atacando ou conjurando magias." },
  { id: "porta_dimensional", name: "Porta Dimensional", level: 4, school: "Conjuração", classes: ["Bardo", "Bruxo", "Feiticeiro", "Mago"], time: "1 Ação", range: "150 m", conc: false, ritual: false, summary: "Teleporta você e um aliado voluntário até 150 m." },
  { id: "banimento", name: "Banimento", level: 4, school: "Abjuração", classes: ["Bruxo", "Clérigo", "Feiticeiro", "Mago", "Paladino"], time: "1 Ação", range: "18 m", conc: true, ritual: false, summary: "Salvaguarda de CAR; envia temporariamente (ou permanentemente) para outro plano." },

  { id: "reviver_mortos", name: "Reviver os Mortos", level: 5, school: "Necromancia", classes: ["Bardo", "Clérigo", "Paladino"], time: "1 Hora", range: "Toque", conc: false, ritual: false, summary: "Ressuscita criatura morta há até 10 dias com penalidades temporárias." },
  { id: "cone_frio", name: "Cone de Frio", level: 5, school: "Evocação", classes: ["Druida", "Feiticeiro", "Mago"], time: "1 Ação", range: "Cone 18 m", conc: false, ritual: false, summary: "Salvaguarda de CON; 8d8 de dano de frio em grande cone." },
  { id: "telecinese", name: "Telecinese", level: 5, school: "Transmutação", classes: ["Feiticeiro", "Mago"], time: "1 Ação", range: "18 m", conc: true, ritual: false, summary: "Move criaturas ou objetos grandes com o poder da mente." },

  { id: "cura_completa", name: "Cura Completa", level: 6, school: "Abjuração", classes: ["Clérigo", "Druida"], time: "1 Ação", range: "18 m", conc: false, ritual: false, summary: "Restaura 70 PV e encerra cegueira, surdez e doenças." },
  { id: "desintegrar", name: "Desintegrar", level: 6, school: "Transmutação", classes: ["Feiticeiro", "Mago"], time: "1 Ação", range: "18 m", conc: false, ritual: false, summary: "Salvaguarda de DES; 10d6 + 40 de dano de força; reduz a pó se chegar a 0 PV." },
  { id: "teletransporte", name: "Teletransporte", level: 7, school: "Conjuração", classes: ["Bardo", "Feiticeiro", "Mago"], time: "1 Ação", range: "3 m", conc: false, ritual: false, summary: "Transporta você e até 8 aliados para um destino conhecido no mesmo plano." },
  { id: "palavra_poder_matar", name: "Palavra de Poder: Matar", level: 9, school: "Encantamento", classes: ["Bardo", "Bruxo", "Feiticeiro", "Mago"], time: "1 Ação", range: "18 m", conc: false, ritual: false, summary: "Mata instantaneamente uma criatura visível com 100 PV ou menos." },
  { id: "desejo", name: "Desejo", level: 9, school: "Conjuração", classes: ["Feiticeiro", "Mago"], time: "1 Ação", range: "Pessoal", conc: false, ritual: false, summary: "Reproduz qualquer magia de até 8º círculo ou altera a realidade." },
  { id: "escudo_da_fe", name: "Escudo da Fé", level: 1, school: "Abjuração", classes: ["Clérigo", "Paladino"], time: "1 Ação Bônus", range: "18 m", conc: true, ritual: false, summary: "Campo cintilante concede +2 na CA de uma criatura por até 10 minutos." },
  { id: "maos_flamejantes", name: "Mãos Flamejantes", level: 1, school: "Evocação", classes: ["Feiticeiro", "Mago"], time: "1 Ação", range: "Cone 4,5 m", conc: false, ritual: false, summary: "Leque de chamas (salvaguarda de DES; 3d6 de dano ígneo)." },
  { id: "sono", name: "Sono", level: 1, school: "Encantamento", classes: ["Bardo", "Feiticeiro", "Mago"], time: "1 Ação", range: "18 m", conc: true, ritual: false, summary: "Em 2024 criaturas na esfera de 1,5 m fazem salvaguarda de SAB ou ficam Incapacitadas e Inconscientes." },
  { id: "arma_espiritual_ajuda", name: "Auxílio", level: 2, school: "Abjuração", classes: ["Bardo", "Clérigo", "Druida", "Guardião", "Paladino"], time: "1 Ação", range: "9 m", conc: false, ritual: false, summary: "Aumenta os PV atuais e máximos de até 3 aliados em +5 por 8 horas." },
  { id: "velocidade", name: "Velocidade (Haste)", level: 3, school: "Transmutação", classes: ["Feiticeiro", "Mago"], time: "1 Ação", range: "9 m", conc: true, ritual: false, summary: "Dobra deslocamento, +2 CA, vantagem em DES e concede 1 ação adicional limitada por turno." },
  { id: "muralha_fogo", name: "Muralha de Fogo", level: 4, school: "Evocação", classes: ["Druida", "Feiticeiro", "Mago"], time: "1 Ação", range: "36 m", conc: true, ritual: false, summary: "Erigue parede de chamas (5d8 ígneo ao atravessar ou terminar perto)." },
  { id: "metamorfose", name: "Metamorfose", level: 4, school: "Transmutação", classes: ["Bardo", "Druida", "Feiticeiro", "Mago"], time: "1 Ação", range: "18 m", conc: true, ritual: false, summary: "Transforma uma criatura em outra fera com seus PV e ataques temporários." }
];

const DND_SPELL_SCHOOLS = [
  "Abjuração", "Adivinhação", "Conjuração", "Encantamento",
  "Evocação", "Ilusão", "Necromancia", "Transmutação"
];

const DND_ITEMS = [
  // Armas
  {
    id: "dnd_adaga",
    system: "dnd_2024",
    kind: "item",
    name: "Adaga",
    category: "Armas",
    meta: "1d4 perfurante · Acuidade, Leve, Arremesso (6/18 m) · Maestria: Cortar",
    cost: "2 PO",
    weight: "0,5 kg",
    summary: "Lâmina ágil e fácil de ocultar. Maestria Cortar (Nick): o ataque extra de duas armas pode ser feito na própria ação Atacar."
  },
  {
    id: "dnd_espada_curta",
    system: "dnd_2024",
    kind: "item",
    name: "Espada Curta",
    category: "Armas",
    meta: "1d6 perfurante · Acuidade, Leve · Maestria: Perturbar",
    cost: "10 PO",
    weight: "1 kg",
    summary: "Arma marcial leve e rápida. Maestria Perturbar (Vex): ao acertar e causar dano, concede Vantagem no próximo ataque contra o mesmo alvo."
  },
  {
    id: "dnd_espada_longa",
    system: "dnd_2024",
    kind: "item",
    name: "Espada Longa",
    category: "Armas",
    meta: "1d8 cortante (Versátil 1d10) · Maestria: Abrandar",
    cost: "15 PO",
    weight: "1,5 kg",
    summary: "Clássica arma marcial de cavaleiros. Maestria Abrandar (Slow): reduz em 3 m o deslocamento do alvo atingido até seu próximo turno."
  },
  {
    id: "dnd_espada_grande",
    system: "dnd_2024",
    kind: "item",
    name: "Espada Grande (Montante)",
    category: "Armas",
    meta: "2d6 cortante · Pesada, Duas Mãos · Maestria: Raspar",
    cost: "50 PO",
    weight: "3 kg",
    summary: "Lâmina colossal de duas mãos. Maestria Raspar (Graze): mesmo ao errar o ataque, causa dano igual ao mod. do atributo usado."
  },
  {
    id: "dnd_machado_grande",
    system: "dnd_2024",
    kind: "item",
    name: "Machado Grande",
    category: "Armas",
    meta: "1d12 cortante · Pesada, Duas Mãos · Maestria: Cutilar",
    cost: "30 PO",
    weight: "3,5 kg",
    summary: "Machado brutal. Maestria Cutilar (Cleave): ao acertar, realiza 1 ataque corpo a corpo extra contra outra criatura adjacente ao alvo."
  },
  {
    id: "dnd_rapieira",
    system: "dnd_2024",
    kind: "item",
    name: "Rapieira",
    category: "Armas",
    meta: "1d8 perfurante · Acuidade · Maestria: Perturbar",
    cost: "25 PO",
    weight: "1 kg",
    summary: "Espada de esgrima de alta precisão baseada em Destreza. Maestria Perturbar (Vex): acertos preparam o próximo golpe com Vantagem."
  },
  {
    id: "dnd_martelo_guerra",
    system: "dnd_2024",
    kind: "item",
    name: "Martelo de Guerra",
    category: "Armas",
    meta: "1d8 contundente (Versátil 1d10) · Maestria: Empurrar",
    cost: "15 PO",
    weight: "1 kg",
    summary: "Martelo marcial pesado. Maestria Empurrar (Push): ao acertar, empurra criatura Grande ou menor até 3 m para longe."
  },
  {
    id: "dnd_arco_longo",
    system: "dnd_2024",
    kind: "item",
    name: "Arco Longo",
    category: "Armas",
    meta: "1d8 perfurante · Alcance 45/180 m, Pesada, Duas Mãos · Maestria: Abrandar",
    cost: "50 PO",
    weight: "1 kg",
    summary: "Arco de guerra de altíssimo alcance. Maestria Abrandar (Slow): flechas reduzem em 3 m o deslocamento do alvo atingido."
  },
  {
    id: "dnd_besta_leve",
    system: "dnd_2024",
    kind: "item",
    name: "Besta Leve",
    category: "Armas",
    meta: "1d8 perfurante · Alcance 24/96 m, Recarga, Duas Mãos · Maestria: Abrandar",
    cost: "25 PO",
    weight: "2,5 kg",
    summary: "Arma simples prática para conjuradores e batedores. Aplica Maestria Abrandar ao atingir o alvo."
  },
  {
    id: "dnd_cajado",
    system: "dnd_2024",
    kind: "item",
    name: "Bordão / Cajado",
    category: "Armas",
    meta: "1d6 contundente (Versátil 1d8) · Maestria: Derrubar",
    cost: "2 PP",
    weight: "2 kg",
    summary: "Arma simples versátil de monges e magos. Maestria Derrubar (Topple): força salvaguarda de CON ou deixa o alvo Caído."
  },

  // Armaduras & Escudos
  {
    id: "dnd_couro",
    system: "dnd_2024",
    kind: "item",
    name: "Armadura de Couro",
    category: "Armaduras & Escudos",
    meta: "CA 11 + mod. DES · Armadura Leve",
    cost: "10 PO",
    weight: "5 kg",
    summary: "Peitoral e ombreiras de couro curtido flexível. Não impõe desvantagem em testes de Furtividade."
  },
  {
    id: "dnd_couro_batido",
    system: "dnd_2024",
    kind: "item",
    name: "Armadura de Couro Batido",
    category: "Armaduras & Escudos",
    meta: "CA 12 + mod. DES · Armadura Leve",
    cost: "45 PO",
    weight: "6,5 kg",
    summary: "Couro reforçado com rebites metálicos. A melhor proteção leve sem penalidade furtiva."
  },
  {
    id: "dnd_peitoral",
    system: "dnd_2024",
    kind: "item",
    name: "Peitoral de Aço",
    category: "Armaduras & Escudos",
    meta: "CA 14 + DES (máx. 2) · Armadura Média",
    cost: "400 PO",
    weight: "10 kg",
    summary: "Placa peitoral ajustada sobre couro macio. Proteção média robusta que preserva Furtividade sem desvantagem."
  },
  {
    id: "dnd_cota_malha",
    system: "dnd_2024",
    kind: "item",
    name: "Cota de Malha",
    category: "Armaduras & Escudos",
    meta: "CA 16 · Armadura Pesada (FOR 13+) · Desv. Furtividade",
    cost: "75 PO",
    weight: "27,5 kg",
    summary: "Malha metálica entrelaçada completa. Dispensa modificador de Destreza na CA; ideal para guerreiros e paladinos."
  },
  {
    id: "dnd_placas",
    system: "dnd_2024",
    kind: "item",
    name: "Armadura de Placas",
    category: "Armaduras & Escudos",
    meta: "CA 18 · Armadura Pesada (FOR 15+) · Desv. Furtividade",
    cost: "1.500 PO",
    weight: "32,5 kg",
    summary: "O ápice da proteção marcial mundana, oferecendo Classe de Armadura 18 contra ataques físicos."
  },
  {
    id: "dnd_escudo",
    system: "dnd_2024",
    kind: "item",
    name: "Escudo",
    category: "Armaduras & Escudos",
    meta: "+2 na CA · Ocupa 1 mão",
    cost: "10 PO",
    weight: "3 kg",
    summary: "Escudo de madeira ou metal empunhado para aumentar sua Classe de Armadura em +2 enquanto equipado."
  },

  // Equipamentos & Ferramentas
  {
    id: "dnd_pacote_aventureiro",
    system: "dnd_2024",
    kind: "item",
    name: "Mochila de Aventureiro",
    category: "Equipamentos & Ferramentas",
    meta: "Kit de exploração · Corda, tochas, rações, cantil",
    cost: "12 PO",
    weight: "20 kg",
    summary: "Inclui mochila, saco de dormir, caixa de fogo, 10 tochas, 10 dias de rações, cantil e 15 m de corda de cânhamo."
  },
  {
    id: "dnd_kit_curandeiro",
    system: "dnd_2024",
    kind: "item",
    name: "Kit de Curandeiro",
    category: "Equipamentos & Ferramentas",
    meta: "10 usos · Estabiliza criatura (0 PV) sem teste",
    cost: "5 PO",
    weight: "1,5 kg",
    summary: "Bandagens, pomadas e talas. Gastar 1 uso estabiliza criatura com 0 PV automaticamente; com talento Curandeiro, restaura PV."
  },
  {
    id: "dnd_ferramentas_ladrao",
    system: "dnd_2024",
    kind: "item",
    name: "Ferramentas de Ladrão",
    category: "Equipamentos & Ferramentas",
    meta: "DES (Prestidigitação/Furtividade) CD 15 · Fechaduras e armadilhas",
    cost: "25 PO",
    weight: "0,5 kg",
    summary: "Conjunto de limas, gazuas, espelho pequeno e pinças necessário para destrancar portas e desarmar armadilhas mecânicas."
  },
  {
    id: "dnd_foco_arcano",
    system: "dnd_2024",
    kind: "item",
    name: "Foco Arcano (Orbe / Varinha)",
    category: "Equipamentos & Ferramentas",
    meta: "Substitui componentes materiais sem custo em PO",
    cost: "10–20 PO",
    weight: "0,5 kg",
    summary: "Canalizador encantado para bruxos, feiticeiros e magos conjurarem magias dispensando bolsa de componentes."
  },
  {
    id: "dnd_simbolo_sagrado",
    system: "dnd_2024",
    kind: "item",
    name: "Símbolo Sagrado (Amuleto / Escudo)",
    category: "Equipamentos & Ferramentas",
    meta: "Foco divino · Clérigo e Paladino",
    cost: "5 PO",
    weight: "0,5 kg",
    summary: "Insígnia divina usada como foco de conjuração e para Canalizar Divindade em combate."
  },

  // Poções & Itens Mágicos
  {
    id: "dnd_pocao_cura",
    system: "dnd_2024",
    kind: "item",
    name: "Poção de Cura",
    category: "Poções & Itens Mágicos",
    meta: "Comum · Ação Bônus (2024) · Cura 2d4 + 2 PV",
    cost: "50 PO",
    weight: "0,25 kg",
    summary: "Líquido rubi mágico. Em D&D 2024 pode ser bebido como Ação Bônus ou administrado a um aliado adjacente, recuperando 2d4 + 2 PV."
  },
  {
    id: "dnd_pocao_cura_maior",
    system: "dnd_2024",
    kind: "item",
    name: "Poção de Cura Maior",
    category: "Poções & Itens Mágicos",
    meta: "Incomum · Ação Bônus (2024) · Cura 4d4 + 4 PV",
    cost: "150 PO",
    weight: "0,25 kg",
    summary: "Frasco alquímico concentrado que restaura 4d4 + 4 Pontos de Vida instantaneamente."
  },
  {
    id: "dnd_bolsa_carga",
    system: "dnd_2024",
    kind: "item",
    name: "Bolsa de Carga (Bag of Holding)",
    category: "Poções & Itens Mágicos",
    meta: "Incomum · Espaço extradimensional (250 kg) · Pesa sempre 7,5 kg",
    cost: "400 PO",
    weight: "7,5 kg",
    summary: "Espaço interno muito maior que o exterior, comportando até 250 kg de tesouros e equipamentos. Recuperar um item leva 1 Ação Bônus."
  },
  {
    id: "dnd_capa_protecao",
    system: "dnd_2024",
    kind: "item",
    name: "Capa da Proteção",
    category: "Poções & Itens Mágicos",
    meta: "Incomum · Sintonia · +1 na CA e em todas as Salvaguardas",
    cost: "400 PO",
    weight: "0,5 kg",
    summary: "Manto tecido com fios arcanos. Enquanto sintonizado e vestido, concede bônus de +1 na CA e em todos os testes de resistência."
  },
  {
    id: "dnd_arma_mais_1",
    system: "dnd_2024",
    kind: "item",
    name: "Arma +1 (Encantada)",
    category: "Poções & Itens Mágicos",
    meta: "Incomum · +1 nas jogadas de ataque e dano",
    cost: "400 PO",
    weight: "Variável",
    summary: "Arma mágica imbuída de runas permanentes que supera resistências a dano não mágico e garante +1 de ataque e dano."
  },
  {
    id: "dnd_botas_elficas",
    system: "dnd_2024",
    kind: "item",
    name: "Botas Élficas",
    category: "Poções & Itens Mágicos",
    meta: "Incomum · Vantagem em Furtividade (passos silenciosos)",
    cost: "400 PO",
    weight: "0,5 kg",
    summary: "Seus passos não produzem som em qualquer superfície, garantindo Vantagem em testes de Destreza (Furtividade) baseados em mover-se em silêncio."
  }
];

const DND_RULES_COMPENDIUM = [
  {
    id: "dnd_teste_d20",
    category: "Visão geral",
    title: "Testes de D20 e Dificuldade (CD)",
    summary: "Role 1d20 + modificador de atributo + proficiência (se aplicável) contra a CD.",
    blocks: [
      {
        subtitle: "Escala de Dificuldade",
        items: [
          "Muito Fácil: CD 5 · Fácil: CD 10 · Média: CD 15.",
          "Difícil: CD 20 · Muito Difícil: CD 25 · Quase Impossível: CD 30.",
          "Vantagem / Desvantagem: role 2d20 e use o maior ou o menor (nunca acumulam)."
        ]
      },
      {
        subtitle: "Bônus de Proficiência",
        items: [
          "Níveis 1–4: +2 · Níveis 5–8: +3 · Níveis 9–12: +4 · Níveis 13–16: +5 · Níveis 17–20: +6.",
          "Inspiração Heroica (2024): permite rerrolar qualquer dado imediatamente após rolar."
        ]
      }
    ]
  },
  {
    id: "dnd_combate_acoes",
    category: "Combate e ações",
    title: "Estrutura de Turno e Ações de Combate",
    summary: "Cada turno oferece Deslocamento, 1 Ação, até 1 Ação Bônus e 1 Reação por rodada.",
    blocks: [
      {
        subtitle: "Ações Principais",
        items: [
          "Atacar: realiza ataques com arma ou desarmado (com Maestria em Armas em 2024).",
          "Esquivar: ataques contra você têm Desvantagem; vantagem em salvaguardas de DES.",
          "Desengajar: move-se sem provocar Ataques de Oportunidade.",
          "Disparada: soma seu deslocamento novamente no turno.",
          "Ajudar: concede Vantagem ao próximo teste ou ataque de um aliado.",
          "Esconder-se (2024): exige Furtividade CD 15 e cobertura/obscurecimento.",
          "Estudar / Influenciar / Usar Objeto / Preparar / Magia."
        ]
      },
      {
        subtitle: "Descanso Curto e Longo",
        items: [
          "Descanso Curto (1h): gaste Dados de Vida para recuperar PV e recarregue habilidades curtas.",
          "Descanso Longo (8h): recupera todos os PV, metade dos Dados de Vida, espaços de magia e reduz 1 nível de Exaustão."
        ]
      }
    ]
  },
  {
    id: "dnd_maestrias",
    category: "Combate e ações",
    title: "Maestrias em Armas (D&D 2024)",
    summary: "Propriedades táticas especiais ativadas por classes marciais ao usar armas dominadas.",
    table: {
      headers: ["Maestria", "Efeito resumido"],
      rows: [
        ["Cutilar (Cleave)", "Ao acertar, pode atacar outra criatura adjacente ao alvo (sem mod. no dano)."],
        ["Raspar (Graze)", "Mesmo se errar o ataque, causa dano igual ao mod. do atributo usado."],
        ["Cortar (Nick)", "Move o ataque extra de arma leve para a própria ação Atacar."],
        ["Empurrar (Push)", "Empurra o alvo Grande ou menor até 3 m em linha reta."],
        ["Abrandar (Slow)", "Reduz o deslocamento do alvo em 3 m até o início do seu próximo turno."],
        ["Derrubar (Topple)", "Força salvaguarda de CON (CD 8 + Prof. + mod.) para não cair Caído."],
        ["Perturbar (Vex)", "Concede Vantagem no próximo ataque contra o mesmo alvo."]
      ]
    }
  },
  {
    id: "dnd_condicoes",
    category: "Condições",
    title: "Condições Principais (SRD 5.2)",
    summary: "Efeitos de status rápidos para consulta imediata em combate.",
    table: {
      headers: ["Condição", "Resumo prático"],
      rows: [
        ["Agarrado", "Deslocamento 0; desvantagem para atacar alvos que não sejam o agarrador."],
        ["Amedrontado", "Desvantagem em ataques/testes enquanto vê a fonte; não pode se aproximar."],
        ["Atordoado", "Incapacitado; falha automática em FOR/DES; ataques têm vantagem contra você."],
        ["Caído", "Rastejar custa dobro; desvantagem para atacar; ataques corpo a corpo têm vantagem."],
        ["Cego", "Falha em testes visuais; ataques contra você têm vantagem e os seus têm desvantagem."],
        ["Enfeitiçado", "Não ataca o enfeitiçador; vantagem social do enfeitiçador."],
        ["Envenenado", "Desvantagem em jogadas de ataque e testes de atributo."],
        ["Exaustão (2024)", "Cada nível (1 a 6): -2 em todos os testes D20 e -1,5 m no deslocamento. Nível 6: morte."],
        ["Incapacitado", "Sem ações, ações bônus ou reações; perde concentração; desvantagem na iniciativa."],
        ["Invisível", "Vantagem na iniciativa e nos seus ataques; desvantagem nos ataques recebidos."],
        ["Paralisado", "Incapacitado; falha FOR/DES; acertos a até 1,5 m são Críticos automáticos."],
        ["Petrificado", "Resistência a todo dano; imune a veneno; tratado como Incapacitado."],
        ["Restrito", "Deslocamento 0; desvantagem em ataques e DES; ataques recebidos têm vantagem."],
        ["Surdo", "Não ouve e falha em testes que dependem de audição."]
      ]
    }
  },
  {
    id: "dnd_classes_resumo",
    category: "Classes",
    title: "As 12 Classes do SRD 5.2",
    summary: "Resumo comparativo de Dado de Vida, atributo principal e salvaguardas.",
    table: {
      headers: ["Classe", "DV", "Principal", "Salvaguardas", "Papel"],
      rows: DND_CLASSES.map((c) => [c.name, `d${c.hitDie}`, c.primary.join("/"), c.saves.join(", "), c.summary])
    }
  },
  {
    id: "dnd_especies_resumo",
    category: "Espécies",
    title: "Espécies Jogáveis (SRD 5.2)",
    summary: "Em 2024 os bônus de atributo vêm do Antecedente, não da Espécie.",
    table: {
      headers: ["Espécie", "Tamanho", "Desloc.", "Traços principais"],
      rows: DND_SPECIES.map((s) => [s.name, s.size, s.speed, s.traits])
    }
  },
  {
    id: "dnd_antecedentes_resumo",
    category: "Antecedentes",
    title: "Antecedentes e Bônus de Atributo",
    summary: "Cada antecedente concede +2/+1 (ou +1/+1/+1), 2 perícias, 1 ferramenta e 1 Talento de Origem.",
    table: {
      headers: ["Antecedente", "Atributos", "Perícias", "Talento de Origem"],
      rows: DND_BACKGROUNDS.map((b) => {
        const feat = DND_ORIGIN_FEATS.find((f) => f.id === b.featId);
        return [b.name, b.abilities.join(" / "), b.skills.join(", "), feat ? feat.name : b.featId];
      })
    }
  },
  {
    id: "dnd_talentos_resumo",
    category: "Talentos",
    title: "Talentos de Origem (Nível 1)",
    summary: "Todos os personagens iniciam com pelo menos 1 Talento de Origem vindo do Antecedente.",
    table: {
      headers: ["Talento", "Efeito resumido"],
      rows: DND_ORIGIN_FEATS.map((f) => [f.name, f.summary])
    }
  },
  {
    id: "dnd_equipamentos",
    category: "Equipamentos",
    title: "Armaduras, Armas e Moedas",
    summary: "Referência rápida de Classe de Armadura (CA) e taxas de conversão de moedas.",
    table: {
      headers: ["Tipo", "Base de CA / Conversão", "Observação"],
      rows: [
        ["Couro", "11 + mod. DES", "Armadura leve"],
        ["Couro Batido", "12 + mod. DES", "Armadura leve"],
        ["Cota de Escamas", "14 + DES (máx. 2)", "Armadura média · Desvantagem em Furtividade"],
        ["Peitoral", "14 + DES (máx. 2)", "Armadura média · Sem penalidade furtiva"],
        ["Cota de Malha", "16", "Armadura pesada (FOR 13+)"],
        ["Placas", "18", "Armadura pesada (FOR 15+)"],
        ["Escudo", "+2 na CA", "Requer proficiência"],
        ["Moedas", "10 PC = 1 PP · 10 PP = 1 PO · 10 PO = 1 PL", "Padrão D&D"]
      ]
    }
  }
];
