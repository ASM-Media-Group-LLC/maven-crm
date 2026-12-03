-- Los 3 triggers de difusión del chat (20261203065445) con nombre zz_… para que
-- corran DESPUÉS de los demás de cada tabla (orden alfabético; lo vigila
-- supabase/tests/api_messenger_escritura.ts). Mismo trabajo, otro nombre: en
-- producción se aplicó así (03/12/2026). Idempotente.
drop trigger if exists chat_messages_difusion_insert on public.chat_messages;
drop trigger if exists chat_messages_difusion_update on public.chat_messages;
drop trigger if exists chat_participants_difusion_insert on public.chat_participants;

create or replace trigger zz_chat_messages_difusion_insert
  after insert on public.chat_messages
  referencing new table as nuevas
  for each statement execute function public.chat_difusion_mensajes_nuevos();

create or replace trigger zz_chat_messages_difusion_update
  after update on public.chat_messages
  referencing old table as viejas new table as nuevas
  for each statement execute function public.chat_difusion_mensajes_cambiados();

create or replace trigger zz_chat_participants_difusion_insert
  after insert on public.chat_participants
  referencing new table as nuevas
  for each statement execute function public.chat_difusion_participantes_nuevos();
