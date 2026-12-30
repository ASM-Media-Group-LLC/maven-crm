import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { base, correoValido, nombreValido, huella } from './base.mjs'
import { servicio } from './servicio.mjs'

// Entorno desechable, aislado de las cuentas y del servidor de la empresa.
const origen = 'http://127.0.0.1'
const titular = { correo: 'titular@example.invalid', nombre: 'Titular' }
const persona = { correo: 'equipo@example.invalid', nombre: 'Equipo' }
const responsable = { correo: 'admin@example.invalid', nombre: 'Responsable' }

function almacen(t) {
  const carpeta = mkdtempSync(join(tmpdir(), 'maven-prueba-'))
  const b = base(carpeta)
  t.after(() => {
    b.db.close()
    rmSync(carpeta, { recursive: true, force: true })
  })
  return { b, carpeta }
}

async function entorno(t) {
  let app
  t.after(cerrar)
  const { b, carpeta } = almacen(t)
  const dueño = b.alta(titular.correo, titular.nombre, 'dueno')
  const inicial = b.emitir(dueño, dueño.id)
  async function iniciar() {
    app = servicio({ carpeta, origen, prueba: true })
    app.listen(0, '127.0.0.1')
    await once(app, 'listening')
  }
  async function cerrar() {
    if (!app?.listening) return
    app.close()
    await once(app, 'close')
  }
  await iniciar()
  async function pedir(ruta, sesion = '', datos, estado = 200, cabeceras = {}) {
    const response = await fetch(origen + ':' + app.address().port + '/api/' + ruta, {
      method: datos === undefined ? 'GET' : 'POST',
      headers: { Origin: origen, 'X-Maven': '1', 'Content-Type': 'application/json', Cookie: sesion, ...cabeceras },
      body: datos === undefined ? undefined : JSON.stringify(datos)
    })
    const json = await response.json()
    assert.equal(response.status, estado, ruta + ' devolvió ' + response.status + ' en vez de ' + estado)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    return { ...json, cookie: response.headers.get('set-cookie') }
  }
  async function entrar(correo, codigo) {
    const { cookie } = await pedir('entrar', '', { correo, codigo })
    assert.match(cookie, /HttpOnly/)
    assert.match(cookie, /SameSite=Strict/)
    assert.match(cookie, /Path=\/maven\//)
    return cookie.split(';')[0]
  }
  return { b, dueño, inicial, pedir, entrar, reiniciar: async () => { await cerrar(); await iniciar() } }
}

test('Validación, dueño único y reversión completa de una transacción fallida', t => {
  const { b } = almacen(t)
  assert.equal(correoValido('  Persona@Example.INVALID '), 'persona@example.invalid')
  assert.equal(nombreValido('  Ana   García '), 'Ana García')
  assert.throws(() => correoValido('incorrecto'))
  assert.throws(() => nombreValido('<b>'))
  b.alta(titular.correo, titular.nombre, 'dueno')
  assert.throws(() => b.tx(() => {
    b.alta(persona.correo, persona.nombre)
    b.alta(responsable.correo, responsable.nombre, 'dueno')
  }))
  assert.equal(b.exportar().personas.length, 1)
  assert.equal(b.buscar(persona.correo), undefined)
})

test('La sesión exige un código vigente de un solo uso o la clave privada, y se puede cerrar', async t => {
  const { b, dueño, inicial, pedir, entrar } = await entorno(t)
  await pedir('estado', '', undefined, 401)
  await pedir('exportar', '', undefined, 401)
  await pedir('entrar', '', { ...titular, codigo: inicial.codigo }, 403, { Origin: 'https://otro.invalid' })
  await pedir('entrar', '', { ...titular, codigo: inicial.codigo }, 403, { 'X-Maven': '' })
  assert.equal(b.cuenta(dueño.id).codigo, huella(inicial.codigo))
  b.sql('UPDATE cuentas SET expira=0 WHERE id=?').run(dueño.id)
  await pedir('entrar', '', { ...titular, codigo: inicial.codigo }, 401)
  const { codigo } = b.emitir(dueño, dueño.id)
  const sesion = await entrar(titular.correo, codigo)
  await pedir('entrar', '', { ...titular, codigo }, 401)
  await pedir('clave', sesion, { clave: 'corta' }, 400)
  const clave = randomUUID()
  await pedir('clave', sesion, { clave })
  assert.notEqual(b.cuenta(dueño.id).clave, clave)
  await pedir('clave', sesion, { clave: randomUUID() }, 400)
  await pedir('salir', sesion, {})
  await pedir('estado', sesion, undefined, 401)
  const segunda = await entrar(titular.correo, clave)
  assert.equal((await pedir('estado', segunda)).yo.conClave, true)
  const nuevo = b.emitir(dueño, dueño.id)
  const tercera = await entrar(titular.correo, nuevo.codigo)
  await pedir('estado', segunda, undefined, 401)
  await pedir('entrar', '', { ...titular, codigo: clave }, 401)
  b.sql('UPDATE sesiones SET hasta=0 WHERE cuenta=?').run(dueño.id)
  await pedir('estado', tercera, undefined, 401)
})

test('El dueño delega tras la activación. Un administrador no puede suplantar a un miembro ni ascender a nadie', async t => {
  const { dueño, inicial, pedir, entrar } = await entorno(t)
  const titularSesion = await entrar(titular.correo, inicial.codigo)
  const invitacion = await pedir('invitar', titularSesion, responsable)
  const admin = await entrar(responsable.correo, invitacion.codigo)
  const { yo } = await pedir('estado', admin)
  const delegar = { id: yo.id, administrador: true }
  await pedir('administrar', titularSesion, delegar, 409)
  await pedir('clave', admin, { clave: randomUUID() })
  await pedir('invitar', admin, persona, 403)
  await pedir('administrar', titularSesion, delegar)
  await pedir('exportar', admin, undefined, 403)
  await pedir('revocar', admin, { id: dueño.id }, 403)
  await pedir('invitar', admin, titular, 403)
  const pase = await pedir('invitar', admin, { ...persona, rol: 'admin' })
  const sesion = await entrar(persona.correo, pase.codigo)
  const estado = await pedir('estado', sesion)
  assert.equal(estado.yo.administrador, false)
  assert.ok(estado.equipo.every(p => !('correo' in p)))
  const id = estado.yo.id
  await pedir('invitar', admin, persona, 403)
  await pedir('clave', sesion, { clave: randomUUID() })
  await pedir('invitar', admin, persona, 403)
  await pedir('administrar', admin, { id, administrador: true }, 403)
  await pedir('exportar', sesion, undefined, 403)
  await pedir('revocar', sesion, { id: yo.id }, 403)
  await pedir('revocar', titularSesion, { id })
  await pedir('estado', sesion, undefined, 401)
  await pedir('invitar', admin, persona, 403)
  await pedir('administrar', titularSesion, { ...delegar, administrador: false })
  await pedir('invitar', admin, persona, 403)
})

test('La jornada y el chat sobreviven al reinicio sin duplicados. Al cerrar se conserva la exportación', async t => {
  const { b, inicial, pedir, entrar, reiniciar } = await entorno(t)
  const propietario = await entrar(titular.correo, inicial.codigo)
  await pedir('mensaje', propietario, { texto: 'Anterior al alta', clave: randomUUID() })
  // Mantener estrictamente separadas las dos fechas, incluso en equipos rápidos.
  await new Promise(resolve => setTimeout(resolve, 5))
  const { codigo } = await pedir('invitar', propietario, persona)
  const sesion = await entrar(persona.correo, codigo)
  const ver = () => pedir('estado', sesion)
  assert.equal((await ver()).mensajes.length, 0)
  const mensaje = { texto: '  Registro de prueba  ', clave: randomUUID() }
  await pedir('mensaje', sesion, mensaje)
  await pedir('mensaje', sesion, mensaje)
  assert.deepEqual((await ver()).mensajes.map(m => m.texto), ['Registro de prueba'])
  assert.equal((await pedir('estado', propietario)).mensajes.length, 2)
  await pedir('marcar', sesion, { accion: 'regreso', esperado: null }, 409)
  for (const [accion, estado] of [['entrada','activo'], ['pausa','pausa'], ['regreso','activo'], ['salida','fuera']]) {
    const marca = { accion, esperado: (await ver()).marca.desde }
    await pedir('marcar', sesion, marca)
    await pedir('marcar', sesion, marca, 409)
    if (accion === 'pausa') await reiniciar()
    assert.equal((await ver()).marca.estado, estado)
  }
  b.sql('UPDATE control SET cerrado=1').run()
  await pedir('mensaje', sesion, { texto: 'Fuera', clave: randomUUID() }, 409)
  await pedir('marcar', sesion, { accion: 'entrada', esperado: (await ver()).marca.desde }, 409)
  await pedir('invitar', propietario, responsable, 409)
  const copia = await pedir('exportar', propietario)
  assert.equal(copia.cerrado, true)
  assert.equal(copia.mensajes.length, 2)
  assert.deepEqual(copia.marcas.map(m => m.accion), ['entrada','pausa','regreso','salida'])
  for (const lotes of [copia.marcas, copia.mensajes]) {
    assert.equal(new Set(lotes.map(m => m.id)).size, lotes.length)
    assert.ok(lotes.every(m => m.fecha > 0))
  }
  assert.doesNotMatch(JSON.stringify(copia), /"(sal|clave|codigo|token|expira|sesiones)":/)
  b.sql('UPDATE control SET cerrado=0').run()
  await pedir('mensaje', sesion, { texto: 'Servicio disponible', clave: randomUUID() })
})
