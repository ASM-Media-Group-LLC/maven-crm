# Continuidad temporal de Maven

Este servicio independiente se reserva para un único equipo de KASH durante la indisponibilidad del proveedor. No cambia el cliente habitual, los dominios de producción, las claves de Supabase ni el código de inicio de sesión de Maven. La prueba de estructura y el inventario son herramientas separadas. Nunca se usa la estructura de ensayo para iniciar el servicio temporal.

## Incorporación

- El operador da de alta al único dueño confirmado, con un código privado de un solo uso que vence en 30 minutos. La persona entra con su correo y guarda su propia contraseña de 14 a 120 caracteres. Las sesiones duran hasta siete días. La contraseña temporal sirve únicamente en este servicio.
- En **Gestionar accesos**, el dueño o un administrador escribe un nombre y correo verificados. Debe entregar el código directamente a la persona identificada. El servicio no envía mensajes. El enlace sin el código no concederá acceso. Generar otro código invalida el pendiente. Consumirlo cierra las demás sesiones y requiere fijar una nueva contraseña.
- Únicamente el dueño puede reactivar cuentas, restaurar el acceso de personas ya incorporadas, revocar, exportar y delegar altas. Para nombrar administrador, tras la primera activación y la creación de la contraseña, el dueño confirma la identidad por un canal independiente, pulsa **Hacer administrador** y confirma el correo. El administrador puede crear miembros y renovar las invitaciones propias que aún no se usaron.
- El chat es uno solo para todo el equipo. Muestra hasta cien mensajes desde el alta. No usarlo para entregar códigos, tratar asuntos reservados de personal o compartir información de clientes. Todo miembro ve el nombre, presencia y estado de jornada de los demás. Los correos se muestran a quienes gestionan altas.
- La jornada registra entrada, pausa, regreso y salida con hora del servidor. Cerrar sesión no equivale a marcar salida. Si hay un corte, verificar la última marca antes de volver a intentar. Los mensajes se identifican para evitar duplicados al reintentar. La hora de la última señal es orientativa.

## Ejecutar y comprobar

Se probó con Node 24 y SQLite integrado. Desde la raíz se puede ejecutar `node --test infra/recuperacion/servicio/pruebas.test.mjs` y `python3 -B -m unittest discover -s infra/recuperacion/esquema`. Los datos de pruebas se crean en una carpeta temporal. No se usan credenciales de producción.

La imagen de Node se ejecuta sin privilegios, con la aplicación en solo lectura y solo el directorio privado `CARPETA` escribible. `ORIGEN` contiene el origen HTTPS sin ruta ni barra final. `node iniciar.mjs` escucha en 8080 dentro del contenedor. Publicar únicamente en la interfaz interna de la máquina. El proxy HTTPS existente redirige /maven a /maven/, retira /maven/ al reenviar y sobrescribe X-Real-IP con la dirección de la conexión. La cookie está restringida a /maven/. Mantener el dominio bajo control exclusivo. Comprobar la página, las hojas de estilo, el código del cliente, la salud y la negativa 401 en estado y exportación sin sesión. Conservar la configuración anterior del proxy y aprobar por comparación cualquier cambio concurrente.

`node operador.mjs` es una herramienta local del contenedor. Las respuestas privadas requieren una salida redirigida con permisos 0600 y carpeta 0700 fuera del repositorio y de la nube. Evitar registros y salidas compartidas.

- `iniciar` recibe por entrada estándar un objeto JSON con correo y nombre. Solo acepta una base vacía. `codigo-dueno` recibe el correo verificado del titular actual para reponer el acceso en caso de vencimiento. Ambos generan un código confidencial y devuelven su vencimiento.
- `importar` recibe una lista JSON de nombres y correos ya aprobados. Crea miembros pendientes sin códigos. Si algún correo ya existe se cancela toda la operación. El dueño emite los códigos desde el panel.
- `copia` guarda un archivo SQLite verificado en copias dentro de la carpeta de datos. Contiene material de autenticación y debe tratarse como secreto. Las unidades de systemd ejecutan respaldo.sh cada hora. Detienen las copias antes de consumir 5 GiB en la carpeta o quedar menos de 10 GiB de disco libre. Revisar todos los días el resultado de la unidad y el espacio. No se borran copias automáticamente. Esta protección local no cubre la pérdida del servidor.
- `congelar` impide altas, cambios de roles, mensajes y marcas antes del corte. Aún se permite consultar, acceder, cerrar sesión, registrar la clave de una invitación y exportar. `reanudar` vuelve a habilitar la operación.

## Si vuelve la plataforma original

1. Mantener ambos conjuntos separados. Verificar que la recuperación incluye la empresa correcta, usuarios, permisos, jornada, chat, adjuntos y tiempos de corte. Probar en un entorno separado con el dueño y personal autorizado.
2. Con el horario de regreso acordado, terminar las jornadas pendientes o anotar las excepciones, congelar el registro temporal y sacar copia. Ejecutar `exportar` o usar el botón del propietario. El JSON incluye personas, marcas, mensajes e historial de acciones, sin sesiones, códigos ni contraseñas.
3. Revisar persona por persona la correspondencia de identificadores. Usar la hora en milisegundos UTC y los identificadores únicos del origen temporal para conciliar cada evento una sola vez. Apartar horarios superpuestos, pausas abiertas y mensajes de grupos con destinatarios distintos. No trasladar contraseñas o privilegios. Validar cantidades y horas en una copia antes de pedir aprobación para escribir.
4. Si la validación falla, reanudar la operación temporal. Si se aprueba y termina el regreso, restringir el acceso temporal y detener su temporizador preservando los datos hasta acordar su conservación. No hay sincronización automática, sustitución de la base ni vuelta automática al sistema original.

## Evidencia histórica

El paquete [esquema](esquema/README.md) ensaya las migraciones sobre una instancia desechable y aislada. En la prueba parcial del 28 de diciembre de 2026 se crearon 520 tablas públicas, 1.306 funciones, 789 políticas y 24 depósitos vacíos. Se usó una empresa artificial. No se recuperaron cuentas ni registros reales en esa prueba.

`python3 -B inventario/cotejar.py correspondencias.json puestos.json permisos.json jornada.json salida.html` desde esta carpeta produce un informe local privado sin llamadas de red. El primer archivo debe contener octubre (nombre a puesto), noviembre (nombres visibles), filas (puesto a lista de nombres cotejada con la captura) y contactos (objetos con name y email). Los demás corresponden a la captura de posiciones, catálogo de permisos y comprobación de producción de la jornada. El informe reúne fechas distintas. Solo muestra coincidencias exactas de nombre y un único correo candidato. No establece identidad ni acceso actual. Mantener entradas y resultados fuera de Git.
