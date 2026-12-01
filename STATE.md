# Estado del Proyecto — Maven CRM (v3)

> Última actualización: 2026-10-14 · Mantenedor: Alvaro (ASM Tech) · Repo: `ASM-Media-Group-LLC/maven-crm`
>
> Este archivo se actualiza al cierre de cada slice grande. Sirve como
> punto de entrada para cualquier humano o agente nuevo: en una página
> queda claro dónde estamos, qué se decidió, y qué falta.

## Stack y deploy
- 01/12/2026 (Claude, rama argos-barra-carga): en Argos, «cargando» es la barra verde (components/ui/BarraCargando.tsx), no la ruedita; la ruedita queda solo en botones y miniaturas.
- 01/12/2026 (Claude, rama argos-respeta-comida): PAUSAS Y ARGOS (memoria maven-pausas-argos). Una sola fuente: en_pausa / pausa_reglas_de / pausas_abiertas (cowork_breaks + turno_pausas; minutos del DÍA por grupo comida/baño; empresa → modalidad de la Posición → excepción por persona). vigilar_pausas (cron cada min): al vencer avisa a la persona y al supervisor; al vencer el margen marca salida, cierra la pausa y saca de la sala. Kash: comida no pagada, margen 10/5, desconecta. Graves, sin pantalla, fuera de Cowork, argos-vigia, escalar-persona, equipo-vigilante y los avisos de cámara respetan la pausa; el pago respeta «comida pagada». Ajustes → Empresa «Al pasarse de una pausa»; excepción en la ficha de la persona. Migración 20261201205122 aplicada con OK. Banco: supabase/tests/pausas_vigilante.ts. Pendiente: hub_problemas_ahora 1a y argos_actividad_dia (casos) aún no descuentan pausas.
- 01/12/2026 (Claude, rama app-carga-y-tamano): una sola pantalla de carga (components/PantallaDeCarga.tsx: logo + barra verde) también en ProtectedRoute, PermissionRoute y CreadorRosterRoute — ya no queda una rueda sola al abrir («se siente que se trabó»). App de computador abre a 1240×780 («un poco más pequeña»).
- 01/12/2026 (Claude, rama correo-imagenes): Correo — imágenes de internet: se cargan solas con gente conocida (mi dominio, a quien le escribí, quien me escribe seguido y abro —3+—, o «Siempre de este remitente», en localStorage); con desconocidos siguen bloqueadas pero sin ícono roto; y una imagen que no carga se esconde (lib/correo/remitenteConfiable.ts, components/correo/MailBody.tsx). Caso real: el logo de firma de Gmail Workspace de Grace solo carga con sesión de Google de su empresa — no carga en ningún lector fuera de Gmail.
- 01/12/2026 (Claude, rama app-tamano-1300): la app de computador abre a 1300×820 centrada (probado en vivo con el dueño en su Mac de 1512×982; en pantallas chicas se achica al 92 %). publicar-mac.sh firma con el .p12 de ~/.config/maven/firma-mac si el llavero no tiene el Developer ID (así salió la 2.1.2612011338).
- 01/12/2026 (Claude, rama franja-arriba-mismo-tono): app de Mac: la franja de arriba ya no se ve de otro tono. El hueco del semáforo es relleno del riel (no margen) y la franja para mover la ventana lleva panel-unido: los dos pintan el mismo fondo que el menú y el contenido. Windows sin cambios (su overlay sigue #101827).
- 01/12/2026 (Claude): arreglo urgente (PR 351): useCoworkSession usaba verComoActual sin importarlo (PR 349) y la carga de salas de Cowork tiraba error.
- 01/12/2026 (Claude, rama maven-mas-liviano): «Maven pesado» en computadoras viejas: el arranque baja 1,4 MB de JS en vez de 2,2 MB (-36 %). livekit-client ya no entra por perfilDeCamara→perfilDePantalla (PRUEBA_VIGENTE_MS vive en perfilDeCamara) y DiceBear se baja al primer muñequito (lib/avatar.ts, useMunequitos). Guarda: test/rendimiento/arranqueLiviano.test.ts. DECISIÓN DEL DUEÑO: no tocar Realtime, publicación de tablas, sondeos ni avisos de Argos/turno/vigilancia (memoria maven-no-tocar-vigilancia). Pendiente opcional: partir el paquete de idioma (≈1 MB).
- 01/12/2026 (Claude, rama barra-app-estetica): app de computador: la franja de arriba ya no dice «Maven v…» (franja invisible solo para mover la ventana; la versión, al pasar el mouse por el logo del menú). La ventana abre SIEMPRE a 1000×620 centrada (captura del dueño), sin recordar tamaño. Windows se arma solo; PENDIENTE la Mac: desktop/publicar-mac.sh.
- 01/12/2026 (Claude, rama estetica-plana): ESTILO PLANO EN TODA MAVEN (memoria maven-estetica-plana): .estilo-plano en el <main> del AppShell quita fondo/borde/sombra a las secciones .vidrio y section.tarjeta-ficha y la burbuja de los íconos (index.css; excepciones con data-con-tono, flotantes, diálogos y menús). Sin las cabeceras con caja degradada (Cowork, Meet, Correo, Ajustes, Oficina, Expediente…); PageHeader compacto y sin burbuja por defecto. Mismo tono del menú en el contenido y sin línea entre los dos. Números: la FRANJA de Shift en Argos y en el Dashboard (data-con-tono). Sin títulos dobles: en Argos CabezaBloque repiteLaPestana + EnPestanaDeArgos; Dashboard sin «Números de hoy». Shift: una sola fila (buscador · turnos · fecha). PENDIENTE: revisar títulos dobles sección por sección en el resto.
- 01/12/2026 (Claude, rama messenger-whatsapp-extras): Messenger «como WhatsApp» ronda 4 (memoria maven-messenger-buscar). Fijar mensajes arriba (hasta 3; en grupos solo admins del grupo; barrita arriba del chat, toca y salta), Destacados ⭐ (menú del mensaje + pestaña «Destacados» en la lista; la de chats fijados ahora lleva chincheta), «Ver texto» bajo pedido en notas de voz (edge messenger-transcribir: Whisper propio o Groq, se guarda en chat_transcripciones y se paga una vez), «Info» de mis mensajes (leído/entregado con hora), «Nueva difusión» en Nuevo chat (permiso N:msg.difusion por Posición; admin por defecto; listas guardadas en chat_listas_difusion; cada uno lo recibe en su privado). Migración 20261201160719_messenger_como_whatsapp (aplicada en Kash con OK del dueño; fijar y destacar probados en un chat real y deshechos). Lógica: hooks/useExtrasDelChat.ts.
- 01/12/2026 (Claude, rama accesos-solo-organigrama): accesos «como BLU» terminados. (A) «Su equipo» lo decide SOLO el organigrama (posicion_persona_en_alcance; se quitaron las reglas viejas de equipos) y (B) sin bloqueos sueltos por persona (tiene_funcion ya no mira denegadas; el editor de la persona ya no los ofrece): migración 20261201164317 aplicada, 0 personas activas afectadas. (C) «Ver como esta persona» (solo el dueño, botón de ojo en Ajustes → Posiciones → Personas): su menú, permisos, alcance y salas de Cowork; banner ámbar «Volver a ser yo»; la base corre todo en SOLO LECTURA con la cabecera x-maven-ver-como (pgrst.db_pre_request = ver_como_pre_request), las funciones del servidor y subidas se bloquean en el cliente. Migración 20261201171539_ver_como_persona aplicada con OK. Las listas pueden mostrar más filas de las que esa persona ve (como BLU).
- 01/12/2026 (Claude, rama drive-creadora-menu): link de la creadora (/aportar): el menú «+ Nuevo» quedaba DEBAJO de una capa invisible y transparente (no se podía elegir nada) → ahora sólido y se cierra tocando fuera (data-menu-nuevo / data-boton-nuevo); botón «Elegir» visible + «Elegir todo»; arrastrar archivos/carpetas encima de una carpeta los mueve (TIPO_MOVER en GrillaDeArchivos). Probado en /harness.html?ver=link-creadora.
- 01/12/2026 (Claude, rama telefono-bonito): teléfono en una sola pieza: la barra de arriba va pegada de lado a lado con línea fina (ya no flota) y se esconde con un chat abierto, como WhatsApp (marca data-chat-abierto en <html>, la pone MessengerPage); la lista de chats sin margen ni tarjeta; el aviso «Instala Maven en tu teléfono» es una sola fila con «Cómo» que despliega los pasos.
- 01/12/2026 (Claude): función de Posición «Sumar personas a otros Coworks» (N:cowork.sumar, Cowork → Salas): con ella, quien aprueba un acceso suma a alguien de su alcance a otro Cowork sin sacarlo del suyo (regla de un solo Cowork se salta solo en esa operación). Migración 20261201160513_cowork_sumar_personas aplicada; prendida (con OK del dueño) en «Chatter Supervisor» y «Operations Sales». Textos visibles en lenguaje empresarial, sin jerga de agencias (memoria maven-lenguaje-empresarial).
- 01/12/2026 (Claude): 5 arreglos de la revisión independiente de accesos (migración 20261201155139_accesos_revision_arreglos, aplicada con OK): sumar Posición ya no libera lo «quitado»; candado y registro a «Todas las salas»; es_dueno atado a la empresa; organigrama sin escaladas (grupos con admin/RR. HH./dueño solo los mueve el dueño, nada debajo del grupo propio); con el interruptor, la RLS de cowork_rooms/asignaciones filtra y el edge revisa updateRoom/closeRoom/asignarSala y la entrada como anfitrión. ~70% similar a Infloww/BLU → falta: quitar reglas viejas de equipos, bloqueos sueltos y «Ver como».
- 01/12/2026 (Claude): accesos etapa 3: interruptor por empresa «Cowork obedece los accesos» (Ajustes → Empresa, APAGADO). Prendido: cowork_posicion_ver_sala, cowork_puede_supervisar y join_room (edge cowork-session) solo dejan las salas de cowork_salas_visibles; el tablero del supervisor muestra solo esas. Apagado: todo igual (funciones viejas en *_antes). Migración 20261201044049_cowork_obedece_accesos aplicada en Kash con OK del dueño. Antes de prender: crear áreas, ponerlas a cada Cowork y dar salas/«Todas las salas» en las Posiciones.
- 01/12/2026 (Claude): accesos etapa 2 «como BLU»: área de cada Cowork/sala (Ajustes → Empresa), «Todas las salas» y base por Posición (pestaña Cowork de la ficha), y lo extra por persona con fecha de fin (editor de la persona). cowork_salas_visibles(persona) calcula lo que ve. Migración 20261201042740_cowork_accesos_asignados aplicada en Kash con OK del dueño. AÚN NO lo obedece Cowork (etapa 3). Pendiente: crear áreas de Kash y ponerlas a cada Cowork.
- 01/12/2026 (Claude, rama marco-unido): Maven en UNA SOLA PIEZA (memoria maven-marco-unido): el menú va pegado a la izquierda con una línea fina (Sidebar variant="sidebar") y el contenido llena el resto (.panel-unido, sin esquinas/borde/espacio negro); el Messenger ya no tiene tarjeta propia en computadora. Fondo azul marino desde el <head> (sin destello blanco al abrir). App de escritorio: abre la primera vez a 1200×780 centrada y después recuerda tamaño/lugar/maximizada (ajustes.json → ventana). Windows se arma solo al llegar a main; PENDIENTE la Mac: correr desktop/publicar-mac.sh en la Mac del dueño.
- 30/11/2026 (Claude, rama messenger-buscar-todos): Messenger «como WhatsApp» (ver memoria maven-messenger-buscar). Buscar encuentra chats (de cualquier pestaña, archivados incluidos) y, aparte, «Contactos»: toda la gente de MI empresa con la que nunca hablaste (nunca otras agencias); tocar abre el chat listo. Se quitó la sección «Contactos» fija de la lista. Botón de arriba «Nuevo chat» (pages/messenger/NewChatModal.tsx): lista A–Z con «Nuevo grupo» arriba → elegir gente (chips) → nombre, foto, descripción y «Solo los administradores pueden escribir» (msg_permission). Pantalla como WhatsApp: sin la cabecera grande «Messenger» (el lápiz «Nuevo chat» va arriba de la lista) y la ficha de la derecha (silenciar, archivar, archivos) cerrada de entrada: se abre tocando el nombre o el botón de ficha, y se recuerda. Ninguna opción se quitó. Sin migración.
- 30/11/2026 (Claude, rama messenger-panel-rapido): «Argos es el mero mero». El inicio (Centro de operaciones) arma sus números como «Control del turno»: la cabecera sola y los números en su tarjeta de vidrio (título chico con ícono redondo); «Ahora mismo» y «Cowork y Messenger hoy» como «Calidad del turno» (nombre adentro a la izquierda, cifras a la derecha, rejilla de 7; components/centro/NumerosEnFranja.tsx). El panel rápido de chats (nube del menú y del muelle, components/messenger/ChatsPanel.tsx) plano como la lista grande (#330): sin bloques grises en lo no leído (rayita + nombre fuerte + número), avatares de 40 px, grupos en gris suave, pestañas en la píldora de Shift. La página de cada cifra (/hoy/…, pages/hoy/CifraDeHoy.tsx) con la cabecera de Cowork en tarjeta, la descripción en un renglón y las cifras en UNA píldora que se desliza (components/ui/PildoraDeslizable.tsx: flechas ‹ › y borde que se desvanece), el número y Horarios fijos a la derecha: ya no rebota. «Quién está bajando» con la cabecera de Argos.
- 30/11/2026 (Claude): accesos «como BLU e Infloww» (ver memoria maven-accesos-decisiones). Etapa 1: organigrama de GRUPOS anidados (grupos_empresa, personas_grupo; «su equipo» suma la gente de los grupos de abajo vía persona_debajo_de en posicion_persona_en_alcance). Pestaña «Organigrama» en Ajustes → Posiciones. Migración 20261130220832_organigrama_grupos aplicada en Kash con OK del dueño (8 grupos sembrados desde los equipos). Pendiente: etapa 2 asignar áreas/grupos/salas + «Todas las salas», etapa 3 Cowork lo obedece, etapa 4 quitar bloqueos sueltos.
- 30/11/2026 (Claude, rama meet-como-zoom): llamadas con externos como Zoom. (1) Entrada única en /unirse y /entrar (pages/meet/EntradaComoZoom.tsx): «Abrir en la app de Maven» / «Entrar desde el navegador» + «Recordar mi elección»; el botoncito de arriba ya no sale en esos links. (2) Con cuenta de Maven de la agencia del link se entra con la cuenta, sin escribir el nombre (edge meet-guest → memberLink); el invitado escribe su nombre una vez y se recuerda. (3) Ventanita: quien habla (o la pantalla) arriba y fila de caras con todos (tú primero, sin tapar), «+N» abre la vista completa; avatar proporcional al recuadro. Banco: /harness.html?ver=miniatura[&pantalla=1]. (4) Modo liviano automático por trabas (lib/equipoForzado.ts: 2 de 3 minutos con lag ≥ 300 ms o ≥ 3 trabas → calidad media, sin fondo en esa llamada, sin vidrio/animaciones; se apaga solo tras 10 min tranquilos), chip «Modo liviano» con X; llamada_salud guarda cpu_equipo_pct, cpu_app_pct y liviano. Medido 24–30/11: 15 personas con trabas en ≥ la mitad de los minutos; Maven usa 2–3 GB en equipos grandes (PENDIENTE: buscar qué crece en memoria durante el día). PENDIENTE: idioma de la ventana de la app cuando el equipo está en inglés y no hay idioma guardado.
- 30/11/2026 (Claude, rama nas-descarga-rapida): Drive lento al bajar = el túnel Tailscale mini ↔ puerta (~10 MB/s por conexión; disco 193 MB/s, subida de la mini 281 Mbps). En Chrome/Edge de computador un archivo ≥ 64 MB baja en 4 pedazos a la vez directo al disco por el panel de descargas (lib/drive/descargaEnPartes.ts, useDescargasZip → bajarUno; Drive, visor y Contenido de la creadora): ~2½ veces más rápido. Safari/teléfono igual que antes. PENDIENTE (Jhon): acelerar el túnel — un solo Tailscale en la mini, misma versión, BBR/buffers/UDP GRO en la puerta; pasos y mediciones en infra/nas-drive/TUNEL-LENTO.md.
- 30/11/2026 (Claude, rama link-creadora-drive): el link personal de la creadora (/aportar) como Google Drive (docs/link-creadora-drive.md): secciones Mi carpeta · Recientes · Favoritos · Del equipo · Compartido · Papelera, «+ Nuevo» (archivos, carpeta, carpeta nueva), arrastrar a cualquier parte, cuadrícula/lista, buscar, ordenar, elegir varios (zip, mover, favoritos, papelera de 30 días), visor a pantalla completa, nota por tanda con aviso al equipo y comentarios, estado Subido→Visto→Edición→Publicado, compartir por carpeta ver/subir con vencimiento, espacio usado, claro/oscuro. Videos con copia 720p del NAS (infra/nas-drive/vistas.mjs, op «vista»). En Maven: TandasEnElDrive en el Drive y en Contenido (nota, comentarios, estado). Migración 20261130200156_link_creadora_drive. Banco: /harness.html?ver=link-creadora[&tema=claro]. Migración aplicada en Kash con OK del dueño. PENDIENTE: desplegar server.mjs + vistas.mjs en la mini (reiniciar ai.maven.nas-drive) y la edge drive-aporte.
- 30/11/2026 (Claude, rama posiciones-ficha-horarios, parte 1 de 3): Ajustes → Posiciones = tarjetas tipo Cowork (gente, chips Con Argos · Elige horario · Solo navegador · No marca horas · RR. HH.) y una FICHA por Posición con pestañas Resumen · Gente · Horario y jornada · Monitoreo · Permisos · Drive (components/posiciones/PestanasFicha.tsx). Lo de Empresa por puesto (cámara/pantalla, Cowork, navegador, gracia, turno, área, Drive) también vive en la ficha; «Aplicar» sigue igual para permisos/pausa/jornada. Buscador de permisos. Migración 20261130182627_posiciones_ficha (aplicada en Kash con OK del dueño): permiso «Es de RR. HH.» (N:rrhh.es; es_rh acepta el nombre viejo o el permiso), deshabilitados fuera de argos_vigilables, nivel de mando visible y editable por el Dueño (role_groups). Datos aplicados en Kash con OK del dueño: Finanzas no marca horas; Closer externo y Operations Sales marcan y sin Cowork; Marketing marca (Alvaro René); avisos a Jackeline (marcar) y Andrea (revisar a Alejandra). PENDIENTE parte 2: editor de horario por persona (1..N horarios con almuerzo, cambios temporales, pedidos, intercambios, precedencia Persona › Posición › Empresa); parte 3: ausencias del #267 de Codex. Grace: almuerzo 1 h y RR. HH. cuando esté el editor.
- 30/11/2026 (Claude): Maven vuelve a actualizarse solo con el Supervisor Hub conectado (las salas `cowork_hub_…` ya no cuentan como llamada en lib/llamadaActiva.ts; Meet y Cowork sí, se espera a colgar). Las manos levantadas de Cowork vencen a las 12 h (lib/manoVigente.ts): el «4» del menú eran manos del 12/10–18/11. Con OK del dueño se marcaron como leídos sus 15.357 avisos viejos (antes del 30/11). La campanita queda como está (decisión del dueño).
- 30/11/2026 (Claude, rama claude/llamadas-audio-miniatura, trae el #289 de Codex sobre el #317): una sola salida de audio por pista remota (RoomAudioSink; los recuadros y la miniatura ya no montan otra), «Activar sonido» si el navegador bloquea el audio, y en Meet/llamadas directas el video (cámara y pantalla) baja tras 2 mediciones de congestión y vuelve con red estable (lib/prioridadDeVoz.ts); en el teléfono nunca sube de 720p. PENDIENTE: medir el audio con dos equipos y red real.
- 29/11/2026 (Claude, rama claude/telefono-pulido): el teléfono (<640 px, escritorio igual): filas de Shift en tarjeta de 3 renglones (nombre completo, subtítulo a lo ancho, barra), números con nombre corto y 2 renglones, píldoras con nombre en la cabecera de Argos, «En vivo» junto al título del inicio, «Quién está bajando» sin cortar, hueco de la burbuja del Messenger (--muelle-hueco en Page y la lista del Correo), lista del Correo pegada a su espacio. PENDIENTE: el «2 correos y hueco vacío» no se reprodujo en el banco; confirmar en producción.
- 29/11/2026 (Claude, rama claude/campana-estetica): la campana de avisos con la estética de Cowork: panel de vidrio de 26rem (máx. ~70 % del alto, scroll propio), «Notificaciones» + cuántas sin leer, «Marcar todo como leído» en píldora fina, fichas Todas · Argos · RR. HH. · Menciones (solo si separan algo), «Pendientes del equipo · 2» plegable con filas finas, avisos en filas planas (components/notifications/PiezasAviso.tsx: ícono del módulo en círculo de color, puntito de sin leer dentro, «hace 6 min · RR. HH.» de lib/cuandoAviso con AM/PM), «Ver todas» en píldora; en el teléfono (≤ 640 px) hoja desde abajo con rayita y botones de 44 px. /notificaciones con las mismas filas en tarjeta. Banco: /harness.html?ver=campana[&estado=vacio|solo][&tema=claro][&idioma=es].
- 28/11/2026 (Claude): llamadas al instante. El botón del micrófono cambia al tocar (lib/microAlInstante.ts: toques seguidos se juntan, si falla vuelve y avisa); quien entra callado deja el micrófono publicado y silenciado desde la entrada; el re-pedido tras 1 min callado queda solo en Cowork; pantalla encendida en la llamada (Wake Lock). En el teléfono (lib/telefonoEnLlamada.ts): cámara 720p, ruido apagado por defecto, sin fondos. Tiempos `mic_ms`/`entrar_ms` en llamada_salud.datos; robot scripts/robot-llamadas; prueba con gente en docs/llamadas/prueba-con-gente.md.
- Pendiente: la prueba con gente en iPhone/Android/app (no se probó en equipos reales).
- 29/11/2026 (Claude, rama claude/meet-estetica): portada de Meet con la estética de Cowork (cabecera única con ícono redondo, «Nueva reunión» + «Agendar» en píldora, entrar con código tras la línea fina; cada reunión en tarjeta de Cowork con «Eres el anfitrión · creada hoy, 3:40 PM», línea fina y «Entrar →»; Terminar en el ⋯). Arreglos: fallo de la lista ≠ vacío (reintentar), estado vacío y de carga, nombre largo sin cortar, Agendar dice si el enlace se copió y para cuándo. Sale del contrato viejo (Page + PageHeader). Banco: /harness.html?ver=meet[&estado=vacio|error|cargando].
- 29/11/2026 (Claude, rama claude/ajustes-estetica): Ajustes con la estética de Cowork (Mi cuenta, Administración, Recursos, Empresa, Posiciones, Notificaciones): cabecera única con el PageHeader dentro, cada sección en tarjeta (components/ajustes/PiezasAjustes.tsx), listas en paneles con líneas finas, controles del mismo tamaño; errores crudos → mensajeAmigable. Solo presentación. Banco: /harness.html?ver=ajustes&p=empresa|posiciones|permisos|cuenta|notif. PENDIENTE: «API keys», «Design System», «Docs», «Roadmap» siguen en inglés fijo en Settings.
- 29/11/2026 (Claude, rama claude/correo-estetica): Correo con la estética de Cowork: cabecera compacta (ícono redondo, título grande, gris; píldoras finas + Redactar), los 3 paneles en una tarjeta de vidrio con líneas finas, filas planas (no una tarjeta por correo), carpetas y etiquetas en píldoras de 36 px, fechas con hora al leer y pesos «4,9 MB». Errores con mensajeAmigable (página, adjuntos, etiquetas, firma, redactar). Banco: /harness.html?ver=correo[&abrir=1][&tema=claro]. Sin columna de carpetas (<1024 px) las carpetas Y las etiquetas van en una píldora «Recibidos ▾» al lado del buscador (antes fichas cortadas a media palabra y sin etiquetas en el teléfono).
- 29/11/2026 (Claude, rama claude/dashboard-estetica): el inicio del dueño (Centro de operaciones) con la estética de Cowork y Shift: cabecera única con los números en franjas de Shift (cada casilla abre su pantalla), Salas como tarjetas de Cowork, Puntualidad/Tiempo en paneles con líneas finas, Salud y NAS con la misma cabecera; números humanos («7½ h», «+47 min»). Banco: /harness.html?ver=centro. PENDIENTE: MiTablero y TableroRRHH (otros roles) aún con el estilo viejo.
- 29/11/2026 (Claude, rama claude/persona-estetica): ficha de la persona (/hr/expediente) con la estética de Shift y la cabecera de Cowork: una franja de 7 números (cada uno abre su explicación), UNA fila de pestañas (Resumen · Lo que pasó · Por hora · Pago · Avisos · Apps), resumen y Argos en paneles con líneas finas y colores de la leyenda (components/hr/PiezasPersona.tsx). Arreglos: horario de arriba = el de Shift / el de ese día; capturas del mes por páginas (antes solo las 1000 más nuevas). Banco: /harness.html?ver=persona.
- 28/11/2026 (Claude, rama claude/shift-arriba-compacto): cabecera de Argos → Shift compacta en 3 líneas (components/hr/CabezaShift.tsx): título + «‹ Hoy · sáb 28 ›» + calendario + lupa («/»); los 5 números en una franja; pestañas + menú «Turno ▾» (con Mejores/Peores adentro) + Filtrar. Banco: /harness.html?ver=shift. Solo presentación.
- 29/11/2026 (Claude, misma rama): Shift con «elige entre varios» usa el horario elegido para grupo, ficha de turno, subtítulo («PM · 4:00 PM – 12:00 AM») y tarde (tolerancia del tipo); el rato pasada la medianoche del PM de ayer ya no elige el AM de hoy (lib/turnoTabla → horarioEfectivo, turnoDeLaFila). Turno por defecto solo hoy (turnoPorDefecto). Fichas de turno en la fila de vistas; el orden pasa al Filtrar (popover de fichas / hoja abajo en el teléfono, + tipo de horario); cabecera sin panel oscuro. Si tipos_de_horario_de falla, Shift lo avisa. PENDIENTE: no se pudo confirmar en producción por qué el 28/11 salían como Fijo (la RPC responde bien como dueño; ¿bundle viejo del PWA o fallo puntual?).
- 29/11/2026 (Claude, misma rama, 2.ª tanda): «Control del turno» en 2 filas (día | buscador + píldora [turnos | Filtrar]); los números son las vistas; cada turno es un marco con sus cifras (pesadas por tiempo, promedioPesado) y sus filas; avance de fila sin caja (anillo, horas redondas); quien sigue pasada la medianoche en el turno de ayer sale con la fila de ese turno (esColaDeAyer, useTurnoTabla). Inicio de Hoy espera los tipos de horario.
- 29/11/2026 (Claude, misma rama, 3.ª tanda): «Vino» = marcó entrada (conectado sin marcar = chip ámbar); horas = pagadas (pestaña Pago) sobre las del turno; quien no registra horas sale en gris y fuera de las cuentas (lib/turnoTabla → resumenShift, igual en fila, grupo y arriba). Marcador de fila sin anillo, con tope 100 % y «+½ h» de más. Migración 20261129062836_argos_turno_pagos.sql aplicada en Kash con OK del dueño.
- 29/11/2026 (Claude, misma rama, 4.ª tanda): una sola lista (sin grupos AM/PM: la eligen las fichas y el filtro); renglón «Calidad del turno» (pantalla, cámara, atención) en la misma rejilla de 7; leyenda a la derecha; sin internet en gris rayado y aviso de Argos en rojo; tema claro con todo el color.
- 29/11/2026 (Claude, misma rama, 5.ª tanda): un solo marcador por fila para todos los estados (pastilla + renglón chico: %, Empieza, No vino, No llega, Libre, Conectado); el nombre siempre se ve (marcas como puntitos con explicación, ficha de horario en el 2.º renglón); «Calidad del turno» con el tamaño de etiqueta de los números.
- 29/11/2026 (Claude, rama claude/shift-persona-pulido): Shift: Pantalla/Cámara/Atención se eligen como los números (ordena peor→mejor y la fila dice «Pantalla 82%»), casilla elegida igual en todas (CASILLA_ELEGIDA); barra y leyenda salen de la misma tabla (PiezasShift → COLOR_FRANJA/LEYENDA_FRANJA, + «Pausa», test coloresShift). Ficha: nombre/foto y números de hoy desde la fila de Shift sin esperar al mes; comida y baño con sus horas («12:31 – 1:02 PM (31 min)»); barra de avance y pastilla del mismo nivel.
- 29/11/2026 (Claude, rama claude/argos-estetica): TODO Argos con la estética de Shift y la cabecera de Cowork (Presencia, En vivo, Estado, Revisión de RR. HH., Revisar flexibles, Ajustes): piezas comunes en components/hr/PiezasArgos.tsx (marco, cabecera de bloque, franja de números que filtra, píldora, fallo/vacío, paginación); colores = leyenda de Shift. Arreglos: frases de la voz en Ajustes salían vacías, horas en español fijo, «2 h 49 min» → horas humanas. Banco: /harness.html?ver=argos&t=<pestaña>. PENDIENTE: los chips de casos («YouTube · 2 h 22 min») salen de la plantilla global minutosEnHoras de lib/i18n.
- 28/11/2026 (Claude): `npm run antes-de-subir` corre lo mismo que la guarda de GitHub (suite entera, filtro, tsc contra origin/main, build) y repite solos los archivos que se caen por carga. Obligatorio antes de cada push (CLAUDE.md / AGENTS.md). vitest.config permite el node_modules enlazado de los worktrees (ya no falla videocall en local).
- 28/11/2026 (Claude, rama claude/errores-obvios): 8 errores a la vista. La llamada entrante y la ventanita se tocan aunque haya una ventana/menú abierto (lib/llamadaSiempreClicable.ts). Errores en palabras de persona (lib/mensajeAmigable.ts) en turno, Casos, Oficina, Ajustes, Cowork y Meet + aviso de respaldo para mutaciones sin onError (MutationCache en App.tsx, lib/avisoDeRespaldo.ts). Salida/«Sí, sigo» sin doble toque. Shift en el teléfono (buscador abajo, días deslizables). Menú «Horarios» → /hr/horarios-equipo (las 3 rutas viejas redirigen). «Hoy» en Bogotá en formularios (hoyBogota de lib/diaBogota, 24 lugares; Scouter sigue en UTC como su servidor). Meet ya no dice «copiado» si falló. Acciones de campana/hilo visibles en táctil.
- PENDIENTE (#2): ~180 avisos más muestran e.message crudo (InboxPage, useRoles, Telegram, Promolog, Parrilla, WhatsApp…): cambiarlos a mensajeAmigable(e, texto) poco a poco.
- 28/11/2026 (Claude): «Pendientes del equipo» ya no flota sobre la página (tapaba Shift y en el teléfono se quedaba mal): vive dentro de la campanita de avisos, suma al número rojo y se lista arriba de los avisos.
- 28/11/2026 (Claude): Tipos de horario (docs/horario-flexible.md): Fijo (todos hoy, sin cambios) · Elige entre varios (cuenta el horario que ya empezó al marcar) · Full flexible (nunca tarde ni falta), por Posición o persona, con máximo semanal, tope diario y «muy tarde». Permiso «Decide sobre horarios flexibles», bandeja Argos → Revisar flexibles (Bien · Tarde · Rechazar horas, avisa a la persona; lo no decidido no se paga) y en Ajustes → Empresa los minutos antes para marcar y la tolerancia para contar tarde (15 y 5 por defecto).
- 28/11/2026 (Claude): migración 20261129023603_tipos_de_horario.sql aplicada en Kash con OK del dueño el 28/11/2026 (parchea argos_gracia_calculo por texto; se detiene si no coincide). PENDIENTE: Chatters + Brainer, Daniel, Vanessa → «Elige entre varios» 8–16 y 16–24, lunes a domingo.
- 28/11/2026 (Claude): la Pausa ya no depende de estar en una sala de Cowork. Los supervisores (Hub, sin sala) no tenían ninguna pausa guardada: el botón no hacía nada y Argos les marcaba salida a los 20 min al irse a comer. Ahora la tarjeta del turno, sin Cowork abierto, la guarda directo (cowork-session startBreak sin sala) y apaga cámara/pantalla. Migración 20261128231407_pausa_sin_sala.sql (session_id opcional) aplicada en Kash con OK del dueño.
- 28/11/2026 (Claude): Shift → botón «Filtrar»: situación de ahora (trabajando, comida, baño, sin cámara/pantalla, sin internet, desconectado, ya salió), área y posición; varias a la vez; quien tiene dos posiciones sale en las dos. Áreas nuevas en Ajustes → Empresa (cada empresa crea las suyas; empiezan vacías). Migración 20261128065835_areas_de_la_empresa.sql aplicada con OK del dueño. Pendiente: HR crea las áreas de Kash y le pone área a cada posición.
- 27/11/2026 (Claude, PR 295): Shift → al abrir a una persona, «Lo que pasó en su turno»: la raya grande y una línea por cada pedazo de color (comida, baño, sin cámara, sin internet, avisos) con hora y duración; mouse encima ilumina el pedazo. Arreglado «1 warnings».
- 27/11/2026 (Claude, PR 295): la ficha de la persona muestra la misma lista «Lo que pasó en su turno»; pestañas de una palabra (Resumen · Por hora · Pago · Avisos · Apps). Se trajo PR 302 (gracia única) a esta rama: ya no sale «Sin cámara 0 de 0» lleno de amarillo.
- 27/11/2026 (Claude, PR 295): «Activos ahora» = en su turno en este momento, también en comida, baño o pausa (antes solo quien estaba trabajando con cámara y pantalla).
- 27/11/2026 (Claude, PR 295): Shift → cada vista con su número (Activos ahora 15…); «No vinieron» = la tarjeta y la vista cuentan igual; buscador arriba a la derecha; el filtro de horarios es ahora Todos · AM (8–16) · PM (16–24) · Madrugada (resto), por hora de entrada. Pendiente: que cada empresa/Posición defina sus jornadas.
- 27/11/2026 (Claude, PR 295): Shift marca en amarillo (sin descontar) a quien come fuera de su hora obligatoria (PR 307). Migración 20261127191943_argos_comida_fuera_de_hora.sql aplicada con OK del dueño.


- 2026-11-26: app de escritorio: la ventanita flotante del Hub caía sobre la barra que mueve la ventana; sus botones no respondían y arrastrarla movía toda la app (video de Daniel Ospina). Clase `sin-arrastre` (no-drag) en PersistentCallProvider. Y «Ver en ventanita» en el recuadro de cada chatter (al pasar el mouse; su pantalla, sin sonido, una ventanita encima de todo).
- 2026-11-26: Posiciones con jerarquía (decisiones de Alvaro): nadie cambia la posición que ocupa; solo el Dueño da «Admin»; nadie asigna una posición de mando que él tiene (HR solo asigna las de abajo). Triggers en `20261126203000_posiciones_candados_jerarquia.sql` (PENDIENTE aplicar en Kash con OK). En Usuarios, el menú gris de rol pasa a «Asignar posición».
- 2026-11-26: el cuadro «NAS caído» ya se cierra con la X (cada persona el suyo, no vuelve en esa misma caída); la franja roja de arriba se queda mientras siga caído.
- 2026-11-26: Hub de supervisores: ahora se ven las pantallas ENTRE supervisores (antes solo admins; a los demás les salía un recuadro negro que se quitaba solo). La pastilla propia dice «Estás compartiendo tu pantalla». Ojo ancho de banda si comparten muchos a la vez.
- 2026-11-26: baño = 10 min EN TOTAL por turno. La pantalla de la persona restaba dos veces lo ya usado (el servidor ya manda lo que queda): Breiner con 7:49 usados veía −5:43 y «Excediste» al entrar. Corregido en CoworkParticipantView (el tablero del supervisor ya estaba bien).
- 2026-11-25: «Nuevo cliente» de verdad (edificio): alta con lo básico, ficha que Maven le pregunta a Alvaro con botones (dinero solo Alvaro), «Activar» con candados (ficha completa, setup pagado/regalado, contrato) e invitación al Dueño con enlace copiable; pausar/reactivar/extender prueba; página `/crear-contrasena`. Migración `20261125120500_nuevo_cliente` + edge `plataforma` (solo edificio). Al fundir: aplicar árbol, publicar `plataforma` en el edificio y Deploy en Dokploy. Pendiente: Resend del edificio, reloj prueba→gracia→pausa, cobro por link de Stripe, aislamiento antes del 2.º cliente.
- 2026-11-24: PR264 (puerta + panel del dueño) en main. El árbol del edificio no entró: `20261119210000_arbol` y `20261120090000_cobros` repetían el número de migraciones de Kash y el «aplicar» las daba por puestas. Renumeradas a `…210500`/`…090500` + guarda que lo impide. Pendiente: aplicar árbol, llave Kash, invitar a rusin24, variables en Dokploy.
- 2026-11-24: PR283 en main; reconexión/presencia, carga diferida, chat/medidor, caché privada, Auth y vigilantes corregidos. Web y funciones publicadas verificadas a las 06:57 UTC; 4.530 pruebas y tres guardas aprobadas.
- Informe/PDF en `docs/audits/`; simulacros en `docs/auditorias/infraestructura-2026-11-24/`: 33 conexiones favorable, 165/330 no aprueban con SFU de 2 CPU y generador compartido; no certifica Miami (4 CPU) ni Maven completo.
- Pendientes antes de ampliar: prueba con generador separado y equipos Mac/Windows, actualización compatible LiveKit/Egress/TURN, restauración de respaldos y aislamiento de organizaciones del edificio. KASH permanece en base separada.

| Pieza | Decisión actual |
|---|---|
| Frontend | Vite + React 18 + Tailwind 3 + shadcn/ui |
| Backend | Supabase (Postgres + Auth + Storage + Edge Functions Deno) |
| IA | Groq (`api.groq.com/openai/v1`) — migrado: Lovable AI Gateway → MiniMax → Groq |
| Video | LiveKit (`LIVEKIT_URL` env, self-hosted o cloud) |
| Email | Resend (sólo para invitaciones de calls hoy) |
| Deploy | Dokploy → `ASM-Media-Group-LLC/maven-crm`, branch `main` |
| Build | `npm run build` → `dist/` (Dockerfile multistage con nginx) |

## Layout del repo (post-split)

```
frontend/         ← UI (Vite + React)
  index.html
  src/
  public/
supabase/         ← backend (Edge Functions + migrations)
  config.toml
  functions/      ← deno edge functions
  migrations/     ← SQL migrations (auto-aplican vía GitHub Integration)
servicios/        ← reservado para microservicios futuros (vacío)
dist/             ← build output, lo sirve Dokploy
.claude/          ← config local (launch.json para preview)
+ configs en root (vite, tsconfig, tailwind, etc.)
+ Dockerfile + nginx.conf en root
```

> Nota: el directorio `backend/` que existió brevemente se removió porque
> la GitHub Integration de Supabase escanea `supabase/` en la raíz por
> convención. El intento previo con un symlink `supabase` → `backend/supabase`
> no fue seguido por la Integration (escanea via GitHub API, ve el modo
> 120000 de symlink y lo ignora). El "split en 3 dominios" sigue siendo
> visible: `frontend/`, `supabase/` (backend), `servicios/`.

## Áreas funcionales

### ✅ Completadas (UI funcional)

- **Cowork** — visible en sidebar (MENÚ), permission-gated. Backend (LiveKit) ya wired.
- **Settings** — vertical tab rail con Mi cuenta / Proyecto MP / Administración / Recursos.
- **Permisos por rol** — modal con módulos agrupados, copiar de otro rol, herencia padre↔hijo.
- **Migración de IA** — `ai-sales-chat` y `supercontact-ai` corren contra **Groq** con env vars `GROQ_API_KEY`, `GROQ_BASE_URL` (default `api.groq.com/openai/v1/chat/completions`), `GROQ_MODEL` (default `llama-3.3-70b-versatile`), `GROQ_VISION_MODEL` (default `meta-llama/llama-4-scout-17b-16e-instruct`, sólo para `analyze_image` de SuperContacts).

### 🟡 En migración desde `kash-call-qa`

#### Scouter Assist (`/scouter-assist`)

| Subtab | Estado | Notas |
|---|---|---|
| Home | ✅ | Grid de cards con foto IG, stats, drawer editable, favoritos toggle |
| Favoritas | ✅ | Reusa Home con `favoritesOnly` |
| Leads | ✅ | Tabla densa + drawer compartido |
| Funnel | ✅ | 4 etapas, conversiones, top fuentes, por-compañía |

**Falta para Scouter:** worker backend (Apify discovery + AI scoring de leads). Esa pieza vive en `servicios/scouter-worker/` cuando se haga.

#### Agency QA (`/agency-qa`)

| Subtab | Estado | Notas |
|---|---|---|
| Calls | ✅ | Tabla densa + drawer detalle (radar dimensiones, red flags, key moments, improvements, model signals, transcript collapsible) |
| Nueva QA | ✅ | Form crea row + auto-dispatch a edge function `qa-analyze` (Groq + prompt de kash). Botón "Re-analizar IA" para re-trigger manual. |
| QA Chat | ✅ shell / 🟡 IA | Sidebar de sesiones + new-session modal (scope closer/all) + persistencia de mensajes user. Falta edge function `qa-chat-mike` (Groq + context loader desde QAs) para que Mike responda. |
| Modelos | ✅ | Catálogo con stats agregados (count calls / avg score / last outcome); click row → CallDetailDrawer reusado |
| Analytics | ✅ | Dashboard supervisor: KPI strip, outcome donut, weekly volume, closer leaderboard, top models — todo agregado client-side off `useQaAnalytics` |

## Schema de base de datos

### Tablas migradas desde kash-call-qa

**Agency QA (prefijo `qa_`)**
- `qa_closers`, `qa_models`, `qa_calls`, `qa_human_feedback`, `qa_section_feedback`, `qa_chat_sessions`, `qa_chat_messages`

**Scouter Assist (prefijo `scouter_`)**
- `scouter_companies`, `scouter_leads`, `scouter_lead_favorites`, `scouter_jobs`, `scouter_apify_token_state`, `scouter_apify_budget`, `scouter_notifications`, `scouter_notification_reads`

Ambos sets ya tienen migrations subidas (`20260504100000`, `20260504110000`) pero RLS hoy es **permisivo** (cualquier authenticated user lee/escribe). Multi-tenant pendiente — ver "Decisiones abiertas".

## Decisiones tomadas

| Fecha | Decisión | Contexto |
|---|---|---|
| 2026-05-02 | Branch JHON-V3 → main del nuevo repo | Migración `ASM-TECH-MIAMI/maven-s-simple-page` → `ASM-Media-Group-LLC/maven-crm` |
| 2026-05-04 | Repo dividido en `frontend/` `backend/` `servicios/` | Preparar para microservicios futuros sin romper Dokploy |
| 2026-05-04 | Lovable AI Gateway → MiniMax | Eliminar dependencia de Lovable en runtime |
| 2026-05-04 | MiniMax → Groq | Cambio de proveedor; Groq tiene mejor latencia para llama-3.3-70b + tier free razonable |
| 2026-05-04 | Drawer (no página dedicada) para detalles | Convención cross-area; aplicado en Scouter Lead + Call detail |
| 2026-05-04 | Radar de `dimensions` con recharts | Coherente con resto de Maven |
| 2026-05-04 | Multi-tenant por **row-level** en tablas nuevas | Maven se venderá a clientes externos (Phase 2) |
| 2026-05-04 | `tenants` + `tenant_members` creadas; `qa_*`/`scouter_*` aisladas por `tenant_id` con RLS scoping | Implementación de la decisión anterior — primer tenant: ASM Tech |
| 2026-05-04 | ~~Symlink `supabase/` → `backend/supabase/`~~ → moved real directory back to `supabase/` at root | La GitHub Integration NO sigue symlinks (los ve como mode 120000 y los ignora). Movido el directorio real a la raíz, eliminado `backend/` ya vacío. |
| 2026-05-04 | Supabase GitHub Integration conectada al repo | Migrations auto-aplican a la branch JHON-V3 al push; promoción manual JHON-V3 → main |

## Deudas conocidas

| # | Deuda | Costo si no se atiende |
|---|---|---|
| 1 | ~~RLS de `qa_*` y `scouter_*` permisiva — falta multi-tenant~~ ✅ resuelto en migration `20260504200000`/`210000`/`220000` | — |
| 2 | Tipos Supabase no regenerados — uso `as unknown` casts | Errores runtime que TS no atrapa al cambiar el schema |
| 3 | `claude_analysis` jsonb sin parsing zod | Cambio de shape en edge function rompe el drawer en runtime, no en build |
| 4 | Patrón "tabla densa + drawer detalle" repetido — sin componente compartido | Cada nueva vista duplica ~150 LOC de boilerplate |
| 5 | Transcript renderizado eager + sin virtualizar | QAs >50k chars degradan el drawer |
| 6 | `extra_fields` JSONB libre en `chatter_profiles` y otras tablas | Falta type contract centralizado (parcial en `profileExtras.ts`) |
| 7 | Algunos archivos gigantes (Dashboard2 1858 LOC, Promolog 1894, useLiveKit 1688) | Difícil de mantener, propenso a bugs |
| 8 | Cobertura de tests baja (~25 archivos para 700+ source files) | Bug fix sin red de seguridad |
| 9 | Summit Forge no integrado (charter v1.1 lo declara obligatorio) | Documentación dispersa, no auto-generada |

## Decisiones abiertas (necesitan input)

- **Multi-tenant de tablas existentes de Maven** (creators, sales, leads viejas, etc.) — fuera de scope de la migración kash, pero hay que decidir cuándo se aborda.
- **Worker de Scouter** — cuándo lo abordamos. Es la pieza más grande pendiente.
- **Re-analyze de calls** — necesita edge function que llame a MiniMax (o proveedor IA propio) con el prompt de kash adaptado.

## Próxima slice candidata

- **UI de admin de tenants + invite flow** — para que cuando entre el primer cliente externo no se gestione por SQL directo. Pequeño.
- **Active tenant switcher** — solo necesario cuando un usuario pertenezca a múltiples tenants. Hoy todos están solo en ASM Tech, así que no apura.
- **Analytics / Nueva QA / QA Chat** — completar Agency QA UI (Modelos ya está ✅).
- **Worker de Scouter** (Apify + AI scoring) — pieza grande backend, va en `servicios/scouter-worker/`.

## Cómo retomar este proyecto desde cero

1. Clonar `ASM-Media-Group-LLC/maven-crm` (rama `main`).
2. `npm install`.
3. `.env` → setear `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_PUBLIC_URL`. Mismas vars en Dokploy.
4. Edge function secrets en Supabase: `MINIMAX_API_KEY`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `RESEND_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
5. `npm run dev` (puerto 8080 por defecto, respeta `PORT` env).
6. Para deploy: push a `main` → Dokploy redeploys.

## 2026-11-23 · Stripe y contratación de Maven
- Cuenta Stripe propia de Maven bajo TECH VISUALS LLC activa; planes USD 299/599 con impuestos incluidos, implementación opcional cotizada y cobrada aparte: sin cargo automático de USD 3.000; «Solicitar cotización» abre el formulario de contacto.
- Catálogo validado por moneda/periodicidad/impuestos y con categoría SaaS empresarial descargable confirmada; quedan pendientes la clasificación fiscal de implementación, registros del contador y la integración completa (portal, webhooks, base de maven-agencias y prueba de pago). Cobros públicos aún desactivados; KASH solo es cliente.
- Copia de trabajo fuera de iCloud: /Users/alvaropro/maven-crm. La copia de Documents se conserva; no subir sus duplicados ni secretos.

## 2026-11-24 · Compartir en llamadas directas
- «Compartir pantalla» queda disponible en la barra grande y en la miniatura de llamadas. Cuando la captura no se puede iniciar, Maven muestra el motivo.
- El selector instalado indica qué falta, conserva la opción elegida y permite reintentar la confirmación si falla. Pendiente validar la captura entre dos equipos con los nuevos instaladores.

- 26/11/2026 noche (Claude): Drive NAS arreglado. La mini tiene 2 Tailscale (servidor y app de escritorio) y contestaba por el equivocado; la puerta (Dokploy + infra/nas-drive/puerta) apunta a unlok-workstation.tail11d450.ts.net:8790. Pendiente: dejar un solo Tailscale en la mini.

- 27/11/2026 (Claude): PR #303 «Llamadas limpias» (nada encima del video, ventanita en la esquina, tarjeta de llamada entrante, «solo navegador» por Posición). Pendiente: aplicar en Kash la migración 20261127050000_posiciones_solo_navegador.sql (con OK de Alvaro).

- 27/11/2026 (Claude): hora de comida por plan de pausa (recomendada u obligatoria con margen) + ajuste por persona en Team schedules + recordatorio. Migración 20261127070000_hora_de_comida.sql pendiente de aplicar en Kash con OK de Alvaro.
- 27/11/2026 (Claude): «Debe estar en Cowork» pasa a ser interruptor de cada Posición (migración 20261127060000_posiciones_debe_cowork.sql). Arranca igual que hoy; Finanzas queda sin Cowork. Pendiente: aplicarla en Kash con OK de Alvaro.
## 2026-11-26 · Argos: tabla del turno
- Argos abre en la pestaña «Turno» (Shift): una fila por persona con llegada/salida, comida (almuerzo + break), baño, avisos de Argos y conexión; semáforo normal, tira de la semana y calendario. Lee tablas existentes, sin migraciones (`lib/turnoTabla.ts`, `hooks/useTurnoTabla.ts`, `components/hr/TurnoTabla.tsx`).
- Pendiente: perfil del empleado con calendario del mes; corregir horarios de 7 días (los días libres salen como «no vino»).
## 2026-11-27 · Gracia de cámara y pantalla por empresa y posición
- Un solo bolsillo por turno (sin cámara + sin pantalla juntos), 10 min por defecto; la empresa lo pone en Ajustes → Cámara y pantalla por puesto y cada puesto puede tener otro. Misma regla para el pago (argos_gracia_calculo) y las horas.
- Pendiente: aplicar la migración 20261127050220 en producción (pide permiso del dueño).
## 2026-11-27 · Turnos de la empresa, del puesto y de la persona
- Cada empresa define sus turnos (AM 08–16, PM 16–00, Madrugada 00–08 sembrados) en Ajustes → Empresa; cada puesto trae uno por defecto y cada persona puede tener el suyo (Horarios del equipo). El horario base usa: horas propias → turno (persona → puesto) → turno del rol → rol. Argos → Turno filtra con esos turnos.
- Migración 20261127190845_turnos_de_la_empresa.sql. Aplicada el 27/11 con OK del dueño, más 20261127191003_turnos_conflictos.sql (aviso de quien tiene varios puestos con turnos distintos; gana su turno propio, si no el del primer puesto). Pendiente: que RR. HH. elija el turno de cada puesto/persona.
- 27/11/2026 (Claude): cuadrito «Pendientes del equipo» abajo a la derecha (horarios sin confirmar, personas sin Posición, hora de comida, turnos). Cada cosa la ve quien la puede arreglar según su Posición. Migración 20261127200000_pendientes_de_gestion.sql.

- 27/11/2026 (Claude): limpieza de Posiciones (cuentas de prueba a la papelera, posiciones vacías borradas, Juan Pachas sin Administración→Usuarios); horarios solo se piden a quien debe estar en Cowork; skin negro/gris en oscuro con primario claro.
## 2026-11-27 · Drive: espacio por puesto y por persona, con «sin tope»
- Grace: María (editora) llegó a 97 de 100 GB. Se creó la unidad compartida «Contenido» (sin tope, de la empresa) y se movieron ahí CONTENIDO MASSIVE / PLUS / UNLOK (112 GB, 6.177 ítems); María es editora de la unidad y dueña de sus carpetas. Su Mi unidad quedó en ~1,5 GB.
- PR: cada puesto trae N GB o «sin tope» (Ajustes → Empresa) y a una persona se le puede poner otro o «sin tope» (Drive → Cupos). Orden: persona → puesto (sin tope si alguno; si no, el mayor) → 50 GB. La edge drive salta el chequeo con cupo null; el disco del NAS sigue mandando.
- Orden para publicar: unir el PR (despliega la edge) y DESPUÉS aplicar 20261127210000_drive_espacio_por_puesto.sql (pide OK del dueño).
- 27/11/2026 (Claude, PR #306): Shift/ficha → cada aviso de Argos dice qué fue y en cuánto lo corrigió; en la ficha cada línea de «Lo que pasó» se abre con lo que Argos le dijo y los pantallazos del rato; «Faults» lleva a la lista completa. Quien no debe estar en Cowork y no tiene horario confirmado: entrada/salida = primera y última conexión, sin tarde ni «atrás». Turno hasta 23:59 = medianoche (8 h). Migración 20261128032503_argos_nudges_frases.sql (frases que dijo Argos + argos_sin_cowork_de) aplicada con OK del dueño.
- 29/11/2026 (Claude): Oficina (Documentos, Hojas, Presentaciones, Calendario, Drive, Espacio del NAS, Costos, Links de las modelos) con la cabecera de Cowork (PiezasOficina.CabezaOficina), listas en panel con líneas finas y números de Links en la franja de Shift; errores crudos → mensajeAmigable; el calendario ya dice si falló. Banco: /harness.html?ver=oficina&p=…. Pendiente: piezas internas del NAS y el tablero de Costos siguen con su estilo.
- 29/11/2026 (Claude): Messenger con la estética de Cowork: cabecera compacta con «Nuevo grupo», lista/chat/ficha en una tarjeta de vidrio con líneas finas, filas planas con no leídos marcados, burbujas y Enviar con el color de la marca y su letra (se leen con primario claro), errores → mensajeAmigable; arreglos: «Silenciar» de la ficha no silenciaba, marcar leído/no leído también al mantener presionado (táctil). Banco: /harness.html?ver=messenger[&c=d1|ninguno][&tema=claro]. Pendiente: barra de emojis y GIF/stickers (piezas compartidas) siguen con su estilo.
- 29/11/2026 (Claude): lista del Messenger rehecha («este diseño es feo»): filas planas sin bloque ni «[», barrita de no leído dentro de la fila, grupos con su color e iniciales, globo chico (gris si está silenciado), hora chica, grupos sin negrita, «Nuevo mensaje» en píldora junto a «Mensajes directos» cuando no hay. Banco: ?ver=messenger&lista=grupos[&sindm=1].
