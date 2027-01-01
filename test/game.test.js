const test = require('node:test');
const assert = require('node:assert');
const { Game, newDeck } = require('../game.js');

const seats = (n, bot = true) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'J' + i, bot }));
const count = g => g.deck.length + g.discard.length + g.players.reduce((s, p) => s + p.hand.length + p.table.length, 0);
const tick = () => new Promise(r => setImmediate(r));

// Partida de humanos con personajes sin poder y manos vacías, para armar situaciones.
function table(n = 4) {
  const g = new Game(seats(n, false), { delay: 0 });
  g.players.forEach((p, i) => {
    g.deck.push(...p.hand.splice(0));
    p.char = 'nadie';
    p.role = ['sheriff', 'forajido', 'renegado', 'forajido', 'alguacil'][i];
    p.life = p.max = 4;
  });
  return g;
}
const give = (g, p, k, where = 'hand') => {
  const c = g.deck.splice(g.deck.findIndex(x => x.k === k), 1)[0];
  p[where].push(c);
  return c;
};
const stack = (g, v, s) => { const i = g.deck.findIndex(c => c.v === v && c.s === s); g.deck.push(g.deck.splice(i, 1)[0]); };

test('la baraja tiene 80 cartas', () => assert.equal(newDeck().length, 80));

test('partidas completas de bots terminan y no pierden cartas', async () => {
  const wins = {};
  for (let i = 0; i < 1500; i++) {
    const g = new Game(seats(3 + i % 5), { delay: 0 });
    let turns = 0;
    g.onTurn = () => {
      assert.equal(count(g), 80);
      assert.ok(g.players.every(p => p.life <= p.max && (p.alive ? p.life > 0 : !p.hand.length && !p.table.length)));
      assert.ok(++turns < 3000, 'partida infinita');
    };
    await g.run();
    assert.ok(g.result && g.result.winners.length);
    wins[g.result.text.replace(/J\d/, 'X')] = (wins[g.result.text.replace(/J\d/, 'X')] || 0) + 1;
  }
  console.log(wins);
});

test('distancia: puestos, caballo, binóculos y caídos', () => {
  const g = table(5); const [a, b, c] = g.players;
  assert.equal(g.distance(a, c), 2);
  give(g, c, 'mustang', 'table'); assert.equal(g.distance(a, c), 3);
  give(g, a, 'scope', 'table'); assert.equal(g.distance(a, c), 2);
  b.alive = false; assert.equal(g.distance(a, c), 1);
});

test('un solo ¡Pum! por turno, salvo con cauchera', () => {
  const g = table(); const p = g.players[0]; const c = give(g, p, 'bang');
  assert.deepEqual(g.usable(p, c).targets, ['p1', 'p3']);
  g.bangs = 1; assert.equal(g.usable(p, c).ok, false);
  give(g, p, 'volcanic', 'table'); assert.equal(g.usable(p, c).ok, true);
});

test('esquivar, y dos cartas contra La Mamá', async () => {
  const g = table(); const [a, b] = g.players;
  a.char = 'mama'; give(g, b, 'missed');
  await g.play(a, give(g, a, 'bang'), b);
  assert.equal(b.life, 3);
  const m = give(g, b, 'missed');
  const done = g.play(a, give(g, a, 'bang'), b);
  await tick();
  const q = g.pending.q;
  assert.ok(g.answer('p1', q.id, [m.id]), 'una sola no basta');
  assert.ok(g.answer('p2', q.id, []), 'otro no puede responder');
  assert.equal(g.answer('p1', q.id, q.choices.map(c => c.id)), null);
  await done;
  assert.equal(b.life, 3); assert.equal(b.hand.length, 0);
});

test('bulto de café salva con corazones', async () => {
  const g = table(); const [a, b] = g.players;
  give(g, b, 'barrel', 'table'); const bang = give(g, a, 'bang'); stack(g, '5', 'H');
  await g.play(a, bang, b);
  assert.equal(b.life, 4);
});

test('duelo: pierde quien no responde', async () => {
  const g = table(); const [a, b] = g.players;
  const c = give(g, b, 'bang');
  const done = g.play(a, give(g, a, 'duel'), b);
  await tick();
  g.answer('p1', g.pending.q.id, [c.id]);
  await done;
  assert.equal(a.life, 3); assert.equal(b.life, 4);
});

test('recompensa por forajido y castigo por tumbar al alguacil', async () => {
  const g = table(5); const [a, b, , , e] = g.players;
  b.life = 1; await g.hit(b, 1, a);
  assert.equal(b.alive, false); assert.equal(a.hand.length, 3);
  give(g, a, 'scope', 'table'); e.life = 1; await g.hit(e, 1, a);
  assert.equal(a.hand.length + a.table.length, 0);
});

test('la olla a presión explota con picas del 2 al 9 y si no, pasa', async () => {
  const g = table(); const [a, b] = g.players;
  give(g, a, 'dynamite', 'table'); stack(g, '5', 'S');
  g.turn(a).catch(() => {}); await tick(); await tick();
  assert.equal(a.life, 1); g.stop();
  const h = table(); give(h, h.players[0], 'dynamite', 'table'); stack(h, 'K', 'S');
  h.turn(h.players[0]).catch(() => {}); await tick(); await tick();
  assert.equal(h.players[0].life, 4); assert.ok(h.has(h.players[1], 'dynamite')); h.stop();
});

test('condiciones de victoria', async () => {
  const g = table(); const [a, b, c, d] = g.players;
  a.life = 1; await assert.rejects(g.hit(a, 1, c));
  assert.match(g.result.text, /Forajidos/); assert.deepEqual(g.result.winners, ['p1', 'p3']);
  const h = table(); h.players[1].alive = h.players[3].alive = false; h.players[0].life = 1;
  await assert.rejects(h.hit(h.players[0], 1, h.players[2]));
  assert.match(h.result.text, /Renegado/);
});

test('la vista no filtra roles ni manos ajenas', () => {
  const g = new Game(seats(5, false), { delay: 0 });
  const v = g.view('p0');
  for (const p of v.players) {
    assert.equal(p.hand, undefined);
    if (p.id !== 'p0' && g.byId(p.id).role !== 'sheriff') assert.equal(p.role, null);
  }
  assert.deepEqual(g.view(null).hand, []);
});

test('un humano en automático destraba la mesa', async () => {
  const g = new Game(seats(4, false), { delay: 0 });
  const run = g.run(); await tick(); await tick();
  assert.ok(g.pending);
  g.players.forEach(p => g.setAuto(p.id, true));
  await run; assert.ok(g.result);
});
