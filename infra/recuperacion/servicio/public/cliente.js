'use strict';
(() => {
  const inicio = new URLSearchParams(location.hash.slice(1));
  if (location.hash) history.replaceState(null, '', location.pathname);
  const base = new URL('./', location.href).href;
  const $ = id => document.getElementById(id);
  const en = {
    modo:'Temporary mode', salir:'Sign out', carga:'Connecting to Maven…', titulo:'Join your team',
    ayuda:'Use your code the first time and your password for future visits.', correo:'Email', codigo:'Code or password',
    entrar:'Sign in', caduca:'The code expires in 30 minutes. Request a new one if you have already used it.',
    nota:'Temporary workspace. Earlier records are not available here.', accesos:'Manage access', jornada:'My shift',
    fin:'Clock out', equipo:'Team', chat:'Team chat', cerrar:'Close', persona:'Name', generar:'Generate personal code',
    renovar:'Use the same email to renew access. Share the code privately.', unavez:'Copy this invitation now. The code will only appear once.',
    copiar:'Copy invitation', listo:'Done', exportar:'Export data', copiarBase:'Copy link without code', soloCodigo:'Code only',creaClave:'Create a password to return without a code',clave:'Password (14 to 120 characters)',confirmar:'Confirm password',guardar:'Save password'
  };
  let ingles = !/^es/i.test(navigator.language || 'es');
  const t = (es, english) => ingles ? english : es;
  const acciones = {fuera:'entrada',activo:'pausa',pausa:'regreso'};
  let datos=null, marcaActual=null, reloj=null, lectura=null, ciclo=0, conectado=false, trabajando=false;
  let reenvio=null, secreto='', huellaEquipo='', huellaCuentas='', huellaChat='';
  const elemento=(etiqueta,clase,valor) => {
    const el=document.createElement(etiqueta);
    if(clase) el.className=clase;
    if(valor!=null) el.textContent=valor;
    return el;
  };
  function hora(ms,fecha=false) {
    return new Date(ms).toLocaleString(t('es-CO','en-US'),{
      ...(fecha ? {month:'short',day:'numeric'} : {}),hour:'2-digit',minute:'2-digit'
    });
  }
  function aviso(texto='') {
    const panel=$('gestion').open ? $('errorGestion') : $('aviso');
    panel.hidden=!texto;
    panel.textContent=texto;
    if(texto && $('gestion').open) panel.scrollIntoView?.({block:'nearest'});
  }
  function borrarInvitacion(){
    secreto='';
    $('enlace').value='';
    $('invitacion').hidden=true;
    $('invitar').hidden=false;
  }
  function salir(mensaje=''){
    ciclo++; clearTimeout(reloj);
    datos=marcaActual=reenvio=null; conectado=false;
    huellaChat=huellaEquipo=huellaCuentas='';
    if($('gestion').open) $('gestion').close();
    borrarInvitacion();
    for(const id of ['cuentas','personas','mensajes','nombre','horario','estado','cuantos']) $(id).replaceChildren();
    for(const id of ['correo','codigo','texto','nuevoNombre','nuevoCorreo','primera','segunda']) $(id).value='';
    for(const id of ['oficina','administrar','exportar','salir','carga','errorGestion']) $(id).hidden=true;
    $('acceso').hidden=false;
    document.body.classList.remove('dentro');
    aviso(mensaje);
  }
  async function api(ruta,cuerpo) {
    const ctrl=new AbortController();
    const timer=setTimeout(()=>ctrl.abort(),15000);
    try {
      const r=await fetch('./api/'+ruta, {
        credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',signal:ctrl.signal,
        ...(cuerpo ? {method:'POST',headers:{'Content-Type':'application/json','X-Maven':'1'},body:JSON.stringify(cuerpo)} : {})
      });
      const info=await r.json().catch(()=>null);
      if(!r.ok || !info || info.error) {
        const e=new Error(info?.error || t('No se pudo completar la solicitud.','Unable to complete the request.'));
        e.estado=r.status;
        throw e;
      }
      return info;
    } catch(e){
      if(e.estado) throw e;
      throw new Error(t('No pudimos confirmar la operación. Revisa la conexión e inténtalo otra vez.','Unable to confirm. Check your connection and try again.'));
    } finally {clearTimeout(timer);}
  }
  function pintarRed(ok){
    conectado=ok;
    $('red').textContent=ok?t('En línea','Online'):t('Reconectando…','Reconnecting…');
    $('red').className=ok?'ok':'espera';
    bloquear();
  }
  function bloquear(){
    for(const boton of document.querySelectorAll('button')){
      if(['cerrar','listo','copiarBase','soloCodigo','copiar','idioma'].includes(boton.id)) continue;
      boton.disabled=trabajando || (!conectado && !!datos && boton.id!=='salir');
    }
  }
  async function ejecutar(tarea){
    if(trabajando) return;
    trabajando=true; bloquear(); aviso();
    const previo=ciclo;
    try{await tarea();}
    catch(e){
      if(ciclo!==previo) return;
      if(e.estado===401 && datos) salir(t('La sesión terminó. Solicita un código nuevo.','Session ended. Request a new code.'));
      else {aviso(e.message); if(datos) void actualizar(true);}
    } finally{trabajando=false; bloquear();}
  }
  async function actualizar(forzar=false){
    clearTimeout(reloj);
    const anterior=ciclo;
    if(lectura){
      await lectura;
      if(!forzar || ciclo!==anterior) return;
      return actualizar();
    }
    lectura=(async()=>{
      try{
        const respuesta=await api('estado');
        if(ciclo!==anterior) return;
        if(datos && datos.yo.id!==respuesta.yo.id){salir();location.reload();return;}
        datos=respuesta;
        dibujar(); pintarRed(true);
      }catch(e){
        if(ciclo!==anterior) return;
        if(e.estado===401){
          const mostrar=!!datos;
          if(mostrar) salir(t('Tu sesión terminó. Pide un código nuevo.','Your session ended. Request another code.'));
          else {$('carga').hidden=true;$('acceso').hidden=false;}
        }else{
          pintarRed(false);
          if(!datos){$('carga').hidden=true;$('acceso').hidden=false;aviso(e.message);}
        }
      }finally{
        lectura=null;
        if((datos || !conectado && $('acceso').hidden) && !document.hidden && ciclo===anterior)
          reloj=setTimeout(()=>actualizar(),5000);
      }
    })();
    await lectura;
  }
  function estado(e){
    return e==='activo'?t('En turno','On shift'):e==='pausa'?t('En pausa','On break'):t('Fuera de turno','Off shift');
  }
  function avatar(nombre) {
    return elemento('span','avatar',nombre.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase());
  }
  function dibujar(){
    const {yo,marca,equipo,mensajes}=datos;
    const gestiona=yo.dueno || yo.administrador;
    $('acceso').hidden=$('carga').hidden=true;
    $('oficina').hidden=$('salir').hidden=false;
    $('administrar').hidden=!gestiona; $('exportar').hidden=!yo.dueno;
    if(!gestiona && $('gestion').open){$('gestion').close();borrarInvitacion();$('cuentas').replaceChildren();huellaCuentas='';}
    document.body.classList.add('dentro');
    $('nombre').textContent=yo.nombre;
    marcaActual=marca;
    $("clavePanel").hidden=yo.conClave!==false;
    $('estado').textContent=estado(marca.estado);
    $('estado').className='pildora '+marca.estado;
    $('horario').textContent=marca.estado==='fuera' ? t('Marca tu entrada al comenzar.','Clock in when you start.') :
      [marca.inicio && t('Entrada ','Clocked in ')+hora(marca.inicio,true),
      marca.estado==='pausa' && t('Pausa desde ','Break since ')+hora(marca.desde)].filter(Boolean).join(' · ');
    $('accion').textContent=({fuera:t('Marcar entrada','Clock in'),activo:t('Tomar pausa','Take a break'),pausa:t('Regresar','Resume')})[marca.estado];
    $('fin').hidden=marca.estado==='fuera';
    const equipoKey=JSON.stringify([ingles,equipo]);
    if(equipoKey!==huellaEquipo){
      const lista=equipo.filter(p=>p.activo).sort((a,b)=>Number(b.enLinea)-Number(a.enLinea)||a.nombre.localeCompare(b.nombre));
      $('cuantos').textContent=lista.filter(p=>p.enLinea).length+' / '+lista.length+t(' en línea',' online');
      $('personas').replaceChildren(...lista.map(p=>{
        const li=elemento('li'),detalle=elemento('div');
        detalle.append(elemento('strong','',p.nombre),elemento('small',p.enLinea?'conectado':'',p.enLinea?estado(p.estado):t('Sin conexión','Offline')));
        li.append(avatar(p.nombre),detalle);return li;
      }));
      huellaEquipo=equipoKey;
    }
    const chatKey=JSON.stringify([ingles,mensajes]);
    if(chatKey!==huellaChat){
      const caja=$('mensajes');
      const bajar=!huellaChat || caja.scrollHeight-caja.scrollTop-caja.clientHeight<65 || mensajes.at(-1)?.autorId===yo.id;
      const existentes=new Map([...caja.children].map(e=>[e.dataset.id,e]));
      const ids=new Set(mensajes.map(m=>String(m.id)));
      for(const [id,el] of existentes) if(!ids.has(id)) el.remove();
      for(const m of mensajes){
        if(existentes.has(String(m.id))) continue;
        const fila=elemento('article','mensaje'+(m.autorId===yo.id?' propio':''));
        fila.dataset.id=String(m.id);
        const comentario=elemento('div');
        comentario.append(elemento('strong','',m.autor),elemento('time','',hora(m.fecha,true)),elemento('p','',m.texto));
        fila.append(avatar(m.autor),comentario);caja.append(fila);
      }
      if(bajar) caja.scrollTop=caja.scrollHeight;
      huellaChat=chatKey;
    }
    if(gestiona && $('gestion').open) cuentas();
  }
  function cuentas(){
    const {yo,equipo}=datos;
    const clave=JSON.stringify([ingles,yo.dueno,equipo.map(p=>[p.id,p.nombre,p.correo,p.activo,p.administrador,p.dueno,p.puedeEmitir])]);
    if(clave===huellaCuentas) return;
    huellaCuentas=clave;
    $('cuentas').replaceChildren(...equipo.map(p=>{
      const li=elemento('li'), ops=elemento('div','operaciones');
      const rol=p.dueno?t('Propietario','Owner'):p.administrador?t('Administrador','Admin'):t('Empleado','Employee');
      li.append(elemento('strong','',p.nombre),elemento('small','',[p.correo,rol,!p.activo && t('Inactivo','Inactive')].filter(Boolean).join(' · ')));
      function boton(texto,accion,clase=''){
        const el=elemento('button','borde '+clase,texto);
        el.onclick=accion;ops.append(el);
      }
      if(!p.dueno && p.id!==yo.id && (yo.dueno || !p.administrador)){
        if(p.puedeEmitir) boton(t('Generar código','Generate code'),()=>{
          if(secreto) { $('enlace').focus();return; }
          $('nuevoCorreo').value=p.correo;$('nuevoNombre').value=p.nombre;
          $('nuevoCorreo').focus();$('invitar').scrollIntoView({block:'center'});
        });
        if(p.activo && yo.dueno){
          const titulo=p.administrador?t('Quitar administrador','Remove admin'):t('Hacer administrador','Make admin');
          boton(titulo,()=>ejecutar(async()=>{
            const respuesta=prompt(titulo+' · '+p.nombre+'\n'+t('Confirma escribiendo el correo','Confirm by typing the email')+' '+p.correo);
            if(respuesta===null)return;
            if(respuesta.trim().toLowerCase()!==p.correo.toLowerCase()) throw new Error(t('El correo no coincide.','Email mismatch.'));
            await api('administrar',{id:p.id,administrador:!p.administrador});await actualizar(true);
          }));
        }
        if(p.activo && yo.dueno) boton(t('Revocar','Revoke'),()=>ejecutar(async()=>{
          if(!confirm(t('¿Revocar el acceso de ','Revoke access for ')+p.nombre+' ('+p.correo+')?'))return;
          await api('revocar',{id:p.id});borrarInvitacion();await actualizar(true);
        }),'revocar');
      }
      if(ops.children.length)li.append(ops);return li;
    }));
    bloquear();
  }
  function idioma(){
    document.documentElement.lang=t('es','en');
    $('idioma').textContent=t('EN','ES');
    for(const el of document.querySelectorAll('[data-t]')){
      el.dataset.es ||= el.textContent;
      el.textContent=t(el.dataset.es,en[el.dataset.t]);
    }
    $('texto').placeholder=t('Escribe un mensaje…','Write a message…');
    $('texto').setAttribute('aria-label',$('texto').placeholder);
    $('botonEnviar').setAttribute('aria-label',t('Enviar mensaje','Send message'));
    $('mensajes').dataset.vacio=t('Inicia la conversación con tu equipo.','Start a conversation with your team.');
    $('enlace').setAttribute('aria-label',t('Invitación privada','Private invitation'));
    if(datos){$('mensajes').replaceChildren();huellaChat='';dibujar();pintarRed(conectado);}
  }
  function copiar(id,valor){
    $(id).onclick=async()=>{
      try{
        await navigator.clipboard.writeText(valor());
        $(id).textContent=t('Copiado','Copied');
        setTimeout(()=>{$(id).textContent=t($(id).dataset.es,en[$(id).dataset.t]);},1800);
      }catch{prompt(t('Copia manualmente','Copy manually'),valor());}
    };
  }
  document.addEventListener('DOMContentLoaded',()=>{
    idioma();
    $('idioma').onclick=()=>{ingles=!ingles;idioma();};
    $('correo').value=inicio.get('correo')||'';$('codigo').value=inicio.get('codigo')||'';
    inicio.delete('correo');inicio.delete('codigo');
    function formulario(id,tarea){
      $(id).onsubmit=e=>{e.preventDefault();void ejecutar(tarea);};
    }
    formulario('entrada',async()=>{
      try{await api('entrar',{correo:$('correo').value.trim(),codigo:$('codigo').value});}
      finally{$('codigo').value='';}
      $('correo').value='';await actualizar(true);
    });
    formulario('crearClave',async()=>{
      try{
        if($('primera').value!==$('segunda').value)throw new Error(t('Las contraseñas no coinciden.','Passwords do not match.'));
        await api('clave',{clave:$('primera').value});
        $('clavePanel').open=false;await actualizar(true);
        alert(t('Contraseña guardada.','Password saved.'));
      }finally{$('crearClave').reset();}
    });
    $('salir').onclick=()=>ejecutar(async()=>{
      if(!confirm(t('Cerrar sesión no marca la salida del turno. ¿Continuar?','Signing out does not end your shift. Continue?')))return;
      await api('salir',{});salir();
    });
    for(const id of ['accion','fin'])$(id).onclick=()=>ejecutar(async()=>{
      const accion=id==='fin'?'salida':acciones[marcaActual.estado];
      if(accion==='salida' && !confirm(t('¿Marcar la salida ahora?','Clock out now?')))return;
      await api('marcar',{accion,esperado:marcaActual.desde});await actualizar(true);
    });
    formulario('enviar',async()=>{
      const texto=$('texto').value.trim();
      if(!texto)return;
      if(reenvio?.texto!==texto)reenvio={texto,clave:crypto.randomUUID()};
      await api('mensaje',reenvio);
      if($('texto').value.trim()===texto)$('texto').value='';
      reenvio=null;await actualizar(true);
    });
    $('texto').onkeydown=e=>{
      if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&matchMedia('(pointer:fine)').matches){
        e.preventDefault(); if(!$('botonEnviar').disabled)$('enviar').requestSubmit();
      }
    };
    $('administrar').onclick=()=>{cuentas();$('gestion').showModal();};
    $('cerrar').onclick=()=>$('gestion').close();
    $('gestion').onclose=()=>{borrarInvitacion();$('invitar').reset();$('errorGestion').hidden=true;};
    $('listo').onclick=borrarInvitacion;
    copiar('copiar',()=>$('enlace').value);copiar('soloCodigo',()=>secreto);copiar('copiarBase',()=>base);
    formulario('invitar',async()=>{
      if(secreto)return;
      const nombre=$('nuevoNombre').value.trim(),correo=$('nuevoCorreo').value.trim().toLowerCase();
      const actual=datos.equipo.find(p=>p.correo?.toLowerCase()===correo);
      if(actual && (actual.dueno || actual.administrador && !datos.yo.dueno))throw new Error(t('Acceso protegido.','Protected access.'));
      if(actual?.activo && !confirm(correo+'\n'+t('Al usar el nuevo código se cerrarán sus sesiones y deberá crear otra contraseña. ¿Generarlo?','Using the code will sign them out and require a new password. Generate it?')))return;
      const r=await api('invitar',{nombre,correo});
      if(!$('gestion').open || !datos)return;
      secreto=r.codigo;
      $('enlace').value=['Maven',base,correo,t('Código ','Code ')+r.codigo,t('Vence ','Expires ')+hora(r.vence,true)+' · '+Intl.DateTimeFormat().resolvedOptions().timeZone,t('Uso personal. No lo compartas.','Personal use only. Do not forward.')].join('\n');
      $('invitar').reset();$('invitar').hidden=true;$('invitacion').hidden=false;
      $('copiar').focus();$('gestion').scrollTop=0;
      await actualizar(true);
    });
    document.addEventListener('visibilitychange',()=>{
      clearTimeout(reloj);if(!document.hidden && datos)void actualizar();
    });
    window.addEventListener('pagehide',()=>{borrarInvitacion();$('crearClave').reset();$('codigo').value='';});
    window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
    void actualizar();
  });
})();
