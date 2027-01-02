// Lee y devuelve registros binarios con longitud. No guarda el contenido en disco.
import * as pgp from "./openpgp.min.mjs"
import fs from "node:fs"
import { once } from "node:events"

const key = await pgp.readKey({binaryKey: fs.readFileSync(process.argv[2])})
if (key.isPrivate()) throw Error("Solo se admite un certificado público")
async function write(bytes) {
  if (!process.stdout.write(bytes)) await once(process.stdout, "drain")
}
let position=0
let buf=Buffer.alloc(4), header=true
for await (const chunk of process.stdin) {
  let start=0
  while(start<chunk.length) {
    const n=Math.min(buf.length-position,chunk.length-start)
    chunk.copy(buf,position,start,start+n)
    start+=n
    position+=n
    if(position!==buf.length) continue
    position=0
    if(header){
      const size=buf.readUInt32BE()
      if(size<1||size>150000000) throw Error("Tamaño no admitido")
      buf=Buffer.alloc(size)
      header=false
    } else {
      const message=await pgp.createMessage({binary:buf})
      const cipher=await pgp.encrypt({message,encryptionKeys:key,format:"binary",
        config:{preferredCompressionAlgorithm:pgp.enums.compression.uncompressed}})
      const len=Buffer.alloc(4)
      len.writeUInt32BE(cipher.length)
      await write(len)
      await write(cipher)
      buf=Buffer.alloc(4)
      header=true
    }
  }
}
if(!header||position!==0) throw Error("Transmisión incompleta")
