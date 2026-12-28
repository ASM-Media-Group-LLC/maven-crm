# Ensayo de estructura de KASH

Sirve para medir cuánto se puede reconstruir del código de Maven si el proveedor no devuelve la base. El resultado es una base desechable, con las integraciones bloqueadas y sin cuentas, mensajes, archivos ni horas originales. No está preparada para recibir tráfico ni para conectarse a Maven.

## Generar en la raíz del repositorio

Solo se necesita Python 3.9 o posterior con su biblioteca estándar. La primera orden ejecuta pruebas que no usan Docker. El archivo resultante contiene código privado. Guárdalo fuera de Git, en una carpeta restringida y sin sincronización.

```sh
E=infra/recuperacion/esquema
python3 -B "$E/test_ensayo.py" -v
D=$(mktemp -d)
python3 -B "$E/ensayo.py" preparar --salida "$D/ensayo.sql"
```

La preparación verifica las huellas del molde y las 143 migraciones del repositorio al 23 de diciembre de 2026. Se mantiene el orden por nombre completo tras el corte 20261116021651 UTC. Los 136 números de versión incluyen seis repetidos. Procesar por número único perdería siete archivos. El orden es esquema, extras y actualizaciones propias de KASH. Las instrucciones del alta de una agencia corresponden a otra base y quedan excluidas.

Si solo se dispone de una imagen de PostgreSQL de Supabase sin servicios completos, genera otro archivo con la opción `--compatibilidad`. Añade tablas y funciones mínimas para resolver referencias de Auth, Storage y Realtime. El informe marca este ensayo como parcial. La prueba no comprueba inicio de sesión, subida de archivos, llamadas, seguridad efectiva de los permisos ni envío de avisos.

## Probar en un anfitrión autorizado y aislado

Se necesitan Docker local en el contexto default y un contenedor nuevo de Supabase PostgreSQL 17 con psql, roles y extensiones de Supabase. La versión de referencia del proyecto es 17.6.1.054. El contenedor debe tener `--network none --label maven.ensayo=esquema`, sin privilegios, publicaciones de puertos ni volúmenes persistentes. Usar memoria temporal para datos. La conexión usa únicamente el socket Unix interno, base postgres y usuario supabase_admin, con opción de elegir postgres. No usa enlaces de Supabase ni solicita claves. En otro anfitrión basta con trasladar el SQL saneado y ensayo.py por un canal privado autorizado.

```sh
python3 -B "$E/ensayo.py" probar --contenedor nombre-del-ensayo --sql "$D/ensayo.sql"
```

Se verifica la huella del paquete, el contenedor y la ausencia de cuentas, tablas públicas y tareas anteriores. Una única transacción incluye el ensayo completo. Al primer error se indican el paso y la línea y se revierte todo. Se puede repetir si la base sigue vacía. Un contenedor usado con la primera versión, que confirmaba cada paso, debe sustituirse por uno nuevo. Cuando falta una función como auth.jwt(), se crea un suplente local sin permisos que devuelve NULL y se marca el resultado como parcial. La herramienta no borra nada, ni crea ni detiene contenedores.

## Qué cambia el ensayo

- Se sustituyen direcciones, correos, identificadores y credenciales incrustadas conocidas. La asignación de anfitriones del 16 de noviembre requiere personas ausentes y se omite, conservando la estructura.
- Las tareas programadas y las llamadas HTTP quedan redirigidas a funciones locales sin salida. El molde original omite los ganchos externos. Falta recuperar y revisar por separado toda configuración original antes de considerar un uso real.
- La verificación exige las tablas de negocio, depósitos vacíos y ausencia de cuentas, mensajes de chat, miembros y trabajos programados. Justo antes de la migración de posiciones del 23 de noviembre se añade una única empresa ficticia. La migración conserva su comprobación de que hay exactamente una empresa. Al final se verifica su identificador de prueba y se la distingue de los datos recuperados. Puede haber configuraciones predeterminadas generadas por las migraciones.
- Los resultados verifican solamente la creación de objetos en este entorno. La existencia de una función no valida su cuerpo ni el acceso de cada usuario. Los respaldos de datos válidos tienen prioridad sobre este ensayo.
