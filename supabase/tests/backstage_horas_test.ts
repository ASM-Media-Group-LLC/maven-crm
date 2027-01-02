import { atender } from '../functions/backstage-horas/index.ts';
for (const [metodo,mes,status] of [['POST','2026-12',405],['GET','2026-13',400],['GET','2026-12',401]] as const) {
  Deno.test('Backstage rechaza ' + status, async () => {
    const r=await atender(new Request('https://example.invalid/?mes='+mes,{method:metodo}));
    if (r.status !== status || r.headers.get('Cache-Control') !== 'private, no-store') throw Error('Respuesta inesperada');
  });
}
