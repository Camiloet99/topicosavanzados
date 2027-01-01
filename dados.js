// Modo de dados. Reutiliza de Game la espera de decisiones, los bots, los roles y las victorias.
const { Game } = require('./game.js');
const { CHARS, ROLES, FACES, TRIO } = require('./public/cartas.js');

const SIDES = Object.keys(FACES);
const PILE = 9;
const rollDie = () => SIDES[Math.floor(Math.random() * 6)];

class DiceGame extends Game {
  constructor(seats, opts) {
    super(seats, opts);
    for (const p of this.players) {
      p.max = p.life = CHARS[p.char].dl + (p.role === 'sheriff' ? 2 : 0);
      p.hand = []; p.tracks = 0;
    }
    this.dice = null; // { faces, keep, left, active, done }
    this.pile = PILE;
    this.roller = rollDie;
  }

  distance(a, b) {
    const ring = this.players.filter(p => p.alive || p === a || p === b);
    const d = Math.abs(ring.indexOf(a) - ring.indexOf(b));
    return Math.min(d, ring.length - d);
  }
  // A quién le llega un tiro de 1 o de 2
  targets(p, face) {
    const ok = new Set();
    const small = this.alive().length <= 3;
    for (const f of p.char === 'malabarista' ? ['one', 'two'] : [face]) {
      const d = f === 'one' || small ? 1 : 2;
      ok.add(d);
      if (p.char === 'vecina') ok.add(d + 1);
    }
    return this.after(p).filter(o => ok.has(this.distance(p, o)));
  }

  answer(pid, promptId, a) {
    const w = this.pending;
    if (!w || w.p.id !== pid || w.q.id !== promptId || w.q.kind !== 'roll') return super.answer(pid, promptId, a);
    if (!a || typeof a !== 'object') return 'Jugada inválida.';
    if (a.type === 'stop') {
      if (w.q.first) return 'Primero tienes que tirar los dados.';
      this.settle({ type: 'stop' });
      return null;
    }
    const keep = a.keep;
    if (a.type !== 'roll' || !Array.isArray(keep) || new Set(keep).size !== keep.length || !keep.every(i => Number.isInteger(i) && i >= 0 && i < 5)) return 'Jugada inválida.';
    if (w.q.first ? keep.length : keep.length === 5) return 'Deja por lo menos un dado para tirar.';
    if (!w.q.first && w.p.char !== 'suerte' && this.dice.faces.some((f, i) => f === 'tnt' && !keep.includes(i))) return 'La dinamita no se puede volver a tirar.';
    // La fuerza solo cambia cómo ruedan los dados; el resultado siempre es al azar.
    const force = Number.isFinite(a.force) ? Math.min(1, Math.max(0, a.force)) : 0.5;
    this.settle({ type: 'roll', keep, force });
    return null;
  }

  pick(p, kind, text, list, pass) {
    return this.ask(p, { kind, text, pass, quick: true, choices: list.map(o => ({ id: 'p:' + o.id, player: o.id, label: o === p ? 'Para mí' : o.name })) })
      .then(([id]) => id ? this.byId(id.slice(2)) : null);
  }
  async heal(p, n) {
    p.life = Math.min(p.max, p.life + n);
    this.flash('heal', '+' + n, { player: p.id });
    await this.pause(0.8);
  }

  async takeTrack(p) {
    p.tracks++; this.pile--;
    this.flash('track', '', { player: p.id });
    await this.pause(0.35);
    if (this.pile > 0) return;
    this.say('¡Se acabaron las huellas: llegó la Patasola!');
    this.flash('patasola', '¡La Patasola!', { sub: 'Una vida por cada huella' });
    await this.pause(1.9);
    const hits = this.alive().filter(o => o.tracks).map(o => ({ p: o, n: o.char === 'cafetero' ? 1 : o.tracks }));
    for (const o of this.players) o.tracks = 0;
    this.pile = PILE;
    await this.damage(hits, null);
  }

  // Aplica varios golpes a la vez. `src` es quien ataca; es null con dinamita o Patasola.
  async damage(hits, src) {
    if (src) for (const h of hits) {
      if (h.p.char === 'aguante' && this.pile > 1) {
        const [yes] = await this.ask(h.p, { kind: 'track', text: `${src.name} te pegó. ¿Coges una huella en vez de perder una vida?`, quick: true, choices: [{ id: 'yes', label: 'Coger una huella' }], pass: 'Perder la vida' });
        if (yes) { h.n--; await this.takeTrack(h.p); }
      }
    }
    hits = hits.filter(h => h.n > 0 && h.p.alive);
    if (!hits.length) return;
    for (const { p, n } of hits) {
      p.life -= n;
      this.say(`${p.name} pierde ${n} ${n === 1 ? 'vida' : 'vidas'}.`);
      if (p.char === 'reciclador' && p.tracks) { p.tracks--; this.pile++; }
    }
    this.flash('hit', '', { hits: hits.map(h => ({ id: h.p.id, n: h.n })) });
    await this.pause(0.8);
    const dead = hits.map(h => h.p).filter(p => p.life <= 0);
    if (dead.length) await this.fall(dead, src);
    if (src) for (const h of hits) if (h.p.char === 'cobrador' && h.p.alive && src.alive && src !== h.p) {
      this.say(`${h.p.name} le cobra: ${src.name} coge una huella.`);
      await this.takeTrack(src);
    }
  }
  async fall(dead, killer) {
    for (const p of dead) {
      p.alive = false; p.life = 0; this.pile += p.tracks; p.tracks = 0;
      this.say(`☠️ Cayó ${p.name}. Era ${ROLES[p.role].n}.`);
    }
    this.flash('dead', 'Cayó ' + dead.map(p => p.name).join(' y '), { sub: dead.map(p => 'Era ' + ROLES[p.role].n).join(' y '), dead: dead.map(p => p.id), player: dead[0].id });
    // Si caen varios a la vez, primero cuenta la muerte que decide la partida.
    const key = p => p.role === 'sheriff' || (killer && this.trio && TRIO[killer.role] === p.role) ? 0 : 1;
    for (const p of [...dead].sort((a, b) => key(a) - key(b))) this.checkWin(p, killer);
    await this.pause(2);
    const heir = this.alive().find(o => o.char === 'heredero');
    if (heir && heir.life < heir.max) { this.say(`${heir.name} hereda 2 vidas.`); await this.heal(heir, 2 * dead.length); }
  }

  async turn(p) {
    this.current = p; this.dice = null;
    this.say(`— Turno de ${p.name} —`);
    this.flash('turn', `Turno de ${p.name}`, { player: p.id });
    await this.pause(0.8);
    const weak = () => this.alive().filter(o => o.life < o.max);
    if (p.char === 'abuela' && weak().length) {
      const o = await this.pick(p, 'give', 'Remedio casero: ¿a quién le das 1 vida?', weak(), 'A nadie');
      if (o) { this.say(`${p.name} le da un remedio a ${o === p ? 'sí misma' : o.name}.`); await this.heal(o, 1); }
    }

    const max = p.char === 'suertudo' ? 4 : 3;
    for (let r = 0; r < max; r++) {
      const a = await this.ask(p, { kind: 'roll', first: r === 0, left: max - r, text: r ? 'Toca los dados que quieras guardar y tira los demás.' : 'Deja hundido el botón para coger fuerza y suéltalo para tirar.' });
      if (a.type === 'stop') break;
      const faces = this.dice ? [...this.dice.faces] : [];
      const rolled = [0, 1, 2, 3, 4].filter(i => !a.keep.includes(i));
      for (const i of rolled) faces[i] = this.roller();
      this.dice = { faces, keep: a.keep, left: max - r - 1, active: null, done: [] };
      this.flash('roll', '', { faces, rolled, force: a.force, player: p.id });
      await this.pause(0.9 + 1.5 * a.force);
      for (const i of rolled) if (faces[i] === 'track') { await this.takeTrack(p); if (!p.alive) return; }
      if (faces.filter(f => f === 'tnt').length >= 3) {
        this.say(`A ${p.name} le explotó la dinamita.`);
        this.flash('boom', '¡PUM!', { sub: `Le explotó la dinamita a ${p.name}`, player: p.id });
        await this.pause(1.8);
        return this.damage([{ p, n: 1 }], null);
      }
    }
    await this.resolve(p);
  }

  async resolve(p) {
    const d = this.dice;
    d.left = 0; d.keep = [];
    const of = f => d.faces.map((x, i) => x === f ? i : -1).filter(i => i >= 0);
    const shots = [...of('one'), ...of('two')];
    const beers = of('beer');
    let doubled = false;
    for (const i of shots) {
      d.active = i;
      const ts = this.targets(p, d.faces[i]);
      let n = 1;
      if (p.char === 'mama' && !doubled && beers.length) {
        const [yes] = await this.ask(p, { kind: 'double', text: '¿Gastas una Aguapanela para que este tiro pegue doble?', quick: true, choices: [{ id: 'yes', label: 'Pegar doble' }], pass: 'No, normal' });
        if (yes) { n = 2; doubled = true; d.done.push(beers.pop()); }
      }
      const t = ts.length === 1 ? ts[0] : await this.pick(p, 'aim', `${FACES[d.faces[i]].n}: ¿a quién le disparas?`, ts);
      this.noteAttack(p, t);
      this.say(`${p.name} le hace ¡Pum! a ${t.name}.`);
      this.flash('bang', '¡PUM!', { sub: `${p.name} ataca a ${t.name}`, from: p.id, player: t.id });
      await this.pause();
      d.done.push(i);
      await this.damage([{ p: t, n }], p);
      if (!p.alive) return;
    }
    for (const i of beers) {
      d.active = i;
      const weak = this.alive().filter(o => o.life < o.max);
      if (!weak.length) break;
      const o = await this.pick(p, 'give', 'Aguapanela: ¿a quién le das 1 vida?', weak, 'A nadie');
      if (o) {
        this.say(`${p.name} ${o === p ? 'se toma una Aguapanela' : `le da una Aguapanela a ${o.name}`}.`);
        await this.heal(o, o === p && p.char === 'chismosa' && p.life <= 4 ? 2 : 1);
      }
      d.done.push(i);
    }
    d.active = null;
    const guns = of('gatling');
    if (p.char === 'bruja') for (const i of guns) {
      const marked = this.alive().filter(o => o.tracks);
      if (!marked.length) break;
      d.active = i;
      const o = await this.pick(p, 'untrack', '¿A quién le borras una huella?', marked, 'A nadie');
      if (o) { o.tracks--; this.pile++; this.say(`${p.name} le borra una huella a ${o === p ? 'sí misma' : o.name}.`); }
    }
    d.active = null;
    if (guns.length >= (p.char === 'acelerado' ? 2 : 3)) {
      this.pile += p.tracks; p.tracks = 0;
      d.done.push(...guns);
      this.say(`${p.name} prende la Pólvora: les pega a todos.`);
      this.flash('polvora', '¡Pólvora!', { sub: `${p.name} les pega a todos`, from: p.id });
      await this.pause(1.9);
      await this.damage(this.after(p).filter(o => o.char !== 'chalan').map(o => ({ p: o, n: 1 })), p);
      if (!p.alive) return;
    }
    if (p.char === 'rebusque' && !shots.length && p.life < p.max) { this.say(`${p.name} se rebusca 2 vidas.`); await this.heal(p, 2); }
    await this.pause(0.4);
  }

  view(pid) {
    const v = super.view(pid);
    v.mode = 'dados'; v.dice = this.dice; v.pile = this.pile; v.hand = []; v.top = null;
    v.players.forEach((p, i) => { p.tracks = this.players[i].tracks; });
    return v;
  }
}
module.exports = { DiceGame };
