# Revisión de Maven de la A a la Z — 09/12/2026

**Qué es:** una revisión completa del código de Maven (versión `main` del 09/12, commit 14626b865), hecha por diez revisores en paralelo, uno por área. **Solo se leyó: no se cambió código, ni la base de datos, ni nada en producción.** Nada de lo que aparece aquí está arreglado.

**Cómo leerlo.** Gravedad: **GRAVE** (alguien puede ver, borrar o gastar lo que no debe, o se paga mal) · **ALTO** · **MEDIO** · **LEVE**. Certeza: **comprobado en producción** (lo verifiqué en la configuración de la base real, sin leer datos) · **confirmado** (se ve en el código) · **probable** (el código lo sugiere; falta probarlo). Tamaño del arreglo: chico (horas), mediano (días), grande (semanas).

**Totales:** unos 125 hallazgos · 13 graves · 34 altos · el resto medios y leves.

**Dato que cambia la gravedad:** en la base de Kash hoy hay **2 empresas** (comprobado). Por eso los puntos de «se mezcla entre empresas» no son teoría.

---

## 1. Lo urgente (13 graves)

| # | Qué pasa | Dónde | Certeza | Arreglo |
|---|---|---|---|---|
| G0 | **El repositorio de Maven en GitHub es público.** Cualquiera en internet puede leer todo el código, incluidas las reglas de la base de datos, y encontrar estos mismos fallos. Por eso este reporte NO se subió a GitHub. | GitHub `ASM-Media-Group-LLC/maven-crm` (visibilidad: pública) | comprobado | chico (ponerlo privado en los ajustes de GitHub; lo decide el dueño) |
| G1 | **Una puerta del servidor deja entrar a cualquiera.** Unas 25 funciones (bot de WhatsApp, reportes, análisis con IA, tareas automáticas) aceptan cualquier texto que parezca una credencial, sin comprobar que sea una sesión real. | `supabase/functions/_shared/whatsapp.ts:343` (`authorizeCronOrJwt`) | confirmado (lo leí yo mismo) | chico en la puerta, mediano revisar cada función |
| G2 | Por esa puerta, **cualquiera puede publicar mensajes, fotos o documentos en los grupos de WhatsApp** en nombre del bot. | `whatsapp-send/index.ts:628` | confirmado | sale con G1 |
| G3 | Por esa puerta, se puede **robar el código de verificación de WhatsApp de otra persona** y quedar unido a su perfil. | `whatsapp-send-verification-dm/index.ts:80` | confirmado el código; la suplantación, probable | sale con G1 |
| G4 | Por esa puerta, cualquiera puede **dar órdenes al asistente de WhatsApp** (que tiene herramientas) y gastar IA sin control. | `whatsapp-agent/index.ts:9439` | probable | sale con G1 |
| G5 | **Cualquier cuenta con sesión puede leer todos los contactos** (unos 30.000: nombre, usuario, notas, ciudad, link, y el teléfono con los últimos 4 dígitos). Incluye cuentas de creadoras del portal y de chatters. | vista `v_closers_contacts` | **comprobado en producción** | mediano |
| G6 | Por esa misma vista (y `v_agencies`) cualquier cuenta con sesión **podría borrar o cambiar** contactos y agencias. | mismas vistas | **comprobado en producción** que el permiso de borrar y editar está dado; no probé borrar | chico |
| G7 | **Los archivos del chat están en un depósito público.** Cualquier cuenta con sesión puede listar adjuntos, fotos y notas de voz de todos; y quien tenga el link abre el archivo aunque ya se haya borrado el mensaje. | depósito `chat-files` | **comprobado en producción** | grande (depósito privado y links firmados) |
| G8 | **El evaluador de chatters está abierto sin cuenta.** Cualquiera en internet puede listar las sesiones, leer sus mensajes y su configuración (correos de aviso), y cambiar el estado «escribiendo/leído». | reglas de `chatter_sessions`, `chatter_messages`, `chatter_config` | **comprobado en producción** | mediano |
| G9 | **Al marcar salida salta una alerta «Sin señal» de nivel Alto** a la persona y a su jefe, unos 8 minutos después, todos los días. | `argos-vigia/index.ts:186` | confirmado | chico |
| G10 | **Los días trabajados sin horario se pagan en cero**, sin aviso. | `20261206163902_horas_dia_guardado.sql:82` | confirmado | chico |
| G11 | El teléfono completo de los contactos lo ve cualquier «admin», sin mirar de qué empresa es. | `20260529210000_phone_masking_foundation.sql:29` | probable (hay 2 empresas en la base) | mediano |
| G12 | **Hay 4 archivos duplicados de iCloud subidos a GitHub**, uno de ellos una migración de base de datos repetida («… 2.sql») que podría aplicarse dos veces. | `supabase/migrations/20261109010000_salud_incidentes 2.sql` y otros 3 | confirmado | chico |

**Orden que recomiendo:** G0 → G1 (cierra G2, G3, G4 y otros 10 altos de una vez) → G5 y G6 → G8 → G9 y G10 → G7 → G12.

---

## 2. Servidor y seguridad

| Nivel | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| ALTO | Avisos push falsos a cualquier usuario (acepta una credencial sin firma). | `web-push/index.ts:93` | chico |
| ALTO | Ver reportes de negocio de cualquier empresa y sus destinatarios. | `send-report/index.ts:171` | sale con G1 |
| ALTO | Relanzar análisis de llamadas (cuesta IA) y reenviar correos. | `qa-analyze/index.ts:137` | sale con G1 |
| ALTO | Unas 9 funciones de IA (transcribir, analizar imágenes, resumir) se pueden disparar en bucle. | `wa-inbox-transcribe`, `whatsapp-analyze-image` y otras | sale con G1 |
| MEDIO | Borrado anticipado de capturas y audios (hasta 5.000 por llamada). | `storage-retencion/index.ts:72` | sale con G1 |
| MEDIO | Tareas automáticas de Promolog, parrilla y WhatsApp abiertas: gastan y hacen escribir al bot. | 9 funciones `*-tick`, `promolog-*` | sale con G1 |
| MEDIO | El aviso de vuelta del análisis de perfiles no comprueba de quién viene. | `scrape-profile-deep-callback/index.ts:109` | chico |
| MEDIO | «Olvidé mi contraseña» sin límite: sirve para llenar de correos a alguien. | `forgot-password/index.ts:29` | chico |
| LEVE | Claves de entrada de WhatsApp y Telegram viajan en la dirección (quedan en registros). | `whatsapp-ingest:65`, `telegram-ingest:38` | chico |
| LEVE | El servidor web no manda cabeceras de seguridad. | `nginx.conf` | chico |
| LEVE | 16 funciones aceptan llamadas desde cualquier sitio. | `argos-*`, `drive-aporte`, `oficina-doc`… | chico |

**Bien:** no hay claves escritas en el código; las firmas de pagos y de llamadas se verifican; la mayoría de las 135 funciones sí comprueba quién llama.

---

## 3. Comunicación (Cowork, Messenger, Meet, llamadas)

| Nivel | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| ALTO | Borrar un chat 1 a 1 se lo borra también a la otra persona, y se pierde el archivo de borrados que ven los admins. | `20261123124105_posiciones_borrar_conversaciones.sql` | mediano |
| ALTO | Se puede entrar a una llamada privada sin ser parte del chat, sabiendo el identificador de la sala. | `livekit-token/index.ts:128` | chico |
| ALTO | Si no te dejan entrar a una llamada, la pantalla reintenta para siempre con un error técnico en inglés. | `useLiveKit.ts:1906`, `LiveKitCallView.tsx:553` | chico |
| ALTO | Un invitado sacado de una llamada del Messenger puede volver a entrar (falta una tabla que quedó pendiente). | `meet-guest/index.ts:176` | chico (necesita tu OK para la base) |
| MEDIO | «Sacado no vuelve» en Meet se salta con una ventana de incógnito. | `meet-guest/index.ts:233` | mediano |
| MEDIO | La pantalla de llamada se queda cargando para siempre si falla leer el perfil. | `VideoCallPage.tsx:158` | chico |
| MEDIO | Un admin puede tomar control de llamadas privadas ajenas. | `livekit-token/index.ts:164` | chico |
| MEDIO | Cualquiera de la empresa ve quién está dentro de cualquier sala o llamada. | `livekit-moderate/index.ts:187` | chico |
| LEVE | Errores de Cowork en inglés («Only hosts», «Room not found»). | `cowork-session/index.ts:534` y otras | chico |
| LEVE | Colores escritos a mano en grabación y tarjeta de perfil. | `RecordingControl.tsx:186`, `ProfileCard.tsx:38` | chico |
| LEVE | Un link de invitado en un chat 1 a 1 crea la llamada como «de grupo». | `meet-room/index.ts:389` | chico |

---

## 4. Argos, turno y pausas

| Nivel | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| ALTO | Un empleado puede inventar sus propios veredictos «es trabajo» y gastar el tope de IA del día. | `20261119080000_turno_marcar_entrada.sql:206` | mediano |
| ALTO | Cuando alguien ignora avisos, el aviso llega a RR. HH., admins y dueños de **todas** las empresas. | `argos-escalar-persona/index.ts:28` | chico |
| ALTO | «Argos dejó de revisar» y «pasó de $1» llegan a dueños de todas las empresas. | `argos-vigia/index.ts:383` | mediano |
| ALTO | Al cerrar solo un turno olvidado, la pausa del menú queda abierta hasta 12 horas y puede abrir una alerta Grave. | función `vigilar_marcas` | chico |
| MEDIO | La salida olvidada se anota a la hora en que el sistema la cerró, no a la hora en que terminaba el turno. | `vigilar_marcas` | chico |
| MEDIO | Con Argos apagado, las alertas abiertas nunca se cierran. | `argos-vigia/index.ts:133` | chico |
| MEDIO | «Sin señal» se cierra sola pasada una hora aunque la persona no haya vuelto. | `argos-vigia/index.ts:144` | chico |
| MEDIO | El ojo de cámara no tiene tope de gasto (solo si está prendido el modo fino). | `monitor-vision/index.ts:165` | mediano |
| MEDIO | Una cámara que parpadea sube sola a Grave en minutos. | `argos-vigia/index.ts:307` | mediano |
| MEDIO | El tope de gasto no cuenta las llamadas fallidas ni los reintentos, que también se pagan. | `argos-mirar/index.ts:523` | mediano |
| LEVE | Todo usa la hora de Bogotá fija. | varias | grande |
| LEVE | Cualquiera con sesión puede ver las pausas permitidas de cualquier persona. | `argos_pausas_de` | chico |

---

## 5. Roles y accesos

| Nivel | Qué pasa | Dónde | Certeza | Arreglo |
|---|---|---|---|---|
| ALTO | **Se pueden cambiar puestos de otra empresa**: cámara y pantalla, minutos de gracia, «solo navegador», «debe estar en Cowork» y turno. Hace falta conocer el identificador del puesto. | `20261119230000_camara_pantalla_por_puesto.sql:201` (`puede_cambiar_exigencias`) | confirmado | chico (una línea) |
| ALTO | **RR. HH. puede quitarle el Admin a un administrador.** Solo están protegidos el Dueño y los marcados como protegidos. | `20261123062055_posiciones_constructor_delegado.sql:334` | confirmado | chico |
| ALTO | Tres tablas sin candado: cualquier cuenta con sesión, de cualquier empresa, puede **leerlas y cambiarlas** (objetivos y notas del cierre, y exentos del reporte de Hubstaff; llevan nombres de gente de Kash). | `corte_objetivos`, `corte_notas_excluidos`, `hubstaff_reporte_exentos` | **comprobado en producción** | chico |
| MEDIO | Las vistas previas de links compartidos en chats privados las ve cualquier cuenta, de cualquier empresa. | `20261204165042_messenger_tanda_2.sql:139` | confirmado | chico |
| MEDIO | Quien no es Dueño puede cambiar ajustes (salas, gracia, Drive, turno) del puesto que tiene un Admin. | `20261201155139_accesos_revision_arreglos.sql:24` | confirmado | chico |
| LEVE | «Ver como persona»: el Dueño puede ver salas de gente de otra empresa. | `20261201171539_ver_como_persona.sql:46` | confirmado | chico |
| LEVE | Unas 25 funciones de ayuda se pueden llamar sin sesión: dejan averiguar si alguien es dueño, qué permisos tiene o qué turno le toca. | `es_dueno`, `has_permission`, `turno_que_toca`… | confirmado | chico |
| LEVE | Cuatro pantallas sin guardia en la ruta (Roles, Pausas del equipo, Planilla, Mi pago): la base sí bloquea los datos, pero la pantalla se abre. | `App.tsx:538, 579-583` | probable | chico |

**Descartado al comprobar en producción:** una copia de respaldo de leads y las notas de Promolog aparecían sin candado en el código, pero en la base real sí lo tienen.

---

## 6. Horarios, horas y planilla

(La planilla está apagada en Kash; estos fallos importan antes de prenderla.)

| Nivel | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| ALTO | Se pueden pagar los mismos días dos veces si cambia la frecuencia después de aprobar. | `planilla_completa.sql:254` | mediano |
| ALTO | Quien trabaja en dos empresas cobra sus horas en las dos. | `planilla_completa.sql:149` | chico |
| ALTO | Cambio de sueldo a mitad del período: se pierden días o se paga de más; quien entra o sale a mitad cobra el fijo entero. | `planilla_completa.sql:156` | mediano |
| ALTO | Quien se va de la empresa no recibe su último pago (queda fuera del cálculo). | `planilla_completa.sql:144` | chico |
| MEDIO | Bonos y descuentos «una vez» se pierden si la persona no trabajó ese período. | `planilla_completa.sql:218` | chico |
| MEDIO | Un día con revisión pendiente más de 8 días nunca llega a la planilla. | `horas_dia_guardado.sql:67` | chico |
| MEDIO | «Días de revisión» es solo un texto: nada pasa sola la planilla a revisión. | `planilla_base.sql:71` | chico |
| MEDIO | Todo usa la hora de Bogotá. | varias | grande |
| LEVE | Dos personas con permiso pueden subirse el sueldo la una a la otra. | `planilla_base.sql:212` | chico |
| LEVE | «12.500» se puede leer como doce mil quinientos en vez de 12,5. | `lib/planilla.ts:182` | chico |
| LEVE | La moneda siempre sale con «$», también en euros. | `lib/planilla.ts:137` | chico |

**Bien:** los cinco pasos de la planilla no se pueden saltar; nadie se pone su propio sueldo; «Mi pago» muestra solo lo propio.

---

## 7. Correo, calendario, Drive y Oficina

| Nivel | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| ALTO | Quien solo puede **ver** la carpeta de una creadora puede leer su link personal, que deja mover, renombrar, mandar a la papelera y compartir. | `20261104230000_drive_links_subida_publica.sql:40` | mediano |
| ALTO | Cualquiera en internet puede subir archivos (hasta 50 GB cada uno) al depósito de aportes, sin link válido; nada lo limpia. | `20261106030000_drive_aportes_anon_tus.sql:21` | mediano |
| MEDIO | Los eventos de día completo del primer día de la vista no aparecen en el calendario. | `useCalendario.ts:48` | chico |
| MEDIO | El guardado de la Oficina acepta avisos falsos: se puede hacer que el servidor baje cualquier dirección y cambiar el autor. | `oficina-doc/index.ts:371` | chico |
| LEVE | Se puede preguntar por las reglas de correo de otra persona. | `20261209050000_correo_reglas_como_gmail.sql:74` | chico |
| LEVE | Guardar desde la Oficina se salta el permiso «subir» de la Posición. | `oficina-doc/index.ts:735` | chico |
| LEVE | El permiso de guardar dura 3 días aunque se quite el acceso. | `oficina-doc/index.ts:754` | chico |
| LEVE | Una fecha de vencimiento mala deja el link sin vencimiento. | `drive-aporte/logica.ts:170` | chico |
| LEVE | Errores técnicos en inglés al guardar un evento. | `DialogoDeEvento.tsx:117` | chico |

**Bien:** los correos se muestran aislados (no pueden correr código); cada quien ve solo su correo. **Duda:** no encontré el vaciado automático de la papelera del Drive a los 30 días.

---

## 8. Tablero, gente, entrada y menú

| Nivel | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| ALTO | La ficha de una persona en RR. HH. habla de agencia: «Ventas BLU», «Unlock rate», «Modelos», horas de Hubstaff. | `HRPersonCard.tsx:150` | mediano |
| ALTO | Hay tres listas de personas y tres fichas distintas en el menú («Personal», «Empleados Activos», «Directorio»). | `DashboardSidebar.tsx:221`, `App.tsx:542` | mediano |
| ALTO | La página pública `/concept` presenta Maven como herramienta de agencias de creadoras (el código dice que es tu texto original). | `portada/conceptoDatos.ts:77` | chico |
| MEDIO | Al iniciar sesión no se vuelve al link que se abrió. | `ProtectedRoute.tsx:17` | chico |
| MEDIO | El tablero de ventas viejo sigue vivo, con jerga («Ballenas», «Promo lift»). | `Dashboard2.tsx` | mediano |
| MEDIO | Páginas internas abiertas a todo el personal: Design System, Documentación, Roadmap y una página abandonada. | `App.tsx:445` | chico |
| MEDIO | El contador «Avisos de Argos» del tablero nunca pasa de 5. | `CentroDeOperaciones.tsx:539` | chico |
| MEDIO | «Personal» muestra «Sin resultados» cuando en realidad falló la carga. | `HRPersonnel.tsx:64` | chico |
| MEDIO | Tickets carga todo de una vez; pasados 1.000, los viejos desaparecen sin aviso. | `useTickets.ts:126` | mediano |
| LEVE | La página «no existe» está en inglés y saca de la app. | `NotFound.tsx:16` | chico |
| LEVE | Tardanzas en minutos crudos («135 min tarde») y números sin redondear («400s», «216.5h»). | `TableroRRHH.tsx:99`, `HRPersonCard.tsx:173` | chico |
| LEVE | Error en inglés al cambiar la contraseña. | `ResetPassword.tsx:103` | chico |
| LEVE | Colores a mano en tickets, vacaciones y nómina; textos sin tildes en Documentación. | varios | chico |

---

## 9. Apps de escritorio y de teléfono

| Nivel | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| ALTO | **El celular puede marcar turno** si pide la «versión de escritorio» (y el iPad con Safari también): solo se mira cómo se presenta el navegador. Rompe la regla de que el celular nunca cuenta horas. | `20261202205915_celular_no_cuenta_horas.sql:28`, `useTurnoEnCelular.ts:9` | mediano |
| ALTO | La app de escritorio queda en blanco si abre antes de que conecte el wifi, y Argos no manda nada hasta recargar a mano. | `desktop/src/main.js:342` | chico |
| MEDIO | Las ventanas secundarias pueden ir a cualquier sitio externo sin barra de dirección. | `desktop/src/main.js:281` | chico |
| MEDIO | Los enlaces externos se abren sin revisar su tipo. | `desktop/src/main.js:317` | chico |
| MEDIO | La app da cualquier permiso que la página pida. | `desktop/src/main.js:372` | chico |
| MEDIO | La página pública se trata como la app (recibe cámara, micrófono y contraseña guardada). | `desktop/src/main.js:40` | chico |
| MEDIO | Cowork solo comparte la pantalla principal; el segundo monitor no se ve. | `compartirPantalla.js:89` | mediano (decisión tuya) |
| MEDIO | iPhone: se declara «audio de fondo» sin usarlo; Apple suele rechazarlo. | `movil/ios/App/App/Info.plist` | chico |
| LEVE | Se pierde un minuto de datos de Argos si la página estaba recargando. | `desktop/src/apps.js:98` | chico |
| LEVE | Hay dos apps de escritorio con el mismo nombre interno; una parece abandonada. | `escritorio/` y `desktop/` | chico |

**Bien:** las ventanas están aisladas; Windows y Mac salen firmadas; la contraseña guardada va cifrada.

---

## 10. Módulos internos de Kash

| Nivel | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| ALTO | Los teléfonos en la nube no se separan por empresa. | `cloudphone/index.ts:96` | chico |
| ALTO | Finanzas (nómina, facturas, comisiones) no tiene separación por empresa. | `20260618110000_finanzas_rls_gate.sql:15` | grande |
| ALTO | Las páginas internas se abren escribiendo la dirección: el menú las esconde, pero un admin de cualquier empresa entra. | `App.tsx:447` | chico |
| MEDIO | El permiso «Ver teléfonos» une roles por nombre sin mirar la empresa. | `20260718120000_…permission.sql:36` | chico |
| LEVE | Mucho código interno sigue en Maven (unas 75.000 líneas entre creadoras, QA, Promolog, evaluador, finanzas, ventas): candidato a mudarse a Backstage. | `frontend/src/pages/*` | grande |

Como en esta base hay 2 empresas, los tres primeros sí importan hoy. **Bien:** el portal de creadoras está bien separado del equipo; las contraseñas guardadas van cifradas y queda anotado quién las ve.

---

## 11. Salud general del código

| Nivel | Qué pasa | Arreglo |
|---|---|---|
| ALTO | 2.448 colores escritos a mano en vez de los del tema (peores: tablero viejo, scouter, portada, RR. HH.). | grande |
| ALTO | Unos 400 textos con jerga de agencia y 29 títulos en inglés. | mediano |
| ALTO | Archivos gigantes difíciles de mantener: llamadas (3.655 líneas), Cowork (3.599), tablero viejo (2.956), correo (2.676). | grande |
| ALTO | La revisión de tipos está relajada (1.233 «cualquier cosa»); muchos errores no se detectan antes de publicar. | grande |
| ALTO | Sin ninguna prueba: Argos (pantallas), Hoy, Calendario, cobros, aportes. | mediano |
| MEDIO | Unos 170 sitios donde un error se traga en silencio. | mediano |
| MEDIO | Unos 79 archivos (15.800 líneas) que ninguna pantalla usa. | mediano |
| MEDIO | Cinco formas distintas de mostrar duraciones («2h 05m»). | chico |
| MEDIO | El servidor instala dependencias de forma distinta a como se prueban; hay 4 archivos de dependencias a la vez. | chico |
| MEDIO | Dos archivos `.env` subidos (solo llevan claves públicas, pero va contra la regla). | chico |
| MEDIO | Algunas pruebas fallan sin motivo real cuando la máquina está cargada. | mediano |
| LEVE | La cabecera de `STATE.md` dice 14/10 pero tiene entradas hasta el 08/12. | chico |

**Bien:** las 163 pantallas cargan solo cuando se abren; no quedan conexiones en vivo abiertas; hay 553 archivos de prueba.

---

## 12. Lo que no se alcanzó a revisar

- Cómo se ve todo en celular y en pantallas chicas.
- Nada se probó en uso real: todo salió de leer el código (salvo lo marcado «comprobado en producción»).
- Por dentro: el correo completo, el panel de control, la búsqueda del Messenger, la ventanita flotante, la página pública de aportes, los servicios de `infra/` y `servicios/`.
