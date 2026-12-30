import { servicio } from './servicio.mjs'
const app=servicio({carpeta:process.env.CARPETA, origen:process.env.ORIGEN})
app.listen(8080,'0.0.0.0')
function salir() {
  app.close()
  setTimeout(()=>app.closeAllConnections(),10000).unref()
}
process.once('SIGINT',salir)
process.once('SIGTERM',salir)
