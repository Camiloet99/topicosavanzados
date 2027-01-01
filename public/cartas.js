// Datos del juego. Lo usan tanto el servidor (require) como el navegador (window.CARTAS).
(function (root) {
  const CARDS = {
    bang: { n: '¡Pum!', i: '💥', d: 'Ataca a alguien que esté a tu alcance. Si no lo esquiva, pierde 1 vida. Solo una por turno.' },
    missed: { n: '¡Fallaste!', i: '💨', d: 'Esquiva un ¡Pum! o la Pólvora. Se juega cuando te atacan.' },
    beer: { n: 'Aguapanela', i: '🍵', d: 'Recuperas 1 vida. También te salva cuando quedas en cero. No sirve si solo quedan dos.' },
    saloon: { n: 'Sancocho pa’ todos', i: '🍲', d: 'Todos los que siguen vivos recuperan 1 vida.' },
    panic: { n: 'Raponazo', i: '🫳', d: 'Le quitas una carta a alguien a distancia 1 y te la quedas.' },
    cat: { n: '¡Suelte eso!', i: '🗑️', d: 'Obligas a cualquiera a botar una carta.' },
    duel: { n: 'Duelo', i: '🤺', d: 'Retas a cualquiera. Se turnan botando ¡Pum!; el primero que no pueda pierde 1 vida. El retado empieza.' },
    store: { n: 'Tienda de la esquina', i: '🏪', d: 'Se destapa una carta por persona y cada quien escoge una, empezando por ti.' },
    indians: { n: 'La Patasola', i: '👣', d: 'Todos los demás la espantan botando un ¡Pum! o pierden 1 vida.' },
    chiva: { n: 'La Chiva', i: '🚌', d: 'Robas 2 cartas.' },
    chance: { n: 'Se ganó el chance', i: '🎟️', d: 'Robas 3 cartas.' },
    gatling: { n: 'Pólvora de diciembre', i: '🎆', d: 'Atacas a todos los demás, sin importar la distancia.' },
    barrel: { n: 'Bulto de café', i: '☕', t: 1, d: 'Cuando te atacan se destapa una carta: si es de corazones, te salvas.' },
    dynamite: { n: 'Olla a presión', i: '🥘', t: 1, d: 'Al empezar tu turno se destapa una carta: del 2 al 9 de picas explota y pierdes 3 vidas. Si no, pasa al siguiente.' },
    jail: { n: 'Calabozo', i: '⛓️', t: 1, d: 'Encierra a alguien, menos al Sheriff. En su turno necesita corazones para salir; si no, pierde el turno.' },
    mustang: { n: 'Caballo de paso', i: '🐎', t: 1, d: 'Los demás te ven a 1 más de distancia.' },
    scope: { n: 'Binóculos', i: '🔭', t: 1, d: 'Ves a los demás a 1 menos de distancia.' },
    volcanic: { n: 'Cauchera', i: '🪃', t: 1, r: 1, d: 'Arma de alcance 1. Puedes jugar todos los ¡Pum! que quieras.' },
    schofield: { n: 'Chancla', i: '🩴', t: 1, r: 2, d: 'Arma de alcance 2.' },
    remington: { n: 'Escoba', i: '🧹', t: 1, r: 3, d: 'Arma de alcance 3.' },
    carabine: { n: 'Bodoquera', i: '🎯', t: 1, r: 4, d: 'Arma de alcance 4.' },
    winchester: { n: 'Tejo', i: '🥏', t: 1, r: 5, d: 'Arma de alcance 5.' }
  };
  // clase: cartas, como valor+palo. S picas, H corazones, D diamantes, C tréboles
  const DECK = {
    bang: 'AS 2D 3D 4D 5D 6D 7D 8D 9D 10D JD QD KD AD QH KH AH 2C 3C 4C 5C 6C 7C 8C 9C',
    missed: '10C JC QC KC AC 2S 3S 4S 5S 6S 7S 8S',
    beer: '6H 7H 8H 9H 10H JH', saloon: '5H', panic: 'JH QH AH 8D', cat: 'KH 9D 10D JD',
    duel: 'QD JS 8C', store: '9C QS', indians: 'KD AD', chiva: '9S 9S', chance: '3H', gatling: '10H',
    barrel: 'QS KS', dynamite: '2H', jail: 'JS 10S 4H', mustang: '8H 9H', scope: 'AS',
    volcanic: '10S 10C', schofield: 'JC QC KS', remington: 'KC', carabine: 'AC', winchester: '8S'
  };
  const CHARS = {
    aguante: { n: 'Don Aguante', i: '🧔', l: 4, d: 'Cada vez que pierde una vida, roba una carta.', dl: 8, dd: 'Cuando le pegan puede coger una huella en vez de perder una vida (no aplica con dinamita ni con la Patasola).' },
    suerte: { n: 'Doña Suerte', i: '💃', l: 4, d: 'Muestra la segunda carta que roba en su turno: si es roja, roba otra.', dl: 8, dd: 'Puede volver a tirar las dinamitas, mientras no junte tres.' },
    malabarista: { n: 'La Malabarista', i: '🤹', l: 4, d: 'Usa los ¡Pum! como ¡Fallaste! y al revés.', dl: 8, dd: 'Usa los tiros de 1 como de 2 y al revés.' },
    cobrador: { n: 'El Cobrador', i: '🧾', l: 3, d: 'Cuando alguien le quita una vida, le roba una carta de la mano.', dl: 7, dd: 'Quien le quite vidas coge una huella.' },
    chismosa: { n: 'La Tía Chismosa', i: '👵', l: 4, d: 'Puede robar su primera carta de la mano de otra persona.', dl: 9, dd: 'Con 4 vidas o menos, cada Aguapanela que se toma le da 2.' },
    cafetero: { n: 'El Cafetero', i: '👨‍🌾', l: 4, d: 'Siempre tiene un Bulto de café incorporado.', dl: 7, dd: 'La Patasola nunca le quita más de una vida.' },
    bruja: { n: 'La Bruja', i: '🔮', l: 4, d: 'Mira tres cartas del mazo y se queda con dos.', dl: 7, dd: 'Por cada Pólvora que saque, le borra una huella a quien quiera.' },
    suertudo: { n: 'El Suertudo', i: '🍀', l: 4, d: 'Cuando se destapa una carta por él, salen dos y vale la mejor.', dl: 8, dd: 'Puede tirar una vez más: cuatro en total.' },
    chalan: { n: 'El Chalán', i: '🤠', l: 3, d: 'Todos lo ven a 1 más de distancia.', dl: 9, dd: 'La Pólvora no le hace daño.' },
    reciclador: { n: 'El Reciclador', i: '♻️', l: 4, d: 'Puede robar su primera carta del descarte.', dl: 8, dd: 'Cada vez que pierde vidas, bota una de sus huellas.' },
    vecina: { n: 'La Vecina', i: '🪟', l: 4, d: 'Ve a todos a 1 menos de distancia.', dl: 9, dd: 'Sus tiros de 1 y de 2 también llegan un puesto más lejos.' },
    abuela: { n: 'La Abuela', i: '🧶', l: 4, d: 'En su turno, o a punto de caer, bota 2 cartas para recuperar 1 vida.', dl: 8, dd: 'Al empezar su turno le da 1 vida a quien quiera, incluso a sí misma.' },
    mama: { n: 'La Mamá', i: '🩴', l: 4, d: 'Para esquivar sus ¡Pum! se necesitan dos ¡Fallaste!', dl: 8, dd: 'Una vez por turno puede gastar una Aguapanela para que un tiro pegue doble.' },
    rebusque: { n: 'El del Rebusque', i: '🛒', l: 4, d: 'Cuando se queda sin cartas en la mano, roba una.', dl: 8, dd: 'Si termina sin tiros de 1 ni de 2, recupera 2 vidas.' },
    heredero: { n: 'El Heredero', i: '🎩', l: 4, d: 'Cuando alguien cae, se queda con todas sus cartas.', dl: 9, dd: 'Cada vez que alguien cae, recupera 2 vidas.' },
    acelerado: { n: 'El Acelerado', i: '🛵', l: 4, d: 'Puede jugar todos los ¡Pum! que quiera en su turno.', dl: 8, dd: 'Le bastan 2 Pólvoras, en vez de 3, para dispararles a todos.' }
  };
  const ROLES = {
    sheriff: { n: 'Sheriff', i: '🎖️', d: 'Elimina a todos los Forajidos y al Renegado. Todos saben quién eres.' },
    alguacil: { n: 'Alguacil', i: '🛡️', d: 'Protege al Sheriff. Ganas si él gana, aunque hayas caído.' },
    forajido: { n: 'Forajido', i: '🦹', d: 'Haz caer al Sheriff. Ganas con los demás Forajidos.' },
    renegado: { n: 'Renegado', i: '🦊', d: 'Quédate de último en pie: el Sheriff debe caer al final, frente a ti.' }
  };
  // Con tres personas los roles están a la vista y cada quien persigue a otro.
  const TRIO = { alguacil: 'renegado', renegado: 'forajido', forajido: 'alguacil' };
  const FACES = {
    one: { n: 'Tiro de 1', d: 'Le quita 1 vida a alguien que esté a un puesto de ti.' },
    two: { n: 'Tiro de 2', d: 'Le quita 1 vida a alguien que esté a dos puestos. Cuando quedan dos o tres, vale como tiro de 1.' },
    beer: { n: 'Aguapanela', i: '🍵', d: 'Una vida para quien quieras, incluso tú.' },
    gatling: { n: 'Pólvora', i: '🎆', d: 'Si juntas 3, todos los demás pierden 1 vida y tú botas tus huellas.' },
    track: { n: 'Huella', i: '👣', d: 'Coges una huella apenas sale. Cuando se acaban las 9, llega la Patasola: cada quien pierde una vida por huella.' },
    tnt: { n: 'Dinamita', i: '🧨', d: 'No se puede volver a tirar. Si juntas 3, pierdes 1 vida y se acaba tu turno.' }
  };
  const api = { FACES, CARDS, DECK, CHARS, ROLES, TRIO };
  if (typeof module !== 'undefined') module.exports = api; else root.CARTAS = api;
})(this);
