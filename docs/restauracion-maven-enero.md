# Comprobaciones de recuperación de Maven

## Llamadas

El 1 de enero de 2027 se ensayaron dos participantes sintéticos en una sala aislada en cada servidor. El servidor anterior perdía la negociación al publicar audio y pantalla con el cliente de prueba. Esta firma del fallo no apareció en las muestras del equipo. En ambos servidores se conservó la configuración anterior, se comprobó que no hubiera salas y se actualizó solo LiveKit a la versión 1.14.1. Miami es el destino de la aplicación. El servidor alternativo también notifica al proyecto recuperado.

Repetir con scripts/ensayo-llamada.py y el paquete livekit de Python. Pasar por entrada estándar un objeto JSON con url y tokens de dos identidades temporales en una sala vacía con prefijo diagnostico-. Nunca usar tokens de empleados. En Miami, en cada ventana de cuatro segundos se recibieron 400 tramas de sonido por sentido y 12 imágenes de pantalla, al conectar y tras cada reconexión. Se miden ventanas después de recuperarse. No se mide sonido durante el corte ni se simula la carga de toda la plantilla.

## Oficina y copias

- Mantener la clave de ONLYOFFICE en el servidor y en los secretos de la función. Usar AuthorizationJwt. Comprobar que la configuración activa de nginx cargue la de DocumentServer y que el archivo resultante se pueda descargar con HTTP 200. Una respuesta correcta del conversor no asegura esta descarga.
- La conversión con LibreOffice usa un contenedor limitado a 1 CPU y 1536 MiB, en la interfaz local. Solo se publica la ruta de conversión protegida. Están desactivados las descargas externas, Chromium y los webhooks. Probar DOCX, XLSX y PPTX sintéticos. Comprobar por separado los permisos de la empresa con supabase/tests/oficina_por_empresa.ts.
- Para recuperar una colección perdida, cotejar las versiones y su integridad antes de insertar el índice en una transacción. Conservar las rutas originales y marcar recuperado_sin_autor. La custodia queda privada hasta que el dueño pueda verificar los accesos. No deducir autoría, contratos o asistentes de una fecha o un nombre de archivo.
- La cola de grabaciones requiere GRABACIONES_DRIVE_TOKEN y su equivalente en el almacén de secretos de la base. No incorporar vídeos históricos a la limpieza por vencimiento. No mover llamadas entre servidores cuando haya participantes.
- Para el ensayo de la base, restaurar en otro proceso sin red y sin tareas programadas. Se comprobó la recuperación de las 565 tablas y sus datos desde la copia cifrada. En el ensayo se incluyeron los tipos y la función de enmascarado necesaria. No se activaron las políticas, disparadores, colas ni servicios. En PostgreSQL sin extensiones de Supabase se omitieron opciones de versión de columna y los valores predeterminados ligados a la sesión. El archivo original se conservó íntegro. La prueba de datos no sustituye un simulacro de recuperación de todos los servicios.

## Repetir el ensayo de datos

En un equipo de confianza con Docker y la imagen indicada en `scripts/recuperacion/ensayar-tablas.sh`, verificar primero la suma SHA-256 de la copia y usar la llave privada del custodio en un almacén temporal. Desde la raíz del repositorio, con la variable ARCHIVO apuntando al respaldo propio verificado, ejecutar en Bash

```bash
set -o pipefail
gpg --decrypt "$ARCHIVO" | bash scripts/recuperacion/ensayar-tablas.sh
```

La salida enumera cada esquema con sus cantidades de tablas y filas. El ensayo no se conecta a producción. El espacio en memoria es limitado. Un respaldo mayor puede requerir aumentar el tamaño del disco temporal y la memoria del contenedor. Comprobar por separado los objetos de almacenamiento, los archivos del NAS y la configuración de los servicios.
