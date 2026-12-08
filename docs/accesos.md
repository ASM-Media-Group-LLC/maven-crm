# Accesos en Maven — cómo debe quedar

Recuento con el dueño (07/12/2026, preguntas y respuestas). Junta lo decidido el
30/11, 03/12 y hoy. Dos lados: **el que da** accesos y **el que los tiene**.

> Recordatorio: los accesos de **empleados** son lo único aquí. El portal de
> creadoras (contraseñas de cuentas, ficha de la creadora) es de Kash y se muda a
> Backstage; no forma parte de esto.

## Las reglas de siempre (ya decididas)

- Todo va **por Posición**: Menús, Funciones, Datos, «Acceso total», «Todas las
  salas». Un permiso nuevo es una opción de la Posición, nunca una lista de
  «quién sí / quién no».
- Excepciones **por persona** solo en interruptores cortos (llamadas, celular cuenta
  horas, Cowork obligatorio, mensajes masivos…).
- Nadie cambia los suyos. Nadie da más de lo que tiene. Solo el Dueño da Admin.
- Cambiar de Posición borra las excepciones de la persona.
- «Ver como esta persona»: solo el Dueño, solo mirar.
- Organigrama con «Reporta a»; grupos anidados; áreas/grupos/salas asignados.
- Pantalla «Roles y accesos» como Ajustes de Apple (publicada 04/12, PR #387):
  buscador con sinónimos, cada opción con «qué es» + ejemplo.

## El que DA accesos — decidido hoy

1. **Historial visible** de cada cambio: quién lo cambió, a quién, qué cambió y
   cuándo. **Sin pedir motivo.**
   - Hoy Maven ya lo guarda (`personas_accesos_auditoria`: antes/después, quién,
     cuándo; `cowork_accesos_auditoria`; `posiciones_revisiones`), pero **nadie lo
     puede ver**. Falta la pantalla.
   - Va en la ficha de la persona (sus cambios) y en «Roles y accesos» (cambios de
     cada Posición). Lenguaje humano: «Laura le quitó *Ver ventas* a Pedro · ayer
     3 p. m.», no nombres técnicos.
2. **Peticiones** («Pedir acceso», ver abajo) le llegan al jefe con un toque para
   **Aceptar** o **Negar**. Lo que acepta se aplica (como excepción de la persona o
   cambio de Posición, según lo que sea) y queda en el historial.

## El que TIENE accesos — decidido hoy

1. **«Mis accesos»** en su perfil, explicado en palabras simples:
   - qué puede ver y hacer (agrupado como en «Roles y accesos»),
   - de dónde viene cada cosa: **su Posición** o **algo solo para él**,
   - a quién pedir más (su jefe del organigrama).
   - Solo ve lo suyo; nunca lo de otros.
2. **Botón «Pedir acceso»**: aparece en «Mis accesos» y cuando choca con algo que no
   tiene (una sala, un reporte). Escribe qué necesita (opcional) y se manda.
   - Le llega a **su jefe según el organigrama**.
   - Si en **24 horas** nadie responde, **sube al jefe de su jefe**, y así hasta el
     Dueño.
   - La persona ve en qué va su petición (pendiente / aceptada / negada).
3. **Aviso cuando le cambian accesos**: lo decide **cada empresa** con un interruptor
   en **Ajustes de la empresa** («Avisar a la persona cuando cambian sus accesos»).
   **Kash: apagado.**

## Revisión a fondo (07/12) — lo que se encontró

Meta del dueño: **que cualquier empresa pueda dar o quitar accesos a su gente de
forma muy fácil.** Es el concepto de la plataforma.

- La pantalla entra **por tema** (Llamadas, Horario…). Para saber qué puede hacer
  *una persona* hay que recorrer los 11 temas.
- Hay **141 opciones**; cada Posición de Kash tiene unas **66** prendidas. Solo
  unas pocas tienen explicación escrita; el resto sale con nombre técnico.
- Excepciones por persona: solo **7 interruptores** (llamar, llamar en grupo,
  crear Meet, invitar externos, mensajes masivos, Cowork obligatorio, celular
  cuenta horas). Por eso Kash tiene **7 Posiciones de una sola persona**: se
  crearon para hacer excepciones.
- Kash hoy: 16 Posiciones, 54 personas, **3 sin Posición**, **3 con varias**,
  1 con excepción personal, 8 grupos.
- No hay deshacer, ni comparar, ni puestos listos para una empresa nueva.

## Mejoras decididas (07/12, preguntas y respuestas)

1. **Entrar por persona primero.** Se busca a la persona y se abre su ficha: todo
   lo que puede y no puede, por temas, y se prende o apaga ahí mismo. Temas y
   Posiciones siguen al lado.
2. **Niveles por tema.** Cada tema (Mensajes, Gente, Horario…) tiene un nivel:
   **Nada · Ver · Hacer · Administrar**. Con eso basta casi siempre; las 141
   opciones finas quedan en «Avanzado».
3. **Excepciones de cualquier acceso.** A una persona se le puede dar o quitar
   cualquier cosa sin crear un puesto nuevo; queda marcado «solo para él» y hay una
   lista de todas las excepciones de la empresa. Luego se limpian las 7 Posiciones
   de una sola persona de Kash.
4. **Puestos listos**: una empresa nueva arranca con Empleado, Supervisor, RR. HH.
   y Administrador ya armados, que puede ajustar.
5. **Deshacer** un cambio desde el historial.
6. **Comparar** dos personas o dos Posiciones lado a lado.
7. **Avisos de orden**: gente sin Posición, gente con varias, Posiciones de una sola
   persona; con botón para arreglarlo.

Las reglas de siempre no cambian (nadie lo suyo, nunca más de lo que uno tiene,
solo el Dueño da Admin).

## Correos de avisos (revisión y decisiones 07/12)

**Cómo está hoy**
- Unos 40 tipos de aviso en la app (Argos grave, pausa vencida, fuera de Cowork,
  menciones…) pueden ir por correo, pero viene **apagado por defecto** y **nadie lo
  prendió**: hoy ninguno manda correo.
- Mandan correo por su cuenta, fuera de Roles: llega tarde (176 en 30 días), sin
  cámara al empezar, cierre de cámara de Argos (228), primer contacto entre chatters
  (83), cambios de cámara/pantalla de un puesto (3).
- «Llega tarde» va a la persona + **todos** los jefes de la empresa (por el nivel del
  rol viejo, no por Posición ni organigrama).

**Decidido**
1. Se maneja **en Roles y accesos, por Posición**: tema nuevo «Avisos y correos»;
   cada situación dice qué Posiciones la reciben y si es solo en la app o también por
   correo.
2. **Llega tarde → la persona + su jefe directo del organigrama** + las Posiciones
   marcadas para recibirlo (por ejemplo RR. HH.).
3. Con correo de entrada: **llega tarde / sin cámara al empezar** y un **resumen del
   día** (uno solo al final del día). Lo demás, solo en la app salvo que la Posición
   lo prenda.
4. **Si la persona puede apagar sus correos lo decide cada empresa** (ajuste de la
   empresa). **Kash: no puede.** Es el «truco» de la plataforma: Maven no impone la
   regla, cada empresa elige.

## Lo que falta del estado actual (visto hoy en producción)

- Áreas de la empresa: **0 creadas**. El interruptor «Cowork obedece los accesos»
  sigue apagado hasta crear áreas y marcar «Todas las salas» en las Posiciones.
- «Es RRHH» todavía se decide por el nombre del rol; debe ser un permiso de la
  Posición.
- El dueño aún no revisó «Roles y accesos» con datos reales de Kash.

## Orden propuesto para construirlo

1. Ficha de la persona (entrar por persona) + historial visible + deshacer.
2. Niveles por tema (Nada · Ver · Hacer · Administrar) con «Avanzado».
3. Excepciones de cualquier acceso + lista de excepciones + avisos de orden.
4. «Mis accesos» del empleado + «Pedir acceso» (sube a las 24 h).
5. Comparar; puestos listos para empresas nuevas.
6. Interruptor de aviso en Ajustes de la empresa (Kash apagado).
6b. «Avisos y correos» por Posición en Roles; llega tarde a persona + jefe; resumen del día.
7. Áreas + encender «Cowork obedece los accesos»; «Es RRHH» como permiso.

Lo que toque la base de datos (peticiones, excepciones de cualquier acceso,
niveles) se le muestra al dueño antes de aplicarlo.

## Para dejarlo en producción (decidido 07/12, noche)

Ya en producción: buscador con sinónimos, las 187 opciones con «qué es» + ejemplo,
entrar por persona (#406), historial con Deshacer, niveles por tema (#407). La base
de «excepción de cualquier acceso» ya está aplicada (#408).

Esta tanda — **lo de RR. HH. primero**:
1. Pantalla para dar o quitar cualquier acceso a una sola persona + lista de todas
   las excepciones de la empresa.
2. Avisos de orden (sin Posición, varias, Posición de una sola persona) con botón.
3. «Mis accesos» del empleado + «Pedir acceso» (sube al jefe de arriba a las 24 h).
4. **Guía para RR. HH. dentro de Maven**: sección «Guía» en Roles y accesos, con cada
   puesto típico (empleado, supervisor, RR. HH., administrador): qué darle, por qué y
   un ejemplo.
5. Orden de Kash: Claude propone persona por persona, el dueño aprueba y se aplica.

Después: comparar, puestos listos, avisos y correos por puesto. **Cowork obedece los
accesos: todavía no** (0 áreas); primero que RR. HH. se acostumbre a la pantalla.
