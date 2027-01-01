# ¡Pum! Duelo en el pueblo

Juego de roles ocultos al estilo **Bang!**, en español, con ambiente western en el desierto de la Tatacoa, para 3 a 7 personas en la red local.
Un equipo (computador o celular Android) hace de servidor y los demás entran desde el navegador. No instala dependencias ni necesita internet para jugar.

## Desde un computador

1. Instala [Node.js](https://nodejs.org) 18 o superior.
2. En la carpeta del juego: `node server.js` (en Windows, doble clic en `iniciar.bat`).
3. Abre `http://localhost:3000`. Ahí sale un código QR para que los demás entren con el celular.

Si Windows pregunta por el firewall, permite el acceso en **redes privadas**.

## Con un celular Android como servidor

1. Instala [Termux](https://f-droid.org/packages/com.termux/) desde F-Droid.
2. En Termux:

   ```sh
   pkg install -y git nodejs-lts
   git clone -b claude/kind-turing-4oq00o https://github.com/Camiloet99/topicosavanzados.git pum
   bash pum/celular.sh
   ```

3. Abre `http://localhost:3000` en ese mismo celular y juega normal; los demás escanean el QR.

Sin wifi también sirve: activa la zona wifi del celular y que los demás se conecten a ella. Si el QR no aparece, usa la IP que muestra Android en los ajustes de red, con `:3000` al final.
En iPhone no se puede correr el servidor, pero sí jugar.

## Dos modos

- **Dados** (el que viene escogido): cinco dados y hasta tres tiradas por turno. Deja hundido el botón para coger fuerza y suéltalo para tirar. La fuerza cambia cuánto ruedan, rebotan y giran los dados; el resultado siempre es al azar y no se puede manipular.
- **Cartas**: el clásico de 80 cartas, con armas, distancias, duelos y calabozo.

Quien organiza escoge el modo antes de empezar. Las reglas completas de cada uno están dentro del juego, en "Cómo se juega". La hora del día avanza a medida que caen jugadores, y de noche es el duelo final.

Si el celular tiene activada la opción de reducir movimiento, el juego la respeta y casi no anima.

## La sesión

- El primero que entra organiza: agrega bots, saca jugadores y empieza.
- Si la partida ya empezó, quien llegue puede tomar el puesto de un bot o quedar listo para la próxima.
- Si alguien se desconecta, vuelve a su puesto al abrir la página de nuevo. Mientras tanto se puede tocar su nombre y dejar que un bot juegue por esa persona.
- Un computador o televisor que abra la página sin entrar a la mesa sirve de tablero público.
- La partida vive en memoria: si se cierra el servidor, se pierde.

## Equivalencias con el Bang! clásico

| Aquí | Clásico | Aquí | Clásico |
|---|---|---|---|
| ¡Pum! | Bang! | Bulto de café | Barril |
| ¡Fallaste! | ¡Fallaste! | Olla a presión | Dinamita |
| Aguapanela | Cerveza | Calabozo | Prisión |
| Sancocho pa’ todos | Salón | Caballo de paso | Mustang |
| Raponazo | ¡Pánico! | Binóculos | Mira telescópica |
| ¡Suelte eso! | Cat Balou | Cauchera | Volcanic |
| Tienda de la esquina | Almacén | Chancla | Schofield |
| La Patasola | Indios | Escoba | Remington |
| La Chiva | Diligencia | Bodoquera | Carabina |
| Se ganó el chance | Wells Fargo | Tejo | Winchester |
| Pólvora de diciembre | Gatling | Duelo | Duelo |

## Desarrollo

`npm test` corre las pruebas de reglas y 1500 partidas completas entre bots en cada modo.
Variables opcionales: `PORT` (puerto) y `RITMO` (milisegundos entre jugadas, 1100 por defecto).

- `game.js`: reglas del modo de cartas y motor común
- `dados.js`: reglas del modo de dados
- `bot.js`: jugadores automáticos
- `server.js`: sesión y conexión
- `public/`: interfaz. Textos en `cartas.js`, bandeja y botón de fuerza en `dados.js`, animaciones y sonidos en `escenas.js`

Fuentes Rye y Asap Condensed (licencia OFL) y qrcode-generator de Kazuhiko Arase (MIT), incluidos en `public/vendor`.
