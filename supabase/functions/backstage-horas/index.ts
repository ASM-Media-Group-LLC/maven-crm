// Únicamente lectura mensual de Cowork para chatters. Maven valida la llave y consume su cupo.
const salida = (status: number, body: unknown = { status }) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function atender(req: Request) {
  if (req.method !== 'GET') return salida(405);
  const mes = new URL(req.url).searchParams.get('mes') || '';
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(mes)) return salida(400);
  const token = req.headers.get('authorization')?.match(/^Bearer (mvk_bs_[0-9a-f]{64})$/)?.[1];
  if (!token) return salida(401);
  try {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
    const huella = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const r = await fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/backstage_horas_chatters', {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000),
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ _huella: huella, _mes: mes + '-01' }),
    });
    if (!r.ok) {
      const fallo = await r.json().catch(() => null);
      const codigo = String(fallo?.code ?? '');
      console.error('backstage-horas rpc', r.status, /^[A-Z0-9]{4,10}$/.test(codigo) ? codigo : 'sin codigo');
      return salida(503);
    }
    const data = await r.json();
    if (data?.status !== 200) return salida([400,403,409,429].includes(data?.status) ? data.status : 503);
    if (data.mes !== mes || !Array.isArray(data.personas)) return salida(503);
    return salida(200, data);
  } catch (error) {
    console.error('backstage-horas lectura', error instanceof Error ? error.name : 'error');
    return salida(503);
  }
}
if (import.meta.main) Deno.serve(atender);
