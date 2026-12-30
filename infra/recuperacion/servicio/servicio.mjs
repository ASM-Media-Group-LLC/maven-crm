import { createServer } from 'node:http'
import { randomBytes,randomUUID,scrypt,timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { readFileSync } from 'node:fs'
import { base,huella,correoValido,nombreValido,exigir } from './base.mjs'

const derivar=promisify(scrypt)
const cifrar=async (valor,sal)=>(await derivar(valor,sal,64,{N:32768,r:8,p:3,maxmem:67108864})).toString('hex')
const seguro=(a,b)=>!!b && a.length===b.length && timingSafeEqual(Buffer.from(a),Buffer.from(b))
const archivos=new Map([['/',['index.html','text/html']],['/cliente.js',['cliente.js','text/javascript']],['/estilo.css',['estilo.css','text/css']]])
const sesionSegundos=7*24*3600
const publico=p=>({id:p.id,nombre:p.nombre,dueno:p.rol==='dueno',administrador:p.rol!=='equipo',activo:!!p.activo})
const mismo=(user)=>({...publico(user),correo:user.correo,conClave:!!user.clave})
export function servicio({carpeta,origen,prueba=false}) {
  const url=new URL(origen)
  exigir(url.origin===origen && (prueba?url.hostname==='127.0.0.1':url.protocol==='https:'),'Origen no válido.')
  const b=base(carpeta)
  const {sql,tx,buscar,cuenta,marca,evento,abierto}=b
  const limites=new Map()
  function limite(k,n,ms=60000){
    const ahora=Date.now()
    const f=limites.get(k)
    if(!f||f.hasta<=ahora){limites.set(k,{n:1,hasta:ahora+ms});return}
    exigir(++f.n<=n,'Demasiados intentos. Inténtalo más tarde.',429)
  }
  const limpiar=setInterval(()=>{
    for(const [k,v] of limites)if(v.hasta<Date.now())limites.delete(k)
    sql('DELETE FROM sesiones WHERE hasta<?').run(Date.now())
    sql('UPDATE cuentas SET codigo=NULL,expira=NULL WHERE expira<?').run(Date.now())
  },60000).unref()
  const usuarioPorSesion=t=>sql('SELECT c.* FROM cuentas c JOIN sesiones s ON s.cuenta=c.id WHERE s.token=? AND s.hasta>? AND c.activo=1').get(t,Date.now())
  let ocupadas=0
  async function comparar(valor,sal) {
    exigir(ocupadas<4,'Inténtalo nuevamente en un momento.',429)
    ocupadas++
    try{return await cifrar(valor,sal)}finally{ocupadas--}
  }
  function pendienteDe(p,actor) {
    return p.activo && p.rol==='equipo' && !!sql(`SELECT 1 FROM historial WHERE cuenta=? AND actor=? AND accion='codigo'
      AND NOT EXISTS(SELECT 1 FROM historial WHERE cuenta=? AND accion IN ('acceso_codigo','revocar'))
      AND rowid=(SELECT MAX(rowid) FROM historial WHERE cuenta=? AND accion='codigo')`).get(p.id,actor,p.id,p.id)
  }
  function estado(u) {
    const ahora=Date.now()
    if(!u.ultima||ahora-u.ultima>=20000)sql('UPDATE cuentas SET ultima=? WHERE id=?').run(ahora,u.id)
    const equipo=sql('SELECT id,nombre,correo,rol,activo,ultima FROM cuentas WHERE activo=1 OR ? ORDER BY nombre').all(Number(u.rol!=='equipo')).map(p=>{
      const m=marca(p.id)
      return {...publico(p),estado:m.estado,enLinea:!!p.activo&&ahora-p.ultima<75000,...(u.rol==='equipo'?{}:{correo:p.correo,puedeEmitir:u.rol==='dueno'||pendienteDe(p,u.id)})}
    })
    const mensajes=sql('SELECT m.id,m.texto,m.fecha,c.id AS autorId,c.nombre AS autor FROM mensajes m JOIN cuentas c ON c.id=m.cuenta WHERE m.fecha>=? ORDER BY m.id DESC LIMIT 100').all(u.creado).reverse()
    return {yo:mismo(u),marca:marca(u.id),equipo,mensajes,ahora}
  }
  const app=createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
    const json=(obj,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj))}
    const cookie=(v,ttl=sesionSegundos)=>res.setHeader('Set-Cookie','mvn_cont='+v+'; Max-Age='+ttl+'; HttpOnly; SameSite=Strict; Path=/maven/'+(prueba?'':'; Secure'))
    try{
      res.setHeader('Cache-Control','no-store')
      res.setHeader('X-Content-Type-Options','nosniff')
      res.setHeader('Referrer-Policy','no-referrer')
      res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
      res.setHeader('X-Robots-Tag','noindex, nofollow')
      res.setHeader('Permissions-Policy','microphone=(), camera=(), geolocation=()')
      const ruta=req.url
      if(req.method==='GET'&&archivos.has(ruta)){
        const [f,tipo]=archivos.get(ruta)
        const datos=readFileSync(new URL('./public/'+f,import.meta.url))
        res.writeHead(200,{'Content-Type':tipo+'; charset=utf-8'});res.end(datos);return
      }
      if(req.method==='GET'&&ruta==='/api/salud')return json({ok:sql('SELECT 1 AS funciona').get().funciona===1})
      exigir(ruta.startsWith('/api/'),'Ruta no disponible.',404)
      const ip=prueba?'local':req.headers['x-real-ip'] || req.socket.remoteAddress
      const post=req.method==='POST'
      exigir(post||req.method==='GET','Método no permitido.',405)
      const t=huella((req.headers.cookie||'').match(/(?:^|;\s*)mvn_cont=([0-9a-f]{64})(?:;|$)/)?.[1]||'')
      let datos={}
      if(post){
        exigir(req.headers.origin===origen&&req.headers['x-maven']==='1'&&/^application\/json(?:;|$)/i.test(req.headers['content-type']||''),'Solicitud rechazada.',403)
        let len=0; const bloques=[]
        for await(const parte of req){len+=parte.length;exigir(len<=8192,'Solicitud demasiado grande.',413);bloques.push(parte)}
        try{datos=JSON.parse(Buffer.concat(bloques).toString())}catch{exigir(false,'Solicitud no válida.')}
        exigir(datos&&typeof datos==='object'&&!Array.isArray(datos),'Solicitud no válida.')
      }
      if(post&&ruta==='/api/entrar'){
        const fallo='El acceso no es válido o venció. Solicita otro código o revisa tu contraseña.'
        limite('ip:'+ip,100,60000)
        const correo=correoValido(datos.correo)
        limite('correo:'+correo,10,300000)
        const codigo=datos.codigo
        exigir(typeof codigo==='string'&&codigo.length>=1&&codigo.length<=120,fallo,401)
        const p=buscar(correo)
        const conCodigo=p?.activo&&p.expira>Date.now()&&seguro(huella(codigo),p.codigo)
        if(!conCodigo){
          const h=await comparar(codigo,p?.sal||'sin-credencial-registrada')
          exigir(p?.activo&&seguro(h,p.clave),fallo,401)
        }
        const nuevo=randomBytes(32).toString('hex')
        tx(()=>{
          const actual=cuenta(p.id)
          exigir(actual.activo&&(conCodigo?actual.expira>Date.now()&&seguro(huella(codigo),actual.codigo):actual.clave===p.clave),fallo,401)
          if(conCodigo){
            b.invalidar(p.id)
            sql('UPDATE cuentas SET clave=NULL, sal=NULL WHERE id=?').run(p.id)
          }
          sql('DELETE FROM sesiones WHERE token=?').run(t)
          sql('INSERT INTO sesiones VALUES (?,?,?)').run(huella(nuevo),p.id,Date.now()+sesionSegundos*1000)
          evento(p.id,conCodigo?'acceso_codigo':'acceso_clave',p.id)
        })
        limites.delete('correo:'+correo)
        cookie(nuevo)
        return json({ok:true})
      }
      const u=usuarioPorSesion(t)
      exigir(u,'Inicia sesión.',401)
      if(!post&&ruta==='/api/estado')return json(estado(u))
      if(!post&&ruta==='/api/exportar'){
        exigir(u.rol==='dueno','Solo el dueño puede exportar.',403)
        limite('exportar',5)
        res.setHeader('Content-Disposition','attachment; filename="maven-continuidad-'+Date.now()+'.json"')
        return json(tx(()=>{evento(u.id,'exportar',u.id);return b.exportar()}))
      }
      exigir(post,'Acción no disponible.',405)
      limite('acciones:'+u.id,100)
      if(ruta==='/api/salir'){
        sql('DELETE FROM sesiones WHERE token=?').run(t)
        if(!sql('SELECT 1 FROM sesiones WHERE cuenta=? AND hasta>?').get(u.id,Date.now()))sql('UPDATE cuentas SET ultima=NULL WHERE id=?').run(u.id)
        cookie('',0);return json({ok:true})
      }
      if(ruta==='/api/clave'){
        exigir(!u.clave&&typeof datos.clave==='string'&&datos.clave.trim().length>=14&&datos.clave.length<=120,'Usa entre 14 y 120 caracteres. Solo puedes crearla una vez.')
        limite('claves:'+u.id,6)
        const sal=randomBytes(24).toString('hex')
        const clave=await comparar(datos.clave,sal)
        tx(()=>{
          exigir(usuarioPorSesion(t)?.id===u.id&&!cuenta(u.id).clave,'Actualiza la página.',409)
          sql('UPDATE cuentas SET sal=?,clave=?,codigo=NULL,expira=NULL WHERE id=?').run(sal,clave,u.id)
          evento(u.id,'definir_clave',u.id)
        })
        return json({ok:true})
      }
      const resultado=tx(()=>{
        abierto()
        if(ruta==='/api/marcar'){
          const m=marca(u.id),accion=datos.accion
          const permitidas={fuera:['entrada'],activo:['pausa','salida'],pausa:['regreso','salida']}
          exigir(datos.esperado===m.desde&&permitidas[m.estado].includes(accion),'Tu jornada cambió. Actualiza para ver la última marca.',409)
          sql('INSERT INTO marcas VALUES (?,?,?,?)').run(randomUUID(),u.id,Math.max(Date.now(),(m.desde??0)+1),accion)
        }else if(ruta==='/api/mensaje'){
          limite('chat:'+u.id,35)
          const {texto,clave}=datos
          exigir(typeof texto==='string'&&texto.trim()&&texto.length<=2000&&typeof clave==='string'&&/^[a-z0-9-]{12,80}$/i.test(clave),'Revisa el mensaje.')
          sql('INSERT INTO mensajes(referencia,cuenta,fecha,texto,clave) VALUES (?,?,?,?,?) ON CONFLICT(cuenta,clave) DO NOTHING').run(randomUUID(),u.id,Date.now(),texto.trim(),clave)
        }else if(ruta==='/api/invitar'){
          exigir(u.rol!=='equipo','Se requiere autorización.',403)
          const correo=correoValido(datos.correo),nombre=nombreValido(datos.nombre)
          const previa=buscar(correo)
          exigir(!previa||u.rol==='dueno'||pendienteDe(previa,u.id),'Solicita al dueño que restablezca ese acceso.',403)
          const p=previa||b.alta(correo,nombre)
          exigir(p.rol==='equipo'||(u.rol==='dueno'&&p.rol==='admin'),'No puedes cambiar ese acceso.',403)
          exigir(p.activo||u.rol==='dueno','Solo el dueño puede reactivar una cuenta.',403)
          if(!p.activo)sql('UPDATE cuentas SET activo=1,creado=? WHERE id=?').run(Date.now(),p.id)
          return b.emitir(p,u.id)
        }else if(ruta==='/api/revocar'||ruta==='/api/administrar'){
          exigir(u.rol!=='equipo','Se requiere autorización.',403)
          const p=cuenta(String(datos.id))
          exigir(p?.activo&&p.rol!=='dueno'&&u.rol==='dueno','No puedes modificar esa cuenta.',403)
          if(ruta==='/api/revocar'){
            b.invalidar(p.id)
            sql("UPDATE cuentas SET activo=0,rol='equipo',clave=NULL,sal=NULL WHERE id=?").run(p.id)
            evento(u.id,'revocar',p.id)
          }else{
            exigir(u.rol==='dueno'&&typeof datos.administrador==='boolean','Solo el dueño designa administradores.',403)
            const rol=datos.administrador?'admin':'equipo'
            exigir(rol!=='admin'||p.clave,'Primero debe entrar y crear su contraseña. Confirma su identidad por privado.',409)
            sql('UPDATE cuentas SET rol=?,codigo=NULL,expira=NULL WHERE id=?').run(rol,p.id)
            evento(u.id,rol==='admin'?'designar_admin':'quitar_admin',p.id)
          }
        }else exigir(false,'Ruta no disponible.',404)
        return {}
      })
      json({ok:true,...resultado})
    }catch(e){
      if(!res.headersSent)json({error:e.estado?e.message:'No pudimos completar la operación. Vuelve a intentarlo.'},e.estado||500)
      else res.end()
    }
  })
  app.on('close',()=>{clearInterval(limpiar);b.db.close()})
  return app
}
