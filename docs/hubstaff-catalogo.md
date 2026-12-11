# Hubstaff completo y lo que Maven no tiene (catálogo guardado)

**Fecha:** 08/12/2026 · **Estado:** solo mapa. **Nada de esto se construye hasta que el dueño lo pida.**

Hecho mirando la cuenta de Kash en Hubstaff (sin cambiar nada) y la ayuda oficial. El detalle pantalla por pantalla de horas, horarios, ausencias, reportes y planilla está en `docs/horarios-y-horas.md` (secciones 12, 15, 17 y 20 a 24); aquí va el mapa entero y la lista de lo que falta.

Cómo leer el estado: **Ya** (Maven lo tiene) · **Mejor** (Maven lo hace en vivo con cámara y pantalla) · **En parte** · **Falta** · **No va** (decidido que no).
Tamaño: **chico** (días) · **mediano** (una o dos semanas) · **grande** (más de dos semanas).

---

## Parte 1. Mapa de Hubstaff, menú por menú

### Las 12 funciones que Hubstaff deja prender y apagar por empresa
Hubstaff tiene una página «Prender o apagar funciones» con exactamente estas doce. Es el mismo principio de la cascada de Maven.

| Función | Qué hace |
|---|---|
| Crear y aprobar hojas de horas | Revisar y aprobar las horas del período |
| Vigilar el escritorio | Capturas, programas y páginas |
| Pagar al equipo | Pagos que se repiten o conexión con un proveedor |
| Facturas | Facturas a clientes y de la gente a la empresa |
| Órdenes de trabajo | Órdenes, trabajos, visitas |
| Marcar en sitios de trabajo | Entrada y salida de un lugar con el celular |
| Turnos | Horario de cada quien |
| Ausencias | Vacaciones, permisos y feriados |
| Insignias | Premios al cumplir metas |
| Equipos | Equipos con líder y proyectos |
| Gastos | Gastos por persona, proyecto y cliente |
| Pausas | Reglas de descanso |

### Menú completo
- **Dashboard:** por persona, si trabaja, tiempo del día, % de actividad, última captura.
- **Hojas de horas:** Ver y corregir · Aprobaciones (sección 20).
- **Actividad:**
  - *Capturas:* cada 10 minutos, agrupadas por hora, con el proyecto, cuántas pantallas y el % de actividad de ese tramo en verde, amarillo o rojo. Arriba el total del día y el reparto «trabajo central / no central / no productivo».
  - *Programas:* por hora del día: proyecto, programa, tiempo y número de veces.
  - *Páginas:* por hora del día: proyecto, sitio y tiempo; cada fila se abre para ver las páginas exactas.
- **Insights** (se cobra aparte):
  - *Rendimiento:* seis cuadros — uso del tiempo contra la meta del día, clasificación del trabajo, tiempo de foco (sesiones y duración media), actividad, hora de inicio y fin, tiempo sin moverse — cada uno comparado con el promedio de la empresa y del puesto. Abajo: línea del día, reuniones (conectando el calendario), en qué se fue el tiempo por categoría, programas y páginas principales, proyectos y tareas. Pestaña «Remoto contra oficina».
  - *Destacados:* resumen de actividad rara y de avisos que saltaron.
  - *Línea de tiempo:* una fila por día y 24 columnas de hora; se prenden capas: marcado, a mano, sin moverse, nivel de actividad, reuniones, turnos, pausas, feriados, vacaciones.
  - *Actividad rara:* detecta actividad falsa (mouse automático), con tres niveles.
  - *Avisos inteligentes:* 13 plantillas (sección 17). Kash tiene 3 activos: programa o página sospechosa, actividad demasiado alta y programas sospechosos; cada hora, por correo.
  - *Resultado del trabajo:* mide lo producido según la herramienta; hoy solo con GitHub.
- **Proyectos, tareas y clientes:** Kash tiene 44 proyectos activos, sin tareas ni presupuestos: los usa solo como etiqueta de «en qué estoy» (producción, reuniones, capacitación por área).
- **Calendario:** turnos, ausencias y feriados (secciones 21 y 22).
- **Reportes (17 en esta cuenta):** tiempo y actividad (nuevo y anterior), totales por día, lo que se debe, sesiones de trabajo, programas y páginas, cambios a mano, aprobaciones de hojas, pausas, registro de cambios, pagos, límites por semana, límites por día, presupuesto de proyectos, presupuesto de clientes, asistencia a turnos, y reportes propios guardados (sección 23).
- **Personas:** miembros (17 en Kash, 18 puestos pagados), invitaciones, links de invitación, estado de arranque, equipos.
- **App silenciosa:** programa invisible que instala el administrador.
- **Ajustes:**
  - *Empresa:* datos, seguridad y entrada, proyectos y tareas, permisos.
  - *Personas:* campos propios, límites de trabajo, insignias.
  - *Horarios:* calendario.
  - *Actividad y marcado:* actividad, hojas de horas, marcado, capturas. En marcado: desde dónde se puede marcar (todo, solo computadora, solo celular), minutos para contar como inactivo, conservar o no ese tiempo, marcado automático; cada uno con valor general y por persona.
  - *Insights:* **clasificación de programas y páginas** (cada uno se marca como trabajo central, no central o no productivo, y se le pone una de 29 categorías; se puede cambiar por tipo de puesto) y **remoto contra oficina** (lugares de oficina por red; detección automática cuando 3 personas coinciden).
  - *Reglas:* pausas y horas extra.
  - *Conexiones (unas 40):* tareas (Asana, ClickUp, Jira, Trello, Monday, GitHub, GitLab y otras), ventas (Salesforce, Insightly), pagos (Wise, PayPal, Payoneer, Bitwage, Deel), nómina y contabilidad (Gusto, Remote, QuickBooks, FreshBooks), RR. HH. (BambooHR), soporte (Zendesk, Freshdesk), Slack, calendarios, Zapier y conexión para asistentes de IA.
  - *Facturación de la cuenta.*

### Lo que no está prendido en Kash (visto solo en la ayuda oficial)
- **Gastos:** descripción, fecha, monto, categoría, proyecto, archivo del recibo y si se cobra al cliente. Solo sirven para meterlos en la factura del cliente.
- **Facturas:** al cliente (se arman solas con las horas del rango y, si se quiere, los gastos) y de la persona a la empresa. Campos: fecha, vencimiento, número, orden de compra, renglones con cantidad y precio. Estados: borrador, pagada en parte, pagada, cerrada. Al guardar, esas horas quedan bloqueadas. Se baja en PDF y se anota el pago.
- **Sitios de trabajo:** nombre, dirección, radio (mínimo 50 metros), quiénes pueden marcar ahí; al llegar: iniciar reloj, recordar o nada; al salir: parar, recordar o nada. Reporte de visitas.
- **Órdenes de trabajo:** no se pudo leer (la ayuda no cargó).
- **Aprobaciones y ausencias:** apagadas en Kash; descritas con la ayuda en las secciones 20 y 22.

---

## Parte 2. Catálogo de lo que Maven no tiene

### A. Horas, horarios y planilla (lo que el dueño quiere terminar primero)

| # | Función | Cómo lo hace Hubstaff | Maven hoy | Tamaño |
|---|---|---|---|---|
| A1 | Horas de quien no trabaja en Cowork | El reloj cuenta sin importar dónde trabaje | **Falta**: le salen cero horas | mediano |
| A2 | Hoja de horas: ver y corregir | Día, semana y calendario; barra del día; editar, dividir, borrar; agregar tiempo con motivo | **Falta** (muestra hecha) | mediano |
| A3 | Aprobación de hojas | La persona envía, el jefe aprueba o niega; al enviar se bloquea | **Falta** (muestra hecha) | mediano |
| A4 | Pedidos de tiempo a mano | Bandeja aparte, con motivo de una lista | **En parte** (bandeja de horas por aprobar) | chico |
| A5 | Turnos con calendario | Mes, semana, día; por persona o por hora; se repiten; mínimo de horas | **En parte** (Shift y tipos de horario) | mediano |
| A6 | Avisos de turno | Tarde, faltó, abandonó; a quién avisar; margen | **Ya** para Cowork | chico |
| A7 | Límites de trabajo | Días esperados, horas por semana, tope por semana y por día, «no puede marcar tal día» | **En parte** (máximo semanal) | chico |
| A8 | Horas extra por reglas | Varias reglas con nombre, por día o por semana, cada una con su gente y su multiplicador | **Falta**: una sola para toda la empresa | mediano |
| A9 | Ausencias | Políticas, saldos que se acumulan, pedidos, aprobación | **Falta** | grande |
| A10 | Feriados | Lista por país, pagados o no, se repiten cada año | **Falta** (Hubstaff no trae Colombia) | chico |
| A11 | Reportes de horas | Totales por día, lo que se debe, tiempo y actividad | **Falta** | mediano |
| A12 | Enviar y programar reportes | Por correo, cada cierto tiempo, en PDF o archivo | **Falta** | mediano |
| A13 | Planilla: período por persona | Semanal, cada dos semanas, dos veces al mes, mensual | **Falta**: uno por empresa | chico |
| A14 | Planilla: pagar por horas | Elegir personas y rango; solo lo aprobado | **Falta** | mediano |
| A15 | Planilla: marcar pagado por persona y comprobante | Con PDF | **Falta** | chico |
| A16 | Moneda por empresa y por persona | Una por persona | **En parte** (el sueldo ya guarda moneda; falta el ajuste) | chico |

**Horarios «bien hechos» (pedido del dueño, 08/12):** la empresa tiene que poder conocer el horario de toda su gente, también de quien trabaja por su cuenta, con todas las opciones. Lo que eso pide, juntando A5 y A7 con lo que Maven ya tiene:
- Una sola vista de calendario con todos: quién trabaja cuándo, por persona o por hora del día.
- Todas las formas de horario: fijo, elige entre varios, totalmente libre, por turnos que rotan, y «solo horas a la semana» sin horario.
- Para quien no tiene horario: horas esperadas por semana y días esperados, y el calendario muestra cuándo trabajó de verdad.
- Zona horaria de cada persona a la vista.
- Disponibilidad que declara la propia persona (Hubstaff **no** lo tiene; sería ventaja de Maven).

### B. Vigilancia y actividad para quien no está en Cowork

| # | Función | Cómo lo hace Hubstaff | Maven hoy | Tamaño |
|---|---|---|---|---|
| B1 | Capturas fuera de Cowork | Cada 10 minutos, 1 a 3 | **Falta**: la app solo captura dentro de Cowork; pide versión nueva | grande |
| B2 | % de actividad por tramo | Teclado y mouse cada 10 minutos, con color | **En parte** (tiempo sin moverse) | mediano |
| B3 | Programas y páginas por hora | Dos pantallas, por hora del día | **En parte**: Maven ya guarda los datos y los muestra en la ficha del día; falta la vista por hora y para todos | chico |
| B4 | Clasificar programas y páginas | Central / no central / no productivo + 29 categorías, por puesto | **Falta** | mediano |
| B5 | Difuminar y borrar capturas | Por persona; quién puede borrar | **Falta** | chico |
| B6 | Marcado automático | El reloj arranca solo al usar la computadora | **Falta** | mediano |

### C. Análisis (lo que Hubstaff cobra aparte)

| # | Función | Maven hoy | Tamaño |
|---|---|---|---|
| C1 | Uso del tiempo contra la meta del día | **Falta** | chico |
| C2 | Tiempo de foco (sesiones sin interrupción) | **Falta** | mediano |
| C3 | Comparar con el promedio de la empresa y del puesto | **Falta** | mediano |
| C4 | Línea de tiempo con capas (turno, pausas, feriados, reuniones) | **En parte** (barra del día en la ficha) | mediano |
| C5 | Reuniones desde el calendario | **En parte** (Maven tiene Meet y calendario propios) | chico |
| C6 | Remoto contra oficina por red | **Falta** | mediano |
| C7 | Actividad falsa (mouse automático) | **Mejor** con cámara; **falta** sin Cowork | mediano |
| C8 | Avisos que arma la empresa (13 plantillas con su número) | **En parte** (niveles de Argos fijos) | mediano |
| C9 | Resultado del trabajo según la herramienta | **Falta** (Hubstaff solo con GitHub) | grande |

### D. Proyectos, clientes y dinero

| # | Función | Maven hoy | Tamaño |
|---|---|---|---|
| D1 | Proyectos como etiqueta de «en qué estoy» (lo único que usa Kash) | **Falta** | chico |
| D2 | Presupuesto por proyecto y límite por persona | **Falta** | mediano |
| D3 | Tareas: lista, tablero y línea de tiempo; el reloj corre sobre la tarea | **Falta** | grande |
| D4 | Clientes con presupuesto | **Falta** (lo de Kash vive en Backstage) | mediano |
| D5 | Facturas al cliente desde las horas | **Falta** | grande |
| D6 | Facturas de la persona a la empresa | **Falta** | mediano |
| D7 | Gastos con recibo | **Falta** | mediano |
| D8 | Tarifa de cobro al cliente, aparte de la de pago | **Falta** | chico |

### E. Personas y empresa

| # | Función | Maven hoy | Tamaño |
|---|---|---|---|
| E1 | Campos propios en la ficha de la persona | **Falta** | chico |
| E2 | Insignias y rachas | **Falta** | chico |
| E3 | Estado de arranque (quién ya instaló y marcó) | **Falta** | chico |
| E4 | Invitar por link y por archivo | **En parte** | chico |
| E5 | Código de dos pasos obligatorio | **Falta** | mediano |
| E6 | Registro de cambios como reporte | **En parte** (historial en Roles y accesos) | chico |
| E7 | Guardar reportes propios | **Falta** | mediano |

### F. Conexiones

| # | Función | Maven hoy | Tamaño |
|---|---|---|---|
| F1 | Conexión propia (API) y llaves | **En camino** | mediano |
| F2 | Herramientas de tareas (Jira, Asana, Trello…) | **Falta** | grande cada una |
| F3 | Nómina y contabilidad (QuickBooks, Gusto…) | **Falta** | grande cada una |
| F4 | Slack y calendarios | **Falta** | mediano |
| F5 | Conexión para asistentes de IA | **Falta** | mediano |

### G. Lo que no va (decidido)
- **Pagar desde la plataforma** (Wise, PayPal…): Maven no mueve dinero.
- **App silenciosa:** Maven avisa siempre que vigila.
- **Marcar con el celular y sitios de trabajo:** el celular no marca turno ni cuenta horas.
- **Órdenes de trabajo y visitas:** es para cuadrillas en la calle.

---

## Lo que quedó sin poder verse
- Órdenes de trabajo y la factura al cliente por dentro (la ayuda oficial no cargó).
- Aprobaciones y ausencias en pantalla real (están apagadas en Kash y no se prendieron).
- Preguntas que Hubstaff no responde: aprobar varias hojas a la vez, quién aprueba los pedidos de tiempo a mano, y si vacaciones y feriados cuentan para el tope semanal y las horas extra.
