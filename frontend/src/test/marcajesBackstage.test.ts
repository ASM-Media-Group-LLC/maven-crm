import { it, expect } from 'vitest';

const archivos = import.meta.glob('../../../supabase/migrations/*_marcajes_chatters_backstage.sql', { query: '?raw', import: 'default', eager: true });
const sql = String(Object.values(archivos)[0]);
it('Backstage recibe solo las marcas del equipo de chatters con su permiso de lectura', () => {
  expect(sql).toContain("scopes = array['backstage:horas:read']");
  expect(sql).toContain("r.role='Chatter'");
  expect(sql).toContain('from equipo e join public.turno_marcas t on t.user_id=e.id');
  expect(sql).toContain("jsonb_build_object('entrada',t.inicio,'salida',t.fin)");
  expect(sql).toContain("or t.fin is null");
  expect(sql).toContain("coalesce(m.marcas,'[]'::jsonb)");
  expect(sql).toContain('from public,anon,authenticated');
  expect(sql).not.toMatch(/update public[.]turno_marcas|insert into|delete from/i);
});
