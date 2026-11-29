# Prueba de llamadas con dos personas

**La meta:** al tocar el micrófono, el botón cambia al instante (menos de medio
segundo) y la otra persona te oye en menos de 1 segundo. Entrar a la llamada
tarda menos de 3 segundos.

**Qué se necesita:** dos personas (A y B), un cronómetro (el del teléfono
sirve) y estos equipos: un iPhone con Safari, un Android con Chrome, la app de
Maven en Mac o Windows, y Chrome en un computador. Anota en cada paso «bien» o
«mal» y, si sale mal, qué pasó y en qué equipo.

## Los 10 pasos

1. **Entrar rápido (Meet por link, computador).** A crea un Meet y copia el
   enlace. B lo abre en Chrome del computador y toca «Entrar». Cuenta desde el
   toque hasta que B ve a A: **menos de 3 segundos**.

2. **Invitado de afuera en el iPhone.** B abre el mismo enlace en Safari del
   iPhone, como invitado (sin cuenta de Maven). Debe pedir permiso de micrófono
   y cámara **una sola vez, al entrar**, y no otra vez al prender el micrófono.

3. **Micrófono al instante (iPhone).** B entra callado. Toca el micrófono: el
   botón debe cambiar **en el acto**. B dice «uno, dos, tres»: A lo oye **en
   menos de 1 segundo**. Después B lo apaga: A deja de oírlo enseguida.

4. **Tocar varias veces seguidas.** B toca el micrófono rápido tres veces
   (prender, apagar, prender). Al final debe quedar **prendido** (lo último que
   tocó) y A lo oye. No debe quedar al revés ni salir un aviso de error.

5. **Callado mucho rato.** B se queda callado 2 minutos y después prende el
   micrófono. Debe ser igual de rápido que en el paso 3 (antes, tras un minuto
   callado, tardaba más).

6. **La pantalla no se apaga (Android).** Repite el Meet con B en Chrome de
   Android. B deja el teléfono quieto, sin tocarlo, 2 minutos. La pantalla
   **no se apaga** y la llamada sigue con imagen y sonido. B cuelga: ahora la
   pantalla sí se puede apagar sola.

7. **El teléfono no se calienta.** En el Android y en el iPhone, abre el menú
   de la llamada (los tres puntitos): **no** deben aparecer «Difuminar fondo»
   ni «Fondos y efectos», y la cancelación de ruido aparece **apagada** (se
   puede prender a mano; si la prendes, la próxima llamada sigue prendida).
   Tras 5 minutos de llamada el teléfono no debe estar caliente.

8. **Llamada del Messenger (app de computador).** A llama a B desde un chat
   del Messenger, los dos en la app de Maven (uno en Mac, otro en Windows).
   B contesta: entra en **menos de 3 segundos**. Los dos prenden y apagan el
   micrófono: el botón cambia al instante y el otro oye **en menos de 1 segundo**.
   En el computador el fondo difuminado y la cancelación de ruido siguen como
   siempre.

9. **Cowork o Hub con pausa.** B entra a su sala de Cowork (o al Hub si es
   supervisor) y prende el micrófono: cambia al instante y A (supervisor) lo
   oye. B marca una pausa (comida o baño): el micrófono se apaga solo. Al
   volver de la pausa el micrófono vuelve como estaba y A lo oye. Durante la
   pausa **nadie debe oír a B**.

10. **Ventanita flotante.** Con una llamada en curso en la app, A se va a otra
    parte de Maven: la llamada sigue en la ventanita. Desde ahí apaga y prende
    el micrófono: cambia al instante y B lo oye.

## Qué mandar al terminar

Por cada paso: «bien» o «mal», el equipo y, si salió mal, una captura o un
video corto. Con eso se revisa también la salud de la llamada (`llamada_salud`):
ahí quedan, por minuto, cuánto tardó cada «prender el micrófono» (`mic_ms`) y
cuánto tardó la entrada (`entrar_ms`).
