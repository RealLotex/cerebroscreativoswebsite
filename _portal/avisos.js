// Función para el ejecutor de Codex. Se fija por SHA en la tarea.
// Solo recibe los tres conectores indicados. Su resultado nunca incluye claves ni destinatarios.
async ({cloud,aliases,send}, onlyPerson=null)=>{
  const from='contacto@cerebroscreativos.org'
  const db='15476478-32f7-4db1-a58f-c95c607ba0a2'
  const origin='https://portal.cerebroscreativos.org/'
  const read=r=>{
    if(r.isError)throw Error('Falló un conector')
    let v=r.structuredContent||r.content?.[0]?.text
    if(typeof v==='string')v=JSON.parse(v)
    return v.structuredContent||v
  }
  async function run(src){
    return read(await cloud({code:`async()=>{
      const path="/accounts/"+accountId+"/d1/database/${db}/query"
      const query=async(sql,params=[])=>{
        const r=(await cloudflare.request({path,method:"POST",body:{sql,params}})).result
        if(!r.length||r.some(x=>!x.success))throw Error("D1")
        return r.flatMap(x=>x.results)
      }
      ${src}
    }`}))
  }
  if(onlyPerson!==null&&!/^[0-9a-f]{32}$/.test(onlyPerson))throw Error('Identificador inválido')
  const status={enviados:0,revision:0,pendientes:0}
  if(!onlyPerson){
    const housekeeping=`
      UPDATE outbox SET status='revisar' WHERE status='enviando' AND claimed<unixepoch()-3600;
      DELETE FROM limits WHERE expires<=unixepoch();
      DELETE FROM sessions WHERE expires<=unixepoch();
      DELETE FROM activations WHERE expires<=unixepoch();
      INSERT OR IGNORE INTO reminders(category,item,person)
        SELECT 'vence',d.id,e.person FROM dues d JOIN enrollments e ON d.enrollment=e.id
        WHERE d.state='Pendiente' AND d.due=date('now','-3 hours','+1 day');
      INSERT OR IGNORE INTO reminders(category,item,person)
        SELECT 'clase',l.id,e.person FROM lessons l JOIN enrollments e ON l.group_id=e.group_id
        WHERE e.active=1 AND l.state='programada' AND datetime(l.starts) BETWEEN datetime('now','-3 hours','+30 minutes') AND datetime('now','-3 hours','+14 hours');
      UPDATE outbox SET status='cancelado' WHERE status='pendiente' AND source LIKE 'vence/%'
        AND NOT EXISTS(SELECT 1 FROM dues d WHERE d.id=substr(outbox.source,7) AND d.state='Pendiente');
      UPDATE outbox SET status='cancelado' WHERE status='pendiente' AND source LIKE 'clase/%'
        AND NOT EXISTS(SELECT 1 FROM lessons l WHERE l.id=substr(outbox.source,7) AND l.state='programada' AND datetime(l.starts)>datetime('now','-3 hours'));
      SELECT status,count(*) AS n FROM outbox WHERE status IN ('pendiente','revisar') GROUP BY status;`
    const rows=await run('return query('+JSON.stringify(housekeeping)+')')
    status.revision=rows.find(r=>r.status==='revisar')?.n||0
    if(!rows.some(r=>r.status==='pendiente'))return status
  }
  const verified=read(await aliases({})).send_as?.some(a=>a.send_as_email===from&&a.verification_status==='accepted')
  if(!verified)throw Error('El remitente de la academia no está verificado')
  const pending=`SELECT o.person FROM outbox o JOIN people p ON o.person=p.id
    WHERE o.status='pendiente' AND p.active=1 AND (p.notices=1 OR o.event IN ('alta','clave'))
    AND NOT EXISTS(SELECT 1 FROM outbox q WHERE q.person=p.id AND q.status='enviando')
    ${onlyPerson?'AND o.person=?':''}
    ORDER BY o.event IN ('alta','clave') DESC,o.created LIMIT 1`
  const claim=`UPDATE outbox SET status='enviando',claimed=unixepoch(),receipt=?
    WHERE person=(${pending}) AND status='pendiente'
    RETURNING event,id,person,source`
  const reserve=`
    const ref=crypto.randomUUID()
    const rows=await query(${JSON.stringify(claim)},[ref, ...${JSON.stringify(onlyPerson?[onlyPerson]:[])}])
    if(!rows.length)return {empty:true}
    const person=rows[0].person
    const [p]=await query("SELECT email,notices FROM people WHERE active=1 AND id=?",[person])
    if(!p)return {ref,invalid:true}
    const events=[...new Set(rows.filter(r=>p.notices||r.event==='alta'||r.event==='clave').map(r=>
      r.source.includes('/')?r.source.split('/')[0]:r.event))]
    let code=null
    if(events.includes('alta')||events.includes('clave')){
      const hex=buf=>Array.from(new Uint8Array(buf),n=>n.toString(16).padStart(2,'0')).join('')
      code=hex(crypto.getRandomValues(new Uint8Array(16)))
      const hash=hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(code)))
      await query("INSERT INTO activations(person,digest,expires) VALUES(?,?,unixepoch()+172800) ON CONFLICT(person) DO UPDATE SET digest=excluded.digest,expires=excluded.expires",[person,hash])
    }
    return {ref,events,code,to:p.email}
  `
  const messages={
    alta:'Ya está disponible tu cuenta en Cerebros Creativos.',
    clave:'Recibimos una solicitud para renovar tu acceso. Si no la pediste, podés ignorar este mensaje.',
    certificado:'Ya podés descargar un certificado en la sección Certificados.',
    respuesta:'Tenés una respuesta en Solicitudes.',
    solicitud:'Hay una nueva solicitud en el portal.',
    agenda:'Se actualizó tu agenda de clases.',
    curso:'Hay una nueva inscripción. Consultá el curso en tu portal.',
    grupo:'Se actualizó la información de un grupo.',
    trabajo:'Hay novedades en Tareas.',
    material:'Se publicó contenido nuevo. Revisá Materiales y Tareas.',
    cuota:'Hay novedades en Cuotas. Ingresá al portal para ver el detalle.',
    pago:'Hay un pago informado para revisar en Cuotas.',
    vence:'Una cuota pendiente vence mañana. Consultá el detalle en Cuotas.',
    clase:'Tenés una clase en las próximas horas. Consultá el horario en Clases.'
  }
  for(let i=0;i<(onlyPerson?1:25);i++){
    const item=await run(reserve)
    if(item.empty)break
    if(!item.ref||!/^[0-9a-f-]{36}$/.test(item.ref))throw Error('No se confirmó la reserva')
    const mark=async (state,receipt)=>{
      const q="UPDATE outbox SET status=?,receipt=? WHERE status='enviando' AND receipt=? RETURNING id"
      const rows=await run('return query('+JSON.stringify(q)+','+JSON.stringify([state,receipt,item.ref])+')')
      if(!rows.length)throw Error('Reserva sin confirmar')
    }
    if(item.invalid||!item.events?.length){await mark('cancelado',item.ref);continue}
    try{
      if(!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(item.to)||item.events.some(e=>!Object.hasOwn(messages,e)))throw Error('Datos inválidos')
      const invite=item.events.includes('alta')||item.events.includes('clave')
      if(invite&&!/^[0-9a-f]{32}$/.test(item.code))throw Error('Activación incompleta')
      const paragraphs=item.events.map(e=>'<p>'+messages[e]+'</p>').join('')
      const sections={certificado:'certificados',cuota:'cuotas',vence:'cuotas',pago:'cuotas',agenda:'clases',clase:'clases',trabajo:'tareas',respuesta:'solicitudes',solicitud:'solicitudes'}
      const destinations=[...new Set(item.events.filter(e=>e!=='alta'&&e!=='clave').map(e=>sections[e]||''))]
      const section=destinations.length===1?destinations[0]:''
      const fragment=invite?'#acceso='+item.code:section?'#ir='+section:''
      const intro=invite?'<p>Tocá el botón y elegí tu contraseña. El enlace es personal, sirve una sola vez y vence en 48 horas. No lo compartas.</p>':''
      const label=invite?'Crear mi contraseña':section?'Ver '+section:'Entrar al portal'
      const button='<p><a style="display:inline-block;padding:14px 24px;background:#007462;color:white;border-radius:24px;text-decoration:none" href="'+origin+fragment+'">'+label+'</a></p>'
      const body='<div style="font:16px/1.55 Arial,sans-serif;color:#122e29;max-width:560px;margin:auto;padding:20px"><h2>Cerebros Creativos</h2><p>¡Hola!</p>'+paragraphs+intro+button+'<p>Si necesitás ayuda, respondé a este correo. Podés ajustar los avisos de actividad en Perfil.</p><p>El equipo de Cerebros Creativos</p></div>'
      const result=read(await send({from_address:from,reply_to:from,to:item.to,
        subject:invite?'Tu acceso a Cerebros Creativos':item.events.length===1&&item.events[0]==='certificado'?'Tu certificado ya está disponible':'Novedades de tu portal de Cerebros Creativos',
        payload:{mime_type:'text/html',charset:'UTF-8',body:{content:body}},response_fields:['id']}))
      if(!result.id)throw Error('No se confirmó el envío')
      await mark('enviado',result.id)
      status.enviados++
    }catch{
      await mark('revisar',item.ref)
      status.revision++
      break
    }
  }
  const [left]=await run("return query(\"SELECT count(*) AS n FROM outbox WHERE status='pendiente'\")")
  status.pendientes=left.n
  return status
}
