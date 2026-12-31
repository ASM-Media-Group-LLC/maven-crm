# Argos en Maven · reglas recuperadas

**KASH Agency · hora de Bogotá · 30 y 31 de diciembre de 2026**

La referencia es el historial de Maven en GitHub y la configuración comprobada en el proyecto recuperado. Las preferencias individuales que solo existían en la base perdida no se pueden deducir de una foto. Las reglas siguientes separan lo que el sistema observó, lo que notificó y lo que una persona de RR. HH. puede confirmar.

## Dónde buscar una respuesta

| Pregunta | Dónde consultarla | Cómo interpretarla |
|---|---|---|
| ¿Qué pasó durante el turno? | Argos → Informe del día → persona | Última señal, actividad observada, capturas, revisión de IA y hora de cada señal detallada. |
| ¿Estaba conectado, pero faltan fotos? | Estado de Argos y última captura | Diez minutos de cobertura ausente con señal reciente abren una alerta técnica. Comprobar si sigue compartiendo y si Maven tiene conexión. |
| ¿Cuántas veces habló el robot? | Cronología de la persona | Cada episodio conserva las frases registradas y la hora de cierre. El registro no comprueba que el altavoz sonara. |
| ¿Por qué no llegó un caso a RR. HH.? | Informe del día y Revisión | Se requieren tres imágenes diferentes en el mismo turno. Se conservan los detalles aunque no se llegue al mínimo. |
| ¿Quién decide el resultado? | Revisión de RR. HH. | Solo los puestos habilitados pueden confirmar, descartar o justificar. El informe no convierte una observación en una sanción. |
| ¿Qué debe hacer RR. HH. si falta el horario? | Horarios, asignación de sala y marcaciones | Confirmar el turno y la sala reales. Comprobar aceptación y entrada. Mantener las marcas históricas. |

## Reglas del turno

1. Maven comprueba que la empresa tenga activo el control por turno y que pueda avisar al empleado de las capturas. La vigilancia global permanece apagada.
2. Se comprueban empresa, puesto activo de Chatter o Chatter Supervisor, requisito de pantalla, sala asignada, pertenencia al Cowork, horario confirmado y aceptación vigente.
3. También se exigen entrada abierta del turno en curso, incluida la anticipación permitida por la empresa. Una entrada de ayer no cubre el turno de hoy. Se usa la fecha de inicio en Bogotá incluso si el turno cruza la medianoche.
4. La aplicación pausa los avisos y las capturas durante pausas, llamadas de Maven y momentos privados. La base vuelve a comprobar el turno y las pausas antes de admitir una captura. Si no se pudo verificar el permiso, la aplicación espera y lo vuelve a comprobar.
5. Un problema técnico no prueba ausencia. No se modifican las horas, el sueldo, las condiciones ni las asignaciones a raíz de estas reglas.

[Control de turnos](../supabase/migrations/20261230060000_argos_por_turno.sql) · [Comprobaciones del equipo](../frontend/src/hooks/useMonitorEstado.ts) · [Privacidad y captura](../frontend/src/hooks/useMonitorCamara.ts)

## Avisos del robot

Los perfiles de sala conservan los tiempos originales de GitHub. Un ajuste personalizado de la sala prevalece sobre el perfil. Las opciones de voz y las cuatro situaciones recuperadas en Ajustes son plantillas. No sustituyen los tiempos de Cowork.

| Perfil | Cámara o encuadre, primer aviso y repetición | Pantalla, primer aviso y repetición | Baño y descanso de la plantilla |
|---|---|---|---|
| Estricto | 60 s y cada 60 s | 60 s y cada 60 s | 10 y 30 min |
| Estándar | 90 s y cada 90 s | 120 s y cada 120 s | 10 y 30 min |
| Relajado | 180 s y cada 300 s, sin reporte | Desactivada | 10 y 45 min |

- Cámara apagada, encuadre y pantalla son episodios separados. El encuadre reconoce poca luz, ausencia del rostro e imagen demasiado pequeña. Un detector no disponible no cuenta como ausencia.
- Si la sala permite reportar, el tercer aviso registrado del mismo episodio genera un solo reporte. El cuarto y los siguientes conservan el historial. Al corregirse se cierra el episodio y una nueva incidencia comienza desde cero.
- El servidor comprueba la identidad de quien reporta y el destinatario dentro de la empresa. Admite que una versión anterior solicite el reporte antes de guardar la tercera frase. Solo confirma el reporte después de registrar al menos una notificación para un destinatario activo de la empresa. Si faltan destinatarios, el siguiente aviso permite reintentar.
- Se recuperaron las plantillas históricas para pantalla, cámara, uso de herramientas y ausencia de cuadro, y el registro de voz. El control local de cámara se distingue del análisis remoto de imágenes de cámara, que queda apagado.

[Perfiles](../frontend/src/lib/coworkReglas.ts) · [Avisos en la llamada](../frontend/src/hooks/useFaceNudge.ts) · [Historial de frases](../supabase/migrations/20261128032503_argos_nudges_frases.sql) · [Cobertura y confirmación](../supabase/migrations/20261231143234_argos_cobertura_y_avisos_confirmados.sql) · [Reglas y reportes originales](../supabase/migrations/20261231044200_argos_restaurar_reglas.sql)

## Qué imágenes llegan a la IA

| Paso | Qué ocurre |
|---|---|
| Guardado | El cliente solicita la primera captura a los 8 s y después, en condiciones normales, cada 45 a 75 s. Solo usa la pantalla que se comparte. Los fallos o la suspensión del equipo pueden impedir la captura. |
| Selección | El análisis espera 120 s para recibir el dato de la aplicación activa. Escoge una imagen reciente por persona en una ventana de 7 min y respeta la frecuencia de revisión. El guardado y el traslado al NAS siguen por separado. |
| Comparación gratuita | Se compara la huella visual de 256 bits con una revisión reciente. Con 24 bits de diferencia o menos se puede reutilizar la respuesta. Una copia no suma otra evidencia. |
| Aplicación conocida | Si hay una coincidencia de trabajo autorizada se evita la consulta de IA. El escritorio remoto no demuestra por sí solo qué se está viendo. Se recuperó la descripción histórica del trabajo en KASH para orientar el análisis. |
| Duda | Una comprobación rápida clasifica las imágenes restantes. El análisis detallado interviene si hace falta y hay presupuesto. En modo por turno se desactivaron las revisiones aleatorias de imágenes ya filtradas. Si falla la carga de los filtros, la revisión se omite. |
| Evidencia | Solo cuenta una captura evaluada a fondo, señalada, con huella válida y no perdonada. Cada nueva imagen se compara con las distintas ya aceptadas de esa persona y turno. La secuencia A, B, A cuenta dos. |
| Revisión humana | Con tres distintas en un turno se abre la ficha diaria. Dos imágenes de un turno y una de otro no alcanzan. Se preservan las decisiones previas. La ficha no activa el bloqueo histórico de revisión. |
| Límites | El aviso se mantiene en US$1 y el tope ordinario en US$2 estimados por día de Bogotá. Los intervalos de diez minutos acumulan la parte no utilizada. Cada intento de pago reserva cuota. El gasto estimado por Maven puede diferir de la factura de Google. |

[Comparador](../supabase/migrations/20261119083000_argos_embudo_prendido.sql) · [Filtros](../supabase/functions/argos-mirar/embudo.ts) · [Selección y presupuesto](../supabase/functions/argos-mirar/index.ts) · [Cupo diario](../supabase/migrations/20261231043338_argos_filtros_y_episodios.sql)

## Pausas, cobertura y archivos

- **Pausas.** Comida y baño conservan sus tiempos reales y el acumulado de cada grupo. El límite se consulta según el puesto y las excepciones configuradas. Se registran las pausas de jornada y las de Cowork. Se conserva el modo de solo registro.
- **Cobertura.** Se requiere una sesión activa, una señal en los últimos dos minutos y diez minutos sin captura desde el inicio efectivo o la última imagen. Se excluyen las pausas, el margen de diez minutos después de una pausa y las llamadas recientes. Al recuperar la señal de captura o dejar de cumplir las condiciones, la alerta técnica se cierra. No constituye una falta.
- **NAS.** El traslado comprueba la copia. La aplicación distingue las fotos del buzón y las trasladadas al NAS. El acceso a una imagen se vuelve a validar. La retención de 30 días se limita a las capturas nuevas desde el corte configurado. Se preservan archivos históricos. Tener una ruta en la base no demuestra una restauración completa.

[Pausas](../supabase/migrations/20261201205122_pausas_reglas_y_vigilante.sql) · [Cobertura](../supabase/migrations/20261231043635_argos_vigia_por_turno.sql) · [Traslado](../supabase/functions/argos-al-nas/index.ts) · [Retención](../supabase/functions/argos-al-nas/retencion.ts) · [Fotos del caso](../frontend/src/hooks/useCasosArgos.ts)

## Automatizaciones verificadas

| Tarea | Frecuencia en Bogotá | Alcance |
|---|---|---|
| Estado del Hub | Cada 15 segundos | Estado de supervisores |
| Pausas | Cada minuto | Registro sin desconexión automática |
| Cobertura | Cada 2 minutos | Una alerta técnica por situación abierta |
| Evidencias | Cada 2 minutos | Revisión por turno, sin sanción |
| Presupuesto | Cada 5 minutos | Aviso y control de consumo |
| Resumen diario | 23:55 | La ejecución del 30 de diciembre generó 6 de 6 notificaciones previstas en Maven |
| Tendencia semanal | Lunes a las 07:00 | Programada para la semana cerrada. Falta comprobar su primera entrega real |

Se mantienen separados los procesos históricos de vigilancia general, reportes graves, armado indiscriminado de casos, bloqueo de revisores, cortes por pausas, análisis de cámara con IA y grabación de clips. Tampoco se reactivaron los vigilantes antiguos de audio, marcas y Hub ni la limpieza antigua de uso de aplicaciones. No se han recreado reglas individuales sin una fuente verificable.

[Informes y destinatarios](../supabase/migrations/20261231023700_argos_reactivar_informes.sql) · [Detalle diario y semanal](../supabase/migrations/20261231033000_argos_actividad_informe.sql)

## Qué se comprobó y qué sigue abierto

- El 30 de diciembre, antes de la corrección, 695 respuestas rápidas negativas pasaron a análisis detallado. Esas dobles consultas explican aproximadamente US$1,74 del gasto estimado. En 395 de ellas el nombre de la aplicación autorizada llegó después de la revisión. También se pagaron 87 comprobaciones aleatorias, incluidas 37 de imágenes repetidas.
- En la primera muestra posterior, 33 revisiones se resolvieron por aplicación, 7 por comparación y 2 con IA rápida. Es una muestra breve. Las capturas recibidas sin revisar no equivalen automáticamente a presupuesto agotado.
- Al comprobar las reglas había 7 evidencias distintas distribuidas entre turnos, ningún grupo de 3 y 2 interrupciones técnicas de captura. El gasto estimado alcanzó US$2,0004 durante la ampliación autorizada. El límite volvió a US$2 antes de medianoche.
- Al cierre del 30 de diciembre quedaron 6.321 capturas de 20 personas, todas con ruta al NAS. Es una verificación del índice, sin abrir una por una las imágenes. Al cambiar el turno se cerraron los dos avisos de cobertura. No se pudo confirmar si esas dos computadoras volvieron a enviar. El día 31 empezó con consumo estimado en cero y un primer cupo de US$0,01388888.
- Se ensayaron las reglas con datos ficticios. El 31 de diciembre se comprobó un episodio real de cámara que llegó al tercer aviso con un reporte y tres notificaciones. Falta observar el primer turno con tres evidencias distintas, sin inducir faltas. Para comprobar el altavoz hay que escuchar la prueba local de voz en el equipo correspondiente.

[Prueba de cobertura](../supabase/tests/argos_vigia_por_turno.ts) · [Prueba de agenda y avisos](../supabase/tests/argos_restaurar_reglas.ts) · [Prueba de presupuesto](../supabase/tests/argos_tope_vigente.ts) · [Prueba de permisos y NAS](../frontend/src/test/monitor/argosRecuperacion.test.tsx)

[Comprobación de producción de solo lectura](../supabase/tests/argos_comprobar_cobertura.sql) · La ruta del NAS se registra tras confirmar la copia. El indicador `en_nas` cambia más tarde, al liberar el buzón de origen. Una alerta técnica cerrada no demuestra por sí sola que haya vuelto la señal.

La [ronda de continuidad](../infra/argos/preparar_ronda.py) puede repetir una vez el archivo si el NAS comunicó únicamente fallos de copia y queda tiempo suficiente para el siguiente ciclo. El reintento espera seis segundos. Una ruta inválida, una respuesta incierta o una copia sin verificar requieren revisar el error. Conservar el original en el servidor y ejecutar primero el [ensayo aislado](../infra/argos/probar_ronda.py) con el original como argumento.
