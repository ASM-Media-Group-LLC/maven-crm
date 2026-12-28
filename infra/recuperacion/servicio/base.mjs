import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join, isAbsolute } from 'node:path'

export function exigir(ok, texto, estado=400) {
  if (!ok) throw Object.assign(new Error(texto), { estado })
}
export function correoValido(valor) {
  const c = String(valor ?? '').trim().toLowerCase()
  exigir(c.length<=254 && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,63}$/.test(c) && !c.includes('..'), 'Revisa el correo.')
  return c
}
export function nombreValido(v) {
  const n = String(v ?? '').trim().replace(/\s+/g,' ')
  exigir(n.length>=2 && n.length<=96 && !/[\x00-\x1f<>]/.test(n), 'Revisa el nombre.')
  return n
}
export const huella = x=>createHash('sha256').update(x).digest('hex')
export function base(carpeta) {
  exigir(carpeta && isAbsolute(carpeta), 'Se requiere una carpeta privada de datos.')
  process.umask(0o077)
  mkdirSync(carpeta,{recursive:true,mode:0o700})
  const db=new DatabaseSync(join(carpeta,'jornada.sqlite'))
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;')
  db.exec(`
    CREATE TABLE IF NOT EXISTS cuentas(
      id TEXT PRIMARY KEY, correo TEXT NOT NULL UNIQUE, nombre TEXT NOT NULL,
      rol TEXT NOT NULL CHECK(rol IN ('dueno','admin','equipo')),
      activo INTEGER NOT NULL DEFAULT 1, creado INTEGER NOT NULL, ultima INTEGER,
      sal TEXT, clave TEXT, codigo TEXT, expira INTEGER);
    CREATE UNIQUE INDEX IF NOT EXISTS un_dueno ON cuentas(rol) WHERE rol='dueno';
    CREATE TABLE IF NOT EXISTS sesiones(
      token TEXT PRIMARY KEY, cuenta TEXT NOT NULL REFERENCES cuentas(id), hasta INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS marcas(
      id TEXT PRIMARY KEY, cuenta TEXT NOT NULL REFERENCES cuentas(id), fecha INTEGER NOT NULL,
      accion TEXT NOT NULL CHECK(accion IN ('entrada','pausa','regreso','salida')),
      UNIQUE(cuenta,fecha));
    CREATE TABLE IF NOT EXISTS mensajes(
      id INTEGER PRIMARY KEY, referencia TEXT NOT NULL UNIQUE, cuenta TEXT NOT NULL REFERENCES cuentas(id),
      fecha INTEGER NOT NULL, texto TEXT NOT NULL, clave TEXT NOT NULL, UNIQUE(cuenta,clave));
    CREATE TABLE IF NOT EXISTS historial(
      id TEXT PRIMARY KEY, fecha INTEGER NOT NULL, actor TEXT, accion TEXT NOT NULL, cuenta TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS control(id INTEGER PRIMARY KEY CHECK(id=1), cerrado INTEGER NOT NULL DEFAULT 0);
    INSERT OR IGNORE INTO control VALUES(1,0);
  `)
  const stmts=new Map()
  function sql(s) {
    if (!stmts.has(s)) stmts.set(s,db.prepare(s))
    return stmts.get(s)
  }
  const tx=fn=>{
    db.exec('BEGIN IMMEDIATE')
    try { const r=fn(); db.exec('COMMIT'); return r }
    catch(e){db.exec('ROLLBACK');throw e}
  }
  const evento=(actor,accion,id)=>sql('INSERT INTO historial VALUES (?,?,?,?,?)').run(randomUUID(),Date.now(),actor,accion,id)
  const cuenta=id=>sql('SELECT * FROM cuentas WHERE id=?').get(id)
  const buscar=c=>sql('SELECT * FROM cuentas WHERE correo=?').get(c)
  const abierto=()=>exigir(!sql('SELECT cerrado FROM control').get().cerrado,'El registro se cerró para el regreso al sistema principal.',409)
  function alta(correo,nombre,rol='equipo') {
    const id=randomUUID()
    sql('INSERT INTO cuentas(id,correo,nombre,rol,creado) VALUES (?,?,?,?,?)').run(id,correoValido(correo),nombreValido(nombre),rol,Date.now())
    return cuenta(id)
  }
  function emitir(persona,actor) {
    const codigo=randomBytes(18).toString('base64url')
    const vence=Date.now()+30*60000
    sql('UPDATE cuentas SET codigo=?,expira=? WHERE id=?').run(huella(codigo),vence,persona.id)
    evento(actor,'codigo',persona.id)
    return {codigo,vence}
  }
  function invalidar(id) {
    sql('DELETE FROM sesiones WHERE cuenta=?').run(id)
    sql('UPDATE cuentas SET codigo=NULL, expira=NULL, ultima=NULL WHERE id=?').run(id)
  }
  function marca(id) {
    const x=sql('SELECT accion,fecha FROM marcas WHERE cuenta=? ORDER BY fecha DESC LIMIT 1').get(id)
    const estado=!x||x.accion==='salida'?'fuera':x.accion==='pausa'?'pausa':'activo'
    const inicio=estado==='fuera'?null:sql("SELECT MAX(fecha) AS inicio FROM marcas WHERE cuenta=? AND accion='entrada'").get(id).inicio
    return {estado,desde:x?.fecha??null,inicio}
  }
  function exportar() {
    return {
      formato:'maven-continuidad-1',exportado:new Date().toISOString(),unidad:'milisegundos UTC',
      cerrado:!!sql('SELECT cerrado FROM control').get().cerrado,
      personas:sql('SELECT id,correo,nombre,rol,activo,creado FROM cuentas ORDER BY creado').all(),
      marcas:sql('SELECT * FROM marcas ORDER BY fecha,id').all(),
      mensajes:sql('SELECT referencia AS id,cuenta,fecha,texto FROM mensajes ORDER BY id').all(),
      historial:sql('SELECT * FROM historial ORDER BY fecha,id').all()
    }
  }
  return {db,sql,tx,cuenta,buscar,alta,invalidar,marca,emitir,evento,abierto,exportar}
}
