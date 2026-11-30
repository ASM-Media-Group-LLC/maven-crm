# El link de la creadora, como Google Drive (Alvaro, 30/11/2026)

Las creadoras suben desde el celular por `/aportar/<token>` (el link
«personal»). Piden dos cosas: **dejar instrucciones** con lo que suben y **ver y
reproducir** lo que ya subieron, con la experiencia de Google Drive. Decisiones
del dueño (3 rondas de preguntas, 30/11/2026), entregadas **todo junto**:

## Lo que ve la creadora

- **Pantalla como Drive**: botón «+ Nuevo» (Subir archivos · Subir carpeta ·
  Nueva carpeta). Secciones **Mi carpeta · Recientes · Favoritos · Del equipo ·
  Compartido · Papelera**: a la izquierda en computador, barra abajo en el
  teléfono. Arrastrar archivos a cualquier parte los sube.
- **Dónde va lo que sube**: a la carpeta abierta; en la raíz, a la carpeta del
  día (`2026-11-30`), como siempre (el equipo sigue encontrando todo por fecha).
- **Nota por tanda**: un cuadro «Instrucciones para el equipo» al subir. Queda
  pegada a esa tanda y se ve arriba de la carpeta; la puede editar.
- **Comentarios**: el equipo contesta desde Maven; ella lo ve en esa carpeta
  con un puntito de nuevo.
- **Ver y reproducir**: visor a pantalla completa (flechas, deslizar, detalles:
  tamaño, fecha, nota, estado). Los videos se ven con una **copia liviana 720p**
  que hace la mini sola (arranca al instante, se adelanta); «Ver original» y
  «Bajar» dan el archivo completo. Sin copia todavía: el original.
- **Cuadrícula o lista**, carpetas con portada y cuántos archivos tienen,
  ordenar (fecha · nombre · tamaño), **buscar**.
- **Organizar**: crear carpetas, renombrar, mover. **Elegir varios** (casillas;
  en el teléfono, dejar presionado): bajar en .zip, mover, borrar.
- **Papelera**: lo borrado se restaura por **30 días**; después solo el equipo
  lo recupera desde Maven. Nunca se borra del NAS desde el link.
- **Panel de subidas** abajo a la derecha: barra por archivo, cancelar,
  reintentar si se cae la señal (el motor de subida de hoy, con TUS, no cambia).
- **Estado del contenido** por tanda/archivo: Subido → El equipo lo vio → En
  edición → Publicado (lo mueve el equipo; «lo vio» se marca solo al abrirlo en
  Maven).
- **Favoritos** (estrella), **Recientes** arriba, **cuánto espacio usa**.
- **Detalles y actividad**: quién subió qué y cuándo (ella, su fotógrafo por un
  link de compartir, el equipo).
- **Compartir** por carpeta: «solo ver» o «puede subir», vencimiento opcional;
  ve sus links y los cierra. Solo ella borra.
- **Claro u oscuro**: lo elige ella (arranca como su teléfono), con el color de
  la agencia. Teléfono primero.

## Lo que ve el equipo en Maven

- En el Drive y en Contenido de la creadora: la **nota** arriba de la carpeta o
  tanda, los **comentarios** (contestar), y el **estado** para moverlo.
- **Aviso en la campanita** a quienes manejan a la creadora
  (`creator_assignments`: manager y specialist vigentes) cuando llega una tanda
  con nota y cuando ella comenta.

## Cómo se arma

| Pieza | Dónde |
|---|---|
| Tandas, notas, comentarios, estado, favoritos, papelera del link | migración `drive_tandas`, `drive_tanda_comentarios`, columnas en `drive_items` |
| Acciones del link (sin cuenta: el token es la llave) | edge `drive-aporte` |
| Copia 720p (ffmpeg con el codificador por hardware del M4 Pro) | `infra/nas-drive` (op `vista`, caché `.vistas/` al lado de `.miniaturas/`) |
| Pantalla de la creadora | `frontend/src/pages/aportar`, `components/aportar` |
| Nota, comentarios y estado en Maven | Drive (`pages/oficina`) y Contenido (`pages/creadores`) |

Reglas que no cambian: el link nunca ve fuera de su carpeta (`dentroDe`), nada
se borra del NAS desde el link, la subida sigue por el depósito
`drive-aportes` y `drive-aporte-nas`.
