# Robot de llamadas

Mide lo que siente la persona al tocar los botones de la llamada, sin una sala
de verdad ni dependencias nuevas (sin Playwright ni puppeteer: Chrome headless
por CDP, como `scripts/capturas-plataforma.mjs`).

## Lo que ya corre

`medir-micro.mjs` abre el banco `/harness.html?ver=micro` (la barra de la
llamada de verdad con una sala falsa que tarda 600 ms) y revisa:

1. Un toque: el botón cambia en pantalla en menos de 0,5 s.
2. Tres toques seguidos: queda como dice el último y la sala no recibe tres órdenes.
3. Si la sala falla, el botón vuelve a lo real.

```bash
npm run dev                                   # en otra terminal
node scripts/robot-llamadas/medir-micro.mjs   # o con la URL: http://localhost:8080
```

Sale con código 0 si todo está bien y 1 si algo falla.

## Lo que mide la llamada real (cada minuto, `llamada_salud.datos`)

- `mic_ms`: por cada «prender el micrófono» de ese minuto, cuánto tardó desde el
  toque hasta quedar prendido de verdad.
- `entrar_ms`: cuánto tardó en entrar a la sala (desde que arranca la conexión
  hasta conectada). Va solo en la muestra del minuto en que se entró.

Van dentro del jsonb `datos`: no hizo falta columna nueva ni migración.

## Plan (no está hecho)

Un robot con sala de verdad necesita dos navegadores en una sala de LiveKit de
pruebas, con micrófono falso (`--use-fake-device-for-media-stream
--use-file-for-fake-audio-capture=tono.wav`), una cuenta de pruebas y un token
de esa sala. Mediría «toco prender → el otro recibe audio» leyendo `getStats`
del receptor. No se hizo porque pide una cuenta y una sala de pruebas fuera de
producción; la meta y la prueba con gente están en `docs/llamadas/prueba-con-gente.md`.
