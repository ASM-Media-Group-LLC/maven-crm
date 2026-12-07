-- Empresas de prueba (07/12/2026). «Northwind Demo» es la cuenta para que Apple revise la
-- app de iPhone. No es una agencia real: la API pública (public-api) ya no la cuenta para
-- decidir si hay varias agencias (si contara, apaga los recursos sin_agencia para Kash).
alter table public.tenants add column if not exists es_demo boolean not null default false;
comment on column public.tenants.es_demo is 'Empresa de prueba (p. ej. la cuenta de revisión de Apple). No cuenta como agencia en public-api.';
update public.tenants set es_demo = true where id = 'd3a00000-0000-4000-8000-00000000a001';
