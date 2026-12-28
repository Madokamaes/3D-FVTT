import { readFileSync } from 'node:fs';
import { readWeights, corrections } from './combat-weights.js';
import { rateTurn } from './combat-turn-plan.js';
import { deepen } from './combat-horizon.js';

const weights = readWeights(JSON.parse(readFileSync(new URL('./weights.json', import.meta.url))), 'horizon');

// Synthetic open field. Units are in initiative order, starting at the archer.
function unit(id, enemy, x, y, hp, damage, abilities = {}) {
  return {
    id, enemy, x, y, hp, max: 32, temp: 0, reach: 5, speed: 30, ac: 15,
    range: abilities.bow ? 60 : 5, power: damage, conditions: [],
    threat: { hit: 6, save: 3, physical: true, ready: true, attacks: 1, damage,
      healPower: 0, aid: 0, ...abilities }
  };
}

function compare(healerHP, cover) {
  const units = [
    unit('Archer', false, 0, 0, 22, 12, { bow: true }),
    unit('Raider', true, 20, 0, 15, 13),
    unit('Scout', false, 0, 10, 20, 10, { bow: true }),
    unit('Medic', true, 30, 10, healerHP, 7, { healer: true, healPower: 12, aid: 1, quickAid: true })
  ];
  units.forEach((u, i) => { u.wait = i; });
  const [self, raider, ally, medic] = units;
  const state = {
    self, friends: [self, ally], foes: [raider, medic],
    observation: { units, turnsLeft: units.length, deathSaves: true },
    line: (a, b) => ({
      distance: Math.hypot(a.x - b.x, a.y - b.y), vertical: 0, high: 0,
      cover: b === medic && !a.enemy ? cover : 0
    })
  };
  const add = (c, name, value) => {
    c.factors.push({ name, value });
    c.score += value;
  };
  const adjust = corrections(state, state.foes, [ally], weights);
  const choices = state.foes.map(target => {
    // A simplified shot deals exactly 12 on a hit. Both plans use the same
    // quantiles. The simulator receives no future dice or hidden information.
    const chance = (21 + self.threat.hit - target.ac - state.line(self, target).cover) / 20;
    const hit = self.threat.damage, effective = chance * Math.min(target.hp, hit);
    const drop = target.hp <= hit ? chance : 0;
    const dice = Float32Array.from({ length: 256 }, (_, i) => (i + 0.5) / 256 < chance ? hit : 0);
    const c = {
      kind: 'attack', enemy: { token: target }, plan: { range: { ranged: true }, chance },
      score: effective, factors: [], curve: { first: dice }, outlook: { effective, drop },
      simulation: { risks: [], chain: [], rows: [
        { j: units.indexOf(target), attack: true, ranged: true, physical: true, chance, dice }
      ] }
    };
    adjust(c, self, new Map([[target.id, { damage: effective, drop, control: 0 }]]), add);
    return c;
  });

  rateTurn(state, choices, Infinity);
  for (const c of choices) c.shallow = c.score;
  const stats = {};
  const search = deepen(state, choices, {
    rank: 5, weights, mode: 'normal', lab: true, until: Infinity, stats
  });
  for (const _ of search) { /* A UI can yield between batches here. */ }
  choices.sort((a,b) => b.score - a.score);
  console.log('Medic HP %d, cover +%d. Choose %s.', healerHP, cover, choices[0].enemy.token.id);
  console.table(choices.map(c => ({
    target: c.enemy.token.id, immediate: c.outlook.effective.toFixed(2),
    tactical: c.shallow.toFixed(2), samples: c.horizon?.samples ?? 0,
    forecast: c.horizon?.net.toFixed(2) ?? 'pruned', final: c.score.toFixed(2)
  })));
}

compare(24, 0);
compare(24, 5);
compare(10, 5);
