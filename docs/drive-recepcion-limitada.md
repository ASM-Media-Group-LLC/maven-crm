# Recibir contenido de una modelo sin compartir archivos

En Drive, entrar a la carpeta de la modelo dentro de una rama autorizada y pulsar **Link para la modelo** o abrir **Detalles** y elegir el enlace de subida. Comprobar la carpeta antes de copiar. La persona invitada puede entregar material sin una cuenta. No puede explorar, ver, descargar, mover, borrar ni reenviar accesos a los archivos existentes. El enlace funciona para quien lo tenga. Entregarlo en privado y cerrarlo desde la cuenta propietaria cuando deje de utilizarse.

## Requisitos de recuperación

- Desplegar las migraciones de edición limitada y las dos migraciones de recepción y reanudación. Conservar el depósito privado `drive-aportes`. Verificar los límites del proyecto y del depósito.
- Publicar `drive-aporte` como entrada pública que verifica el enlace de invitado. Mantener `drive-aporte-nas` privado con verificación JWT. Revisar en el servidor `DRIVE_NAS_URL` y `DRIVE_SECRETO`. Nunca registrar sus valores, enlaces ni pases en informes.
- Las migraciones no otorgan acceso. La administración carga en `private.drive_recepcion` únicamente las combinaciones verificadas de empresa, unidad, carpeta raíz y usuario. Se exige además una posición autorizada, pertenencia a la empresa y permiso directo de edición sobre la unidad. La raíz indicada debe ser hija directa de esa unidad. Los subdirectorios heredan la recepción. La unidad completa no la hereda.
- Los enlaces de entrega son de tipo `invitado` sin padre ni creadora asociada. Se revalida a quien originó el enlace. No reutilizar enlaces personales ni deducir sus permisos de la presencia de archivos en el NAS.
- Configurar una sola tarea por proyecto, después de confirmar la referencia de destino y la disponibilidad de pg_cron y pg_net. Usar el identificador verificado del proyecto actual en lugar del marcador.

```sql
select cron.schedule('drive-aporte-nas','*/2 * * * *',
  format('select private.drive_despertar_nas(%L);','<referencia_del_proyecto>'));
```

## Verificar la primera entrega

La confirmación valida el tamaño en almacenamiento y crea la ficha y el trabajo juntos. Intenta trasladar el archivo de inmediato. Si queda pendiente, la tarea de dos minutos lo reanuda por partes. El pase dura 90 segundos y se consume una sola vez. Una ronda sin trabajo no llama al receptor.

```sql
select a.en_nas, i.estado, count(*) archivos,
       count(*) filter (where a.size is distinct from i.size) diferencias,
       min(a.created_at) primera, max(a.created_at) ultima
from public.drive_aportes a
left join public.drive_items i on i.id = a.nas_item_id and i.tenant_id = a.tenant_id
group by 1,2;

select d.start_time, d.status
from cron.job_run_details d join cron.job j using(jobid)
where j.jobname='drive-aporte-nas' order by d.start_time desc limit 10;
```

Una entrega terminada debe tener `en_nas=true`, estado `listo`, tamaño correcto y una sola ficha en la carpeta del día. Un cron verde con cero archivos no prueba una subida real. Para comprobar solo la conexión, ejecutar `private.drive_despertar_nas(referencia, true)` desde administración y consultar únicamente el código HTTP de la solicitud devuelta en `net._http_response`. Si hay trabajo pendiente, esta operación lo procesa.

## Contener una incidencia

Desactivar los enlaces afectados desde la cuenta propietaria y retirar solo los permisos de recepción correspondientes si se revoca a un editor. Antes de reactivar un permiso, verificar que los enlaces que deben seguir cerrados estén inactivos. Si el receptor tiene una avería, preservar la cola y los objetos temporales. Pausar la tarea únicamente si hace falta detener los reintentos y restablecerla tras comprobar el receptor. Conservar los originales y el catálogo. No sustituirlos por una copia vacía.

## Ensayos aislados

```sh
deno run --no-lock --node-modules-dir=none --allow-read --allow-env supabase/tests/drive_recepcion_limitada.ts
node --test supabase/tests/drive_entrega_nas.mjs
node --test infra/nas-drive/test.mjs
```
