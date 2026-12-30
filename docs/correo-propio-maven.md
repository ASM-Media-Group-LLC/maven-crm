# Correo de Maven · ensayo aislado

Un único dominio, `maven-ai.me`. La bandeja actual y el sincronizador IMAP continúan como estaban. No hay asistente para añadir dominios ni cambio de DNS automático.

## Ensayar sin tocar producción

1. Ejecutar `deno run --node-modules-dir=none --no-lock --allow-read --allow-env --allow-sys supabase/tests/correo_propio_maven.ts`. Usa PostgreSQL efímero sin credenciales de producción. Ejecutar también `deno run --node-modules-dir=none --no-lock --allow-env supabase/tests/correo_propio_api.ts` para validar la función con respuestas simuladas y la red bloqueada.
2. Solo en un proyecto aislado con el esquema de Maven, instalar la migración de correo propio y la función `maven-mail`. Configurar `MAVEN_MAIL_TENANT` con el identificador de la empresa de ensayo y `MAVEN_MAIL_DOMAIN=maven-ai.me`. Dejar vacías las variables de Resend para probar únicamente mensajes internos.
3. Compilar exclusivamente la web aislada con `VITE_MAVEN_MAIL=true`. Usar un origen y una base de ensayo separados, sin credenciales IMAP. Correo conserva la página original en `/correo`. El panel de administración está aparte en `/ajustes/buzones-maven`. El dueño registrado en tenant_owners puede crear y pausar buzones de miembros activos con permiso de Correo. Cada remitente necesita su propio buzón. Comprobar con dos sesiones la ida y vuelta y la denegación de lectura cruzada. El acceso del dueño al panel no permite leer buzones ajenos.
4. Para un piloto externo, verificar primero la autorización de uso y el remitente en Resend. El servicio usa `MAVEN_MAIL_RESEND_KEY` y `MAVEN_MAIL_ALLOW` con direcciones de prueba consentidas separadas por comas. Registrar el evento email.received en maven-mail con `MAVEN_MAIL_SIGNING_SECRET`. Las claves van únicamente en el servidor. Ensayar los eventos firmados con datos sintéticos antes de modificar la recepción real.

## Límites del piloto

- Un buzón activo por persona. La bandeja admite Recibidos y Enviados, búsqueda por dirección o asunto, lectura y respuesta. La precarga no marca como leído. La vista conserva los controles del producto. Se conectaron las carpetas, archivar, mover, leído, posponer, borradores, formato y adjuntos. Posponer devuelve el mensaje al consultar carpetas. Descartar oculta la copia sin purgarla. Faltan reglas y etiquetas, hilos completos, firma enriquecida y envío programado en este proveedor.
- Texto y HTML saneado, un destinatario directo por mensaje. Los mensajes internos se copian en una transacción. El envío externo figura como aceptado cuando Resend lo acepta, sin presumir entrega. Si la respuesta falla, comprobar el proveedor antes de reintentar. No hay envío externo abierto.
- Los adjuntos entrantes se consultan mientras el proveedor los conserve. Faltan el archivo independiente, verificar la descarga externa desde el navegador, las copias múltiples, el control de abuso, los estados de entrega y la conciliación de pendientes antes de reemplazar Zoho.
- Antes de cambiar la recepción del dominio, inventariar y validar las direcciones, respaldar mensajes, comprobar restauración y permisos, documentar los registros anteriores y acordar el corte. No mezclar los servidores de recepción de ambos proveedores como prueba. Desactivar la interfaz no revierte el DNS ni desactiva la función.

## Salida externa por empresa

Para pasar de la lista de pruebas a destinos externos, el valor de MAVEN_MAIL_EXTERNAL_TENANT debe coincidir exactamente con MAVEN_MAIL_TENANT en el servicio. Con un valor ausente o diferente sigue vigente MAVEN_MAIL_ALLOW. Retirar la opción de empresa vuelve al piloto. Mantener un remitente por buzón y un solo destinatario por envío. El permiso de Correo, la empresa activa, la propiedad del buzón y el cambio de clave inicial se verifican antes de enviar. La web usa VITE_MAVEN_MAIL_EXTERNAL=true para retirar el aviso del piloto una vez habilitada la salida. La recepción externa requiere su propia prueba y no cambia con esta opción.
