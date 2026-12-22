import {allow,cookie,digest,token} from './auth.mjs'
import {academicAction,academicQueries} from './academy.mjs'
import {certificate} from './pdf.mjs'
import {html,css,js} from './ui.mjs'
import {dispatchNotices,maintainNotices,resendEnabled} from './resend.mjs'

const origin='https://portal.cerebroscreativos.org'
const headers={
  'Cache-Control':'private, no-store, no-transform, max-age=0',
  'Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'none'; img-src 'self' https://cerebroscreativos.org; style-src 'self'; font-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Resource-Policy':'same-origin',
  'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow',
  'Strict-Transport-Security':'max-age=31536000'
}
function send(data,type,status=200,extra={}){
  return new Response(data,{status,headers:{...headers,'Content-Type':type,...extra}})
}
const json=(data,status=200,extra)=>send(JSON.stringify(data),'application/json; charset=utf-8',status,extra)
const fail=(status,message)=>json({error:message},status)
const forbidden=()=>fail(403,'No tenés permiso para realizar esta acción.')
const invalid=()=>fail(400,'Revisá los datos y volvé a intentar.')
const missing=()=>fail(404,'No encontramos este recurso.')
const limited=()=>fail(429,'Esperá unos minutos antes de volver a intentar.')
const ok=()=>json({ok:true})
const valid=(s,max,min=1)=>typeof s==='string'&&s.trim().length>=min&&s.length<=max&&!/[\u0000-\u0008\u000b-\u001f]/.test(s)
const id=s=>valid(s,32)&&/^[a-z0-9]{1,32}$/.test(s)
const isoDate=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s)&&Number.isFinite(Date.parse(s+'Z'))&&new Date(s+'Z').toISOString().slice(0,16)===s
const changed=async stmt=>(await stmt.run()).meta.changes?ok():forbidden()
async function bodyOf(request,max){
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json'||!request.body)return
  const reader=request.body.getReader(),decoder=new TextDecoder()
  let data='',size=0
  while(true){
    const {done,value}=await reader.read()
    if(done)break
    if((size+=value.byteLength)>max){await reader.cancel();return}
    data+=decoder.decode(value,{stream:true})
  }
  try{return JSON.parse(data+decoder.decode())}catch{return}
}
async function overview(db,user){
  const staff=user.role==='colaborador'
  const list=(q,...params)=>db.prepare(q).bind(...params)
  const allowed=user.owner?'? IS NOT NULL':staff?'g.teacher=?':'e.person=?'
  const membership=` FROM enrollments e JOIN groups_cc g ON g.id=e.group_id JOIN people p ON p.id=e.person WHERE ${allowed} AND e.active=1 AND p.active=1`
  const academic=academicQueries(db,user)
  const results=await db.batch([
    list(`SELECT g.id,g.teacher AS teacher_id,g.course,g.schedule,g.room,g.classroom,t.name AS teacher FROM groups_cc g LEFT JOIN people t ON t.id=g.teacher
          WHERE ${user.owner?'? IS NOT NULL':staff?'g.teacher=?':'g.id IN (SELECT group_id FROM enrollments WHERE person=? AND active=1)'} ORDER BY g.course`,user.id),
    list('SELECT e.id,e.student,e.group_id'+membership+' ORDER BY e.student',user.id),
    list(`SELECT l.id,l.group_id,l.starts,l.topic,l.state FROM lessons l WHERE l.group_id IN
         (${user.owner?'SELECT id FROM groups_cc WHERE ? IS NOT NULL':staff?'SELECT id FROM groups_cc WHERE teacher=?':'SELECT group_id FROM enrollments WHERE person=? AND active=1'})
         AND l.starts>=date('now','-3 hours','-120 days') ORDER BY l.starts`,user.id),
    list(`SELECT a.lesson,a.enrollment,a.state FROM attendance a WHERE a.enrollment IN (SELECT e.id ${membership}) AND a.lesson IN
         (SELECT id FROM lessons WHERE starts>=date('now','-3 hours','-120 days'))`,user.id),
    list(`SELECT r.id,r.enrollment,r.kind,r.message,r.reply,r.created FROM requests r WHERE r.enrollment IN
         (SELECT e.id ${membership}) ORDER BY r.reply IS NULL DESC,r.created DESC LIMIT 150`,user.id),
    list(`SELECT a.id,a.student,a.course,a.title,a.issued FROM awards a JOIN enrollments e ON e.id=a.enrollment
          WHERE e.person=? AND a.revoked=0 ORDER BY a.issued DESC`,staff?'':user.id),
    ...Object.values(academic)
  ])
  const [groups,members,lessons,attendance,requests,awards,...extra]=results.map(r=>r.results)
  return json({user,groups,members,lessons,attendance,requests,awards,...Object.fromEntries(Object.keys(academic).map((k,i)=>[k,extra[i]]))})
}

async function handle(request,env,ctx){
  const db=env.DB
  const url=new URL(request.url),path=url.pathname,method=request.method
  if(url.origin!==origin)return missing()
  if(method==='GET'||method==='HEAD'){
    if(path==='/'){
      const sessionHint=request.headers.get('cookie')?.includes('__Host-cc=')
      const view=sessionHint?html:html.replace('<section id="login" hidden>','<section id="login">').replace('Cargando el portal…','')
      return send(view,'text/html; charset=utf-8')
    }
    if(path==='/app.css')return send(css,'text/css; charset=utf-8')
    if(path==='/app.js')return send(js,'text/javascript; charset=utf-8')
    if(path==='/robots.txt')return send('User-agent: *\nDisallow: /\n','text/plain')
  }else if(method!=='POST')return missing()
  if(!path.startsWith('/api/'))return missing()
  let b
  if(method==='POST'){
    if(request.headers.get('origin')!==origin)return forbidden()
    b=await bodyOf(request,path==='/api/report'?830000:8192)
    if(!b||typeof b!=='object'||Array.isArray(b))return invalid()
  }
  const stmt=(q,...args)=>db.prepare(q).bind(...args)
  if(path==='/api/invitation'&&b){
    const ip=request.headers.get('CF-Connecting-IP')||'unknown'
    if(!await allow(db,'invite:'+ip,16,600))return limited()
    if(typeof b.invite!=='string'||!/^[a-f0-9]{32}$/.test(b.invite))return invalid()
    // Abrir el correo o previsualizar el enlace nunca consume la invitación.
    const row=await stmt(`SELECT p.email FROM activations a JOIN people p ON p.id=a.person
      WHERE a.digest=? AND a.expires>unixepoch() AND p.active=1`,await digest(b.invite)).first()
    return row?json(row):fail(410,'Este enlace venció o ya se usó.')
  }
  if(['/api/login','/api/recover','/api/activate'].includes(path) && b){
    const ip=request.headers.get('CF-Connecting-IP')||'unknown'
    const recover=path==='/api/recover'
    if(!await allow(db,(recover?'recuperar:':'login:')+ip,recover?4:12,600))return limited()
    if(!valid(b.email,254))return invalid()
    const email=b.email.trim().toLowerCase()
    if(recover){
      const recovery=await stmt(`INSERT INTO outbox(person,event,source)
          SELECT id,'clave',id FROM people WHERE email=? AND active=1
          AND NOT EXISTS (SELECT 1 FROM outbox WHERE person=people.id AND event IN ('alta','clave')
           AND (status IN ('pendiente','enviando') OR created>unixepoch()-3600))
          ON CONFLICT DO NOTHING RETURNING person`,email).first()
      // La respuesta sigue siendo idéntica para cuentas existentes o inexistentes.
      if(recovery&&ctx&&resendEnabled(env))ctx.waitUntil(dispatchNotices(env,{person:recovery.person}).catch(()=>console.error('portal_mail_dispatch_failed')))
      return ok()
    }
    if(typeof b.code!=='string'||!/^[a-f0-9]{64}$/.test(b.code))return invalid()
    const hashed=await digest(b.code)
    if(path==='/api/activate'){
      if(!valid(b.invite,60))return invalid()
      const hash=await digest(b.invite.toLowerCase().replace(/[\s-]/g,''))
      const person=await stmt(`UPDATE people SET login_hash=? WHERE email=? AND active=1 AND id IN (
         SELECT person FROM activations WHERE digest=? AND expires>unixepoch()) RETURNING id`,hashed,email,hash).first()
      if(!person)return fail(410,'Este enlace venció o ya se usó.')
    }
    const raw=token(), session=await digest(raw)
    const login=await stmt(`INSERT INTO sessions(digest,person,expires)
      SELECT ?,id,unixepoch()+43200 FROM people WHERE email=? AND login_hash=? AND active=1 RETURNING person`,session,email,hashed).first()
    if(!login)return fail(401,'El correo o la contraseña no coinciden con una cuenta activa.')
    await db.batch([db.prepare('DELETE FROM sessions WHERE expires<=unixepoch()'),db.prepare('DELETE FROM limits WHERE expires<=unixepoch()'),db.prepare('DELETE FROM activations WHERE expires<=unixepoch()')])
    return json({ok:true},200,{'Set-Cookie':cookie(raw,43200)})
  }
  const raw=request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-cc=([a-f0-9]{64})(?:;|$)/)?.[1]
  const session=raw?await digest(raw):''
  if(path==='/api/logout' && b){
    if(raw)await stmt('DELETE FROM sessions WHERE digest=?',session).run()
    return json({ok:true},200,{'Set-Cookie':cookie('',0)})
  }
  const user=raw&&await stmt(`SELECT p.id,p.role,p.name,p.email,p.notices,p.phone,EXISTS(SELECT 1 FROM owners WHERE person=p.id) AS owner FROM sessions s JOIN people p ON p.id=s.person
    WHERE s.digest=? AND s.expires>unixepoch() AND p.active=1`,session).first()
  if(!user)return fail(401,'Ingresá con tu correo y clave para continuar.')
  if(method==='GET'){
    if(path==='/api/me')return overview(db,user)
    if(/^\/api\/proof\/[a-f0-9]{32}$/.test(path)){
      const f=await stmt('SELECT f.mime,f.data FROM proofs f JOIN dues d ON d.id=f.charge JOIN enrollments e ON e.id=d.enrollment WHERE f.charge=? AND (e.person=? OR ?=1)',path.slice(11),user.id,user.owner).first()
      if(!f)return missing()
      const ext={'image/jpeg':'jpg','application/pdf':'pdf','image/png':'png'}[f.mime]
      return send(new Uint8Array(f.data),'application/octet-stream',200,{'Content-Disposition':'attachment; filename="comprobante.'+ext+'"','Content-Security-Policy':"default-src 'none'; sandbox"})
    }
    if(/^\/api\/pdf\/[a-f0-9]{32}$/.test(path)){
      if(user.role!=='cliente')return missing()
      const a=await stmt(`SELECT a.id,a.student,a.course,a.title,a.issued FROM awards a JOIN enrollments e ON a.enrollment=e.id
        WHERE a.id=? AND e.person=? AND a.revoked=0`,path.slice(9),user.id).first()
      if(!a)return missing()
      return send(certificate(a),'application/pdf',200,{'Content-Disposition':'attachment; filename="certificado-'+a.id.slice(0,10)+'.pdf"'})
    }
    return missing()
  }
  if(!b)return missing()
  const staff=user.role==='colaborador'
  if(!await allow(db,'action:'+user.id,staff?140:35,60))return limited()
  if(path==='/api/password'){
    if(![b.current,b.code].every(v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v))||b.current===b.code)return invalid()
    if(!await allow(db,'password:'+user.id,5,600))return limited()
    const current=await digest(b.current)
    const saved=await stmt(`UPDATE people SET login_hash=? WHERE id=? AND login_hash=? AND active=1 AND EXISTS(
        SELECT 1 FROM sessions WHERE digest=? AND person=people.id AND expires>unixepoch()) RETURNING id`,
        await digest(b.code),user.id,current,session).first()
    if(!saved)return fail(403,'La contraseña actual es incorrecta o tu sesión venció.')
    return json({ok:true},200,{'Set-Cookie':cookie('',0)})
  }
  if(path==='/api/profile'){
    if(typeof b.notices!=='boolean'||typeof b.phone!=='string'||!/^[0-9() +.-]{0,30}$/.test(b.phone))return invalid()
    return changed(stmt('UPDATE people SET phone=?,notices=? WHERE id=? AND active=1',b.phone.trim(),Number(b.notices),user.id))
  }
  if(path==='/api/request'){
    if(staff)return forbidden()
    if(!id(b.enrollment)||!valid(b.message,500,2)||!['Ausencia','Recuperar clase','Certificado','Consulta'].includes(b.kind))return invalid()
    const r=await stmt(`INSERT INTO requests(enrollment,kind,message) SELECT id,?,? FROM enrollments WHERE id=? AND active=1 AND person=?
      AND (SELECT count(*) FROM requests WHERE enrollment=? AND reply IS NULL)<12
      ON CONFLICT DO NOTHING RETURNING id`,b.kind,b.message.trim(),b.enrollment,user.id,b.enrollment).first()
    if(r)return ok()
    const own=await stmt('SELECT id FROM enrollments WHERE person=? AND id=? AND active=1',user.id,b.enrollment).first()
    return own?fail(409,'Ya hay un pedido igual o alcanzaste el límite de solicitudes pendientes.'):forbidden()
  }
  if(!['/api/reply','/api/lesson','/api/cancel','/api/attendance'].includes(path)){
    const result=await academicAction(db,user,path,b)
    return result.error?fail(result.status,result.error):ok()
  }
  if(!staff)return forbidden()
  const mine='SELECT id FROM groups_cc WHERE (teacher=? OR ?=1)'
  const access=[user.id,user.owner]
  if(path==='/api/reply'){
    if(!id(b.id)||!valid(b.reply,500,2))return invalid()
    return changed(stmt(`UPDATE requests SET reply=?,answered_by=? WHERE id=? AND reply IS NULL AND enrollment IN
      (SELECT id FROM enrollments WHERE active=1 AND group_id IN (${mine}))`,b.reply.trim(),user.id,b.id,...access))
  }
  if(path==='/api/lesson'){
    if(!id(b.group)||!isoDate(b.starts)||!valid(b.topic,100,2))return invalid()
    const weeks=b.weeks??1
    if(!Number.isInteger(weeks)||weeks<1||weeks>16||!/^20\d\d-/.test(b.starts))return invalid()
    if(!await allow(db,'lesson:'+user.id,35,3600))return limited()
    if(weeks>1){
      // La serie se crea entera. Conservar las suspensiones y no duplicar citas.
      const rows=await stmt(`WITH RECURSIVE dates(starts,n) AS (
          SELECT ?,1 UNION ALL SELECT strftime('%Y-%m-%dT%H:%M',starts,'+7 days'),n+1 FROM dates WHERE n<?
        ), available AS MATERIALIZED (
          SELECT id FROM groups_cc WHERE id=? AND (teacher=? OR ?=1)
          AND NOT EXISTS(SELECT 1 FROM lessons l JOIN dates d ON l.starts=d.starts WHERE l.group_id=groups_cc.id)
        )
        INSERT INTO lessons(group_id,starts,topic) SELECT g.id,d.starts,? FROM available g CROSS JOIN dates d
        RETURNING id`,b.starts,weeks,b.group,...access,b.topic.trim()).all()
      if(rows.results.length===weeks)return ok()
      const own=await stmt(mine+' AND id=?',...access,b.group).first()
      return own?fail(409,'Una de las fechas ya está ocupada o suspendida. No se agendó la serie. Revisá el calendario del grupo.'):forbidden()
    }
    const r=await stmt(`INSERT INTO lessons(group_id,starts,topic) SELECT id,?,? FROM groups_cc WHERE id=? AND (teacher=? OR ?=1)
      ON CONFLICT(group_id,starts) DO UPDATE SET state='programada',topic=excluded.topic WHERE lessons.state='suspendida' RETURNING id`,
      b.starts,b.topic.trim(),b.group,...access).first()
    if(r)return ok()
    const own=await stmt(mine+' AND id=?',...access,b.group).first()
    return own?fail(409,'Ya hay una clase en ese horario.'):forbidden()
  }
  if(path==='/api/cancel'){
    if(!id(b.id))return invalid()
    return changed(stmt(`UPDATE lessons SET state='suspendida' WHERE id=? AND state='programada' AND group_id IN (${mine})
        AND NOT EXISTS (SELECT 1 FROM attendance WHERE lesson=lessons.id)`,b.id,...access))
  }
  if(path==='/api/attendance'){
    if(!id(b.lesson)||!id(b.enrollment)||!['presente','ausente','justificada'].includes(b.state))return invalid()
    return changed(stmt(`INSERT INTO attendance(lesson,enrollment,state,recorded_by)
      SELECT l.id,e.id,?,? FROM lessons l JOIN enrollments e ON e.group_id=l.group_id
      WHERE l.id=? AND e.id=? AND e.active=1 AND l.state='programada' AND l.group_id IN (${mine})
      ON CONFLICT(lesson,enrollment) DO UPDATE SET state=excluded.state,recorded_by=excluded.recorded_by`,
      b.state,user.id,b.lesson,b.enrollment,...access))
  }
  return missing()
}
export default {
  async fetch(request,env,ctx){
    try{return await handle(request,env,ctx)}
    catch{console.error('portal_request_failed');return fail(500,'No pudimos completar la operación. Volvé a intentar en unos minutos.')}
  },
  async scheduled(event,env){
    if(!resendEnabled(env))return
    // Ejecutar mantenimiento una vez por hora y despachar pendientes en cada cron.
    if(new Date(event.scheduledTime).getUTCMinutes()===0)await maintainNotices(env.DB)
    const result=await dispatchNotices(env)
    if(result.review)console.error('portal_mail_review_needed')
  }
}
