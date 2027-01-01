// Jugador automático. Solo usa información que un humano en su puesto también vería.
const { CARDS, TRIO } = require('./public/cartas.js');
const VALUE = { missed: 9, beer: 9, bang: 7, barrel: 7, gatling: 7, chance: 8, chiva: 7, mustang: 6, indians: 6, scope: 5, duel: 5, panic: 6, cat: 5, volcanic: 5, winchester: 5, carabine: 5, remington: 4, schofield: 4, store: 4, jail: 4, saloon: 3, dynamite: 1 };
const val = c => VALUE[c.k] || 3;

// Cuánto quiere atacar el bot a `o`; cero o menos significa que no.
function hate(g, me, o) {
  if (g.trio) return o.role === TRIO[me.role] ? 5 : 1;
  const law = o.role === 'sheriff';
  const alive = g.alive().length;
  if (me.role === 'forajido') return law ? 6 : o.guard > 0 ? 2 : 0.5;
  if (me.role === 'renegado') return law ? (alive === 2 ? 9 : -1) : 1 + o.aggro;
  if (law) return -9;
  if (me.role === 'sheriff') return 1 + o.aggro;
  return 0.5 + o.aggro; // alguacil
}

function turn(g, p) {
  const plays = p.hand.map(c => ({ c, u: g.usable(p, c) })).filter(x => x.u.ok);
  const best = (ts, min = 0) => ts.map(id => g.byId(id))
    .map(o => ({ o, h: hate(g, p, o) + (o.life === 1 ? 0.5 : 0) })).filter(x => x.h > min)
    .sort((a, b) => b.h - a.h).map(x => x.o)[0];
  const hurt = p.life < p.max;
  const range = g.weapon(p) ? CARDS[g.weapon(p).k].r : 1;
  const score = ({ c, u }) => {
    if (c.k === 'beer') return hurt ? { s: 90 } : null;
    if (c.k === 'chance' || c.k === 'chiva') return { s: 95 };
    if (c.k === 'saloon') return hurt ? { s: 40 } : null;
    if (c.k === 'store') return { s: 50 };
    if (CARDS[c.k].r) return CARDS[c.k].r > range ? { s: 80 } : null;
    if (c.k === 'dynamite') return p.life > 3 ? { s: 10 } : null;
    if (c.k === 'gatling' || c.k === 'indians') {
      const boss = g.players.find(o => o.role === 'sheriff');
      return p.role === 'alguacil' && !g.trio && boss.life <= 2 ? null : { s: 60 };
    }
    if (!u.targets) return { s: 85 };
    if (c.k === 'duel' && !p.hand.some(x => x.k === 'bang')) return null;
    const t = best(u.targets);
    if (!t) return null;
    return { s: { panic: 75, cat: 70, jail: 72, duel: 45 }[c.k] || 65, t };
  };
  const pick = plays.map(x => ({ x, r: score(x) })).filter(a => a.r).sort((a, b) => b.r.s - a.r.s)[0];
  if (pick) return { type: 'play', card: pick.x.c.id, target: pick.r.t && pick.r.t.id };
  if (p.char === 'abuela' && hurt && p.hand.length > p.life + 1) {
    return { type: 'heal', cards: [...p.hand].sort((a, b) => val(a) - val(b)).slice(0, 2).map(c => c.id) };
  }
  return { type: 'end' };
}

// ---------- modo de dados ----------
function dice(g, p, q) {
  if (q.kind === 'roll') {
    const force = Math.round((0.2 + Math.random() * 0.8) * 100) / 100;
    if (q.first) return { type: 'roll', keep: [], force };
    const f = g.dice.faces;
    const num = k => f.filter(x => x === k).length;
    const foeAt = k => g.targets(p, k).some(o => hate(g, p, o) > 0.6);
    const ally = o => o === p || (!g.trio && p.role === 'alguacil' && o.role === 'sheriff');
    const want = k => k === 'tnt' ? true
      : k === 'one' || k === 'two' ? foeAt(k)
      : k === 'beer' ? g.alive().filter(ally).some(o => o.max - o.life >= 1)
      : k === 'gatling' ? num(k) >= 2 || p.tracks >= 3
      : g.pile <= 2;
    const keep = f.map((k, i) => want(k) ? i : -1).filter(i => i >= 0);
    if (keep.length === 5 || (num('tnt') === 2 && keep.length >= 3)) return { type: 'stop' };
    return { type: 'roll', keep, force };
  }
  if (q.kind === 'track') return p.tracks < 2 && g.pile > 3 ? ['yes'] : [];
  if (q.kind === 'double') return p.life >= p.max - 2 ? ['yes'] : [];
  const rank = o => hate(g, p, o) + (g.trio || o.role === 'sheriff' ? 0 : (8 - o.life) / 20);
  const list = q.choices.map(c => ({ c, o: g.byId(c.player) }));
  if (q.kind === 'aim') return [list.sort((a, b) => rank(b.o) - rank(a.o))[0].c.id];
  // dar vida o borrar huellas: primero a uno mismo, luego a quien convenga
  const self = list.find(x => x.o === p);
  if (self) return [self.c.id];
  const friend = list.sort((a, b) => hate(g, p, a.o) - hate(g, p, b.o))[0];
  return hate(g, p, friend.o) < 0 || !q.pass ? [friend.c.id] : [];
}

module.exports = function decide(g, p, q) {
  if (g.dice !== undefined) return dice(g, p, q);
  if (q.kind === 'turn') return turn(g, p);
  const ch = q.choices;
  const desc = [...ch].sort((a, b) => (b.card ? val(b.card) : 0) - (a.card ? val(a.card) : 0));
  if (q.kind === 'discard' || q.kind === 'heal') return desc.slice(-q.max).map(c => c.id);
  if (q.kind === 'take') return [(desc[0].card && desc[0].card.k !== 'jail' ? desc[0] : ch[0]).id];
  if (q.kind === 'source') {
    const foe = ch.filter(c => c.player).map(c => ({ c, h: hate(g, p, g.byId(c.player)) })).sort((a, b) => b.h - a.h)[0];
    if (foe && foe.h > 0) return [foe.c.id];
    const top = ch.find(c => c.card);
    return [top && val(top.card) >= 7 ? top.id : 'deck'];
  }
  return desc.slice(0, q.max).map(c => c.id);
};
