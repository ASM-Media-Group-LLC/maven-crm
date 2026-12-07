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

## Lo que falta del estado actual (visto hoy en producción)

- Áreas de la empresa: **0 creadas**. El interruptor «Cowork obedece los accesos»
  sigue apagado hasta crear áreas y marcar «Todas las salas» en las Posiciones.
- «Es RRHH» todavía se decide por el nombre del rol; debe ser un permiso de la
  Posición.
- El dueño aún no revisó «Roles y accesos» con datos reales de Kash.

## Orden propuesto para construirlo

1. Historial visible (los datos ya existen → solo pantalla).
2. «Mis accesos» del empleado.
3. «Pedir acceso» + subir a las 24 h (tabla nueva de peticiones: requiere OK del
   dueño antes de tocar la base de datos).
4. Interruptor de aviso en Ajustes de la empresa (Kash apagado).
5. Áreas + encender «Cowork obedece los accesos»; «Es RRHH» como permiso.
