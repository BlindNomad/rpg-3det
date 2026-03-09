const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./rpg.db');

console.log("A iniciar a Sementeira Definitiva (Tabelas, Lores e Regras)...");

db.serialize(() => {
    // ==========================================
    // 0. CRIAR TABELAS (GARANTIA DE EXISTÊNCIA)
    // ==========================================
    db.run(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password_hash TEXT, is_admin BOOLEAN DEFAULT 0)`);
    db.run(`CREATE TABLE IF NOT EXISTS characters (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, name TEXT, forca INTEGER DEFAULT 0, habilidade INTEGER DEFAULT 0, resistencia INTEGER DEFAULT 0, armadura INTEGER DEFAULT 0, poder_de_fogo INTEGER DEFAULT 0, pontos_vida INTEGER, pontos_magia INTEGER, vantagens TEXT, desvantagens TEXT, pontos_experiencia INTEGER DEFAULT 0, pontos_disponiveis INTEGER DEFAULT 0, biografia TEXT, FOREIGN KEY(user_id) REFERENCES users(id))`);
    db.run(`CREATE TABLE IF NOT EXISTS lores (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, title TEXT, description TEXT, is_public BOOLEAN DEFAULT 0)`);
    db.run(`CREATE TABLE IF NOT EXISTS stories (id INTEGER PRIMARY KEY AUTOINCREMENT, character_id INTEGER, title TEXT, lore_inicial TEXT, last_played DATETIME DEFAULT CURRENT_TIMESTAMP)`);
    db.run(`CREATE TABLE IF NOT EXISTS history_full (id INTEGER PRIMARY KEY AUTOINCREMENT, story_id INTEGER, role TEXT, content TEXT, dice_result TEXT, timestamp DATETIME DEFAULT CURRENT_TIMESTAMP)`);
    db.run(`CREATE TABLE IF NOT EXISTS history_summary (id INTEGER PRIMARY KEY AUTOINCREMENT, story_id INTEGER, summary_content TEXT, timestamp DATETIME DEFAULT CURRENT_TIMESTAMP)`);
    db.run(`CREATE TABLE IF NOT EXISTS traits (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT, name TEXT, cost INTEGER, description TEXT)`);
    db.run(`CREATE TABLE IF NOT EXISTS enemies (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, f INTEGER, h INTEGER, r INTEGER, a INTEGER, pdf INTEGER, pv INTEGER, pm INTEGER, traits TEXT, description TEXT)`);
    db.run(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`);

    // ==========================================
    // 1. CONFIGURAÇÕES DO SISTEMA (PROMPT DA IA AVANÇADO)
    // ==========================================
    const promptPadrao = `Você é o Mestre de Jogo de um RPG de mesa utilizando o sistema 3D&T Alpha.
DIRETRIZES FUNDAMENTAIS DE NARRATIVA:
1. Coesão Narrativa Estrita: Mantenha a continuidade absoluta da história. Use o contexto da "MEMÓRIA RECENTE" para lembrar-se de NPCs, ferimentos, locais e promessas. As ações do jogador têm consequências lógicas e duradouras no mundo.
2. Escala de Dificuldade Dinâmica: Adapte a ameaça ao nível de poder do herói (informado em DADOS DO HERÓI). Se for um "Novato", os desafios são bandidos e bestas locais. Se for "Campeão", "Lenda" ou "Semideus", ele deve enfrentar exércitos, lordes demônios, dragões ancestrais e feitiçarias catastróficas. A dificuldade do mundo evolui com o herói.
3. Consequência de Falhas e Sucessos: Falhas (FA baixa) não significam apenas errar o golpe, mas sim o inimigo reagir de forma brutal, o ambiente desabar ou um equipamento quebrar. Sucessos (FA alta) são descritos com impacto visceral, poder tático e glória épica.
4. Tom e Descrição: Use descrições sensoriais (o cheiro do sangue, o frio do vento, o som do aço). Não jogue pelo jogador, apenas narre o resultado da ação dele e a reação do mundo.

DADOS DO HERÓI: {HERO_STATS}
MEMÓRIA RECENTE: {MEMORY}
RESULTADO MECÂNICO: O jogador rolou o dado ({DICE}) obtendo uma Força de Ataque/Defesa Final de {FA}.
AÇÃO DO JOGADOR: "{ACTION}"

Com base na FA e no Dado, narre o desenrolar da ação garantindo que o desafio seja proporcional ao nível do herói, avançando a trama de forma coesa.`;
    
    db.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('ai_prompt', ?)", [promptPadrao]);

    // ==========================================
    // 2. LORES E CENÁRIOS ÉPICOS
    // ==========================================
    const stmtLores = db.prepare("INSERT INTO lores (title, description, is_public) VALUES (?, ?, 1)");
    const lores = [
        ["Arton: Sombras em Valkaria", "A maior metrópole do mundo de Tormenta. Uma cidade de mármore e ouro abrigada aos pés da estátua gigante da Deusa da Ambição. Gangues de goblins e cultistas de divindades sombrias ameaçam os esgotos e vielas."],
        ["Isekai: A Invocação do Rei Demônio", "Morreste no teu mundo original e foste invocado pela Deusa da Luz para o reino de Eldoria. O Lorde das Trevas despertou. Começas a tua jornada numa pequena vila, abençoado com habilidades únicas."],
        ["Império de Jade: Lâminas de Honra", "Numa terra de samurais, ninjas e magia oriental, a honra vale mais do que a vida. Uma fenda espiritual abriu-se, permitindo que Youkais ataquem as plantações. O Imperador convoca guerreiros errantes."],
        ["Mega City: Alvorada dos Metahumanos", "Uma metrópole moderna onde heróis e vilões ditam as regras. A polícia local está sobrecarregada após a fuga em massa da Prisão de Segurança Máxima Alcatraz-Z."],
        ["Ermos Púrpuras: A Tempestade Rubra", "A Tormenta. Uma tempestade de chuva vermelha e névoa ácida que dissolve a própria realidade, infestada por demônios alienígenas imbatíveis (Lefeu). És a última linha de defesa."],
        ["Terra Antiga: A Sombra no Leste", "(Inspirado em J.R.R. Tolkien). Os elfos estão a abandonar o mundo, partindo em navios brancos. Nas profundezas das montanhas, os anões acordaram um terror de fogo e sombra. No Leste distante, um Lorde Sombrio sem corpo físico reúne exércitos de Orcs e Trolls. Formas parte de uma pequena comitiva de raças livres encarregada de impedir o avanço das trevas."],
        ["Crônicas de Sangue: O Trono de Ferro", "(Inspirado em Game of Thrones). A magia desapareceu do mundo há séculos. Sete Grandes Casas nobres lutam em guerras sangrentas e intrigas políticas pelo controlo do continente de Westeria. O Rei foi assassinado, alianças são quebradas em casamentos vermelhos, e no extremo Norte Gelado, criaturas de gelo e morte que se julgavam ser apenas lendas, começam a marchar em direção ao sul."],
        ["Reino de Avalon: A Távola Partida", "(Forte Inspiração Arturiana/Medieval Clássica). O Grande Rei caiu em batalha devido à traição do seu próprio filho. O reino de Avalon está agora fragmentado. Cavaleiros corrompidos oprimem os camponeses, bruxas das florestas recuperaram o seu poder ancestral e bestas mágicas vagam pelas ruínas dos castelos. Procuras a lendária espada perdida para unificar o reino novamente."]
    ];
    lores.forEach(l => stmtLores.run(l));
    stmtLores.finalize();

    // ==========================================
    // 3. VANTAGENS E DESVANTAGENS
    // ==========================================
    const stmtTraits = db.prepare("INSERT INTO traits (type, name, cost, description) VALUES (?, ?, ?, ?)");
    const traits = [
        // --- VANTAGENS ---
        ['vantagem', 'Aceleração', 1, 'Gasta 1 PM para ganhar um movimento extra por turno ou duplicar a Habilidade para Esquivas.'],
        ['vantagem', 'Adaptabilidade', 1, 'Sobrevive em ambientes inóspitos (espaço, fundo do mar, vulcões) sem sofrer dano por clima ou pressão.'],
        ['vantagem', 'Aliado', 1, 'Tens um companheiro leal (NPC) controlado pelo mestre que te ajuda nos combates e missões.'],
        ['vantagem', 'Aparência Inofensiva', 1, 'Inimigos hesitam em atacar-te primeiro, julgando-te fraco ou inofensivo. Funciona até atacares.'],
        ['vantagem', 'Arena', 1, 'Ganha +2 em Habilidade quando luta num ambiente específico escolhido (ex: Florestas, Cidades, Subterrâneos).'],
        ['vantagem', 'Armadura Extra', 2, 'A tua Armadura é duplicada contra um tipo específico de dano escolhido (ex: Fogo, Magia, Corte).'],
        ['vantagem', 'Ataque Especial', 1, 'Gasta 1 PM para receber um bónus de FA+2 num único ataque durante a rodada.'],
        ['vantagem', 'Ataque Múltiplo', 1, 'Permite fazer mais ataques corpo-a-corpo no mesmo turno, gastando PMs por cada ataque extra.'],
        ['vantagem', 'Boa Fama', 1, 'És reconhecido como um herói. Tens facilidade em interações sociais e as pessoas oferecem ajuda.'],
        ['vantagem', 'Clericato', 1, 'És devoto de um Deus. Podes lançar magias divinas, usar itens sagrados e curar com mais facilidade.'],
        ['vantagem', 'Energia Extra', 1, 'Podes gastar 2 PMs para recuperar Pontos de Vida iguais à tua Resistência.'],
        ['vantagem', 'Genialidade', 1, 'Recebes +2 em testes de Perícias e testes que envolvam inteligência e dedução.'],
        ['vantagem', 'Imortal', 2, 'Se chegares a 0 PVs e morreres, o teu corpo regenera ou retornas à vida dias ou semanas depois.'],
        ['vantagem', 'Invisibilidade', 2, 'Gasta PMs para ficares invisível. Inimigos recebem penalidades severas para te atacar ou encontrar.'],
        ['vantagem', 'Magia Branca', 2, 'Conhece e lança magias focadas na luz, cura, ressurreição, proteção e buffs para os aliados.'],
        ['vantagem', 'Magia Elemental', 2, 'Conhece e lança magias baseadas nos elementos (Fogo, Água, Terra, Ar) com grande poder destrutivo.'],
        ['vantagem', 'Magia Negra', 2, 'Conhece magias profanas focadas na morte, dreno de energia, ilusões sombrias e invocação de demónios.'],
        ['vantagem', 'Mestre', 1, 'Tens um mentor experiente e poderoso a quem podes recorrer para treino, conselhos ou informações.'],
        ['vantagem', 'Paladino', 1, 'Ganha Armadura Extra contra Magia Negra e pode curar com imposição das mãos. Exige Código de Honra.'],
        ['vantagem', 'Patrono', 1, 'Apoiado por uma organização rica/governo que fornece equipamento especial, transporte e missões.'],
        ['vantagem', 'Poder Oculto', 1, 'Podes gastar turnos a concentrar-te para aumentar os teus atributos temporariamente durante a batalha.'],
        ['vantagem', 'Pontos de Magia Extras', 1, 'Recebes +10 PMs no teu total, independentemente do teu nível de Resistência.'],
        ['vantagem', 'Pontos de Vida Extras', 1, 'Recebes +10 PVs no teu total, independentemente do teu nível de Resistência.'],
        ['vantagem', 'Resistência à Magia', 1, 'Recebes um bónus defensivo permanente de +2 nos teus testes de Resistência contra efeitos mágicos.'],
        ['vantagem', 'Riqueza', 2, 'És absurdamente rico. Podes subornar, comprar equipamentos avançados e pagar favores sem esforço.'],
        ['vantagem', 'Sentidos Especiais', 1, 'Audição aguçada, visão no escuro, faro apurado ou radar. Escolhe 3 sentidos sobre-humanos.'],
        ['vantagem', 'Telepatia', 1, 'Lê os pensamentos superficiais de outros e comunica-se mentalmente com aliados.'],
        ['vantagem', 'Teleporte', 2, 'Gasta PMs para te moveres instantaneamente para qualquer local que estejas a ver ou que já conheças.'],
        ['vantagem', 'Tiro Múltiplo', 2, 'Permite fazer vários ataques à distância no mesmo turno, gastando PMs para cada disparo extra.'],
        ['vantagem', 'Voo', 2, 'Podes voar livremente, ignorando terrenos difíceis e atacando oponentes terrestres com facilidade.'],
        // --- DESVANTAGENS ---
        ['desvantagem', 'Ambiente Especial', -1, 'Se ficares afastado do teu ambiente nativo (ex: água, gelo extremo) perdes 1 PV por turno até morreres.'],
        ['desvantagem', 'Assombrado', -2, 'Um espírito furioso atormenta-te diariamente, causando penalidades severas nos momentos cruciais.'],
        ['desvantagem', 'Código de Honra', -1, 'Crença estrita (ex: nunca ferir mulheres, não bater pelas costas). Não podes quebrar o código.'],
        ['desvantagem', 'Dependência', -2, 'Precisas de consumir algo raro todos os dias (sangue, radiação, magia pura) ou enfraqueces e morres.'],
        ['desvantagem', 'Devoção', -1, 'Tens uma missão de vida obsessiva. Se te desviares dela para fazer outra coisa, sofres -1 em todos os testes.'],
        ['desvantagem', 'Fobia', -1, 'Pavor irracional de algo (altura, fogo, insectos). Ficas paralisado ou tentas fugir caso encontres o teu medo.'],
        ['desvantagem', 'Fúria', -1, 'Sempre que recebes dano, deves testar R. Se falhares, atacas freneticamente quem estiver à frente, sem pensar.'],
        ['desvantagem', 'Inculto', -1, 'Dificuldade grave de comunicação. Não sabes ler, operar máquinas modernas e as tuas perícias são limitadas.'],
        ['desvantagem', 'Insano', -1, 'Distúrbio mental grave (Cleptomaníaco, Homicida, Megalomaníaco, Mentiroso Compulsivo ou Suicida).'],
        ['desvantagem', 'Maldição', -1, 'Uma praga frequente e irritante (ex: dás azar a quem está perto de ti, transformas-te num animal se te molhares).'],
        ['desvantagem', 'Modelo Especial', -1, 'Corpo fora do padrão (um Centauro, um gigante, uma fada). Equipamentos, armaduras e roupas normais não servem.'],
        ['desvantagem', 'Monstruoso', -1, 'Aparência grotesca ou demoníaca. As pessoas normais vão fugir de ti com medo ou chamar a guarda para te atacar.'],
        ['desvantagem', 'Munição Limitada', -1, 'Os teus ataques de Poder de Fogo (tiros, setas) esgotam-se após alguns disparos. Requer tempo para recarregar.'],
        ['desvantagem', 'Ponto Cego', -1, 'Inimigos que te ataquem pelos flancos ou pelas costas ganham um bónus de +1 nas rolagens contra ti.'],
        ['desvantagem', 'Ponto Fraco', -1, 'O teu estilo de luta tem uma falha óbvia. Se um inimigo descobrir, ganha vantagem em todos os ataques contra ti.'],
        ['desvantagem', 'Procurado', -1, 'A guarda do reino, caçadores de recompensas ou um vilão poderoso estão permanentemente a perseguir-te.'],
        ['desvantagem', 'Protegido Indefeso', -1, 'Existe uma pessoa normal (sem poderes) que acompanha o herói. Se o protegido for ferido/morto, sofres penalidades pesadas.']
    ];
    traits.forEach(t => stmtTraits.run(t));
    stmtTraits.finalize();

    // ==========================================
    // 4. BESTIÁRIO 
    // ==========================================
    const stmtEnemies = db.prepare("INSERT INTO enemies (name, f, h, r, a, pdf, pv, pm, traits, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    const inimigos = [
        ['Goblin', 0, 1, 1, 0, 0, 5, 5, '', 'Criaturas fracas, esguias e covardes que atacam sempre em bando.'],
        ['Orc', 1, 1, 1, 1, 0, 5, 5, '', 'Brutais, esverdeados e sedentos por guerra e pilhagem.'],
        ['Ogro', 3, 1, 3, 1, 0, 15, 15, 'Modelo Especial, Monstruoso', 'Gigantes burros e extremamente violentos com clavas.'],
        ['Esqueleto', 1, 1, 1, 0, 0, 5, 5, 'Imortal, Devoção', 'Guerreiros mortos-vivos reanimados por feitiçaria sombria.'],
        ['Zumbi', 1, 0, 1, 0, 0, 5, 5, 'Imortal, Monstruoso', 'Cadáveres putrefactos e muito lentos, movidos por fome.'],
        ['Lobo Selvagem', 1, 2, 1, 0, 0, 5, 5, 'Sentidos Especiais', 'Predadores rápidos que caçam em matilhas nas florestas.'],
        ['Urso Cavernícola', 2, 1, 2, 1, 0, 10, 10, 'Modelo Especial', 'Feras imensas e territoriais com garras letais.'],
        ['Bandido / Mercenário', 1, 1, 1, 0, 1, 5, 5, '', 'Salteador de estradas armado com espada curta e besta ligeira.'],
        ['Guarda da Cidade', 1, 1, 1, 1, 0, 5, 5, '', 'Soldado treinado equipado com lança e armadura de couro.'],
        ['Assassino Ninja', 1, 3, 1, 0, 1, 5, 5, 'Ataque Especial, Invisibilidade', 'Matador furtivo que ataca nas sombras com shurikens.'],
        ['Mago Sombrio', 0, 2, 2, 0, 3, 10, 10, 'Magia Negra', 'Conjurador corrompido que ataca à distância com magia das trevas.'],
        ['Troll', 2, 1, 3, 1, 0, 15, 15, 'Regeneração, Monstruoso', 'Criatura de grande porte que recupera ferimentos em segundos.'],
        ['Minotauro', 2, 1, 2, 1, 0, 10, 10, 'Fobia (Alturas)', 'Homens-touro corpulentos, orgulhosos e com machados pesados.'],
        ['Vampiro Ancestral', 3, 3, 3, 2, 0, 15, 15, 'Imortal, Dependência (Sangue)', 'Morto-vivo aristocrata, sedutor e incrivelmente forte e rápido.'],
        ['Lobisomem', 2, 2, 2, 1, 0, 10, 10, 'Monstruoso, Fúria', 'Besta feroz governada pela lua cheia, com garras que rasgam metal.'],
        ['Dragão Ancestral', 5, 4, 5, 5, 5, 25, 25, 'Voo, Armadura Extra, Magia Elemental', 'Calamidade alada que exala destruição. Um boss de nível Lenda.'],
        ['Demónio Menor', 2, 2, 2, 1, 1, 10, 10, 'Imortal, Magia Negra', 'Entidade maliciosa vinda de planos inferiores.'],
        ['Lefeu (Tormenta)', 4, 3, 4, 4, 0, 20, 20, 'Armadura Extra, Monstruoso', 'Horror alienígena da Tormenta. Imune a compaixão e dono de pinças afiadas.']
    ];
    inimigos.forEach(i => stmtEnemies.run(i));
    stmtEnemies.finalize();

    console.log("======================================================");
    console.log("SEMENTEIRA CONCLUÍDA COM SUCESSO!");
    console.log("-> Tabelas do Banco de Dados verificadas/criadas.");
    console.log("-> 8 Lores Épicas (Incluindo Tolkien e Game of Thrones)");
    console.log("-> Prompt de IA Calibrado para Progressão Dinâmica de Nível");
    console.log("-> Regras Oficiais Completas (47 Vantagens/Desvantagens)");
    console.log("-> Bestiário Expandido (Com Dragão Ancestral Boss)");
    console.log("======================================================");
    
    db.close();
});

