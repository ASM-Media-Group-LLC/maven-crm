import { readFileSync, mkdirSync, chmodSync } from 'node:fs'
import { join } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'
import { base, correoValido, exigir } from './base.mjs'

const carpeta=process.env.CARPETA
const orden=process.argv[2]
const b=base(carpeta)
const {tx,sql,abierto,evento}=b
const leer=()=>JSON.parse(readFileSync(0,'utf8'))
const imprimir=x=>process.stdout.write(JSON.stringify(x)+'\n')
try{
  if(orden==='copia'){
    const destino=join(carpeta,'copias')
    mkdirSync(destino,{recursive:true,mode:0o700})
    const nombre='jornada-'+Date.now()+'.sqlite'
    const archivo=join(destino,nombre)
    await backup(b.db,archivo)
    chmodSync(archivo,0o600)
    const verificacion=new DatabaseSync(archivo,{readOnly:true})
    try{
      exigir(verificacion.prepare('PRAGMA integrity_check').get().integrity_check==='ok','No se pudo verificar la copia.')
      imprimir({nombre,verificada:true})
    }finally{verificacion.close()}
  }else{
    if(['iniciar','codigo-dueno','importar','exportar'].includes(orden)){
      exigir(!process.stdout.isTTY,'Redirige el resultado a un archivo privado.')
    }
    imprimir(tx(()=>{
      if(orden==='iniciar'){
        abierto()
        exigir(!sql('SELECT 1 FROM cuentas LIMIT 1').get(),'Ya existen cuentas.',409)
        const {correo,nombre}=leer()
        const p=b.alta(correo,nombre,'dueno')
        evento(null,'crear_dueno',p.id)
        return {correo:p.correo,...b.emitir(p,null)}
      }
      const propietario=sql("SELECT * FROM cuentas WHERE rol='dueno' AND activo=1").get()
      exigir(propietario,'Falta el propietario.')
      if(orden==='codigo-dueno'){
        abierto()
        exigir(correoValido(leer().correo)===propietario.correo,'Correo no válido.')
        return {correo:propietario.correo,...b.emitir(propietario,null)}
      }
      if(orden==='importar'){
        abierto()
        const filas=leer()
        exigir(Array.isArray(filas)&&filas.length>0&&filas.length<=500,'Se requiere una lista de 1 a 500 personas.')
        return filas.map(({correo,nombre,rol})=>{
          exigir(!rol||rol==='equipo','Solo se admiten miembros. Delega desde el panel.')
          exigir(!b.buscar(correoValido(correo)),'Correo duplicado. No se importó la lista.')
          const p=b.alta(correo,nombre)
          evento(null,'importar',p.id)
          return {id:p.id}
        })
      }
      if(orden==='congelar'||orden==='reanudar'){
        const cerrado=orden==='congelar'
        sql('UPDATE control SET cerrado=? WHERE id=1').run(Number(cerrado))
        evento(null,orden,propietario.id)
        return {cerrado}
      }
      if(orden==='exportar'){
        evento(null,'exportar',propietario.id)
        return b.exportar()
      }
      exigir(false,'Orden no reconocida.')
    }))
  }
}catch(e){
  console.error(e.estado?e.message:'No se pudo completar la operación.')
  process.exitCode=1
}finally{b.db.close()}
