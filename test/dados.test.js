const test = require('node:test');
const assert = require('node:assert');
const { DiceGame } = require('../dados.js');

const seats = (n, bot = true) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'J' + i, bot }));
const tick = () => new Promise(r => setTimeout(r, 2));
const ROLES = ['sheriff', 'forajido', 'renegado', 'forajido', 'alguacil'];
function table(n, faces) {
  const g = new DiceGame(seats(n, false), { delay: 0 });
  g.players.forEach((p, i) => { p.char = 'nadie'; p.role = ROLES[i]; p.life = p.max = 8; });
  const q = [...faces]; g.roller = () => q.shift() || 'beer';
  return g;
}
const act = (g, p, a) => g.answer(p.id, g.pending.q.id, a);
const roll = (keep = []) => ({ type: 'roll', keep, force: 1 });

test('partidas de dados completas terminan y cuadran las huellas', async () => {
  const wins = {}; let turnsAll = 0;
  for (let i = 0; i < 1500; i++) {
    const g = new DiceGame(seats(3 + i % 5), { delay: 0 });
    let turns = 0;
    g.onTurn = () => {
      assert.equal(g.pile + g.players.reduce((s, p) => s + p.tracks, 0), 9);
      assert.ok(g.pile > 0);
      assert.ok(g.players.every(p => p.life <= p.max && (p.alive ? p.life > 0 : p.life === 0)));
      assert.ok(++turns < 2000, 'partida infinita');
    };
    await g.run(); turnsAll += turns;
    assert.ok(g.result);
    const k = g.result.text.replace(/J\d/, 'X'); wins[k] = (wins[k] || 0) + 1;
  }
  console.log(wins, 'turnos por partida:', Math.round(turnsAll / 1500));
});

test('la dinamita no se vuelve a tirar y tres acaban el turno', async () => {
  const g = table(5, ['tnt', 'tnt', 'beer', 'beer', 'beer', 'tnt']); const a = g.players[0];
  const t = g.turn(a); await tick();
  assert.ok(act(g, a, { type: 'stop' }), 'hay que tirar primero');
  act(g, a, roll()); await tick();
  assert.match(act(g, a, roll([0])), /dinamita/);
  assert.equal(act(g, a, roll([0, 1, 3, 4])), null);
  await t; assert.equal(a.life, 7);
});

test('tiros de 1 y de 2 llegan a los puestos correctos', () => {
  const g = table(5, []); const [a, , , , e] = g.players; const ids = f => g.targets(a, f).map(o => o.id);
  assert.deepEqual(ids('one'), ['p1', 'p4']); assert.deepEqual(ids('two'), ['p2', 'p3']);
  a.char = 'vecina'; assert.deepEqual(ids('one'), ['p1', 'p2', 'p3', 'p4']);
  a.char = 'nadie'; e.alive = g.players[3].alive = false;
  assert.deepEqual(ids('two'), ['p1', 'p2']);
});

test('tres pólvoras pegan a todos y botan las huellas propias', async () => {
  const g = table(4, ['gatling', 'gatling', 'gatling', 'track', 'track']); const a = g.players[0];
  const t = g.turn(a); await tick(); act(g, a, roll()); await tick();
  assert.equal(a.tracks, 2); act(g, a, { type: 'stop' }); await t;
  assert.deepEqual(g.players.map(p => p.life), [8, 7, 7, 7]); assert.equal(a.tracks, 0); assert.equal(g.pile, 9);
});

test('la Patasola cobra una vida por huella y respeta al Cafetero', async () => {
  const g = table(4, []); const [a, b, c] = g.players;
  a.tracks = 3; b.tracks = 5; b.char = 'cafetero'; g.pile = 1;
  await g.takeTrack(c);
  assert.deepEqual(g.players.map(p => p.life), [5, 7, 7, 8]); assert.equal(g.pile, 9);
});

test('si la Patasola tumba al Sheriff y a otros a la vez, se decide bien', async () => {
  const g = table(4, []); g.players.forEach(p => { p.life = 1; });
  await assert.rejects(g.damage(g.players.filter(p => p.role !== 'renegado').map(p => ({ p, n: 1 })), null));
  assert.match(g.result.text, /Renegado/);
});

test('la pantalla nunca recibe vidas negativas', async () => {
  const g = table(4, []); const b = g.players[1];
  b.life = 1; const seen = [];
  g.onChange = () => seen.push(g.view('p0').players[1].life);
  await g.damage([{ p: b, n: 3 }], null);
  assert.ok(seen.length && seen.every(l => l >= 0)); assert.equal(b.alive, false);
});
