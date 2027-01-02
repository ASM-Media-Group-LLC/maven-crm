// Esta función no recibe consultas, credenciales, nombres de tablas ni destinos.
// Cada despliegue fija un proyecto, su verificador de firma y un certificado público.
import postgres from "npm:postgres@3.4.7"
import { proyecto, alias, verificador, receptor, inventario, estructura } from "./ajustes.ts"
const api = Deno.env.get("SUPABASE_URL")
const headers = {"Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff"}
const utf8 = new TextEncoder()
const decode = (s:string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const ident = (s:string) => '"' + s.replaceAll('"','""') + '"'
const literal = (s:string) => "'" + s.replaceAll("'","''") + "'"
const denied = () => new Response("Acceso rechazado",{status:401,headers})
const signing = crypto.subtle.importKey("raw",decode(verificador),"Ed25519",false,["verify"])
const usadas = new Map<string,number>()

async function authorize(req:Request) {
  if (req.method!=="POST" || api!=="https://"+proyecto+".supabase.co" ||
      req.headers.has("origin") || !req.body || !/^[0-9]{1,4}$/.test(req.headers.get("content-length")||"")) return
  const sig = req.headers.get("x-firma") || ""
  if (sig.length!==88) return
  const raw = await req.text()
  if (raw.length>7600 || !await crypto.subtle.verify("Ed25519",await signing,decode(sig),
        utf8.encode("respaldo-v1\n"+proyecto+"\n"+raw))) return
  const o = JSON.parse(raw), t=Date.now()
  if (!Number.isSafeInteger(o.ms)||Math.abs(t-o.ms)>60000||
      !/^[a-f0-9]{32}$/.test(o.nonce)||usadas.has(o.nonce)) return
  for (const [n,ms] of usadas) if(t>ms+60000) usadas.delete(n)
  usadas.set(o.nonce,o.ms)
  return o
}

function db(){
  return postgres(Deno.env.get("SUPABASE_DB_URL")!,{prepare:false,max:1,connect_timeout:12,
    idle_timeout:5, onnotice:()=>{}, connection:{application_name:"respaldo_lectura"}})
}

type Tabla={s:string,t:string,b:string|number,n:string|number,pk:string[]|null}
const from = (v:Tabla)=>ident(v.s)+"."+ident(v.t)
function* groups(tables:Tabla[]) {
  let batch:Tabla[]=[], size=0
  for(const v of tables) {
    if(batch.length && (size + Number(v.b)>4800000 ||batch.length>=45)){
      yield batch
      size=0
      batch=[]
    }
    size+=Number(v.b)
    batch.push(v)
  }
  if(batch.length) yield batch
}

function stream() {
  let cancel=false
  const body=new ReadableStream({
    cancel(){ cancel=true },
    async start(ctrl){
      const sql=db()
      let index=0
      const emit=(o:object)=>ctrl.enqueue(utf8.encode(JSON.stringify(o)+"\n"))
      try{
        await sql.begin("isolation level repeatable read read only", async tx=>{
          await tx.unsafe("set local statement_timeout='30s'")
          await tx.unsafe("set local lock_timeout='2s'")
          await tx.unsafe("set local search_path=pg_catalog,extensions,public")
          await tx.unsafe("set local standard_conforming_strings=on")
          const tables=await tx.unsafe(inventario) as unknown as Tabla[]
          if(!tables.length) throw Error()
          async function seal(tag:string, query:string){
            if(cancel) throw Error()
            const [row]=await tx.unsafe("select encode(extensions.pgp_pub_encrypt(("+query+")::text,decode($1,'base64'),'cipher-algo=aes256,compress-algo=2,compress-level=5'),'base64') as paquete",[receptor])
            if(!row?.paquete) throw Error()
            emit({tag, paquete:row.paquete.replaceAll("\n","")})
          }
          await seal("definiciones",estructura)
          const expected:Record<string,unknown>=Object.create(null)
          let total=0
          for(const batch of groups(tables)){
            const counts=await tx.unsafe(batch.map((v,i)=>"select "+i+" as i, count(*)::text as n from "+from(v)).join(" union all "))
            for(const c of counts){
              const table=batch[c.i]
              table.n=Number(c.n)
              expected[table.s+"."+table.t]={rows:table.n,pk:table.pk}
              total+=table.n
            }
          }
          await seal("inventario","select "+literal(JSON.stringify(expected))+"::json")
          async function data(batch:Tabla[],offset=0,limit=0) {
            const parts=batch.map(v=>{
              let src=from(v)
              if(limit&&v.pk?.length) src+=" order by "+v.pk.map(ident).join(",")+" limit "+limit+" offset "+offset
              return "select json_build_object('esquema',"+literal(v.s)+",'tabla',"+literal(v.t)+
                ",'inicio',"+offset+",'filas',coalesce(json_agg(q),'[]'::json),'total',count(*)) parte from (select * from "+src+") q"
            })
            await seal("lote-"+String(index++).padStart(4,"0"),
              "select json_build_object('proyecto',"+literal(alias)+",'version',1,'fecha',transaction_timestamp(),'datos',json_agg(u.parte)) from ("+parts.join(" union all ")+") u")
          }
          for(const batch of groups(tables)) {
            const first=batch[0]
            if(batch.length===1 && Number(first.b)>4800000 && first.pk?.length && Number(first.n)>0) {
              const n=Number(first.n)
              const step=Math.max(1,Math.ceil(n/Math.ceil(Number(first.b)/4800000)))
              for(let at=0;at<n;at+=step) await data(batch,at,step)
            }else await data(batch)
          }
          return {total,tablas:tables.length}
        }).then(counts=>emit({tag:"fin",version:1,proyecto,lotes:index,...counts}))
        ctrl.close()
      }catch{ if(!cancel) ctrl.error(Error("Corte incompleto")) }
      finally { await sql.end({timeout:2}) }
    }
  })
  return new Response(body,{headers:{...headers,"content-type":"application/x-ndjson"}})
}

async function objects(o:{accion:string,ids?:string[],desde?:string}) {
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
  const list=o.accion==="lista"
  if(list ? !uuid.test(o.desde||"") : !Array.isArray(o.ids)||!o.ids.length||
      o.ids.length>64||!o.ids.every(id=>uuid.test(id))) return denied()
  const sql=db()
  try{
    const rows=await sql.begin("read only",async tx=>{
      if(list) return await tx`select id,bucket_id,name,version,created_at,updated_at,metadata->>'size' as bytes,metadata->>'eTag' as etag
        from storage.objects where id>${o.desde!}::uuid order by id limit 500`
      return await tx`select id,bucket_id,name,version from storage.objects where id=any(${o.ids!}::uuid[])`
    })
    if(list) return Response.json(rows,{headers})
    if(rows.length!==o.ids!.length || new Set(rows.map(r=>r.bucket_id)).size!==1) throw Error()
    const token=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    const bucket=encodeURIComponent(rows[0].bucket_id)
    const r=await fetch(api+"/storage/v1/object/sign/"+bucket,{method:"POST",redirect:"error",
      headers:{apikey:token, Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:JSON.stringify({paths:rows.map(v=>v.name),expiresIn:180})})
    if(!r.ok) throw Error()
    const links=await r.json()
    if(!Array.isArray(links)||links.length!==rows.length) throw Error()
    return Response.json(rows.map(v=>{
      const l=links.find(x=>x.path===v.name)
      if(!l?.signedURL||!l.signedURL.startsWith("/object/sign/"+bucket+"/")) throw Error()
      return {id:v.id,version:v.version,url:l.signedURL}
    }),{headers})
  } finally {await sql.end({timeout:2})}
}

Deno.serve(async req=>{
  let o
  try {o=await authorize(req)}catch{return denied()}
  if(!o) return denied()
  if (o.accion==="datos") return stream()
  if (o.accion!=="lista" && o.accion!=="enlaces") return denied()
  try{return await objects(o)}catch{return new Response("Lectura pendiente",{status:503,headers})}
})
