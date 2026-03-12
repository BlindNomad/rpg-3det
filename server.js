const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const axios = require('axios');
const crypto = require('crypto');
const path = require('path');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());
const publicPath = path.join(__dirname, 'public');
const dbPath = path.join(__dirname, 'rpg.db');
app.use(express.static(publicPath));

const OLLAMA_URL = 'http://192.168.1.210:11434/api/generate';
const hashPassword = (password) => crypto.createHash('sha256').update(password).digest('hex');
const rolarDadoReal = () => crypto.randomInt(1, 7);
const calcularPVPM = (r) => (r > 0 ? r * 5 : 1);

let sysTraits = { vantagens: {}, desvantagens: {} };
let sysEnemies = [];

const loadSystemDataToMemory = () => {
    db.all("SELECT * FROM traits", (err, rows) => {
        sysTraits = { vantagens: {}, desvantagens: {} };
        if (rows) rows.forEach(r => {
            if (r.type === 'vantagem') sysTraits.vantagens[r.name] = r;
            else sysTraits.desvantagens[r.name] = r;
        });
    });
    db.all("SELECT * FROM enemies", (err, rows) => {
        sysEnemies = rows || [];
        console.log("Sistema: Regras e Bestiário carregados na memória.");
    });
};

const calcularNivel = (c) => {
    let pontos = c.forca + c.habilidade + c.resistencia + c.armadura + c.poder_de_fogo;
    if (c.vantagens) c.vantagens.split(', ').forEach(v => { if (sysTraits.vantagens[v]) pontos += sysTraits.vantagens[v].cost; });
    if (c.desvantagens) c.desvantagens.split(', ').forEach(d => { if (sysTraits.desvantagens[d]) pontos += sysTraits.desvantagens[d].cost; });
    
    if (pontos <= 6) return { nome: "Novato", lvl: 1 };
    if (pontos <= 10) return { nome: "Lutador", lvl: 2 };
    if (pontos <= 16) return { nome: "Campeão", lvl: 3 };
    if (pontos <= 22) return { nome: "Lenda", lvl: 4 };
    return { nome: "Semideus", lvl: 5 };
};

const gerarContextoDeRegras = (stringVantagens, stringDesvantagens) => {
    let contexto = "";
    if (stringVantagens) {
        contexto += "\n* VANTAGENS: ";
        stringVantagens.split(', ').forEach(v => { if (sysTraits.vantagens[v]) contexto += `[${v}: ${sysTraits.vantagens[v].description}] `; });
    }
    if (stringDesvantagens) {
        contexto += "\n* DESVANTAGENS: ";
        stringDesvantagens.split(', ').forEach(d => { if (sysTraits.desvantagens[d]) contexto += `[${d}: ${sysTraits.desvantagens[d].description}] `; });
    }
    return contexto;
};

const db = new sqlite3.Database(dbPath, (err) => {
    if (err) return console.error("Erro na base de dados:", err.message);
    db.serialize(() => {
        db.run(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password_hash TEXT, is_admin BOOLEAN DEFAULT 0)`);
        db.run(`CREATE TABLE IF NOT EXISTS characters (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, name TEXT, forca INTEGER DEFAULT 0, habilidade INTEGER DEFAULT 0, resistencia INTEGER DEFAULT 0, armadura INTEGER DEFAULT 0, poder_de_fogo INTEGER DEFAULT 0, pontos_vida INTEGER, pontos_magia INTEGER, vantagens TEXT, desvantagens TEXT, pontos_experiencia INTEGER DEFAULT 0, pontos_disponiveis INTEGER DEFAULT 0, biografia TEXT, FOREIGN KEY(user_id) REFERENCES users(id))`);
        db.run(`CREATE TABLE IF NOT EXISTS lores (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, title TEXT, description TEXT, is_public BOOLEAN DEFAULT 0)`);
        
        // Tabela stories atualizada para suportar gemini_api_key
        db.run(`CREATE TABLE IF NOT EXISTS stories (id INTEGER PRIMARY KEY AUTOINCREMENT, character_id INTEGER, title TEXT, lore_inicial TEXT, last_played DATETIME DEFAULT CURRENT_TIMESTAMP, gemini_api_key TEXT)`);
        db.run(`ALTER TABLE stories ADD COLUMN gemini_api_key TEXT`, (err) => { /* Ignora erro se coluna já existe no banco antigo */ });

        db.run(`CREATE TABLE IF NOT EXISTS history_full (id INTEGER PRIMARY KEY AUTOINCREMENT, story_id INTEGER, role TEXT, content TEXT, dice_result TEXT, timestamp DATETIME DEFAULT CURRENT_TIMESTAMP)`);
        db.run(`CREATE TABLE IF NOT EXISTS history_summary (id INTEGER PRIMARY KEY AUTOINCREMENT, story_id INTEGER, summary_content TEXT, timestamp DATETIME DEFAULT CURRENT_TIMESTAMP)`);
        db.run(`CREATE TABLE IF NOT EXISTS traits (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT, name TEXT, cost INTEGER, description TEXT)`);
        db.run(`CREATE TABLE IF NOT EXISTS enemies (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, f INTEGER, h INTEGER, r INTEGER, a INTEGER, pdf INTEGER, pv INTEGER, pm INTEGER, traits TEXT, description TEXT)`);
        db.run(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`);
        db.run(`CREATE TABLE IF NOT EXISTS story_state (id INTEGER PRIMARY KEY AUTOINCREMENT, story_id INTEGER UNIQUE, main_plot TEXT, current_objective TEXT, npcs_json TEXT, FOREIGN KEY(story_id) REFERENCES stories(id))`);
        loadSystemDataToMemory();
    });
});

const isAdmin = (req, res, next) => {
    db.get("SELECT is_admin FROM users WHERE id = ?", [req.headers['user-id']], (err, user) => {
        if (user && user.is_admin) next(); else res.status(403).json({ error: "Acesso negado." });
    });
};

app.post('/api/auth/login', (req, res) => {
    db.get(`SELECT id, username, is_admin FROM users WHERE username = ? AND password_hash = ?`, [req.body.username, hashPassword(req.body.password)], (err, user) => {
        if (!user) return res.status(401).json({ error: "Credenciais inválidas." });
        res.json({ success: true, user });
    });
});

app.post('/api/auth/register', (req, res) => {
    db.get("SELECT COUNT(*) as c FROM users", (err, row) => {
        const adminFlag = (row && row.c === 0) ? 1 : 0;
        db.run(`INSERT INTO users (username, password_hash, is_admin) VALUES (?, ?, ?)`, [req.body.username, hashPassword(req.body.password), adminFlag], function(err) {
            if (err) return res.status(400).json({ error: "Usuário em uso." });
            res.json({ success: true, user_id: this.lastID, username: req.body.username, is_admin: adminFlag });
        });
    });
});

app.get('/api/system/traits', (req, res) => res.json({ vantagens: sysTraits.vantagens, desvantagens: sysTraits.desvantagens }));
app.get('/api/system/enemies', (req, res) => db.all("SELECT * FROM enemies", (err, rows) => res.json(rows || [])));
app.get('/api/system/settings', (req, res) => db.all("SELECT * FROM settings", (err, rows) => res.json(rows || [])));
app.get('/api/system/models', isAdmin, async (req, res) => {
    try {
        const response = await axios.get('http://192.168.1.210:11434/api/tags', { timeout: 10000 });
        res.json({ success: true, models: response.data.models });
    } catch (error) { res.json({ success: false, models: [] }); }
});

app.post('/api/admin/traits', isAdmin, (req, res) => {
    const { type, name, cost, description } = req.body;
    db.run("INSERT INTO traits (type, name, cost, description) VALUES (?, ?, ?, ?)", [type, name, cost, description], () => { loadSystemDataToMemory(); res.json({ success: true }); });
});
app.delete('/api/admin/traits/:id', isAdmin, (req, res) => {
    db.run("DELETE FROM traits WHERE id = ?", [req.params.id], () => { loadSystemDataToMemory(); res.json({ success: true }); });
});
app.post('/api/admin/settings', isAdmin, (req, res) => {
    db.run("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", [req.body.key, req.body.value], () => res.json({ success: true }));
});
app.post('/api/admin/enemies', isAdmin, (req, res) => {
    const { name, f, h, r, a, pdf, pv, pm, traits, description } = req.body;
    db.run("INSERT INTO enemies (name, f, h, r, a, pdf, pv, pm, traits, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [name, f, h, r, a, pdf, pv, pm, traits, description], () => { loadSystemDataToMemory(); res.json({ success: true }); });
});
app.delete('/api/admin/enemies/:id', isAdmin, (req, res) => {
    db.run("DELETE FROM enemies WHERE id = ?", [req.params.id], () => { loadSystemDataToMemory(); res.json({ success: true }); });
});

app.get('/api/users/:uid/characters', (req, res) => {
    db.all(`SELECT * FROM characters WHERE user_id = ?`, [req.params.uid], (err, rows) => {
        if (rows) rows.forEach(c => { const n = calcularNivel(c); c.nivel_nome = n.nome; c.nivel_val = n.lvl; });
        res.json(rows || []);
    });
});
app.post('/api/characters', (req, res) => {
    const b = req.body;
    db.run(`INSERT INTO characters (user_id, name, forca, habilidade, resistencia, armadura, poder_de_fogo, pontos_vida, pontos_magia, vantagens, desvantagens, biografia) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, 
    [b.user_id, b.name, b.forca, b.habilidade, b.resistencia, b.armadura, b.poder_de_fogo, calcularPVPM(b.resistencia), calcularPVPM(b.resistencia), b.vantagens, b.desvantagens, b.biografia], function() { res.json({ success: true, character_id: this.lastID }); });
});
app.get('/api/character/:id', (req, res) => {
    db.get(`SELECT * FROM characters WHERE id = ?`, [req.params.id], (err, c) => {
        if (c) { const n = calcularNivel(c); c.nivel_nome = n.nome; c.nivel_val = n.lvl; }
        res.json(c);
    });
});
app.post('/api/character/evolve', (req, res) => {
    db.get(`SELECT pontos_experiencia FROM characters WHERE id = ?`, [req.body.character_id], (err, char) => {
        if (char && char.pontos_experiencia >= 10) db.run(`UPDATE characters SET pontos_experiencia = pontos_experiencia - 10, pontos_disponiveis = pontos_disponiveis + 1 WHERE id = ?`, [req.body.character_id], () => res.json({ success: true }));
        else res.status(400).json({ error: "PE insuficiente." });
    });
});
app.post('/api/character/increase-attribute', (req, res) => {
    const { character_id, attr } = req.body;
    db.get(`SELECT * FROM characters WHERE id = ?`, [character_id], (err, char) => {
        if (char && char.pontos_disponiveis > 0) {
            let sql = `UPDATE characters SET ${attr} = ${attr} + 1, pontos_disponiveis = pontos_disponiveis - 1`;
            if (attr === 'resistencia') { const nv = (char.resistencia + 1) * 5; sql += `, pontos_vida = ${nv}, pontos_magia = ${nv}`; }
            db.run(sql + ` WHERE id = ?`, [character_id], () => res.json({ success: true }));
        } else res.status(400).json({ error: "Sem pontos." });
    });
});
app.post('/api/character/buy-trait', (req, res) => {
    const trait = sysTraits.vantagens[req.body.traitName];
    if (!trait) return res.status(400).json({ error: "Vantagem inválida." });
    db.get(`SELECT * FROM characters WHERE id = ?`, [req.body.character_id], (err, char) => {
        if (char.pontos_disponiveis >= trait.cost) {
            const nv = char.vantagens ? `${char.vantagens}, ${trait.name}` : trait.name;
            db.run(`UPDATE characters SET vantagens = ?, pontos_disponiveis = pontos_disponiveis - ? WHERE id = ?`, [nv, trait.cost, req.body.character_id], () => res.json({ success: true }));
        } else res.status(400).json({ error: "Pontos insuficientes." });
    });
});

app.get('/api/lores/:user_id', (req, res) => {
    db.all(`SELECT l.*, u.username FROM lores l LEFT JOIN users u ON l.user_id = u.id WHERE l.user_id IS NULL OR l.user_id = ? OR l.is_public = 1`, [req.params.user_id], (err, rows) => {
        const r = { system: [], mine: [], community: {} };
        if (rows) rows.forEach(x => { if (x.user_id === null) r.system.push(x); else if (x.user_id == req.params.user_id) r.mine.push(x); else { if (!r.community[x.username]) r.community[x.username] = []; r.community[x.username].push(x); } });
        res.json(r);
    });
});
app.post('/api/lores', (req, res) => {
    db.run(`INSERT INTO lores (user_id, title, description, is_public) VALUES (?, ?, ?, ?)`, [req.body.user_id, req.body.title, req.body.description, req.body.is_public ? 1 : 0], () => res.json({ success: true }));
});
app.get('/api/characters/:cid/stories', (req, res) => db.all(`SELECT * FROM stories WHERE character_id = ? ORDER BY last_played DESC`, [req.params.cid], (err, r) => res.json(r || [])));

// A criação de história agora aceita a Chave do Gemini
app.post('/api/stories', (req, res) => {
    db.run(`INSERT INTO stories (character_id, title, lore_inicial, gemini_api_key) VALUES (?, ?, ?, ?)`, 
    [req.body.character_id, req.body.title, req.body.lore_inicial, req.body.gemini_key || null], function() { 
        res.json({ success: true, story_id: this.lastID }); 
    });
});

// Novo Endpoint para Atualizar a Chave no meio do jogo
app.post('/api/story/:sid/gemini', (req, res) => {
    db.run(`UPDATE stories SET gemini_api_key = ? WHERE id = ?`, [req.body.gemini_key || null, req.params.sid], () => {
        res.json({ success: true });
    });
});

app.get('/api/story/:sid/chat', (req, res) => db.all(`SELECT role, content, dice_result FROM history_full WHERE story_id = ? ORDER BY id ASC`, [req.params.sid], (err, rows) => res.json(rows || [])));
app.get('/api/story/:sid/context-status', (req, res) => {
    db.get(`SELECT COUNT(*) as total FROM history_full WHERE story_id = ? AND role != 'system'`, [req.params.sid], (err, r) => res.json({ total: r?.total||0, cycle: (r?.total||0) % 12, percentage: Math.round((((r?.total||0) % 12) / 12) * 100) }));
});
app.get('/api/story/:sid/state', (req, res) => {
    db.get(`SELECT * FROM story_state WHERE story_id = ?`, [req.params.sid], (err, row) => res.json(row || { main_plot: 'Não definido', current_objective: 'Aguardando', npcs_json: '[]' }));
});

// MOTOR IA: Roteador Híbrido (Ollama Local ou Gemini Cloud)
async function callAI(promptText, geminiKey, modelToUse, timeoutMs = 180000) {
    if (geminiKey && geminiKey.trim() !== "") {
        console.log("-> [IA] Usando Google Gemini...");
        try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey.trim()}`;
            const payload = { contents: [{ parts: [{ text: promptText }] }] };
            const response = await axios.post(url, payload, { timeout: timeoutMs });
            
            if (response.data.candidates && response.data.candidates.length > 0) {
                return response.data.candidates[0].content.parts[0].text;
            } else {
                throw new Error("Resposta do Gemini veio vazia.");
            }
        } catch (error) {
            console.error("ERRO GEMINI:", error.response ? JSON.stringify(error.response.data) : error.message);
            throw new Error(`Falha no Gemini: ${error.response?.data?.error?.message || error.message}`);
        }
    } else {
        console.log("-> [IA] Usando Ollama Local...");
        try {
            const response = await axios.post(OLLAMA_URL, { model: modelToUse, prompt: promptText, stream: false, options: { num_thread: 8 } }, { timeout: timeoutMs });
            return response.data.response;
        } catch (error) {
            console.error("ERRO OLLAMA:", error.message);
            throw new Error(`Falha no Ollama: ${error.message}`);
        }
    }
}

// Atualizador Fantasma
async function ghostUpdateStoryState(story_id, char_name, modelToUse) {
    db.all(`SELECT role, content FROM history_full WHERE story_id = ? ORDER BY id DESC LIMIT 8`, [story_id], async (err, historyRows) => {
        if (!historyRows || historyRows.length < 2) return;
        const recentHistory = historyRows.reverse().map(h => `${h.role === 'user' ? 'Jogador' : 'Mestre'}: ${h.content}`).join('\n');
        
        db.get(`SELECT * FROM stories WHERE id = ?`, [story_id], async (err, story) => {
            db.get(`SELECT * FROM story_state WHERE story_id = ?`, [story_id], async (err, state) => {
                if (!state) return;
                const promptUpdate = `Como Roteirista, analise os acontecimentos recentes da aventura.
Eventos Recentes:
${recentHistory}
Estado Atual do Roteiro:
Objetivo Anterior: ${state.current_objective}
NPCs Existentes: ${state.npcs_json}

TAREFA: Atualize o roteiro. O objetivo mudou? Alguém morreu? Novos NPCs relevantes surgiram?
Retorne APENAS JSON válido:
{
  "current_objective": "Novo ou atual objetivo curto do herói",
  "npcs": [
    {"name": "Nome", "role": "Papel/Relação", "status": "Vivo/Morto/Aliado/Inimigo", "background": "Histórico resumido"}
  ]
}`;
                try {
                    // O Roteirista Fantasma também usa a IA escolhida
                    const rawResponse = await callAI(promptUpdate, story.gemini_api_key, modelToUse, 60000);
                    let newJsonStr = rawResponse.replace(/```json/g, '').replace(/```/g, '').trim();
                    let newData = JSON.parse(newJsonStr);
                    if (newData.current_objective && newData.npcs) db.run(`UPDATE story_state SET current_objective = ?, npcs_json = ? WHERE story_id = ?`, [newData.current_objective, JSON.stringify(newData.npcs), story_id]);
                } catch (e) { console.error("[Ghost Roteirista] Ignorado por lentidão ou erro da IA."); }
            });
        });
    });
}

app.post('/api/adventure/action', async (req, res) => {
    const b = req.body;
    db.get(`SELECT * FROM characters WHERE id = ?`, [b.character_id], async (err, char) => {
        let bonus = 0;
        if (b.usar_ataque_especial && char.vantagens.includes("Ataque Especial") && char.pontos_magia >= 1) { bonus = 2; db.run(`UPDATE characters SET pontos_magia = pontos_magia - 1 WHERE id = ?`, [b.character_id]); }
        let dado = (b.usar_acerto_critico && char.pontos_experiencia >= 1) ? 6 : rolarDadoReal();
        if (dado === 6 && b.usar_acerto_critico) db.run(`UPDATE characters SET pontos_experiencia = pontos_experiencia - 1 WHERE id = ?`, [b.character_id]);
        else if (dado === 6) db.run(`UPDATE characters SET pontos_experiencia = pontos_experiencia + 1 WHERE id = ?`, [b.character_id]);
        const fa = char.forca + char.habilidade + dado + bonus;
        
        db.get(`SELECT * FROM stories WHERE id = ?`, [b.story_id], async (err, story) => {
            db.get(`SELECT summary_content FROM history_summary WHERE story_id = ? ORDER BY id DESC LIMIT 1`, [b.story_id], async (err, sum) => {
                db.get(`SELECT * FROM story_state WHERE story_id = ?`, [b.story_id], async (err, state) => {
                    db.all("SELECT key, value FROM settings WHERE key IN ('ai_prompt', 'ai_model')", async (err, settingsRows) => {
                        let p = "Mestre 3D&T Alpha.\nHerói: {HERO_STATS}\nAção: {ACTION}\nDado: {DICE}, FA: {FA}";
                        let modelToUse = "llama3.2:latest"; 

                        if (settingsRows) {
                            const promptRow = settingsRows.find(s => s.key === 'ai_prompt');
                            if (promptRow) p = promptRow.value;
                            const modelRow = settingsRows.find(s => s.key === 'ai_model');
                            if (modelRow && modelRow.value.trim() !== '') modelToUse = modelRow.value.trim();
                        }

                        let bestiarioCtx = sysEnemies.length > 0 ? `\nBESTIÁRIO DO SISTEMA (Monstros Disponíveis): ` + sysEnemies.map(e => `${e.name} (F${e.f} H${e.h} PV:${e.pv})`).join(', ') : '';
                        let stateContext = state ? `\n--- ESTADO DA CAMPANHA ---\nROTEIRO GLOBAL: ${state.main_plot}\nOBJETIVO ATUAL: ${state.current_objective}\nNPCs CONHECIDOS E STATUS: ${state.npcs_json}${bestiarioCtx}\n--------------------------\n` : '';

                        let promptFmt = p.replace('{HERO_STATS}', `${char.name} (F${char.forca} H${char.habilidade} R${char.resistencia} A${char.armadura} PdF${char.poder_de_fogo}). Regras: ${gerarContextoDeRegras(char.vantagens, char.desvantagens)}. Bio: ${char.biografia}.`).replace('{MEMORY}', (sum?.summary_content || "Início") + stateContext).replace('{DICE}', dado).replace('{FA}', fa).replace('{ACTION}', b.user_action);

                        try {
                            const aiResponse = await callAI(promptFmt, story.gemini_api_key, modelToUse, 180000);
                            db.run(`INSERT INTO history_full (story_id, role, content) VALUES (?, 'user', ?)`, [b.story_id, b.user_action]);
                            db.run(`INSERT INTO history_full (story_id, role, content, dice_result) VALUES (?, 'ai', ?, ?)`, [b.story_id, aiResponse, `D:${dado} FA:${fa}`], function() {
                                db.get(`SELECT COUNT(*) as c FROM history_full WHERE story_id = ? AND role != 'system'`, [b.story_id], (err, r) => { 
                                    if (r && r.c > 0 && r.c % 12 === 0) db.run(`UPDATE characters SET pontos_experiencia = pontos_experiencia + 1 WHERE id = ?`, [b.character_id]); 
                                    if (r && r.c > 0 && r.c % 4 === 0) ghostUpdateStoryState(b.story_id, char.name, modelToUse);
                                });
                            });
                            res.json({ success: true, narration: aiResponse, stats_update: { fa, dado } });
                        } catch (e) { 
                            // Retorna o erro detalhado para a interface
                            res.status(500).json({ error: e.message }); 
                        }
                    });
                });
            });
        });
    });
});

app.post('/api/adventure/start', async (req, res) => {
    const { character_id, story_id } = req.body;
    db.get(`SELECT * FROM characters WHERE id = ?`, [character_id], async (err, char) => {
        db.get(`SELECT lore_inicial, gemini_api_key FROM stories WHERE id = ?`, [story_id], async (err, story) => {
            db.all("SELECT key, value FROM settings WHERE key IN ('ai_prompt', 'ai_model')", async (err, settingsRows) => {
                let sysPrompt = "Você é o Mestre de Jogo do sistema 3D&T Alpha.";
                let modelToUse = "llama3.2:latest"; 

                if (settingsRows) {
                    const promptRow = settingsRows.find(s => s.key === 'ai_prompt');
                    if (promptRow) sysPrompt = promptRow.value;
                    const modelRow = settingsRows.find(s => s.key === 'ai_model');
                    if (modelRow && modelRow.value.trim() !== '') modelToUse = modelRow.value.trim();
                }

                const scriptPrompt = `Você é um roteirista de RPG. Baseado no cenário: "${story.lore_inicial}" e no herói: "${char.name}" (${char.biografia}), crie o roteiro inicial.
É OBRIGATÓRIO CRIAR NO MÍNIMO 3 NPCS DIFERENTES.
Você DEVE retornar APENAS um objeto JSON estrito com o seguinte formato:
{
  "main_plot": "Resumo do enredo com Início, Meio e Fim planejado",
  "current_objective": "O gancho inicial.",
  "npcs": [
    {"name": "Nome 1", "role": "Vilão Principal", "status": "Vivo", "background": "História dele"}
  ]
}`;
                
                let stateJson = { main_plot: story.lore_inicial, current_objective: "Sobreviver ao início", npcs_json: "[]" };
                
                try {
                    console.log(`[Roteirista] Criando o script base para a história #${story_id}...`);
                    const rawScript = await callAI(scriptPrompt, story.gemini_api_key, modelToUse, 180000);
                    let cleanStr = rawScript.replace(/```json/g, '').replace(/```/g, '').trim();
                    let parsedScript = JSON.parse(cleanStr);
                    if(parsedScript.main_plot) {
                        stateJson.main_plot = parsedScript.main_plot;
                        stateJson.current_objective = parsedScript.current_objective || "Iniciar a aventura";
                        stateJson.npcs_json = JSON.stringify(parsedScript.npcs || []);
                    }
                } catch(e) { console.error("[Roteirista] Falha ao gerar JSON. Usando fallback.", e.message); }

                db.run(`INSERT INTO story_state (story_id, main_plot, current_objective, npcs_json) VALUES (?, ?, ?, ?)`, [story_id, stateJson.main_plot, stateJson.current_objective, stateJson.npcs_json]);

                let bestiarioCtx = sysEnemies.length > 0 ? `\nBESTIÁRIO DISPONÍVEL (Inimigos do Sistema): ` + sysEnemies.map(e => `${e.name} (F${e.f} H${e.h} R${e.r} A${e.a} PdF${e.pdf} PV:${e.pv} PM:${e.pm} | ${e.traits})`).join(', ') : '';
                
                let promptIntro = `${sysPrompt}\n\nVocê precisa narrar a introdução de uma campanha de RPG.\n` +
                                  `Herói: ${char.name} (F${char.forca} H${char.habilidade} R${char.resistencia} A${char.armadura} PdF${char.poder_de_fogo}). Bio: ${char.biografia}.\n\n` +
                                  `--- ROTEIRO DA CAMPANHA ---\n` +
                                  `Enredo Geral: ${stateJson.main_plot}\n` +
                                  `Objetivo Imediato da Primeira Cena: ${stateJson.current_objective}\n` +
                                  `NPCs criados para a área: ${stateJson.npcs_json}\n` +
                                  `${bestiarioCtx}\n\n` +
                                  `TAREFA: Escreva a introdução imersiva. Siga o roteiro acima. Coloque o herói de frente ao Objetivo Imediato ou introduza um dos NPCs/Inimigos. Termine perguntando: "O que você faz?".`;

                try {
                    console.log(`[Narrador] Lendo script e escrevendo introdução para a história #${story_id}...`);
                    const aiResponse = await callAI(promptIntro, story.gemini_api_key, modelToUse, 180000);
                    db.run(`INSERT INTO history_full (story_id, role, content) VALUES (?, 'ai', ?)`, [story_id, aiResponse]);
                    res.json({ success: true, narration: aiResponse });
                } catch (e) { 
                    res.status(500).json({ error: e.message }); 
                }
            });
        });
    });
});

app.post('/api/adventure/recover', (req, res) => {
    db.get(`SELECT * FROM characters WHERE id = ?`, [req.body.character_id], (err, char) => {
        if (char.pontos_experiencia < 1) return res.status(400).json({ error: "PE insuficiente." });
        const nPV = Math.min(char.pontos_vida + 5, calcularPVPM(char.resistencia));
        db.run(`UPDATE characters SET pontos_vida = ?, pontos_experiencia = pontos_experiencia - 1 WHERE id = ?`, [nPV, req.body.character_id], () => res.json({ success: true }));
    });
});

app.listen(PORT, () => console.log(`Servidor RPG ativo na porta ${PORT}`));