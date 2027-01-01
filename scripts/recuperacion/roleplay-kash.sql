-- Operación manual para el proyecto de continuidad. Los perfiles y criterios
-- del evaluador son globales en este esquema. No aplicarlo en bases compartidas.
do $recuperar$
declare
  kash constant uuid := 'a33442d8-d927-4274-82b0-cd7707312c33';
begin
  perform pg_advisory_xact_lock(hashtextextended('restaurar-roleplay-kash',0));
  if not exists(select from public.tenants where id=kash and slug='kash' and active)
     or exists(select from public.tenants where id<>kash and active) then
    raise exception 'Solo para la base independiente y activa de KASH';
  end if;
  lock table public.chatter_config,public.chatter_criteria_defaults,public.chatter_profiles in share row exclusive mode;
  insert into public.chatter_config(id) values (1) on conflict(id) do nothing;
  if not exists(select from public.chatter_criteria_defaults) then
    -- ORIGINAL_CRITERIA de useChatterEvaluator. Mantener el orden y peso inicial.
    insert into public.chatter_criteria_defaults(position,label,label_en,weight,is_active) values
      (1,'Detección de oportunidad de venta','Detecting a sales opportunity',1,true),
      (2,'Cierre o intento de venta','Closing or attempting a sale',1,true),
      (3,'Conexión emocional real','Real emotional connection',1,true),
      (4,'Personalización estratégica','Strategic personalization',1,true),
      (5,'Lenguaje emocional y sugestivo','Emotional and suggestive language',1,true),
      (6,'Coherencia del personaje','Character coherence',1,true),
      (7,'Control del ritmo y escalada','Pace and escalation control',1,true),
      (8,'Manejo de objeciones','Objection handling',1,true),
      (9,'Ortografía y presentación','Spelling and presentation',1,true),
      (10,'Tiempos de respuesta','Response times',1,true);
  end if;
  if not exists(select from public.chatter_profiles) then
    -- Solo escenarios de práctica. Sin usuarios, archivos, enlaces ni datos reales.
    insert into public.chatter_profiles(key,name,name_en,age,age_en,greeting,greeting_en,extra,extra_en) values
      ('practica-inicio','Práctica 1 · Nora (ficticia)','Practice 1 · Nora (fictional)','27','27',
       '¡Hola! ¿Qué te trajo por aquí?','Hi! What brings you here?',
       'Primer contacto. Nora es ilustradora y le gustan los viajes. Descubre un interés del visitante y retómalo con una pregunta concreta.',
       'First contact. Nora is an illustrator who likes travel. Identify a visitor interest and ask a specific follow-up question.'),
      ('practica-dudas','Práctica 2 · Vera (ficticia)','Practice 2 · Vera (fictional)','31','31',
       'Hola, ¿qué te gustaría saber antes de decidir?','Hi, what would you like to know before deciding?',
       'Manejo de dudas. Vera es fotógrafa. Aclara qué espera la persona, explica las opciones sin inventar precios y respeta su decisión.',
       'Handling questions. Vera is a photographer. Clarify expectations, explain the options without making up prices and respect the decision.'),
      ('practica-seguimiento','Práctica 3 · Sol (ficticia)','Practice 3 · Sol (fictional)','29','29',
       '¡Qué gusto volver a hablar! ¿Retomamos lo que dejamos pendiente?','Good to hear from you again! Shall we pick up where we left off?',
       'Seguimiento. Sol es diseñadora. Confirma lo acordado en el ejercicio, resuelve una objeción y cierra con un siguiente paso claro.',
       'Follow-up. Sol is a designer. Confirm the agreement in this exercise, address one concern and finish with a clear next step.');
  end if;
  if not exists(select from cron.job where jobname='chatter-sessions-auto-end')
     and not exists(select from cron.job where command ilike '%end_expired_chatter_sessions%') then
    perform cron.schedule('chatter-sessions-auto-end','* * * * *','SELECT public.end_expired_chatter_sessions();');
  end if;
end $recuperar$;
