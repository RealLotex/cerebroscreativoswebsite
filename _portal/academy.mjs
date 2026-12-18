import {certificate} from './pdf.mjs'
import {allow,digest} from './auth.mjs'
const clean=(s,n=1200)=>typeof s==='string' && s.trim().length>0 && s.length<=n && !/[\u0000-\u0009\u000b-\u001f]/.test(s)
const date=s=>typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s
const validEmail=s=>clean(s,254)&&/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(s)
function destination(value){
  if(typeof value!=='string')return false
  if(!/^\d+$/.test(value))return /^[a-z0-9.-]{6,20}$/i.test(value)
  if(!/^\d{22}$/.test(value)||/^0+$/.test(value))return false
  const verify=(segment,weights)=>{
    const sum=weights.reduce((n,w,i)=>n+Number(segment[i])*w,0)
    return (sum+Number(segment.at(-1)))%10===0
  }
  return verify(value.slice(0,8),[7,1,3,9,7,1,3])&&verify(value.slice(8),[3,9,7,1,3,9,7,1,3,9,7,1,3])
}
function url(s,only){
  if(s==='')return true
  if(!clean(s,700))return false
  try{
    const u=new URL(s)
    return u.protocol==='https:'&&!u.username&&!u.password&&s.startsWith('https://')&&
      (!only||only.includes(u.hostname)||u.hostname.endsWith('.zoom.us'))
  }catch{return false}
}
const lessons=['meet.jit.si','meet.google.com','zoom.us','classroom.google.com']
const ok={ok:true}
const error=(message,status=400)=>({error:message,status})
const denied=()=>error('No tenés acceso o el registro ya cambió. Actualizá la página.',403)
const invalid=()=>error('Revisá los campos. Comprobá las fechas y que los enlaces sean HTTPS.',400)
const conflict=()=>error('Ese registro ya existe. Revisá el listado antes de volver a intentar.',409)
export function academicQueries(db,user){
  const admin=!!user.owner, staff=user.role==='colaborador'
  const group=admin?'1=1':staff?'g.teacher=?':'EXISTS (SELECT 1 FROM enrollments r WHERE r.person=? AND r.active=1 AND r.group_id=g.id)'
  const enrollment=admin?'1=1':staff?'g.teacher=?':'e.person=?'
  const q=(sql,...args)=>args.length?db.prepare(sql).bind(...args):db.prepare(sql)
  const args=admin?[]:[user.id]
  const statements={
    resources:q(`SELECT m.id,m.group_id,m.kind,m.title,m.body,m.link,m.due,m.created,
      q.question,q.a,q.b,q.c,q.hint${staff?',q.answer':''}
      FROM materials m JOIN groups_cc g ON m.group_id=g.id LEFT JOIN practice q ON q.material=m.id
      WHERE (${group}) AND m.visible=1 ORDER BY m.created DESC,m.rowid DESC`,...args),
    progress:q(`SELECT p.enrollment,p.material,p.attempts,p.completed FROM progress p
      JOIN enrollments e ON e.id=p.enrollment JOIN groups_cc g ON g.id=e.group_id
      JOIN materials m ON m.id=p.material AND m.group_id=g.id
      WHERE ${enrollment} AND m.visible=1 AND e.active=1`,...args),
    work:q(`SELECT w.id,w.task,w.enrollment,w.body,w.link,w.submitted,w.feedback,w.result
      FROM work w JOIN enrollments e ON e.id=w.enrollment JOIN groups_cc g ON g.id=e.group_id
      JOIN materials m ON m.id=w.task AND m.group_id=g.id
      WHERE ${enrollment} AND m.visible=1 AND e.active=1 ORDER BY w.submitted DESC`,...args)
  }
  if(!staff||admin)statements.dues=q(`SELECT d.*,e.student,g.course,EXISTS(SELECT 1 FROM proofs WHERE charge=d.id) AS proof
    FROM dues d JOIN enrollments e ON d.enrollment=e.id JOIN groups_cc g ON g.id=e.group_id
    WHERE ${enrollment} ORDER BY d.state='En revisión' DESC,d.state='Pendiente' DESC,d.due`,...args)
  if(admin){
    statements.payment=q('SELECT destination,holder,bank,revision FROM transfer_settings WHERE id=1')
    statements.people=q(`SELECT p.id,p.name,p.email,p.role,p.active, p.phone,p.login_hash IS NOT NULL AS ready,
      EXISTS(SELECT 1 FROM owners o WHERE o.person=p.id) AS owner FROM people p ORDER BY p.active DESC,p.name`)
    statements.roster=q(`SELECT e.id,e.person,e.student,e.active,e.group_id,g.course,g.schedule FROM enrollments e
      JOIN groups_cc g ON g.id=e.group_id ORDER BY e.active DESC,e.student`)
    statements.issued=q(`SELECT id,student,course,enrollment,issued,title,revoked FROM awards ORDER BY issued DESC`)
    statements.mail=q(`SELECT p.name,o.event,o.created,o.status FROM outbox o JOIN people p ON p.id=o.person
      WHERE o.status NOT IN ('enviado','cancelado') ORDER BY o.created LIMIT 100`)
    statements.audit=q('SELECT action,at FROM audit ORDER BY id DESC LIMIT 15')
  }
  return statements
}

export async function academicAction(db,user,path,b){
  const staff=user.role==='colaborador', admin=!!user.owner
  const stmt=(sql,...args)=>db.prepare(sql).bind(...args)
  const mine='SELECT id FROM groups_cc WHERE teacher=? OR ?=1'
  const access=[user.id,Number(admin)]
  const change=async s=>(await s.run()).meta.changes?ok:denied()
  const audit=(action,target)=>stmt('INSERT INTO audit(actor,action,target) SELECT ?,?,? WHERE changes()=1',user.id,action,target)
  const logged=async (s,target)=>{
    const [result]=await db.batch([s,audit(path.slice(5),target)])
    return result.results.length?ok:denied()
  }
  if(path==='/api/material'&&staff){
    if(!clean(b.title,110)||!clean(b.group,32)||!clean(b.body)||!url(b.link)||!['Material','Aviso','Tarea','Grabación'].includes(b.kind)||(b.due&&!date(b.due)))return invalid()
    const practice=[b.question,b.a,b.b,b.c,b.hint,b.answer].some(Boolean)
    if(practice && (!['Material','Grabación'].includes(b.kind)||!clean(b.question,250)||!clean(b.hint,320)
      ||![b.a,b.b,b.c].every(x=>clean(x,140))||!['a','b','c'].includes(b.answer)||
      new Set([b.a,b.b,b.c].map(x=>x.trim().toLowerCase())).size!==3))return error('La práctica requiere una pregunta, tres opciones distintas, la respuesta correcta y una pista.')
    const id=crypto.randomUUID().replaceAll('-','')
    const actions=[stmt(`INSERT INTO materials(id,group_id,author,kind,title,body,link,due)
      SELECT ?,id,?,?,?,?,?,? FROM groups_cc WHERE id=? AND id IN (${mine}) ON CONFLICT DO NOTHING RETURNING id`,
      id,user.id,b.kind,b.title.trim(),b.body.trim(),b.link,b.kind==='Tarea'&&b.due?b.due:null,b.group,...access)]
    if(practice)actions.push(stmt(`INSERT INTO practice(material,question,a,b,c,answer,hint)
      SELECT id,?,?,?,?,?,? FROM materials WHERE id=?`,b.question.trim(),b.a.trim(),b.b.trim(),b.c.trim(),b.answer,b.hint.trim(),id))
    const [inserted]=await db.batch(actions)
    return inserted.results.length?ok:denied()
  }
  if(path==='/api/progress'&&!staff){
    if(!clean(b.enrollment,32)||!clean(b.material,32)||![undefined,'a','b','c'].includes(b.answer))return invalid()
    const response=b.answer??''
    return change(stmt(`INSERT INTO progress(enrollment,material,attempts,completed)
      SELECT e.id,m.id,q.material IS NOT NULL,CASE WHEN q.material IS NULL OR q.answer=? THEN unixepoch() END
      FROM materials m JOIN enrollments e ON e.group_id=m.group_id LEFT JOIN practice q ON q.material=m.id
      WHERE e.id=? AND e.person=? AND e.active=1 AND m.id=? AND m.visible=1
      AND m.kind IN ('Material','Grabación') AND ((q.material IS NULL)=(?=''))
      ON CONFLICT(enrollment,material) DO UPDATE SET attempts=progress.attempts+1,completed=excluded.completed
      WHERE progress.completed IS NULL`,response,b.enrollment,user.id,b.material,response))
  }
  if(path==='/api/archive'&&staff&&clean(b.id,32)){
    return change(stmt(`UPDATE materials SET visible=0 WHERE id=? AND group_id IN (${mine}) AND visible=1`,b.id,...access))
  }
  if(path==='/api/work'&&!staff){
    if(!clean(b.body)||!url(b.link)||!clean(b.enrollment,32)||!clean(b.task,32))return invalid()
    return change(stmt(`INSERT INTO work(task,enrollment,body,link)
       SELECT m.id,e.id,?,? FROM materials m JOIN enrollments e ON m.group_id=e.group_id
       WHERE m.id=? AND e.id=? AND e.active=1 AND e.person=? AND m.visible=1 AND m.kind='Tarea'
       ON CONFLICT(task,enrollment) DO UPDATE SET body=excluded.body,link=excluded.link,submitted=unixepoch(),
         result=NULL,feedback=NULL,reviewer=NULL WHERE work.result='Para revisar'`,b.body,b.link,b.task,b.enrollment,user.id))
  }
  if(path==='/api/review'&&staff){
    if(!clean(b.feedback)||!['Aprobada','Para revisar'].includes(b.result)||!clean(b.id,32))return invalid()
    return change(stmt(`UPDATE work SET feedback=?,result=?,reviewer=? WHERE id=? AND result IS NULL AND task IN
        (SELECT id FROM materials WHERE visible=1 AND group_id IN (${mine}))`,b.feedback,b.result,user.id,b.id,...access))
  }
  if(path==='/api/report'&&!staff){
    if(!clean(b.id,32)||(b.reference!==''&&!clean(b.reference,160)))return invalid()
    if(!b.file)return error('Adjuntá el comprobante de la transferencia.')
    const report=stmt(`UPDATE dues SET state='En revisión',reference=?,reported=unixepoch(),resolution=NULL
      WHERE id=? AND state='Pendiente' AND enrollment IN (SELECT id FROM enrollments WHERE person=?) RETURNING id`,b.reference||null,b.id,user.id)
    if(typeof b.file!=='string'||b.file.length>820000)return invalid()
    const comma=b.file.indexOf(','), mime=b.file.slice(5,comma-7)
    if(!['image/jpeg','image/png','application/pdf'].includes(mime)||!b.file.startsWith('data:'+mime+';base64,'))return invalid()
    let raw
    try{raw=atob(b.file.slice(comma+1))}catch{return invalid()}
    const sig={'image/jpeg':'\xff\xd8\xff','image/png':'\x89PNG\r\n\x1a\n','application/pdf':'%PDF-'}
    if(!raw.startsWith(sig[mime])||raw.length<20||raw.length>614400)return invalid()
    // Conservar el archivo solo en la misma transacción que aceptó el aviso de pago.
    const insert=stmt(`INSERT INTO proofs(charge,mime,data) SELECT ?,?,? WHERE changes()=1 AND EXISTS (
       SELECT 1 FROM dues d JOIN enrollments e ON d.enrollment=e.id WHERE d.id=? AND e.person=? AND d.state='En revisión')
       ON CONFLICT(charge) DO UPDATE SET mime=excluded.mime,data=excluded.data`,b.id,mime,Uint8Array.from(raw,c=>c.charCodeAt(0)).buffer,b.id,user.id)
    const [result]=await db.batch([report,insert])
    return result.results.length?ok:denied()
  }
  if(!admin)return denied()
  if(path==='/api/person'){
    if(!validEmail(b.email)||!clean(b.name,90)||!['cliente','colaborador'].includes(b.role))return invalid()
    const email=b.email.trim().toLowerCase()
    if(b.group){
      if(b.role!=='cliente'||!clean(b.group,32)||!clean(b.student,90))return invalid()
      const person=crypto.randomUUID().replaceAll('-','')
      const [created,enrolled]=await db.batch([
        stmt(`INSERT INTO people(id,name,email,role)
          SELECT ?,?,?,'cliente' FROM groups_cc g JOIN people p ON p.id=g.teacher
          WHERE g.id=? AND p.active=1 ON CONFLICT DO NOTHING RETURNING id`,person,b.name.trim(),email,b.group),
        stmt(`INSERT INTO enrollments(person,group_id,student)
          SELECT id,?,? FROM people WHERE id=? AND changes()=1 RETURNING id`,b.group,b.student.trim(),person),
        audit('alta e inscripción',person)])
      return created.results.length&&enrolled.results.length?ok:error('Comprobá si el correo ya existe o si el grupo tiene docente activo. Si la cuenta ya existe, usá Inscripciones.',409)
    }
    const r=await logged(stmt('INSERT INTO people(name,email,role) VALUES(?,?,?) ON CONFLICT DO NOTHING RETURNING id',b.name.trim(),email,b.role),'alta')
    return r.error?conflict():r
  }
  if(path==='/api/access'){
    if(!clean(b.id,32)||!['desactivar','activar','renovar'].includes(b.action))return invalid()
    const condition='id=? AND id NOT IN (SELECT person FROM owners)'
    if(b.action==='desactivar')return logged(stmt('UPDATE people SET active=0 WHERE '+condition+' AND active=1 RETURNING id',b.id),b.id)
    const r=await db.batch([
      stmt(`UPDATE people SET active=1,login_hash=NULL WHERE ${condition} AND active=?
        AND NOT EXISTS (SELECT 1 FROM outbox WHERE person=? AND event IN ('alta','clave') AND status IN ('pendiente','enviando')) RETURNING id`,
        b.id,Number(b.action==='renovar'),b.id),
      stmt(`INSERT INTO outbox(person,event,source) SELECT id,'clave',id FROM people WHERE ${condition} AND active=1 AND changes()=1`,b.id),
      audit(b.action,b.id)])
    return r[0].results.length?ok:denied()
  }
  if(path==='/api/group'){
    if(!clean(b.course,110)||!clean(b.schedule,115)||!clean(b.teacher,32)||!url(b.room,lessons)||!url(b.classroom,lessons))return invalid()
    const args=[b.course.trim(),b.schedule.trim(),b.room,b.classroom,b.teacher]
    const teacher="SELECT id FROM people WHERE id=? AND role='colaborador' AND active=1"
    if(b.id)return logged(stmt(`UPDATE groups_cc SET schedule=?,room=?,classroom=?,teacher=?
        WHERE id=? AND course=? AND teacher IS NOT NULL AND ? IN (${teacher}) RETURNING id`,
        b.schedule,b.room,b.classroom,b.teacher,b.id,b.course,b.teacher,b.teacher),b.id)
    return logged(stmt(`INSERT INTO groups_cc(course,schedule,room,classroom,teacher) SELECT ?,?,?,?,? WHERE ? IN (${teacher})
      AND NOT EXISTS(SELECT id FROM groups_cc WHERE course=? AND schedule=? AND teacher=?) RETURNING id`,...args,b.teacher,b.teacher,args[0],args[1],b.teacher),'nuevo')
  }
  if(path==='/api/enroll'){
    if(!clean(b.person,32)||!clean(b.student,90)||!clean(b.group,32))return invalid()
    return logged(stmt(`INSERT INTO enrollments(person,group_id,student) SELECT p.id,g.id,? FROM people p,groups_cc g
      WHERE p.id=? AND g.id=? AND p.active=1 AND p.role='cliente' ON CONFLICT DO NOTHING RETURNING id`,b.student.trim(),b.person,b.group),b.person)
  }
  if(path==='/api/membership'&&clean(b.id,32)&&typeof b.active==='boolean'){
    return logged(stmt('UPDATE enrollments SET active=? WHERE id=? AND active<>? RETURNING id',Number(b.active),b.id,Number(b.active)),b.id)
  }
  if(path==='/api/award'){
    if(!clean(b.enrollment,32)||!clean(b.title,88)||!date(b.issued)||b.issued>new Date(Date.now()-10800000).toISOString().slice(0,10))return invalid()
    const record=await stmt('SELECT e.student,g.course FROM enrollments e JOIN groups_cc g ON e.group_id=g.id WHERE e.id=?',b.enrollment).first()
    if(!record)return denied()
    try{certificate({...record,title:b.title,id:'0'.repeat(32),issued:b.issued})}catch{return error('Hay caracteres incompatibles con el PDF. Revisá el nombre del curso y del estudiante.')}
    const r=await logged(stmt(`INSERT INTO awards(enrollment,student,course,title,issued)
      SELECT e.id,e.student,g.course,?,? FROM enrollments e JOIN groups_cc g ON e.group_id=g.id WHERE e.id=?
      ON CONFLICT DO NOTHING RETURNING id`,b.title.trim(),b.issued,b.enrollment),b.enrollment)
    return r.error?conflict():r
  }
  if(path==='/api/revoke'&&clean(b.id,32)){
    return logged(stmt('UPDATE awards SET revoked=1 WHERE id=? AND revoked=0 RETURNING id',b.id),b.id)
  }
  if(path==='/api/payment'){
    if(!destination(b.destination)||!clean(b.holder,100)||!clean(b.bank,70)||/[\r\n]/.test(b.holder+b.bank))return error('Revisá el titular, el banco y el alias de 6 a 20 caracteres o el CBU o CVU de 22 dígitos.')
    if(typeof b.current!=='string'||!/^[0-9a-f]{64}$/.test(b.current))return invalid()
    if(!await allow(db,'password:'+user.id,5,600))return error('Esperá unos minutos antes de intentar otra vez.',429)
    const ok=await logged(stmt(`INSERT INTO transfer_settings(id,destination,holder,bank)
      SELECT 1,?,?,? FROM people p JOIN owners o ON o.person=p.id WHERE p.id=? AND p.active=1 AND p.login_hash=?
      ON CONFLICT(id) DO UPDATE SET destination=excluded.destination,holder=excluded.holder,bank=excluded.bank,
        updated=unixepoch(),revision=transfer_settings.revision+1 RETURNING id`,b.destination,b.holder.trim(),b.bank.trim(),user.id,await digest(b.current)),'transferencia')
    return ok.error?error('No se verificó tu contraseña. Revisala antes de guardar.',403):ok
  }
  if(path==='/api/charge'){
    if(!clean(b.enrollment,32)||!date(b.due)||!clean(b.concept,85)||b.pay_link||b.instructions||
        !/^[1-9]\d{0,8}$/.test(b.revision)||!/^\d{1,9}([.,]\d\d?)?$/.test(b.amount))return invalid()
    const cents=Math.round(Number(String(b.amount).replace(',','.'))*100)
    if(!cents)return invalid()
    const r=await logged(stmt(`INSERT INTO dues(enrollment,concept,cents,due,instructions)
      SELECT e.id,?,?,?,s.destination||char(10)||s.holder||' · '||s.bank FROM enrollments e CROSS JOIN transfer_settings s
      JOIN people p ON p.id=e.person WHERE e.id=? AND e.active=1 AND p.active=1 AND s.id=1 AND s.revision=?
      ON CONFLICT DO NOTHING RETURNING id`,b.concept.trim(),cents,b.due,b.enrollment,Number(b.revision)),b.enrollment)
    return r.error?error('Revisá si ya existe la cuota o si cambió el destino de la transferencia. Actualizá Cuotas para continuar.',409):r
  }
  if(path==='/api/resolve'&&clean(b.id,32)){
    if(!['Pagada','Pendiente','Anulada'].includes(b.state)||!clean(b.resolution,200))return invalid()
    const result=await db.batch([
      stmt(`UPDATE dues SET state=?,resolution=?,paid=CASE WHEN ?='Pagada' THEN unixepoch() END
        WHERE id=? AND state IN ('Pendiente','En revisión') AND state<>? RETURNING id`,b.state,b.resolution,b.state,b.id,b.state),
      audit('cuota '+b.state,b.id),
      stmt("DELETE FROM proofs WHERE charge=? AND changes()=1 AND EXISTS (SELECT 1 FROM dues WHERE id=? AND state='Pendiente')",b.id,b.id)])
    return result[0].results.length?ok:denied()
  }
  return denied()
}
