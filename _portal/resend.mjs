// La cola D1 sigue siendo la única fuente de avisos. No contiene tokens en claro.
import {digest,token} from './auth.mjs'
const origin='https://portal.cerebroscreativos.org/'
const from='contacto@cerebroscreativos.org'
const messages={
  alta:'Ya está disponible tu cuenta en Cerebros Creativos.',
  clave:'Recibimos una solicitud para renovar tu acceso. Si no la pediste, podés ignorar este mensaje.',
  certificado:'Ya podés descargar un certificado en la sección Certificados.',
  respuesta:'Tenés una respuesta en Solicitudes.', solicitud:'Hay una nueva solicitud en el portal.',
  agenda:'Se actualizó tu agenda de clases.', curso:'Hay una nueva inscripción. Consultá el curso en tu portal.',
  grupo:'Se actualizó la información de un grupo.', trabajo:'Hay novedades en Tareas.',
  material:'Se publicó contenido nuevo. Revisá Materiales y Tareas.',
  cuota:'Hay novedades en Cuotas. Ingresá al portal para ver el detalle.',
  pago:'Hay un pago informado para revisar en Cuotas.',
  vence:'Una cuota pendiente vence mañana. Consultá el detalle en Cuotas.',
  clase:'Tenés una clase en las próximas horas. Consultá el horario en Clases.'
}
const access=e=>e==='alta'||e==='clave'
const sections={certificado:'certificados',cuota:'cuotas',vence:'cuotas',pago:'cuotas',agenda:'clases',clase:'clases',trabajo:'tareas',respuesta:'solicitudes',solicitud:'solicitudes'}
const emailValid=email=>typeof email==='string'&&/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email)
export const resendEnabled=env=>env.RESEND_ENABLED==='1'&&typeof env.RESEND_API_KEY==='string'&&env.RESEND_API_KEY.length>10

function buildMail(to,events,code){
  const invite=events.some(access),destinations=[...new Set(events.filter(e=>!access(e)).map(e=>sections[e]||''))]
  const section=destinations.length===1?destinations[0]:''
  const url=origin+(invite?'#acceso='+code:section?'#ir='+section:'')
  const intro=invite?'Tocá el botón y elegí tu contraseña. El enlace es personal, sirve una sola vez y vence en 48 horas. No lo compartas.':''
  const label=invite?'Crear mi contraseña':section?'Ver '+section:'Entrar al portal'
  const footer='Si necesitás ayuda, respondé a este correo. Podés ajustar los avisos de actividad en Perfil.'
  const paragraphs=events.map(e=>messages[e])
  return {from:'Cerebros Creativos <'+from+'>',to:[to],reply_to:from,
    subject:invite?'Tu acceso a Cerebros Creativos':events.length===1&&events[0]==='certificado'?'Tu certificado ya está disponible':'Novedades de tu portal de Cerebros Creativos',
    html:'<div style="font:16px/1.55 Arial,sans-serif;color:#122e29;max-width:560px;margin:auto;padding:20px"><h2>Cerebros Creativos</h2><p>¡Hola!</p>'+paragraphs.map(p=>'<p>'+p+'</p>').join('')+(intro?'<p>'+intro+'</p>':'')+'<p><a style="display:inline-block;padding:14px 24px;background:#007462;color:white;border-radius:24px;text-decoration:none" href="'+url+'">'+label+'</a></p><p>'+footer+'</p><p>El equipo de Cerebros Creativos</p></div>',
    text:['Cerebros Creativos','¡Hola!',...paragraphs,intro,label+': '+url,footer,'El equipo de Cerebros Creativos'].filter(Boolean).join('\n\n')}
}
export async function maintainNotices(db){
  const q=(sql)=>db.prepare(sql)
  await db.batch([
    q("UPDATE outbox SET status='revisar' WHERE status='enviando' AND claimed<unixepoch()-3600"),
    q('DELETE FROM limits WHERE expires<=unixepoch()'),q('DELETE FROM sessions WHERE expires<=unixepoch()'),q('DELETE FROM activations WHERE expires<=unixepoch()'),
    q(`INSERT OR IGNORE INTO reminders(category,item,person)
       SELECT 'vence',d.id,e.person FROM dues d JOIN enrollments e ON d.enrollment=e.id
       WHERE e.active=1 AND d.state='Pendiente' AND d.due=date('now','-3 hours','+1 day')`),
    q(`INSERT OR IGNORE INTO reminders(category,item,person)
       SELECT 'clase',l.id,e.person FROM lessons l JOIN enrollments e ON l.group_id=e.group_id
       WHERE e.active=1 AND l.state='programada' AND datetime(l.starts) BETWEEN datetime('now','-3 hours','+30 minutes') AND datetime('now','-3 hours','+14 hours')`),
    q(`UPDATE outbox SET status='cancelado' WHERE status='pendiente' AND source LIKE 'vence/%'
       AND NOT EXISTS(SELECT 1 FROM dues d WHERE d.id=substr(outbox.source,7) AND d.state='Pendiente')`),
    q(`UPDATE outbox SET status='cancelado' WHERE status='pendiente' AND source LIKE 'clase/%'
       AND NOT EXISTS(SELECT 1 FROM lessons l WHERE l.id=substr(outbox.source,7) AND l.state='programada' AND datetime(l.starts)>datetime('now','-3 hours'))`)
  ])
}

export async function dispatchNotices(env,{person=null,fetcher=fetch,limit=8}={}){
  if(!resendEnabled(env))return {sent:0,review:0,disabled:true}
  if(person!==null&&!/^[0-9a-f]{32}$/.test(person))throw Error('invalid recipient scope')
  const db=env.DB,prepare=(sql,...args)=>db.prepare(sql).bind(...args)
  const result={sent:0,review:0}
  // El claim es una sola sentencia atómica. La automatización anterior también comprueba enviando.
  const candidate=`SELECT o.person FROM outbox o JOIN people p ON o.person=p.id
    WHERE o.status='pendiente' AND p.active=1 AND (p.notices=1 OR o.event IN ('alta','clave'))
    AND NOT EXISTS(SELECT 1 FROM outbox q WHERE q.person=p.id AND q.status='enviando')
    ${person!==null?'AND o.person=?':''}
    ORDER BY o.event IN ('alta','clave') DESC,o.created,o.id LIMIT 1`
  for(let i=0;i<(person!==null?1:Math.min(limit,8));i++){
    const ref=crypto.randomUUID()
    const {results:rows}=await prepare(`UPDATE outbox SET status='enviando',claimed=unixepoch(),receipt=?
      WHERE person=(${candidate}) AND status='pendiente' RETURNING event,id,person,source`,ref,...(person!==null?[person]:[])).all()
    if(!rows.length)break
    const recipient=rows[0].person
    const mark=async(state,receipt=ref)=>{
      const r=await prepare("UPDATE outbox SET status=?,receipt=? WHERE status='enviando' AND receipt=? RETURNING id",state,receipt,ref).all()
      if(!r.results.length)throw Error('claim state not confirmed')
    }
    try{
      const p=await prepare('SELECT email,notices FROM people WHERE active=1 AND id=?',recipient).first()
      const events=[...new Set(rows.filter(r=>p&&(p.notices||access(r.event))).map(r=>r.source.includes('/')?r.source.split('/')[0]:r.event))]
      if(!p||!events.length){await mark('cancelado');continue}
      if(!emailValid(p.email)||events.some(e=>!Object.hasOwn(messages,e)))throw Error('invalid queued data')
      const invite=events.some(access)
      let code=null,hashed=null,previous=null
      if(invite){
        code=token().slice(0,32);hashed=await digest(code)
        // Capturar el enlace anterior y reemplazarlo en la misma transacción D1.
        // Así no se puede recuperar un enlace consumido entre la lectura y el reemplazo.
        const [before,inserted]=await db.batch([
          prepare('SELECT digest,expires FROM activations WHERE person=? AND expires>unixepoch()',recipient),
          prepare(`INSERT INTO activations(person,digest,expires)
          SELECT id,?,unixepoch()+172800 FROM people WHERE active=1 AND id=? AND email=?
          ON CONFLICT(person) DO UPDATE SET digest=excluded.digest,expires=excluded.expires RETURNING person`,hashed,recipient,p.email)
        ])
        previous=before.results[0]||null
        if(!inserted.results.length){await mark('cancelado');continue}
      }
      // No reintentar automáticamente un envío ambiguo; la reserva queda en revisión.
      // 429 significa rechazo de la API: el aviso permanece pendiente para una futura ejecución.
      const request=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,
        'Content-Type':'application/json','Idempotency-Key':'cerebros-portal/'+ref},body:JSON.stringify(buildMail(p.email,events,code)),
        signal:AbortSignal.timeout(12000),redirect:'error'})
      if(request.status===429){
        if(hashed){
          // Restaurar sólo el enlace anterior aún vigente y sólo si sigue
          // presente el digest de este intento. Si alguien cambió contraseña,
          // correo, estado de la cuenta o consumió/reemplazó el enlace, no revivirlo.
          await db.batch([
            ...(previous?[prepare('UPDATE activations SET digest=?,expires=? WHERE person=? AND digest=? AND ?>unixepoch()',previous.digest,previous.expires,recipient,hashed,previous.expires)]:[]),
            prepare('DELETE FROM activations WHERE person=? AND digest=?',recipient,hashed)
          ])
        }
        await mark('pendiente');result.deferred=true;break
      }
      if(!request.ok)throw Error('provider rejected send')
      const info=await request.json()
      if(typeof info.id!=='string'||! /^[0-9a-z-]{1,100}$/i.test(info.id))throw Error('provider receipt unknown')
      await mark('enviado',info.id);result.sent++
    }catch{
      // Una caída después de aceptar el correo nunca debe provocar otro envío.
      await mark('revisar');result.review++;break
    }
  }
  return result
}
