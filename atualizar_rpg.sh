#!/bin/bash

# 1. Garantir diretórios
mkdir -p /opt/rpg-3det/public

# 2. Criar rules.js
cat << 'EOF' > /opt/rpg-3det/rules.js
const calcularPV = (r) => (r > 0 ? r * 5 : 1);
const calcularPM = (r) => (r > 0 ? r * 5 : 1);

const vantagens = {
    "Aceleração": { custo: 1, descricao: "Gasta 1 PM para ter movimento extra ou dobrar Esquiva." },
    "Aliado": { custo: 1, descricao: "Tem um companheiro leal que ajuda nos combates." },
    "Arena": { custo: 1, descricao: "Ganha H+2 quando luta em um tipo de terreno específico." },
    "Armadura Extra": { custo: 2, descricao: "Sua Armadura é dobrada contra um tipo de dano." },
    "Ataque Especial": { custo: 1, descricao: "Gasta 1 PM para ganhar F+2 ou PdF+2 no ataque." },
    "Ataque Múltiplo": { custo: 2, descricao: "Gasta PMs para fazer vários ataques no mesmo turno." },
    "Boa Fama": { custo: 1, descricao: "Herói reconhecido. Pessoas tendem a ajudá-lo." },
    "Clericato": { custo: 1, descricao: "Sacerdote. Pode lançar magias divinas e curar." },
    "Imortal": { custo: 1, descricao: "Ao chegar a 0 PVs, retorna à vida dias depois." },
    "Magia Branca": { custo: 2, descricao: "Conhece magias de cura, proteção e luz." },
    "Magia Elemental": { custo: 2, descricao: "Conhece magias de fogo, água, terra e ar." },
    "Telepatia": { custo: 1, descricao: "Lê pensamentos e se comunica mentalmente." },
    "Voo": { custo: 2, descricao: "Pode voar livremente, ignorando terrenos." }
};

const desvantagens = {
    "Código de Honra": { custo: -1, descricao: "Segue regras rígidas (ex: nunca atacar pelas costas)." },
    "Fobia": { custo: -1, descricao: "Tem pavor de algo. Fica paralisado se falhar em R." },
    "Inculto": { custo: -1, descricao: "Dificuldade de comunicação e não sabe ler." },
    "Maldição": { custo: -1, descricao: "Problema irritante (ex: vira monstro à noite)." },
    "Munição Limitada": { custo: -1, descricao: "Ataques de PdF acabam e precisam recarregar." },
    "Ponto Cego": { custo: -1, descricao: "Inimigos atacando de trás ganham bônus." },
    "Ponto Fraco": { custo: -1, descricao: "Sua técnica de luta tem uma falha óbvia." }
};

const gerarContextoDeRegras = (sv, sd) => {
    let ctx = "";
    if (sv) {
        ctx += "\n* VANTAGENS: ";
        sv.split(', ').forEach(v => { if (vantagens[v]) ctx += `[${v}: ${vantagens[v].descricao}] `; });
    }
    if (sd) {
        ctx += "\n* DESVANTAGENS: ";
        sd.split(', ').forEach(d => { if (desvantagens[d]) ctx += `[${d}: ${desvantagens[d].descricao}] `; });
    }
    return ctx;
};

module.exports = { calcularPV, calcularPM, vantagens, desvantagens, gerarContextoDeRegras };
