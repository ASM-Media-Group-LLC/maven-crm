export class Fallo extends Error {}
export function exigir(ok: unknown, codigo = "invalid"): asserts ok {
  if (!ok) throw new Fallo(codigo);
}
export function dominio(raw: unknown) {
  const name = String(raw ?? "").trim().toLowerCase();
  exigir(
    name.length <= 253 &&
      /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(name),
  );
  return name;
}
export function local(raw: unknown) {
  const s = String(raw ?? "").trim().toLowerCase();
  exigir(s.length <= 64 && /^[a-z0-9]+([._-][a-z0-9]+)*$/.test(s));
  return s;
}
export function direccion(raw: unknown) {
  const s = String(raw ?? "").trim().toLowerCase();
  exigir(s.length <= 254 && /^[a-z0-9._+-]{1,64}@[^@]+$/.test(s));
  dominio(s.split("@")[1]);
  return s;
}
export function dominioMaven(raw: string) {
  const name = dominio(raw);
  exigir(
    name === "maven-ai.me",
    "config",
  );
  return name;
}
export function texto(raw: unknown, max: number) {
  exigir(
    typeof raw === "string" && raw.trim() && raw.length <= max &&
      !raw.includes("\0"),
  );
  return raw.trim();
}
export function asunto(raw: unknown) {
  const s = texto(raw, 200);
  exigir(!/[\r\n]/.test(s));
  return s;
}
export function uuid(raw: unknown) {
  exigir(
    typeof raw === "string" &&
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(raw),
  );
  return raw;
}
// Solo correo directo. No redistribuir copias ni reenviados desde las cabeceras.
export function entrega(to: unknown, domain: string) {
  if (!Array.isArray(to) || to.length !== 1) return null;
  try {
    const [alias, host] = direccion(to[0]).split("@");
    return host === domain ? local(alias) : null;
  } catch {
    return null;
  }
}
export function salida(to: string, domain: string, permitidos: string[], externa = false) {
  const [alias, host] = direccion(to).split("@");
  if (host === domain) return local(alias);
  exigir(externa || permitidos.includes(direccion(to)), "restricted");
  return null;
}
