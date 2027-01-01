#!/usr/bin/env bash
# Convierte un celular Android en el servidor del juego (dentro de Termux).
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || pkg install -y nodejs-lts || exit 1
# Evita que Android duerma el servidor cuando se apaga la pantalla.
command -v termux-wake-lock >/dev/null && termux-wake-lock
trap 'command -v termux-wake-unlock >/dev/null && termux-wake-unlock' EXIT
node server.js
