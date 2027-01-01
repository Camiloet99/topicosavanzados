// Motor del juego. El flujo es asíncrono: cuando alguien debe decidir, `ask` espera su respuesta.
const { CARDS, DECK, CHARS, ROLES, TRIO } = require('./public/cartas.js');
const decide = require('./bot.js');

const SETUP = {
  3: ['alguacil', 'forajido', 'renegado'],
  4: ['sheriff', 'renegado', 'forajido', 'forajido'],
  5: ['sheriff', 'renegado', 'forajido', 'forajido', 'alguacil'],
  6: ['sheriff', 'renegado', 'forajido', 'forajido', 'forajido', 'alguacil'],
  7: ['sheriff', 'renegado', 'forajido', 'forajido', 'forajido', 'alguacil', 'alguacil']
};
class Over extends Error {}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function newDeck() {
  const out = [];
  for (const k in DECK) for (const f of DECK[k].split(' ')) out.push({ id: 'c' + out.length, k, v: f.slice(0, -1), s: f.slice(-1) });
  return out;
}
const isHeart = c => c.s === 'H';
const explodes = c => c.s === 'S' && +c.v >= 2 && +c.v <= 9;
const name = c => CARDS[c.k].n;

class Game {
  constructor(seats, { delay = 1100, onChange = () => {} } = {}) {
    if (!SETUP[seats.length]) throw new Error('Se necesitan de 3 a 7 jugadores');
    this.delay = delay;
    this.onChange = onChange;
    this.trio = seats.length === 3;
    const roles = shuffle([...SETUP[seats.length]]);
    const chars = shuffle(Object.keys(CHARS));
    this.deck = shuffle(newDeck());
    this.discard = [];
    this.players = seats.map((s, i) => {
      const max = CHARS[chars[i]].l + (roles[i] === 'sheriff' ? 1 : 0);
      return { id: s.id, name: s.name, bot: !!s.bot, auto: false, role: roles[i], char: chars[i], life: max, max, hand: [], table: [], alive: true, aggro: 0, guard: 0 };
    });
    for (const p of this.players) p.hand = this.deck.splice(0, p.life);
    this.current = this.players.find(p => p.role === (this.trio ? 'alguacil' : 'sheriff'));
    this.bangs = 0;
    this.log = [];
    this.fx = { n: 0 };
    this.pending = null;
    this.promptN = 0;
    this.result = null;
    this.stopped = false;
  }

  // ---------- consultas ----------
  byId(id) { return this.players.find(p => p.id === id); }
  alive() { return this.players.filter(p => p.alive); }
  after(p) { // los demás vivos, en orden de turno
    const i = this.players.indexOf(p);
    return [...this.players.slice(i + 1), ...this.players.slice(0, i)].filter(o => o.alive);
  }
  weapon(p) { return p.table.find(c => CARDS[c.k].r); }
  has(p, k) { return p.table.some(c => c.k === k); }
  distance(a, b) {
    const ring = this.players.filter(p => p.alive || p === a || p === b);
    const d = Math.abs(ring.indexOf(a) - ring.indexOf(b));
    return Math.max(1, Math.min(d, ring.length - d)
      + (this.has(b, 'mustang') ? 1 : 0) + (b.char === 'chalan' ? 1 : 0)
      - (this.has(a, 'scope') ? 1 : 0) - (a.char === 'vecina' ? 1 : 0));
  }
  countsAs(p, c, k) {
    return c.k === k || (p.char === 'malabarista' && ((k === 'bang' && c.k === 'missed') || (k === 'missed' && c.k === 'bang')));
  }
  usable(p, c) {
    const no = why => ({ ok: false, why });
    const aim = (list, why) => list.length ? { ok: true, targets: list.map(o => o.id) } : no(why);
    const others = this.after(p);
    if (this.countsAs(p, c, 'bang')) {
      const w = this.weapon(p);
      if (this.bangs && p.char !== 'acelerado' && !(w && w.k === 'volcanic')) return no('Ya jugaste un ¡Pum! en este turno.');
      const r = w ? CARDS[w.k].r : 1;
      return aim(others.filter(o => this.distance(p, o) <= r), 'No tienes a nadie a tu alcance.');
    }
    switch (c.k) {
      case 'missed': return no('Guárdala para cuando te ataquen.');
      case 'beer':
        if (this.alive().length <= 2) return no('Cuando solo quedan dos ya no sirve.');
        return p.life < p.max ? { ok: true } : no('Tienes todas tus vidas.');
      case 'panic': return aim(others.filter(o => this.distance(p, o) <= 1 && o.hand.length + o.table.length), 'No hay nadie con cartas a distancia 1.');
      case 'cat': return aim(others.filter(o => o.hand.length + o.table.length), 'Nadie tiene cartas.');
      case 'duel': return aim(others, '');
      case 'jail': return aim(others.filter(o => o.role !== 'sheriff' && !this.has(o, 'jail')), 'No hay a quién encerrar.');
    }
    if (CARDS[c.k].t && this.has(p, c.k)) return no('Ya tienes una igual en la mesa.');
    return { ok: true };
  }

  decide(p, q) { return decide(this, p, q); }

  // ---------- utilidades ----------
  say(text) { this.log.push(text); if (this.log.length > 60) this.log.shift(); }
  flash(type, text, extra) { this.fx = { n: this.fx.n + 1, type, text, ...extra }; }
  async pause(f = 1) {
    if (this.stopped) throw new Over();
    this.onChange();
    if (this.delay) await new Promise(r => setTimeout(r, this.delay * f));
    if (this.stopped) throw new Over();
  }
  pull() {
    if (!this.deck.length) {
      const top = this.discard.pop();
      this.deck = shuffle(this.discard);
      this.discard = top ? [top] : [];
    }
    return this.deck.pop();
  }
  draw(p, n) {
    let got = 0;
    for (; got < n; got++) { const c = this.pull(); if (!c) break; p.hand.push(c); }
    return got;
  }
  drop(p, id) {
    const i = p.hand.findIndex(c => c.id === id);
    const [c] = p.hand.splice(i, 1);
    this.discard.push(c);
    return c;
  }
  // Pide una decisión. Devuelve la lista de ids escogidos (vacía si pasa), o la acción si es el turno.
  async ask(p, q) {
    q = { min: 1, max: 1, choices: [], pass: null, ...q, id: ++this.promptN };
    if (p.bot || p.auto) { await this.pause(); return this.decide(p, q); }
    if (this.stopped) throw new Over();
    const ans = await new Promise((resolve, reject) => { this.pending = { p, q, resolve, reject }; this.onChange(); });
    if (this.stopped) throw new Over();
    return ans;
  }
  settle(ans) { const { resolve } = this.pending; this.pending = null; resolve(ans); }
  answer(pid, promptId, a) { // devuelve un mensaje de error o null
    const w = this.pending;
    if (!w || w.p.id !== pid || w.q.id !== promptId) return 'Esa decisión ya pasó.';
    const { p, q } = w;
    const uniq = l => Array.isArray(l) && new Set(l).size === l.length;
    if (q.kind === 'turn') {
      if (!a || typeof a !== 'object') return 'Jugada inválida.';
      if (a.type === 'play') {
        const c = p.hand.find(x => x.id === a.card);
        if (!c) return 'No tienes esa carta.';
        const u = this.usable(p, c);
        if (!u.ok) return u.why;
        if (u.targets && !u.targets.includes(a.target)) return 'Escoge a alguien válido.';
      } else if (a.type === 'heal') {
        if (p.char !== 'abuela' || p.life >= p.max || !uniq(a.cards) || a.cards.length !== 2 || !a.cards.every(id => p.hand.some(c => c.id === id))) return 'Escoge dos cartas de tu mano.';
      } else if (a.type !== 'end') return 'Jugada inválida.';
    } else {
      if (!uniq(a) || !a.every(id => q.choices.some(c => c.id === id))) return 'Opción inválida.';
      if (!(a.length === 0 && q.pass) && (a.length < q.min || a.length > q.max)) return 'Escoge la cantidad indicada.';
    }
    this.settle(a);
    return null;
  }
  setAuto(pid, on) {
    const p = this.byId(pid);
    if (!p || p.bot) return;
    p.auto = on;
    if (on && this.pending && this.pending.p === p) this.settle(this.decide(p, this.pending.q));
    this.onChange();
  }
  stop() {
    this.stopped = true;
    if (this.pending) { const { reject } = this.pending; this.pending = null; reject(new Over()); }
  }

  // ---------- reglas ----------
  // Destapa una carta para probar suerte. `good` dice si favorece al jugador.
  async flip(p, why, good) {
    const cards = [this.pull()];
    if (p.char === 'suertudo') cards.push(this.pull());
    const seen = cards.filter(Boolean);
    this.discard.push(...seen);
    const ok = seen.some(good);
    this.flash('flip', `${why}: ${ok ? 'se salvó' : 'de malas'}`, { cards: seen, ok, player: p.id });
    this.say(`${p.name} destapa por ${why}: ${ok ? '¡se salvó!' : 'de malas.'}`);
    await this.pause(1.6);
    return ok;
  }
  async hit(p, n, src) {
    p.life -= n;
    this.say(`${p.name} pierde ${n} ${n === 1 ? 'vida' : 'vidas'}.`);
    this.flash('hit', `${p.name} −${n}`, { player: p.id });
    await this.pause(0.6);
    while (p.life <= 0) {
      const beers = this.alive().length > 2 ? p.hand.filter(c => c.k === 'beer') : [];
      if (beers.length) {
        const [id] = await this.ask(p, { kind: 'save', text: '¡Estás por caer! ¿Te tomas una Aguapanela?', choices: beers.map(card => ({ id: card.id, card })), pass: 'Dejarse caer' });
        if (id) { this.drop(p, id); p.life++; this.say(`${p.name} se salva con una Aguapanela.`); this.flash('heal', '+1', { player: p.id }); await this.pause(0.8); continue; }
      }
      if (p.char === 'abuela' && p.hand.length >= 2) {
        const ids = await this.ask(p, { kind: 'heal', text: '¡Estás por caer! Bota 2 cartas para recuperar 1 vida.', min: 2, max: 2, choices: p.hand.map(card => ({ id: card.id, card })), pass: 'Dejarse caer' });
        if (ids.length) { ids.forEach(id => this.drop(p, id)); p.life++; this.say(`${p.name} saca un remedio casero.`); this.flash('heal', '+1', { player: p.id }); await this.pause(0.8); continue; }
      }
      return this.die(p, src);
    }
    if (p.char === 'aguante') this.draw(p, n);
    if (p.char === 'cobrador' && src && src !== p) {
      for (let i = 0; i < n && src.hand.length; i++) p.hand.push(this.randomFrom(src));
      this.say(`${p.name} le cobra a ${src.name}.`);
    }
  }
  randomFrom(o) { return o.hand.splice(Math.floor(Math.random() * o.hand.length), 1)[0]; }
  async die(p, killer) {
    p.alive = false; p.life = 0;
    this.say(`☠️ Cayó ${p.name}. Era ${ROLES[p.role].n}.`);
    this.flash('dead', `Cayó ${p.name}`, { sub: `Era ${ROLES[p.role].n}`, player: p.id });
    const cards = [...p.hand.splice(0), ...p.table.splice(0)];
    const heir = this.alive().find(o => o.char === 'heredero');
    if (heir) { heir.hand.push(...cards); this.say(`${heir.name} hereda sus cartas.`); } else this.discard.push(...cards);
    this.checkWin(p, killer);
    if (killer && killer !== p && killer.alive) {
      if (this.trio || p.role === 'forajido') { this.draw(killer, 3); this.say(`${killer.name} cobra la recompensa: 3 cartas.`); }
      else if (killer.role === 'sheriff' && p.role === 'alguacil') {
        this.discard.push(...killer.hand.splice(0), ...killer.table.splice(0));
        this.say(`${killer.name} tumbó a su propio Alguacil y pierde todas sus cartas.`);
      }
    }
    await this.pause(2);
  }
  checkWin(dead, killer) {
    const alive = this.alive();
    const win = (text, ps) => { this.result = { text, winners: ps.map(p => p.id) }; this.say(text); throw new Over(); };
    if (this.trio) {
      if (killer && killer !== dead && TRIO[killer.role] === dead.role) win(`Ganó ${killer.name}: cumplió su misión`, [killer]);
      if (alive.length === 1) win(`Ganó ${alive[0].name}: de último en pie`, alive);
      if (!alive.length) win('No quedó nadie en pie', []);
      return;
    }
    const team = (...r) => this.players.filter(p => r.includes(p.role));
    if (dead.role === 'sheriff') {
      if (alive.length === 1 && alive[0].role === 'renegado') win('Ganó el Renegado', alive);
      win('Ganaron los Forajidos', team('forajido'));
    }
    if (!alive.some(p => p.role === 'forajido' || p.role === 'renegado')) win('Ganaron el Sheriff y su gente', team('sheriff', 'alguacil'));
  }
  // Ataque que se esquiva con `need` ¡Fallaste!
  async shoot(src, t, need, what) {
    for (const has of [t.char === 'cafetero', this.has(t, 'barrel')]) {
      if (has && need > 0 && await this.flip(t, CARDS.barrel.n, isHeart)) need--;
    }
    if (need <= 0) return;
    const opts = t.hand.filter(c => this.countsAs(t, c, 'missed'));
    if (opts.length >= need) {
      const ids = await this.ask(t, { kind: 'dodge', text: `${src.name} te ataca con ${what}. ${need > 1 ? `Necesitas ${need} cartas para esquivar.` : '¿Lo esquivas?'}`, min: need, max: need, choices: opts.map(card => ({ id: card.id, card })), pass: 'Recibir el golpe' });
      if (ids.length) {
        ids.forEach(id => this.drop(t, id));
        this.say(`${t.name} esquiva.`); this.flash('miss', '¡Fallaste!', { player: t.id });
        return this.pause(0.8);
      }
    }
    await this.hit(t, 1, src);
  }
  // Pide botar un ¡Pum!; devuelve si lo hizo.
  async giveBang(p, text) {
    const opts = p.hand.filter(c => this.countsAs(p, c, 'bang'));
    if (!opts.length) return false;
    const [id] = await this.ask(p, { kind: 'bang', text, choices: opts.map(card => ({ id: card.id, card })), pass: 'Perder 1 vida' });
    if (!id) return false;
    this.drop(p, id); this.say(`${p.name} responde con un ¡Pum!`);
    await this.pause(0.5);
    return true;
  }
  sweep() { // El del Rebusque
    for (const p of this.alive()) if (p.char === 'rebusque' && !p.hand.length) this.draw(p, 1);
  }
  noteAttack(p, t) { // memoria pública para los bots
    if (t.role === 'sheriff') p.aggro += 2;
    else if (t.aggro > 0) p.guard++;
  }

  async play(p, card, t) {
    const i = p.hand.indexOf(card);
    p.hand.splice(i, 1);
    const def = CARDS[card.k];
    const to = t ? ` contra ${t.name}` : '';
    if (this.countsAs(p, card, 'bang')) {
      this.discard.push(card); this.bangs++;
      this.noteAttack(p, t);
      this.say(`${p.name} le hace ¡Pum! a ${t.name}.`);
      this.flash('bang', '¡PUM!', { sub: `${p.name} ataca a ${t.name}`, from: p.id, player: t.id });
      await this.pause();
      return this.shoot(p, t, p.char === 'mama' ? 2 : 1, 'un ¡Pum!');
    }
    if (def.t) {
      const owner = card.k === 'jail' ? t : p;
      if (def.r) { const old = this.weapon(p); if (old) { p.table.splice(p.table.indexOf(old), 1); this.discard.push(old); } }
      owner.table.push(card);
      if (t) this.noteAttack(p, t);
      this.say(card.k === 'jail' ? `${p.name} manda a ${t.name} al Calabozo.` : `${p.name} pone ${def.n} en la mesa.`);
      this.flash('card', def.n, { cards: [card], from: p.id, player: owner.id });
      return this.pause(0.9);
    }
    this.discard.push(card);
    this.say(`${p.name} juega ${def.n}${to}.`);
    this.flash('card', def.n, { cards: [card], sub: p.name + to, from: p.id, player: t ? t.id : p.id });
    await this.pause(['duel', 'indians', 'gatling'].includes(card.k) ? 1.7 : 1.2);
    const heal = o => { if (o.life < o.max) o.life++; };
    switch (card.k) {
      case 'beer': heal(p); break;
      case 'saloon': this.alive().forEach(heal); break;
      case 'chiva': this.draw(p, 2); break;
      case 'chance': this.draw(p, 3); break;
      case 'panic': case 'cat': {
        this.noteAttack(p, t);
        const choices = t.table.map(c => ({ id: c.id, card: c }));
        if (t.hand.length) choices.unshift({ id: 'hand', label: `Una de su mano, al azar (tiene ${t.hand.length})` });
        const [id] = choices.length === 1 ? [choices[0].id] : await this.ask(p, { kind: 'take', text: `¿Qué carta de ${t.name}?`, choices });
        const got = id === 'hand' ? this.randomFrom(t) : t.table.splice(t.table.findIndex(c => c.id === id), 1)[0];
        if (card.k === 'panic') { p.hand.push(got); this.say(`${p.name} se lleva ${id === 'hand' ? 'una carta de la mano' : name(got)}.`); }
        else { this.discard.push(got); this.say(`${t.name} bota ${name(got)}.`); }
        break;
      }
      case 'duel': {
        this.noteAttack(p, t);
        let a = t, b = p;
        while (await this.giveBang(a, `Duelo contra ${b.name}: bota un ¡Pum! o pierdes.`)) [a, b] = [b, a];
        await this.hit(a, 1, b);
        break;
      }
      case 'indians':
        for (const o of this.after(p)) if (!await this.giveBang(o, '¡Llegó la Patasola! Espántala con un ¡Pum!')) await this.hit(o, 1, p);
        break;
      case 'gatling':
        for (const o of this.after(p)) await this.shoot(p, o, 1, 'Pólvora de diciembre');
        break;
      case 'store': {
        const shelf = this.shelf = this.alive().map(() => this.pull()).filter(Boolean);
        for (const o of [p, ...this.after(p)]) {
          if (!shelf.length) break;
          const [id] = shelf.length === 1 ? [shelf[0].id] : await this.ask(o, { kind: 'take', text: 'Tienda de la esquina: escoge una carta.', choices: shelf.map(c => ({ id: c.id, card: c })) });
          const [c] = shelf.splice(shelf.findIndex(x => x.id === id), 1);
          o.hand.push(c); this.say(`${o.name} se lleva ${name(c)}.`);
        }
        this.shelf = null;
      }
    }
  }

  async drawPhase(p) {
    if (p.char === 'bruja') {
      const seen = [this.pull(), this.pull(), this.pull()].filter(Boolean);
      const n = Math.min(2, seen.length);
      const ids = n ? await this.ask(p, { kind: 'keep', text: 'Escoge 2 cartas; la otra vuelve al mazo.', min: n, max: n, choices: seen.map(card => ({ id: card.id, card })) }) : [];
      for (const c of seen) (ids.includes(c.id) ? p.hand : this.deck).push(c);
      return;
    }
    let n = 2;
    const deck = { id: 'deck', label: 'Robar del mazo' };
    if (p.char === 'chismosa') {
      const from = this.after(p).filter(o => o.hand.length);
      const [id] = from.length ? await this.ask(p, { kind: 'source', text: '¿De dónde robas la primera carta?', choices: [deck, ...from.map(o => ({ id: 'p:' + o.id, player: o.id, label: `De la mano de ${o.name}` }))] }) : ['deck'];
      if (id !== 'deck') { const o = this.byId(id.slice(2)); p.hand.push(this.randomFrom(o)); this.say(`${p.name} le saca una carta a ${o.name}.`); n--; }
    }
    if (p.char === 'reciclador' && this.discard.length) {
      const card = this.discard[this.discard.length - 1];
      const [id] = await this.ask(p, { kind: 'source', text: '¿De dónde robas la primera carta?', choices: [deck, { id: 'top', card }] });
      if (id === 'top') { p.hand.push(this.discard.pop()); this.say(`${p.name} recicla ${name(card)}.`); n--; }
    }
    if (p.char === 'suerte') {
      const got = this.draw(p, 2);
      const second = p.hand[p.hand.length - 1];
      if (got === 2) {
        const red = 'HD'.includes(second.s);
        this.say(`${p.name} muestra ${name(second)}${red ? ': es roja y roba otra.' : '.'}`);
        this.flash('flip', red ? 'Roja: roba otra' : 'Negra: hasta ahí', { cards: [second], ok: red, player: p.id });
        if (red) this.draw(p, 1);
        await this.pause(0.8);
      }
      return;
    }
    this.draw(p, n);
  }

  async turn(p) {
    this.current = p; this.bangs = 0;
    this.say(`— Turno de ${p.name} —`);
    this.flash('turn', `Turno de ${p.name}`, { player: p.id });
    this.sweep();
    await this.pause(0.6);
    const pot = p.table.find(c => c.k === 'dynamite');
    if (pot) {
      const safe = await this.flip(p, CARDS.dynamite.n, c => !explodes(c));
      p.table.splice(p.table.indexOf(pot), 1);
      if (safe) this.after(p)[0].table.push(pot);
      else {
        this.discard.push(pot);
        this.flash('boom', '¡PUM!', { sub: `Le explotó la olla a ${p.name}`, player: p.id });
        await this.pause(1.8); await this.hit(p, 3, null);
        if (!p.alive) return;
      }
    }
    const cell = p.table.find(c => c.k === 'jail');
    if (cell) {
      const free = await this.flip(p, CARDS.jail.n, isHeart);
      p.table.splice(p.table.indexOf(cell), 1); this.discard.push(cell);
      if (!free) { this.say(`${p.name} pierde el turno en el Calabozo.`); return; }
    }
    await this.drawPhase(p);
    while (p.alive) {
      this.sweep();
      const a = await this.ask(p, { kind: 'turn', text: 'Es tu turno: juega las cartas que quieras.' });
      if (a.type === 'end') break;
      if (a.type === 'heal') {
        a.cards.forEach(id => this.drop(p, id)); p.life++;
        this.say(`${p.name} bota 2 cartas y recupera 1 vida.`);
        this.flash('heal', '+1', { player: p.id });
        await this.pause(0.8);
      } else await this.play(p, p.hand.find(c => c.id === a.card), a.target && this.byId(a.target));
    }
    if (!p.alive) return;
    const extra = p.hand.length - p.life;
    if (extra > 0) {
      const ids = await this.ask(p, { kind: 'discard', text: `Solo puedes guardar ${p.life}. Bota ${extra}.`, min: extra, max: extra, choices: p.hand.map(card => ({ id: card.id, card })) });
      ids.forEach(id => this.drop(p, id));
    }
  }

  async run() {
    try {
      for (let p = this.current; ; p = this.after(p)[0]) { if (this.onTurn) this.onTurn(); await this.turn(p); }
    } catch (e) {
      if (!(e instanceof Over)) throw e;
    }
    this.pending = null;
    if (!this.stopped) this.onChange();
  }

  // Lo que puede ver `pid` (o un espectador, si no juega).
  view(pid) {
    const me = this.byId(pid);
    const w = this.pending;
    const mine = w && me && w.p === me;
    return {
      mode: 'cartas', trio: this.trio, current: this.current.id, deck: this.deck.length, top: this.discard[this.discard.length - 1] || null,
      shelf: this.shelf || null, log: this.log, fx: this.fx, result: this.result, waiting: w ? w.p.id : null,
      players: this.players.map(p => ({
        id: p.id, name: p.name, bot: p.bot, auto: p.auto, char: p.char, life: Math.max(0, p.life), max: p.max, alive: p.alive, table: p.table, cards: p.hand.length,
        range: this.weapon(p) ? CARDS[this.weapon(p).k].r : 1,
        dist: me && me !== p && me.alive && p.alive ? this.distance(me, p) : null,
        role: p === me || p.role === 'sheriff' || !p.alive || this.trio || this.result ? p.role : null
      })),
      hand: me ? me.hand.map(c => ({ ...c, use: mine && w.q.kind === 'turn' ? this.usable(me, c) : null })) : [],
      prompt: mine ? w.q : null
    };
  }
}
module.exports = { Game, newDeck, Over };
