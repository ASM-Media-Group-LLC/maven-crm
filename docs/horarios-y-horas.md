# Horarios y horas — propuesta completa (04/12/2026)

Propuesta para que Maven lleve **toda la planilla de horas y los horarios** de cualquier empresa, de punta a punta. Maven **no paga** (no se conecta a bancos): cuenta las horas, las convierte en monto y las entrega, ya sea en su propia planilla o por una conexión (API) a otra plataforma. Kash es el primer cliente: **Backstage recibe las horas de Maven** para pagar a los chatters.

Todo lo que aquí dice «quien tenga el permiso» es una **opción de la Posición**. El Dueño se la da a quien quiera (Admin, RR. HH., Finanzas…), y a una persona se le puede dar o quitar aparte. Nada está amarrado a un cargo.

---

## 1. Lo que hay hoy (y por qué rehacerlo)

Hoy Maven ya mide mucho: turno (entrada/salida), Cowork con cámara y pantalla, pausas, tardanzas, horario flexible y la bandeja «Revisar flexibles» de Argos. Pero está **repartido y no cuadra**:

| Problema | Qué pasa hoy |
|---|---|
| **Siete fuentes de horario** | El horario se busca en 5 lugares distintos en orden, más otros 3 que no se usan para nada. Dos pantallas de admin siguen escribiendo el modelo viejo. |
| **Tardanzas con otra regla** | El detector de tardanzas usa otro horario (no ve el horario semanal ni los días libres) y mira Cowork, no la entrada. Argos y el correo pueden decir cosas distintas. |
| **El pago no se guarda** | Las horas pagadas se recalculan cada vez que alguien mira. Si cambias un horario o una pausa, **cambia lo de días pasados**. |
| **La planilla no usa las horas** | Finanzas → Nómina suma sueldos fijos; RR. HH. → Nómina usa Hubstaff (ya no se usa); horas extra y banco de horas se llenan a mano. Nada conecta con lo marcado. |
| **Quien no está en Cowork cobra 0** | Solo cuenta el tiempo en Cowork con cámara y pantalla, aunque tenga el turno abierto. |
| **Fijo sin horas extra** | Trabajar después de su hora o en su día libre nunca se paga. |
| **Pausas del menú** | Las pausas tomadas desde el menú no entran al cupo pagado (solo las de Cowork). |
| **Todo en hora de Bogotá** | Fijo en el código; otras empresas en otro país quedarían mal. |
| **Reporte de horas del mes** | Pierde ~5 horas en cada borde del mes por un error de zona horaria. |
| **Backstage tiene su propio reloj** | «Mi jornada» y el marcaje de staff de Backstage miden aparte de Maven. Dos relojes nunca cuadran. |

**Conclusión:** no hace falta medir más; hace falta **una sola fuente, un día que se cierra y queda guardado, y una planilla que salga de ahí.**

---

## 2. La idea en una frase

> **Un día de trabajo = una fila guardada.** Al cerrar cada día, Maven guarda para cada persona: qué horario le tocaba, a qué hora entró y salió, cuánto trabajó, cuánto en pausa, si llegó tarde, si hubo horas extra, y cuánto vale. Todo lo demás (Argos, planilla, recibos, API, Backstage) **lee esa fila**.

Así se acaban las peleas entre pantallas: hay un solo número.

---

## 3. El área «Horarios y horas»

Un solo lugar en el menú, con pestañas. Lo que la persona no tiene permiso de ver, no aparece.

### 3.1 Horarios
- **Horario base de cada persona**, como ya decidimos: **Fijo** · **Elige entre varios** · **Full flexible**, por Posición y con excepción por persona. Con almuerzo y pausas según su modalidad.
- **Tablero de la semana** (estilo Shift): filas de personas, columnas de días. El jefe mueve un día suelto («esta semana Grace entra el jueves a las 12»). La base no cambia; solo esa semana.
- **Turnos libres**: el jefe publica un turno vacío («sábado 8–4, falta uno») y alguien lo toma; el jefe aprueba.
- **Pedidos de la gente** (cada empresa los prende o apaga):
  - pedir cambio de día u hora;
  - intercambiar turno con un compañero (los dos aceptan);
  - tomar un turno libre.
  
  **Siempre autoriza el jefe** (quien tenga el permiso «Aprueba cambios de horario»).
- **Publicar la semana**: al publicar o cambiar, a cada uno le llega su horario.
- **Historia**: cada cambio de horario aplica **de ahí en adelante**. Los días ya cerrados no se tocan.

### 3.2 Hoy (horas del día)
Lo que pasa en vivo, para el jefe: quién entró, quién está en pausa (y cuánto le queda), quién llegó tarde, quién no ha llegado, quién se pasó. Es la misma información de Argos, en lista, sin repetir avisos: **Argos sigue igual** (no se quita nada de la vigilancia).

### 3.3 Días raros (la bandeja)
Solo llegan los días que necesitan una decisión humana:
- olvidó marcar salida;
- trabajó fuera de su horario o en su día libre (posible hora extra);
- pasó su máximo semanal o diario;
- mucho tiempo sin pantalla o sin cámara;
- llegó muy tarde;
- la persona **reclamó** un día.

Botones: **Bien · Tarde · Aprobar extra · Rechazar horas · Corregir**. Cada decisión guarda quién, cuándo y por qué, y le avisa a la persona.

### 3.4 Planilla
- **Corte que elige cada empresa**: semanal, quincenal o mensual (y desde qué día).
- Para cada persona del período:
  - horas normales;
  - horas extra aprobadas (con su recargo);
  - domingos y feriados trabajados (con su recargo);
  - ausencias justificadas;
  - lo no trabajado;
  - comisiones o bonos anotados;
  - ajustes de períodos anteriores;
  - **total en su moneda**.
- **Tipos de pago**, por persona o Posición:
  - **Por hora**: horas × tarifa.
  - **Sueldo fijo**: el fijo, menos lo proporcional a lo no trabajado. Las ausencias aprobadas no descuentan.
  - **Fijo + extra**: el fijo más las extra aprobadas.
  - **Comisión o bono**: montos que se anotan aparte. Maven no los calcula, solo los suma.
- **Sin multas**: solo se paga lo trabajado.
- **Flujo**:
  1. **Abierta**: se va llenando sola cada día.
  2. **En revisión**: RR. HH. limpia los días raros.
  3. **Aprobada**: el Dueño, o quien tenga «Aprueba planilla», le da el visto bueno.
  4. **Congelada**: ya no cambia.
- **Corrección después de aprobar**: no se reabre. La diferencia sale como **ajuste en el período siguiente**, con su motivo, y la persona lo ve.
- **Salidas**:
  - Excel y PDF del período;
  - **recibo por persona**, que la persona descarga;
  - al congelar, queda anotado como **gasto en Finanzas** de Maven (sin pagar nada).
- **Moneda por persona** (USD, COP…): totales separados por moneda.

### 3.5 Ausencias
- **Feriados**: calendario por empresa. Ese día no hay falta; si se trabaja, va con recargo de feriado.
- **Vacaciones y permisos**: la persona pide días, el jefe aprueba. Cada tipo dice si es pagado o no.
- **Incapacidad**: con nota adjunta; no es falta.
- **Saldo de días**: cuántos días de vacaciones le quedan a cada uno; se suman por mes trabajado y se restan al usarlos.
- Una ausencia aprobada **apaga los avisos de Argos de ese día** para esa persona: no se le exige entrar.

### 3.6 Mis horas (lo que ve cada persona)
- Su horario de la semana.
- Sus días: entrada, salida, pausas, horas, si fue tarde.
- **Cuánto lleva ganado** en el período y su recibo cuando se congela.
- **Reclamar un día** («ese día sí trabajé hasta las 6»): llega a la bandeja de días raros.
- Pedir vacaciones o un cambio de turno.

### 3.7 Conexión (API)
Para empresas que pagan por fuera, o para Backstage:
- **Llave de conexión** por empresa, creada por quien tenga el permiso «Conecta sistemas externos» (por defecto, el Dueño).
  - Se ve quién la creó y cuándo se usó.
  - Se puede apagar.
  - Nunca se muestra dos veces.
- **Qué entrega**:
  - **En vivo, provisional**: horas de hoy y del período abierto, marcadas «provisional».
  - **Final**: períodos aprobados y congelados, por persona y por día, con montos y ajustes, marcados «final».
- **Aviso automático** (webhook) cuando un período se congela o sale un ajuste, para que la otra plataforma no tenga que estar preguntando.
- Solo lectura: por la API **nadie cambia horas**. Se corrige en Maven y se vuelve a mandar.
- Cada empresa ve solo lo suyo.

---

## 4. Qué cuenta como hora trabajada

Lo elige **la Posición** (con excepción por persona):

| Opción | Para quién | Qué se paga |
|---|---|---|
| **Cowork con cámara y pantalla** | Kash chatters (como hoy) | Tiempo en Cowork con cámara y pantalla, menos inactividad, más gracia y pausas pagadas. |
| **Turno en la computadora con actividad** | Oficina normal | Turno abierto en la computadora mientras hay actividad (mouse/teclado); la inactividad larga no se paga. |
| **Turno abierto** | Gente de confianza | De la entrada a la salida, menos pausas no pagadas. |

Reglas que **no cambian**:
- **El celular nunca cuenta.** Se puede ver y entrar a Cowork, pero no marca ni suma horas. Solo el Dueño puede permitirlo a una Posición. En Kash, prohibido.
- Las pausas siguen como están: silencio dentro de su tiempo, aviso al pasarse, margen y desconectar si la empresa lo usa. La comida se paga o no según la empresa (Kash: no). **Lo que se pasa nunca se paga.**
- Cualquier tiempo fuera de horario va a la bandeja: **se paga solo si se aprueba**.

---

## 5. Horas extra y recargos

- **Cuándo hay extra**: lo que se trabaja después de su hora (Fijo), el segundo horario del mismo día («Elige entre varios») o lo que pasa del máximo semanal (Full flexible).
- **Siempre se aprueba.** Sin aprobación, no se paga.
- **Recargo por empresa**: normal (ej. 1×, 1,25×, 1,5×), domingo y feriado. Kash: 1×.
- Opcional por empresa: **banco de horas** (la extra se guarda como tiempo libre en vez de pagarse).

---

## 6. Backstage: la primera prueba real

1. **Un solo reloj: Maven.**
   - Todos marcan en Maven.
   - «Mi jornada» y el marcaje de staff de Backstage se retiran, con un período de transición en el que se ven los dos lado a lado para comparar.
2. **Backstage lee por la API.** Su pantalla de pago de chatters muestra las horas que manda Maven, solo lectura, con la etiqueta «provisional» o «final».
3. **El pago de chatters sigue como hoy**: fijo + comisión + ajuste. Las horas se ven al lado para controlar, pero **no cambian el fijo**.
4. **Si algo está mal**, se corrige en Maven (bandeja de días raros) y Backstage lo recibe solo.
5. Va en las pantallas de pago que ya existen en Backstage, sin mezclarse con el resto del área de chatters.

Si funciona para Backstage, funciona para cualquier empresa que conecte su contabilidad.

---

## 7. Permisos (todos opcionales, por Posición)

| Permiso | Qué deja hacer | Por defecto |
|---|---|---|
| Ve horarios del equipo | Ver el tablero y «Hoy» | Jefes, RR. HH. |
| Arma horarios | Cambiar base y semana, publicar turnos libres | RR. HH. |
| Aprueba cambios de horario | Aprobar pedidos, intercambios y turnos tomados | Jefes, RR. HH. |
| Decide días raros | Bien, Tarde, Aprobar extra, Rechazar, Corregir | RR. HH. |
| Aprueba ausencias | Vacaciones, permisos, incapacidad | RR. HH. |
| Ve montos | Ver dinero de otros | Dueño, Finanzas |
| Revisa planilla | Pasar a «En revisión» y limpiarla | RR. HH. |
| Aprueba planilla | Aprobar y congelar | Dueño |
| Conecta sistemas externos | Crear y apagar llaves de la API | Dueño |
| Celular cuenta horas | Permitir horas desde el celular | Nadie (solo el Dueño lo prende) |

Reglas de siempre:
- nadie aprueba ni corrige **sus propias** horas;
- nadie da más de lo que tiene;
- todo queda con rastro de quién, cuándo y por qué.

---

## 8. Ajustes de empresa (para cualquier empresa)

- Zona horaria de la empresa (deja de estar fija en Bogotá).
- Corte de planilla.
- Moneda principal.
- Recargos de extra, domingo y feriado.
- Calendario de feriados.
- Tipos de ausencia y si se pagan.
- Días de vacaciones por año.
- Minutos antes para poder entrar (hoy 15) y tolerancia (hoy 5).
- Si la gente puede pedir cambios, intercambiar o tomar turnos libres.
- Avisos: horario de la semana, recordatorio antes de entrar, olvidó marcar salida, planilla lista.

---

## 9. Qué se quita o se junta

- `/hr/nomina` (usaba Hubstaff, que ya no se usa para chatters) → se reemplaza por **Planilla**.
- `/finanzas/nomina` y `/finanzas/horas-variables` → **Planilla**. Finanzas solo recibe el gasto ya congelado.
- `/admin/horarios`, `/admin/tardanzas`, `/admin/reporte-horas`, `/hr/asistencia`, horas extra y banco de horas manuales → dentro de **Horarios y horas**.
- Pantallas viejas de horarios (`work_schedules`) y la página huérfana de horas → se borran del código.
- El detector de tardanzas pasa a usar **el mismo horario** que todo lo demás.
- Las dos tablas de pausas quedan leídas por **una sola regla** para el pago.
- **Los datos viejos no se borran** (quedan guardados); solo se quitan pantallas y menú.
- **Argos y sus avisos en vivo no se tocan.**

---

## 10. Orden de construcción (por fases)

Cada fase se publica sola y no rompe el trabajo diario de Kash. Los cambios de base se hacen **solo con tu OK**.

1. **El día guardado.**
   - Una sola regla de horario y de horas.
   - Cada día se cierra y queda guardado.
   - Se arreglan: tardanzas con el mismo horario, pausas del menú, reporte del mes, «quien no está en Cowork cobra 0» (con la opción de la Posición), zona horaria por empresa.
   - Durante dos semanas se compara con lo de hoy para ver que cuadre.
2. **Área «Horarios y horas»: Horarios, Hoy, Días raros, Mis horas.** El tablero semanal, los pedidos, los avisos y la bandeja.
3. **Ausencias.** Feriados, vacaciones, incapacidad, saldo de días; conectadas con Argos y con la planilla.
4. **Planilla.**
   - Cortes, tipos de pago, extra con recargo y ajustes.
   - Aprobar y congelar.
   - Excel/PDF, recibos y el gasto en Finanzas.
   - Se quitan las nóminas viejas.
5. **Conexión (API) + Backstage.**
   - Llaves, datos provisionales y finales, aviso automático.
   - Backstage lee las horas para el pago de chatters.
   - Transición de «Mi jornada» y luego se retira.

**Antes de construir:** pantallas de muestra del área para que las veas y las apruebes.

---

## 11. Lo que tomamos de Hubstaff (y lo que evitamos)

Estudiamos solo lo que Hubstaff publica (ayuda, producto, documentación de su API y opiniones de usuarios). Tomamos ideas de cómo funciona, nunca su código ni su diseño.

**Lo que sumamos a la propuesta:**
- **Estados del día más finos**:
  - **A tiempo**;
  - **Tarde**;
  - **Temprano**;
  - **Faltó** (no trabajó nada);
  - **Abandonó** (entró pero no llegó a las horas mínimas de su turno).
  
  Las horas mínimas las pone la Posición.
- **Horas extra como reglas de la empresa**, diaria (ej. más de 8 h) y semanal (ej. más de 44 h), cada una con su recargo.
  - Primero se cuenta la diaria y la semanal solo sobre el resto, así nada se paga dos veces.
  - Aviso a la persona **una hora antes** de entrar en extra.
- **Vacaciones que se acumulan solas**, por año, por mes (proporcional a su fecha de ingreso) o por horas trabajadas.
  - Con tope máximo y opción de pasar el saldo al año siguiente.
  - Pedido con día entero o medio día, motivo y archivo adjunto.
- **Feriados ya cargados por país** (Colombia, EE. UU., etc.), editables, que se repiten cada año.
- **Margen antes de congelar**: el período cierra y queda unos días (por defecto 2) en revisión antes de aprobarse, para que se arreglen los días raros.
- **«Lo que se debe»**: una vista con el total por pagar del período, por persona y por tipo (normal, extra, feriado, bono). Al tocar una fila se ve el detalle.
- **Toda la hoja junta al aprobar**: horas, manuales, actividad, extra, ausencias y monto en una sola fila por persona.
- **Rechazar siempre con motivo**, y la persona lo ve.
- **Turnos que se repiten** (semanal o cada dos semanas, hasta una fecha) y **notas en el turno** que la persona ve.
- **A quién avisar**, por empresa y por persona: a la persona y su jefe, solo a la persona, o a nadie.
- **Calendario del equipo** visible para todos o solo lo de cada uno (lo elige la empresa), y suscripción desde el calendario del celular.
- **API**:
  - fechas en hora universal;
  - límite de llamadas por minuto;
  - historial de cambios de horas también por la API;
  - aviso automático al congelar el período.

**Lo que evitamos (quejas comunes de Hubstaff):**
- **Tardanzas falsas por retraso al sincronizar**: Maven decide «tarde» con la hora de la marca de entrada en el servidor, no cuando llega el dato.
- **Vacaciones aprobadas que igual dan avisos de falta**: en Maven, aprobar una ausencia **apaga ese día** en Argos y en la planilla, sin pasos extra.
- **Cortes en la hora de la empresa que parten el día de la persona**: cada día se cuenta en la zona horaria de la empresa y se muestra así siempre. Una persona en otra zona ve su horario convertido.
- **Enviar la hoja antes de tiempo bloquea el reloj**: en Maven la persona no «envía» nada; el día se cierra solo y ella puede reclamar.
- **Capturas de pantalla invasivas**: no se agregan. Seguimos con la regla de Cowork (cámara y pantalla) solo para las Posiciones que la usan.
- **Montos difíciles de encontrar**: «Mis horas» muestra arriba, en grande, lo ganado del período.
- **Permisos confusos**: cada permiso es una opción con nombre claro en la Posición, con ejemplo, como «Roles y accesos».

**Lo que no hacemos (por ahora):**
- **Pagar**: Hubstaff paga por Wise, PayPal y otros. Maven no mueve dinero: entrega montos, recibos y la API.
- **Cerca GPS** para trabajo en campo: no aplica mientras el celular no cuente horas.

---

## 12. Mapa de Hubstaff de la A a la Z (08/12/2026)

Hecho recorriendo la plataforma por dentro (web y app de escritorio, solo mirando) y leyendo su ayuda oficial. Es el mapa del **producto**, no de una cuenta. Tomamos cómo funciona, no su código ni su diseño.

### El tren completo: de la hora trabajada al pago

1. **Marcar.** La persona abre la app de escritorio, elige un proyecto y aprieta Play. Ve lo que lleva hoy y su límite. La empresa decide desde dónde se puede marcar: todo, solo computadora o solo celular.
2. **Medir actividad.** Mientras el reloj corre, Hubstaff mide mouse y teclado (un porcentaje), toma capturas sueltas y anota apps y páginas.
3. **Inactividad.** Tras X minutos sin moverse (por defecto 5), hay tres opciones por persona: preguntarle si conserva ese tiempo, conservarlo siempre o nunca.
4. **Tiempo a mano.** Se puede permitir o no por persona. Puede exigir motivo (de una lista que arma la empresa) y puede exigir aprobación; las solicitudes van a una bandeja aparte.
5. **Límites.** Días en que se espera trabajo, horas esperadas por semana, tope por semana y tope por día. Al llegar al tope el reloj se detiene. También se puede limitar a marcar solo dentro del turno.
6. **Pausas.** Políticas con nombre, duración y si son pagadas o no. Restricción: ilimitadas, una por sesión, o solo después de N horas. Lo que se pasa del tiempo queda como no pagado. Las pagadas cuentan para los límites; las no pagadas no.
7. **Turnos.** Calendario con turnos que se repiten y horas mínimas. De ahí salen los estados: a tiempo, tarde, faltó, abandonó.
8. **Ausencias.** Políticas de vacaciones y permisos que se acumulan (por año, por mes o por hora trabajada), feriados pagados o no, y pedidos que el jefe aprueba.
9. **Tarifa.** Por persona: tipo (por hora o fijo), monto, moneda y **fecha desde la que vale**. Guarda historial de cambios con nota. Aparte hay tarifa de cobro al cliente y tarifa por proyecto.
10. **Período de pago.** Por persona o por defecto de la empresa: semanal, cada dos semanas, dos veces al mes (1–15 y 16–fin), mensual, o ninguno (pago a mano). El corte es fijo, en la zona horaria de la empresa.
11. **Hoja de horas.** Se crea sola una por persona y período. Muestra horas, tiempo a mano, porcentaje de actividad, extra, vacaciones, feriados y monto. Vista por día y por semana.
12. **Estados de la hoja.** Abierta → Enviada (la envía la persona al terminar el período) → Aprobada o Negada → Pagada.
    - Aprobar o enviar **bloquea** ese rango: ya no se edita ni se marca tiempo ahí.
    - Negar la **desbloquea**; no borra tiempo.
    - Si no se aprueba, no se paga.
13. **Horas extra.** Políticas con umbral y multiplicador (ej. después de 44 h por semana, 2×), asignadas a personas o grupos. Hay diaria y semanal: primero se cuenta la diaria y la semanal solo sobre el resto. Una política nueva empieza la semana siguiente. Las pausas no entran en el cálculo.
14. **El cálculo.** Por cada día, persona y proyecto: segundos trabajados ÷ 3600 × tarifa, redondeado a 2 decimales. Se suman vacaciones y feriados pagados. La extra se paga con su multiplicador.
15. **Ajustes de planilla.** Sumas o restas con nombre: monto fijo o porcentaje, **una vez, cada período o en la primera planilla del mes**. Sirven para bonos, comisiones, reembolsos y descuentos fijos.
    - Primero se aplican los fijos y después el porcentaje sobre lo que queda.
    - Un descuento nunca deja a la persona por debajo de 0; lo que no se pudo descontar pasa al período siguiente.
    - Solo reciben ajustes quienes tuvieron horas, vacaciones o feriados en el período.
16. **Ventana de revisión.** Días de margen entre el fin del período y el pago (por defecto 2) para revisar y aprobar.
17. **Pagar.** Cuatro caminos:
    - **Automático**: al cerrar el período y pasar la ventana, paga solo por Wise, PayPal, Payoneer o Bitwage. Si falla, reintenta hasta 10 veces.
    - **A mano**: alguien aprieta «pagar» cuando quiere (no sirve para sueldo fijo).
    - **Pago único**: un monto suelto a una o varias personas (bono, viáticos).
    - **Calcular y exportar / marcar como pagado**: se paga por fuera y solo se marca. Lo marcado como pagado no vuelve a entrar en ninguna planilla.
    Hubstaff no guarda dinero: va de la cuenta de la empresa a la de la persona.
18. **Registro de pago.** Cada pago queda guardado con su desglose: ganado (trabajado, vacaciones, feriados), ajustes (sumas, restas) y saldo (pendiente, en proceso, error, pagado). Se le puede poner nombre y notas, y la persona puede recibir comprobante.
19. **Semáforo por persona.** En la pantalla de planilla cada persona sale «Lista (automático)», «Lista (a mano)» o «Faltan datos (N)», y al pasar el mouse dice qué falta.
20. **Reportes.** Lo que se debe, pagos, totales por día, tiempo y actividad, sesiones de trabajo, cambios a mano, aprobaciones, pausas, límites, asistencia a turnos y registro de quién cambió qué. Todos se pueden exportar, enviar y programar.
21. **Quién puede qué.** Dueño, gerente, líder de equipo y usuario. Solo el dueño arranca la planilla. Hay una opción para que los gerentes aprueben o no su propio tiempo a mano.

### Qué copiamos y qué cambia en Maven

- **Se copia igual** (pasos 4 a 16, 18 a 21): motivos y aprobación del tiempo a mano, límites, pausas, turnos, ausencias, tarifa con fecha e historial, períodos, hoja con estados y bloqueo, extra por reglas, el cálculo, ajustes fijos y por porcentaje, ventana de revisión, registro con desglose, semáforo «faltan datos» y reportes.
- **Cambia a mejor** (pasos 1 a 3): Hubstaff estima con mouse, teclado y capturas. Maven ve cámara y pantalla todo el turno: la hora sale de Argos, sin preguntarle a la persona si «conserva» el tiempo.
- **Cambia por decisión ya tomada** (paso 12): en Maven la persona no «envía» la hoja; el día se cierra solo y ella puede reclamar. Así no existe el error de enviar antes y bloquearse el reloj.
- **Del paso 17 solo va «calcular y exportar» y «marcar como pagado»**: Maven no mueve dinero.

---

### La planilla de Hubstaff por dentro, pantalla por pantalla (08/12/2026)

Visto dentro de la plataforma, formulario por formulario. No se guardó ni se conectó nada.

**A. Guía de arranque («Manage payroll», modo preparación).** Barra de avance con porcentaje y tres secciones que se marcan «hecho» una por una. Aviso fijo: «no se paga nada todavía, los cambios se guardan solos». La planilla queda trabada hasta apretar «Terminar y arrancar».

1. *Cómo pagas.* Tres caminos que se encienden con un interruptor (pueden ser varios): pagar con un proveedor, sincronizar con un sistema de RR. HH., o **calcular y exportar** (Hubstaff calcula, tú pagas por fuera).
2. *Ajustes de la empresa.* Tres bloques:
   - **Cómo se aprueban los pagos.** *Automático*: la gente marca → se generan las hojas → el jefe aprueba → se paga solo. *A mano*: la gente marca → quien paga elige a quiénes → el sistema junta las horas sin pagar → quien paga envía. Con un interruptor «generar y aprobar hojas» (recomendado encendido).
   - **Reglas de planilla.** Cuatro tarjetas con contador de activas y un «+»: Pausas, Ausencias, Horas extra, Ajustes.
   - **Valores para gente nueva.** Período por defecto (semanal, cada dos semanas, dos veces al mes, mensual, ninguno) y **qué día de la semana cierra**; proveedor de pago por defecto.
3. *Ajustes por persona.* Tabla con todos: estado («Lista automático», «Lista a mano», «Faltan datos (N)»), tarifa y tipo, período, automatización y próxima fecha, método de cobro, cuántas reglas tiene de cada tipo, último pago y si su hoja requiere aprobación. Se edita en bloque.

**B. Ficha de pago de una persona (pestaña «Pay / Bill»).**
- Período: frecuencia y día en que empieza. Interruptor «generar y aprobar hojas».
- Tarifa: tipo (por hora o fija), monto, moneda y **fecha desde la que vale**, con nota.
- **Historial de tarifas**: estado (actual / pasada), período, tipo, monto, desde, hasta, quién la cambió y nota.
- Otras pestañas: Datos, Empleo (cargo, tipo de trabajo, departamento, jefe y a quién dirige), Roles, Horas y límites, Ajustes.

**C. Crear pagos.** Tres pestañas:
- **Pagar por horas.** Filtros: rango de fechas (con la zona horaria a la vista), proyectos, personas, «incluir gente sin tarifa». Tabla con casilla para elegir: persona, tarifa (dice «Mixta» si cambió en el rango), horas normales, extra, total de horas, total sin pagar, y un botón «editar tarifa» en la misma fila. Vista «Resumen» o «Detallada». Contador «0/11 elegidos» y botón «Crear pago».
- **Hojas aprobadas.** Persona, período, tarifa, horas sin pagar, total sin pagar. Solo aparece lo aprobado.
- **Monto único.** A mano o con archivo: personas (o «elegir todos»), monto por persona, moneda y una nota. Avisa: «las notas las ve la persona».

**D. Formulario de ajuste de planilla.** Nombre · tipo (suma o resta) · aplicar como monto o porcentaje · monto por persona · frecuencia (una vez en la próxima planilla, cada período, primera del mes) · personas a mano o por archivo. Dos avisos: solo reciben el ajuste quienes tuvieron horas, vacaciones o feriados; y solo quienes salgan con monto positivo. La lista muestra: regla, personas, monto, frecuencia, termina el, y un botón para ver los ajustes pasados.

**E. Formulario de horas extra.** Tipo (semanal o diaria) · nombre · empieza el (por defecto el lunes siguiente) · «si las horas pasan de…» · «entonces pagar ×…» sobre la tarifa de la persona · equipos o personas (una persona solo puede estar en una regla de cada tipo) · a qué roles avisar. Avisa **una hora antes** de entrar en extra y **al entrar**. La lista muestra: nombre, tipo, resumen («después de 44 h → 2×»), cuántas personas, avisos, estado (activa, programada, archivada) y fecha.

**F. Formulario de pausa.** Nombre · personas · «agregar sola a la gente nueva» · tipo (pagada o no) · duración permitida · restricción (ninguna, una por sesión, después de N horas; no se puede cambiar después de crear) · «avisar a la persona de sus pausas».

**G. Ajustes de pagos de la empresa.** Procesar pagos: a mano o automático · «enviar pagos después de N días» (la ventana de revisión) · **comprobante de pago en PDF** para la persona, con sello «pagado», datos de empresa y persona, período, quién pagó y por dónde.

**H. Ajustes de hojas de horas.** Aprobación por defecto y por persona · tiempo a mano (permitido / apagado, con «requiere aprobación») y «los gerentes pueden aprobar su propio tiempo» · exigir motivo (general y por persona) · lista de motivos editable.

**I. Reportes de planilla.** «Lo que se debe» (total de horas y monto arriba, gráfica por día, y por día: persona, tarifa, horas normales, extra, total y monto) y «Pagos», ambos con Enviar, Programar, Exportar y elegir columnas.

---

## 13. Cómo lo tiene configurado Kash hoy (visto en su cuenta, 08/12/2026)

Recorrido de solo lectura por la cuenta de Hubstaff (organización «Kash», 17 personas; la otra, «ASM», tiene 2 y está sin usar). No se cambió nada.

**Lo que se encontró:**
- **Hubstaff nunca pagó a nadie.** El módulo de pagos («Pay your team») no está activo: pide subir de plan. El reporte de pagos está vacío. Hubstaff se usa como **contador de horas**; el pago se calcula por fuera.
- **Tarifa de $1 por hora para casi todos** (varios sin tarifa). No es su sueldo: es un truco para que «Lo que se debe» muestre las horas como número. Los sueldos reales **no están en Hubstaff**.
- **Período de pago**: mensual, empieza el día 1.
- **Nadie aprueba las hojas**: «Timesheet approvals» está apagado.
- **Tiempo a mano**: apagado para casi todos; quien puede agregarlo debe dar un motivo (olvidé el reloj, tarea equivocada, estaba en una llamada, otro).
- **Solo cuenta la computadora** (la app del celular está bloqueada). Igual que la regla de Maven.
- **Inactividad**: a los 5 minutos sin mouse ni teclado pregunta a la persona si conserva ese tiempo.
- **Límites por defecto**: lunes a viernes, 8 h por día, 40 h por semana.
- **Pausas** (todas no pagadas): Break 30 min, Almuerzo 1 h, Almuerzo 1,5 h, Estiramiento 10 min, asignadas por persona.
- **Horas extra por semana**, una regla por grupo: después de 44 h paga 2× (6 personas); después de 45 h paga 1× (1 persona); hay reglas de 42, 46 y 48 h sin nadie.
- **Vacaciones y permisos**: apagado. **Calendario de turnos**: vacío.
- **Reportes que se usan**: horas por día de la semana y «Lo que se debe» (horas normales, extra, total y monto por persona y día).
- **Sigue en uso**: el 7 y 8 de diciembre hay unas 8 h por persona. Hoy corren dos relojes a la vez (Hubstaff y Maven).

**Qué cambia en la propuesta:**
- Hay que **cargar los sueldos reales en Maven**: no se pueden traer de Hubstaff porque no están ahí.
- Las reglas de extra por grupo (44 h → 2×, 45 h → 1×) se copian como reglas de empresa asignables por Posición o persona (sección 5).
- Las cuatro pausas ya existen en Maven como «Pausas del equipo»: se revisa que cada persona tenga la misma que en Hubstaff.
- **Apagar Hubstaff** pasa a ser un paso del plan: primero comparar las horas de Maven contra las de Hubstaff persona por persona, y después cortar.
- La ventaja de Maven sobre Hubstaff: Hubstaff adivina con mouse, teclado y capturas sueltas; Maven tiene cámara y pantalla todo el turno, así que la hora trabajada sale de lo que Argos ve, no de una estimación.

---

## 14. Decisiones del 08/12/2026 (después del mapa de Hubstaff)

- **Ajustes que se repiten: sí, igual que Hubstaff.** Sumas o restas con nombre, en monto fijo o porcentaje: una vez, cada período o la primera planilla del mes. Fijos primero, porcentaje después; un descuento no baja de 0 y lo que falta pasa al período siguiente.
- **Paso «Pagada»: sí.** Después de aprobar, quien tenga el permiso de la Posición marca la planilla como pagada, con fecha y nota. La persona lo ve. Maven no mueve dinero.
- **Se construye primero la Planilla** (sueldo por persona con fecha e historial, períodos, cálculo, aprobar y congelar, recibos), antes que Horarios, Días raros y Ausencias.
- Pendiente de definir: de dónde salen los sueldos reales de Kash, cuándo se apaga Hubstaff y si se copian sus reglas de extra. El dueño prefirió no decidirlo todavía.

---

## 15. Revisión total de Hubstaff: todo lo que tiene, sección por sección (08/12/2026)

Recorrido completo del menú de la plataforma (solo mirando). Sirve para saber qué falta en Maven para estar al mismo nivel. Las secciones 12 a 14 cubren el camino de la hora al pago; aquí está **todo lo demás**.

Estado en Maven: **Ya** (existe) · **Mejor** (Maven lo hace con cámara y pantalla en vivo) · **En camino** (está en este plan) · **Falta** (no existe ni está planeado).

| Sección de Hubstaff | Qué hace | En Maven |
|---|---|---|
| **Dashboard** (Yo · Todos · Miembros) | Por persona: trabajando o no, tiempo del día, % de actividad, tiempo inactivo, tiempo a mano, última captura, reparto por proyecto; se pueden fijar hasta 6 personas | **Mejor** (Centro de operaciones + Argos) |
| **Hojas de horas → Ver y editar** | Vista por día, semana y calendario; línea del día con los tramos; «Agregar tiempo» a mano; exportar | **En camino** (Hoy, Mis horas, Días raros) |
| **Hojas de horas → Aprobaciones** | Dos bandejas: hojas del período y pedidos de tiempo a mano; Aprobar / Negar | **En camino** (bandeja de Días raros; aprobar y congelar la planilla) |
| **Actividad → Capturas** | Capturas cada 10 minutos (1 a 3; más con un pago extra), difuminar, borrar, % de actividad por tramo | **Mejor** (pantalla y cámara todo el turno) |
| **Actividad → Apps y Páginas** | Lista de programas y páginas usados, con tiempo y sesiones, por proyecto | **Falta** (Argos mira la pantalla pero no guarda una lista de apps y páginas) |
| **Insights → Rendimiento** | Meta de horas del día, % de uso, trabajo «productivo / neutro / no productivo» según la app, tiempo de foco, reuniones, comparar con el promedio del puesto, remoto vs oficina | **Falta** en parte (Argos tiene atención, pantalla y cámara; no clasifica apps ni compara por puesto) |
| **Insights → Destacados, Línea de tiempo, Actividad rara** | Resumen de lo mejor y lo peor, el día en una línea, y detección de actividad falsa (mouse automático) | **Mejor** (la cámara lo ve) / línea del día **Ya** en la ficha |
| **Insights → Avisos inteligentes** | Reglas con plantilla («actividad sospechosamente alta», «gente trabajando de más»…), cada hora o semana, por correo | **Ya** en parte (niveles y correos de Argos); **falta** que la empresa arme sus propias reglas |
| **Proyectos** | Proyectos con personas, equipos, presupuesto (horas o dinero) y límite por persona; activos y archivados; importar | **Falta** |
| **Tareas** | Tareas por proyecto en lista, tablero (por hacer · en curso · hecho) y línea de tiempo; el reloj corre sobre una tarea | **Falta** |
| **Clientes** | Clientes con presupuesto y factura automática | **Falta** (para Kash vive en Backstage) |
| **Calendario → Horarios** | Turnos por semana, por persona o equipo, que se repiten; feriados, turnos y ausencias en la misma vista; avisos de tarde, faltó y abandonó, con margen | **Ya** (Shift y tipos de horario) + **En camino** (tablero semanal) |
| **Calendario → Ausencias** | Políticas, saldos, pedidos y feriados | **En camino** (fase Ausencias) |
| **Reportes** (22) | Tiempo y actividad, totales por día, lo que se debe, pagos, sesiones de trabajo, apps y páginas, cambios a mano, aprobaciones, gastos, pausas, registro de cambios, límites por semana y por día, presupuestos de proyecto y de cliente, saldos y movimientos de ausencias, facturas (4), asistencia a turnos. Todos: exportar, enviar, programar y guardar una versión propia | **En camino** los de horas y pago; **falta** programar envíos y guardar reportes propios |
| **Personas → Miembros** | Lista con estado, rol, proyectos, sueldo, límites y si puede marcar; invitar por correo o por link; importar; puestos pagados | **Ya** (Gente, Roles y accesos) |
| **Personas → Equipos** | Equipos con líder; al entrar al equipo se asignan solos sus proyectos | **Ya** en parte (Posiciones y «Reporta a») |
| **Finanzas → Planilla, pagos, ajustes** | Ver secciones 12 a 14 | **En camino** (se construye primero) |
| **Finanzas → Facturas** | Facturas al cliente según horas y tarifa de cobro; facturas de la persona a la empresa | **Falta** |
| **Finanzas → Gastos** | Gastos con recibo, categoría, proyecto o cliente; se pueden meter en la factura | **Falta** |
| **App silenciosa** | Programa invisible que el admin instala; marca solo, sin que la persona haga nada | **No va** (Maven avisa siempre que vigila) |
| **Ajustes → Empresa** | Nombre, logo, moneda, día en que empieza la semana, zona horaria | **Ya** / zona horaria **En camino** |
| **Ajustes → Seguridad** | Código de dos pasos obligatorio, entrada única de empresa, llaves de conexión | **Falta** el código de dos pasos obligatorio; llaves **En camino** |
| **Ajustes → Permisos** | Tabla de qué puede cada rol (dueño, gerente, proyecto, solo ver, rol propio) y por equipo | **Mejor** (Roles y accesos por Posición y por persona) |
| **Ajustes → Personas** | Campos propios en la ficha, avisos por correo, días y horas esperadas, tope por semana y por día, «no puede marcar tal día» | **Ya** en parte; **faltan** campos propios y el tope por día |
| **Ajustes → Logros** | Insignias diarias (eficiencia, productividad, horas) con rachas | **Falta** |
| **Ajustes → Actividad y marcado** | Qué se registra (nada, apps, apps y páginas), desde dónde se marca, minutos de inactividad, conservar o no el tiempo inactivo, marcado automático | **Mejor** / el celular no marca: **Ya** |
| **Ajustes → Capturas** | Cuántas, difuminar, quién puede borrar | **Mejor** |
| **Integraciones** (unas 35) | Tareas (Jira, Asana, Trello…), pagos (Wise, PayPal…), nómina y contabilidad (QuickBooks, Gusto…), RR. HH., soporte, Slack, calendarios, y conexión para asistentes de IA | **En camino** solo la Conexión (API); el resto **falta** |
| **Ubicación (GPS y sitios de trabajo)** | Existe en Hubstaff pero no en el menú de esta cuenta | **No va** por ahora (el celular no marca) |

### Lo que falta para estar al mismo nivel, en orden

1. **Planilla completa** (lo que ya se decidió construir primero).
2. **Horarios, Hoy, Días raros, Mis horas y Ausencias** (fases 2 y 3 de este plan).
3. **Reportes**: los de horas y pago, con exportar, enviar por correo y programar.
4. **Proyectos y tareas**: saber en qué se fue cada hora.
5. **Apps y páginas**: lista de lo que se usó y si era de trabajo o no.
6. **Clientes, facturas y gastos.**
7. **Extras**: insignias, reglas de aviso propias, campos propios, código de dos pasos, conexiones con otras herramientas.

Los puntos 4 a 7 no estaban en el plan: se deciden con el dueño uno por uno.

---

## 16. Decisiones del 08/12/2026 después de la revisión total

**Regla general (dicha por el dueño tres veces):** Maven tendrá **toda** la funcionalidad de Hubstaff, pero **todo es opcional y se maneja desde Accesos** («Roles y accesos»): se enciende por empresa, por Posición o por persona. **Lo que Kash usa hoy se queda exactamente igual**; nada nuevo puede chocar con lo que existe. Es para clientes futuros y para Posiciones nuevas.

- **Proyectos y tareas:** sí, estructura completa (proyectos, tareas con tablero, horas por proyecto y tarea). Opcional por Posición o persona.
- **Apps y páginas:** sí, con clasificación (de trabajo, neutra, no de trabajo) que define cada empresa.
- **Clientes, facturas y gastos:** sí, todas las opciones, apagadas donde no se usan.
- **Reportes:** exportar, enviar por correo y programar. Quién puede, lo dice la Posición.
- **Tres formas de vigilar, a elegir por Posición:** (1) Argos en vivo con cámara y pantalla, como Kash hoy; (2) estilo Hubstaff: capturas sueltas cada 10 minutos y porcentaje de actividad, sin cámara; (3) solo reloj, sin vigilancia.
- **Marcado automático: sí, pero visible.** Puede marcar solo al encender la computadora; la persona siempre ve que Maven está registrando. No habrá programa escondido.
- **Celular con GPS y sitios de trabajo:** opción por Posición, apagada por defecto. En Kash el celular sigue sin marcar turno.
- **Orden:** 1) Planilla · 2) Horarios, Ausencias y Reportes · después Proyectos y tareas, Apps y páginas, y Gastos, clientes y facturas (orden por decidir).

Cada pieza nueva nace con su opción en «Roles y accesos», apagada para Kash.

---

## 17. Hubstaff por dentro, formulario por formulario (lo que no es planilla) — 08/12/2026

Visto abriendo cada pantalla y cada formulario, sin guardar nada.

### La regla que se repite en todo Hubstaff

Casi todos los ajustes tienen la misma forma: **un valor para toda la empresa** («Global») y debajo una tabla **«Ajustes individuales»** para cambiarlo persona por persona. Maven lo hará mejor, en cascada (decisión del dueño, 08/12):

1. **El Dueño** decide si la empresa usa esa función (ejemplo que dio: marcar horas con el teléfono).
2. Solo si el Dueño la acepta, **le aparece al Admin**.
3. Solo si el Admin la acepta, **le aparece a RR. HH.**, que la da a Posiciones o a personas.

Lo que un nivel de arriba no encendió, abajo ni se ve. Todo vive en «Roles y accesos».

### Permisos de Hubstaff (son pocos)

Tabla con 4 roles (gerente de la empresa, gerente de proyecto, solo ver, rol propio) y solo 4 permisos: cambiar permisos, invitar gente, ver capturas y actividad de otros, manejar finanzas. Aparte, permisos por equipo. **Maven ya tiene mucho más detalle**; no hay nada que copiar aquí.

### Marcado y actividad

- **Desde dónde se marca:** todas las apps · solo computadora · solo celular.
- **Inactividad:** minutos sin moverse (5 por defecto; 10 o más por persona).
- **Tiempo inactivo:** preguntar · conservar siempre · nunca.
- **Marcado automático:** políticas activas y archivadas, con personas, tipo y equipo. Dos clases: «computadora de la persona» (ella ve la app y sus datos) y «computadora de la empresa» (programa escondido, de pago aparte). Maven solo hará la primera.
- **Registrar actividad** de teclado y mouse: sí o no.
- **Apps y páginas:** apagado · solo apps · apps y páginas.
- **Privacidad:** una opción difumina las apps y páginas de cada persona y solo deja ver el total del equipo.
- **Remoto u oficina:** lo deduce de la red; al encenderlo el reloj se detiene y la persona debe aceptar.
- **Capturas:** cuántas cada 10 minutos (3 por defecto; hasta 10 pagando aparte), difuminar sí o no, y quién puede borrarlas.

### Turnos y sus avisos

- **Crear turno:** personas · fecha y hora de inicio y fin · zona horaria (la de la persona) · **horas mínimas** (propone un poco menos que el turno: 7:31 para uno de 8) · se repite (nunca, o con regla).
- **Menú del calendario:** crear turnos, borrar turnos, agregar permiso, agregar feriado, sumar a mi calendario, ajustes.
- **Vista:** por semana, agrupada por persona; casillas para ver feriados, turnos y ausencias; «mostrar gente sin turno».
- **Tipo de calendario:** privado, colaborativo o por equipo.
- **Avisos de «tarde o faltó» y de «abandonó»:** quién los recibe — los dos, solo jefes, solo la persona, nadie.
- **Margen para «tarde»:** 5 minutos por defecto.

### Límites de trabajo

Días en que se espera trabajo (lun–vie) · días en que **no se puede marcar** · horas esperadas por semana · tope por semana · tope por día. Todo con cambio por persona.

### Ausencias

- **Política nueva, en 2 pasos** (armar y asignar gente): nombre · cómo se acumula (nada, por año, por mes, por hora trabajada, desde que entró a la política) · máximo de horas · permitir saldo negativo · el saldo pasa al año siguiente · requiere aprobación · pagada o no.
- Pestañas: políticas, feriados y saldos.

### Proyectos

- **General:** nombres (varios a la vez, uno por línea) · se cobra o no · sin medir actividad · permitir marcar tiempo en el proyecto · sin tiempo inactivo · cliente.
- **Personas:** quién entra y con qué rol (gerente, usuario, solo ver).
- **Presupuesto:** tipo (dinero u horas) · sobre qué tarifa · monto · avisar al llegar a X % y a quién · **detener relojes al llegar a X %** · se reinicia (nunca, cada semana o mes) · contar o no el tiempo que no se cobra.
- **Límite por persona** dentro del proyecto.
- **Equipos:** al asignar un equipo entran todos sus miembros.
- Lista: activos y archivados, acciones en lote, importar.

### Tareas

Tres vistas: lista, tablero (por hacer · en curso · hecho, con columnas propias) y línea de tiempo con fechas. El reloj corre sobre una tarea. Las tareas «globales» sirven en todos los proyectos.

### Clientes

Pestañas: general (nombre, dirección) · contacto · proyectos · presupuesto · facturación (factura automática cada cierto tiempo).

### Personas

- **Agregar gente:** invitar por correo (con su tarifa, rol y proyectos o equipos desde el inicio) o crear las cuentas directamente. También por link de invitación y por archivo.
- **Lista:** estado, rol, proyectos, tarifa de pago y de cobro, límites, si puede marcar tiempo y desde cuándo está. «Estado de arranque» muestra quién ya instaló y marcó.
- **Campos propios** en la ficha.
- **Insignias:** tres (eficiencia, productividad, horas), se ganan cada día que se cumple la meta y hacen racha.

### Avisos inteligentes (13 plantillas)

Apps sospechosas que fingen actividad · actividad demasiado alta (más de 90 %) · trabajando de más (más de 9,5 h al día) · trabajando de menos (menos de 5 h) · poca actividad (menos de 35 %) · poco trabajo central (menos de 25 %) · tiempo no productivo (más de 10 %) · redes sociales (más de 30 min al día) · no usa las apps obligatorias (menos de 30 min a la semana) · páginas de IA (más de 30 min al día) · entretenimiento (más de 30 min al día) · mucho tiempo inactivo (más de 15 %) · mucho tiempo a mano (más de 15 %).

Cada regla: a quién vigila, cada cuánto (hora, día o semana) y por dónde avisa (correo o dentro de la plataforma). El número de cada plantilla se puede cambiar.

### Seguridad y empresa

Código de dos pasos obligatorio o no · entrada única de empresa · llaves de conexión. Datos de la empresa: nombre, rubro, dirección, logo, identificación fiscal, moneda, día en que empieza la semana y zona horaria.

### Lo que todavía no se pudo ver

- Las pantallas con datos reales de rendimiento, apps y páginas (esa cuenta no tiene tiempo marcado).
- Facturas y gastos por dentro (solo la pantalla de bienvenida).
- El formulario de cada plantilla de aviso (apretar «Agregar» podía crear la regla).

**Cascada aprobada (08/12/2026).** El dueño vio la muestra «Quién decide» y dijo «así queda»: cada función opcional baja Dueño → Admin → RR. HH.; RR. HH. la da por Posición (o a una persona suelta desde su ficha); lo que arriba no se encendió, abajo no se ve; queda historial de quién encendió qué. Se construye dentro de «Roles y accesos».

---

## 18. Decisiones del 08/12/2026 (noche): el «modo Hubstaff» de una Posición

**La condición de la plataforma (dicha por el dueño):** una Posición **o trabaja en Cowork** (Argos en vivo con cámara y pantalla, como Kash hoy) **o trabaja estilo Hubstaff**. Son excluyentes. A quien está en Cowork no se le aplica nada del modo Hubstaff, y lo de Cowork no se toca.

El objetivo es tener la **funcionalidad** de Hubstaff, no revisar ni corregir cómo trabajó cada persona. Las personas sirven solo de ejemplo.

Respuestas del dueño:

- **El reloj:** igual que Hubstaff. La persona lo prende y lo apaga con un botón. Como opción aparte de la Posición, puede prenderse solo al abrir Maven en la computadora.
- **Pausas:** las mismas de Cowork (comida y baño, con sus minutos por Posición). No se copian las pausas con nombre de Hubstaff.
- **Lo que ve la persona:** solo sus horas. No ve sus capturas ni su porcentaje de actividad.
- **Tiempo fuera del turno:** cuenta solo si el jefe o RR. HH. lo aprueba. Opción por Posición.
- **Proyectos («en qué trabajó»):** igual que Hubstaff, según la Posición.
- **Orden:** primero **el reloj completo** (reloj con proyecto, capturas cada 10 minutos, porcentaje de actividad, tiempo inactivo y hoja de horas del día). Después turnos y límites, ausencias y reportes.

Cada pieza entra al catálogo de «Funciones de la empresa» (Dueño → Admin → RR. HH.), apagada para Kash.

---

## 19. Cambio de concepto y primera planilla (08/12/2026, más tarde)

El dueño repensó la sección 18. **No habrá «modo Hubstaff»** ni pantallas de reloj aparte.

- **Un solo Argos para todos.** Cowork en tiempo real sigue igual. Quien no trabaja en Cowork trabaja en su computadora; Maven le cuenta las horas y toma pantallazos, y Argos lo reporta en las mismas pantallas de hoy.
- **De quien no está en Cowork, Argos debe tener:** horas trabajadas, pantallazos, tiempo sin moverse, y programas y páginas.
- No tiene que funcionar igual que Hubstaff. Lo que hacía falta de Hubstaff: la planilla, el conteo de horas y los pantallazos.
- Vacaciones y permisos, reportes para descargar, proyectos y tareas, y clientes, facturas y gastos **siguen dentro de lo que se está haciendo** (no «para después»).

**Lo primero: pagar planillas**, con el control de horas al estilo Hubstaff.

- Las horas salen de Maven. Antes de pagar se revisan en una **hoja de horas**.
- **Aprobación en dos pasos:** la persona envía su hoja del período; su jefe o RR. HH. la aprueba o la devuelve.
- **Corregir a mano:** vale al momento, con motivo obligatorio y rastro de quién y cuándo.
- **Sueldos:** se copian de Hubstaff (solo leyendo) y quedan cargados en Maven para revisión del dueño.
- **Kash paga cada mes.** Moneda: cada persona la suya; total por moneda.

Hueco técnico a cerrar para esto: hoy `argos_gracia_calculo` solo cuenta tramos de Cowork, así que a quien no está en Cowork le salen 0 horas a pagar.

**Dos formas de usar las horas (hay que tener las dos):**
1. **Solo bajar las horas** y pagar por fuera. Así usa Kash a Hubstaff hoy (por eso sus sueldos allá son de relleno: 1 dólar la hora) y así seguirá en Maven.
2. **Planilla con sueldos** dentro de Maven, para la empresa que la quiera. La forma de pago (por hora o fijo) y la moneda dependen de la persona; las monedas que usa la empresa se eligen en los ajustes.

Para Kash, entonces, lo primero es la **hoja de horas del mes** (revisar, corregir con motivo, enviar y aprobar en dos pasos) y **poder descargarla**. No hace falta cargar sueldos.

---

## 20. Hojas de horas: cómo lo hace Hubstaff (visto el 08/12/2026) y se copia igual

Regla del dueño: **esta parte no se inventa; se copia de Hubstaff.** Visto en la cuenta de Kash (solo lectura) y en la ayuda oficial.

**Ver y corregir («View & edit timesheets»)**
- Tres vistas: Día, Semana y Calendario. Selector de fechas, de persona y filtros.
- Día: total del día, una línea del día con los tramos de colores, y una tabla con Proyecto, Actividad %, Sin moverse %, A mano %, Duración y Horario. Se eligen las columnas (hay una más: Origen).
- Cada tramo tiene Acciones: **Editar, Dividir o Borrar**.
- Semana: una fila por proyecto y una columna por día, con el total.
- **Agregar tiempo**: persona, «es una pausa», proyecto, tarea, día, desde–hasta, «se cobra» y **motivo de una lista**.
- **Descargar**: en PDF o en CSV, lo que se está viendo con sus filtros. No depende de que la hoja esté aprobada.

**Aprobaciones («Approvals»)** — en Kash está apagado
- Dos bandejas: **Hojas de horas** y **Pedidos de tiempo a mano**.
- Pestañas: Abiertas, Enviadas, Aprobadas, Negadas y Todas. La hoja se crea sola por persona y período.
- Cada hoja muestra horas, tiempo a mano, % de actividad, extra, vacaciones, feriados y monto; con detalle por día.
- **La persona la envía** (y puede retirar el envío mientras no esté aprobada). Solo al terminar el período: si la envía antes, se le bloquea el reloj.
- **El jefe aprueba o niega.** Aprobar bloquea; negar la vuelve a abrir y no borra tiempo. Para reabrir una aprobada, se niega.
- **No se envía sola ni la envía el jefe por la persona.** Si no se envía o no se aprueba, no se paga.
- Avisos: al jefe cuando alguien envía; a la persona cuando se aprueba o se niega.

**Ajustes**
- «Crear y aprobar hojas»: por defecto para gente nueva y por persona.
- Período: semanal, cada dos semanas, dos veces al mes, mensual; con día de inicio.
- Tiempo a mano: permitido o no, y si necesita aprobación. Exigir motivo: general y por persona. Lista de motivos editable.
- Kash hoy: mensual desde el día 1, aprobaciones apagadas, motivo obligatorio, tiempo a mano casi para nadie.

**Lo único que cambia en Maven:** lo que Hubstaff pone «por persona» va por Posición (con excepción por persona), y se dibuja con el estilo de Maven.

---

## 21. Horarios, límites y horas extra: cómo lo hace Hubstaff (visto el 08/12/2026) y se copia igual

Visto en la cuenta de Kash, solo lectura. Completa la sección 12 («Turnos y sus avisos», «Límites de trabajo»).

**Calendario de turnos («Schedules»)**
- Vista por **Mes, Semana o Día**; agrupada por **Personas** o por **Hora**. Filtros por equipo y por persona, zona horaria, botón «Hoy», casilla para ver los turnos y «mostrar gente sin turno».
- Menú **Acciones**: crear turnos, borrar turnos, pedir un permiso, agregar feriado, sumar a mi calendario, ajustes.
- **Crear turno:** personas (varias a la vez) · día y hora de inicio y de fin · zona horaria (la de cada persona) · **horas mínimas** (propone 7:31 para un turno de 8) · **se repite: nunca, cada semana o cada dos semanas**, hasta una fecha o para siempre.
- **Ajustes del calendario:**
  - Tipo: **privado** (cada uno ve lo suyo), **por equipo** o **colaborativo** (todos ven todo).
  - Avisos de **tarde o faltó**: los dos, solo jefes, solo la persona o nadie. General y por persona.
  - Avisos de **abandonó** (marcó salida antes de terminar el turno): las mismas cuatro opciones.
  - **Margen para «tarde»**: general (5 minutos) y por persona, con «aplicar a todos».
- En Kash: calendario vacío (no hay turnos cargados), privado, avisos solo a jefes, margen de 5 minutos.

**Límites de horas («Work time limits»)**
- Por defecto de la empresa y **una fila por persona** para cambiarlo.
- **Días en que se espera trabajo** (lun–vie) y **días en que no se puede marcar**.
- **Horas esperadas por semana** · **tope por semana** · **tope por día**. Un cambio al tope semanal empieza la semana siguiente.
- En Kash: lun–vie, 40 esperadas, tope 40 por semana y 8 por día; una persona con 44 esperadas.

**Horas extra («Overtime»)**
- Políticas con nombre. Tipo **semanal o diaria**, fecha de inicio, **«si pasa de N horas, paga × M»**, equipos o personas (una persona solo puede estar en una política de cada tipo) y a quién avisar.
- Avisa **una hora antes** de entrar en extra y **al entrar**.
- Si alguien tiene diaria y semanal, primero se cuenta la diaria y la semanal sobre lo que queda: una hora nunca se paga extra dos veces.
- Lista con pestañas: activas, programadas, archivadas, todas.
- En Kash hay cinco, todas semanales: después de 42 h (×1), **44 h (×2, 6 personas)**, 45 h (×1, 1 persona), 46 h (×1) y 48 h (×0,5).

**Lo que cambia en Maven:** lo «por persona» va por Posición con excepción por persona; el turno de Hubstaff equivale al horario Fijo de Maven.

---

## 22. Vacaciones, permisos y feriados: cómo lo hace Hubstaff (08/12/2026) y se copia igual

En la cuenta de Kash esta función está **apagada** («Track time off» desactivado), así que esto sale de la ayuda oficial de Hubstaff, no de la pantalla en uso. Completa la sección 12 («Ausencias»).

**Política de ausencia** (vacaciones, enfermedad, permiso…)
- Nombre · cómo se acumula: **nada, por año, por mes, por hora trabajada o desde que entró a la política** · cuánto se acumula y el máximo.
- En la mensual: qué día se suma (aniversario del mes, primer día o último) y si es proporcional a la fecha de ingreso.
- Casillas: permitir saldo negativo · requiere aprobación · el saldo pasa al año siguiente · pagada o no.
- Personas: por lista, por país o por tipo de empleo, o importando un archivo; y «agregar sola a la gente nueva».
- Se puede editar todo menos la forma de acumular. Se archiva o se quita.
- «Por hora trabajada» solo acumula sobre horas ya marcadas como pagadas.

**Pedir una ausencia** (desde el calendario)
- Política · fechas · «todo el día» (marcado por defecto) o por horas · archivo adjunto opcional · motivo.
- En pedidos de varios días se pueden poner las horas de cada día. «Sin contar fines de semana» y «sin contar feriados» vienen marcados.

**Aprobar**
- Aprueban, niegan o editan: dueño, gerente de la empresa y líder de equipo (si se activa).
- Pestañas: Enviados, Aprobados, Negados, Todos. Un aprobado se puede editar, borrar o negar; un negado se puede reenviar o aprobar.
- Al aprobar, si la persona tenía turno esos días, ofrece **quitar los turnos**. Si no se quitan, ese turno sale como «faltó» y dispara el aviso.

**Saldos**
- Se ven junto al nombre de cada persona. Ajuste a mano: sumar (o restar) o reemplazar, **con motivo obligatorio**. En lote, e importar y exportar por archivo.
- Dos reportes: saldos y movimientos.

**Feriados**
- Listas ya armadas (cristianos, ortodoxos, Estados Unidos, Canadá) o fecha propia: nombre, **horas pagadas**, fecha y «se repite cada año». Personas por lista, país o tipo de empleo.
- **No trae lista de Colombia**: en Maven hay que cargarla (ya estaba previsto en la sección 10).
- Un feriado pagado dentro de un pedido de ausencia no se descuenta del saldo.

**No lo dice la ayuda que leí** (no inventar; preguntar al dueño o probar): si las horas de vacaciones y feriados entran al tope semanal y a las horas extra, y qué avisos llegan al pedir o aprobar.

---

## 23. Reportes de horas: cómo lo hace Hubstaff (visto el 08/12/2026) y se copia igual

Visto en la cuenta de Kash, solo lectura. Kash tiene **tres reportes marcados como favoritos**, que son los que usa: Totales por día, Lo que se debe y Tiempo y actividad. Esos tres van primero.

**Lo que tienen todos los reportes**
- Arriba: «Yo» o «Todos», rango de fechas con flechas y «Hoy», y **Filtros** (proyectos, equipos, personas) que se pueden **guardar**.
- Una franja de números grandes y una gráfica.
- Cuatro botones sobre la tabla: **Enviar** (por correo), **Programar**, **Exportar** (a CSV o a PDF; también a QuickBooks) y **Columnas**.
- **Programar:** correos (separados por comas), mensaje, tipo de archivo (PDF o CSV), nombre, rango de fechas, cada cuánto se envía y a qué hora. Respeta los filtros puestos.

**1. Totales por día (semanal)** — el que sirve para pagar por fuera
- Números: personas que trabajaron, tiempo de pausa, promedio de horas por persona, promedio de actividad y gasto.
- Gráfica de horas por persona.
- Tabla: **una fila por persona y una columna por día** con las horas, más totales.
- Columnas que se pueden prender: datos de la persona (correo, cargo, tipo, código de empleado, zona horaria…), horas normales, extra, ausencias, total trabajado, gasto normal, gasto extra, gasto de feriados, gasto de ausencias, actividad y gasto total.

**2. Lo que se debe**
- Números: horas y monto del rango. Gráfica del monto por día.
- Tabla agrupada por día: persona, tarifa actual, **horas normales, extra, horas totales y monto**, con total por día.
- En Kash el monto no sirve (la tarifa es de relleno: 1 dólar la hora); lo que se lee son las horas normales y las extra.

**3. Tiempo y actividad**
- Selector de personas, rango, y **«agrupar por»** (día, y otras opciones). Se puede **guardar** como reporte propio.
- Números: tiempo total, actividad promedio y gasto total. Gráfica con lo marcado y lo puesto a mano en dos colores.
- Tabla que se abre por fila: fecha, cliente, proyecto, equipo, tarea, horas normales, horas totales, % de actividad, % sin moverse… con columnas a elegir.

**Otros reportes de la lista** (ya anotados en la sección 12): pagos, sesiones de trabajo (hora de inicio y de fin), apps y páginas, cambios a mano, aprobaciones, pausas, límites, asistencia a turnos, saldos y movimientos de ausencias.

**En Maven:** los mismos tres primero, con los mismos cuatro botones; «Exportar» sale en Excel y PDF.

---

## 24. Planilla con sueldos: Hubstaff contra lo que Maven ya tiene (08/12/2026)

La planilla de Hubstaff ya está descrita pantalla por pantalla en la sección 12 (A a I). Aquí va la comparación con la Planilla que Maven ya tiene construida (apagada en Kash), leída del código, no probada en pantalla.

| Pieza de Hubstaff | En Maven hoy |
|---|---|
| Sueldo por persona: por hora o fijo, monto, moneda, fecha desde la que vale, historial con nota | **Ya está** |
| Ajustes: suma o resta, monto o porcentaje, una vez / cada período / primera del mes | **Ya está** |
| Pago único (bono, viáticos) con nota | **Ya está** |
| Estados del período: abierta, en revisión, aprobada, congelada, pagada; días de revisión | **Ya está** |
| «Mi pago» para la persona | **Ya está** |
| **Horas extra por reglas con nombre**, cada una con su gente (Kash usa cinco: 42, 44, 45, 46 y 48 horas) | **Falta**: Maven tiene una sola regla para toda la empresa |
| **Período por persona** y con día de inicio; «cada dos semanas» y «dos veces al mes» como opciones distintas | **Falta**: hoy es uno por empresa (semanal, quincenal o mensual) |
| **Solo entra a la planilla lo aprobado** en la hoja de horas | **Falta**: depende de las hojas de horas (sección 20) |
| «Pagar por horas»: elegir personas y rango, ver horas normales, extra y sin pagar, tarifa «mixta» si cambió | **Falta** |
| Semáforo por persona: «lista» o «faltan datos» y qué falta | **Falta** |
| Marcar como pagado por persona y **comprobante en PDF** | **Falta** (hoy se marca el período entero) |
| Reportes «Lo que se debe» y «Pagos» | **Falta** (sección 23) |
| Horas de quien no trabaja en Cowork | **Falta**: hoy le salen cero |
| Pagar con un proveedor (Wise, PayPal…) | **No va**: Maven no mueve dinero |

**Orden propuesto** (lo que destraba a Kash primero): 1) horas de quien no está en Cowork · 2) hojas de horas con aprobación · 3) horas extra por reglas con nombre · 4) reportes «Totales por día» y «Lo que se debe» · 5) lo demás de la planilla con sueldos.

---

## 25. Catálogo guardado (08/12/2026)

El mapa entero de Hubstaff y la lista de todo lo que Maven no tiene, con tamaño de cada cosa, quedó en `docs/hubstaff-catalogo.md`. Es solo para tenerlo a mano: **no se construye nada de ahí hasta que el dueño lo pida.**
