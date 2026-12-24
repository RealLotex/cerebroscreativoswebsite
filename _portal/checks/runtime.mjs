import fs from 'node:fs'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import assert from 'node:assert/strict'
import {digest} from '../auth.mjs'
import {dispatchNotices} from '../resend.mjs'
import {html,css,js} from '../ui.mjs'
const read=f=>fs.readFileSync('_portal/'+f,'utf8')
const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[{name:'portal',
  modules:['worker','auth','pdf','ui','academy','resend'].map(k=>({type:'ESModule',path:k+'.mjs',contents:k==='ui'?'export const '+Object.entries({html,css,js}).map(([key,v])=>key+'='+JSON.stringify(v)).join(','):read(k+'.mjs')})),
  d1Databases:['DB'],compatibilityDate:'2026-12-18'}]
}))
try{
 const db=await mf.getD1Database('DB')
 for(const f of ['schema.sql','academy.sql','security.sql','learning.sql','transfers.sql']){
  const commands=read(f).replace(/^--.*/mg,'').trim().split(/;\s*(?=CREATE )/)
  await db.batch(commands.map(q=>db.prepare(q)))
 }
 const origin='https://portal.cerebroscreativos.org'
 async function api(path,cookie='',body,status=200){
   const r=await mf.dispatchFetch(origin+'/api/'+path,{method:body?'POST':'GET',headers:{'content-type':'application/json',origin,cookie},body:body?JSON.stringify(body):undefined})
   const result=r.headers.get('content-type').includes('json')?await r.json():await r.arrayBuffer()
   if(r.status!==status)console.error(path,r.status,result)
   assert.equal(r.status,status)
   return path==='activate'?r.headers.get('set-cookie')?.split(';')[0]:result
 }
 await db.prepare("INSERT INTO people(role,email,name) VALUES ('colaborador','a@example.test','Admin')").run()
 const getUser=async email=>(await db.prepare('SELECT id FROM people WHERE email=?').bind(email).first()).id
 const owner=await getUser('a@example.test')
 await db.prepare('INSERT INTO owners VALUES(?)').bind(owner).run()
 const activate=async email=>{
   const invite='d'.repeat(32)
   await db.prepare('INSERT INTO activations VALUES (?,?,unixepoch()+500)').bind(await getUser(email),await digest(invite)).run()
   assert.deepEqual(await api('invitation','',{invite}),{email})
   const session=await api('activate','',{email,invite,code:'c'.repeat(64)})
   await api('invitation','',{invite},410)
   return session
 }
 const admin=await activate('a@example.test')
 const asAdmin=(p,b)=>api(p,admin,b)
 const data=await asAdmin('me')
 assert.equal(data.user.owner,1)
 const email='b@example.test'
 await asAdmin('person',{email,role:'cliente',name:'Persona B'})
 const client=await activate(email)
 await asAdmin('group',{course:'Diseño',schedule:'Martes',teacher:owner,room:'',classroom:''})
 const group=(await asAdmin('me')).groups[0].id
 await asAdmin('enroll',{group,person:await getUser(email),student:'Ejemplo'})
 const enrollment=(await api('me',client)).members[0].id
 await asAdmin('award',{enrollment,title:'Nivel inicial',issued:'2026-02-01'})
 await asAdmin('lesson',{group,topic:'Taller',starts:new Date().toISOString().slice(0,10)+'T10:00'})
 const weekly={group,topic:'Taller semanal',starts:new Date().toISOString().slice(0,10)+'T11:00',weeks:8}
 await asAdmin('lesson',weekly)
 await api('lesson',admin,{...weekly,weeks:10},409)
 assert.equal((await api('me',client)).lessons.length,9)
 await asAdmin('material',{group,kind:'Tarea',title:'Pincel',body:'Probá',link:''})
 const me=await api('me',client)
 await api('work',client,{task:me.resources[0].id,enrollment,body:'Participé',link:''})
 await asAdmin('review',{id:(await asAdmin('me')).work[0].id,result:'Aprobada',feedback:'Recibido'})
 await asAdmin('attendance',{lesson:me.lessons[0].id,enrollment,state:'presente'})
 await asAdmin('material',{group,kind:'Material',title:'Líneas',body:'Dibujá',link:'',question:'¿Qué usaste?',a:'Lápiz',b:'Luz',c:'Sonido',answer:'a',hint:'Mirá el papel'})
 const quiz=(await api('me',client)).resources.find(m=>m.question)
 assert.equal(quiz.answer,undefined)
 await api('progress',client,{enrollment,material:quiz.id,answer:'a'})
 assert.ok((await asAdmin('me')).progress[0].completed)
 await asAdmin('payment',{destination:'banco.prueba',holder:'Ejemplo',bank:'Prueba',current:'c'.repeat(64)})
 await asAdmin('charge',{enrollment,concept:'Cuota',amount:'5000.50',due:'2026-12-26',revision:'1'})
 const id=(await api('me',client)).dues[0].id
 const pdf=Buffer.from(await api('pdf/'+me.awards[0].id,client))
 assert.ok(pdf.length>2000)
 await api('report',client,{id,reference:'pago',file:'data:application/pdf;base64,'+pdf.toString('base64')})
 assert.deepEqual(Buffer.from(await asAdmin('proof/'+id)),pdf)
 await asAdmin('resolve',{id,state:'Pendiente',resolution:'Corrección'})
 await api('proof/'+id,client,null,404)
 await api('report',client,{id,reference:'',file:'data:application/pdf;base64,'+pdf.toString('base64')})
 await asAdmin('resolve',{id,state:'Pagada',resolution:'ok'})
 await api('request',client,{enrollment,kind:'Consulta',message:'Consulta horarios'})
 await asAdmin('reply',{id:(await asAdmin('me')).requests[0].id,reply:'Martes'})
 await asAdmin('access',{id:await getUser(email),action:'desactivar'})
 await api('me',client,null,401)
 await asAdmin('access',{id:await getUser(email),action:'activar'})
 assert.equal((await db.prepare("SELECT COUNT(*) n FROM outbox WHERE event='clave' AND status='pendiente'").first()).n,1)
 const combined={name:'Persona C',email:'c@example.test',role:'cliente',group,student:'Estudiante C'}
 await asAdmin('person',combined)
 await api('person',admin,combined,409)
 const roster=(await asAdmin('me')).roster.filter(r=>r.student===combined.student)
 assert.equal(roster.length,1)
 assert.equal(roster[0].group_id,group)
 assert.equal(roster[0].person,await getUser(combined.email))
 // Proveedor simulado con D1 real en memoria; jamás se contacta Resend.
 const recoveryEmail='recovery@example.test'
 await db.prepare("INSERT INTO people(role,email,name) VALUES ('cliente',?,'Recuperación ficticia')").bind(recoveryEmail).run()
 const recoveryPerson=await getUser(recoveryEmail)
 const mailEnv={DB:db,RESEND_ENABLED:'1',RESEND_API_KEY:'fake_test_secret'}
 let lastInvite=''
 const send=async(url,init)=>{
   assert.equal(url,'https://api.resend.com/emails')
   lastInvite=JSON.parse(init.body).html.match(/#acceso=([0-9a-f]{32})/)[1]
   return Response.json({id:'test-recovery'})
 }
 assert.equal((await dispatchNotices(mailEnv,{person:recoveryPerson,fetcher:send})).sent,1)
 const oldInvite=lastInvite
 await db.prepare('UPDATE outbox SET created=unixepoch()-7200 WHERE person=?').bind(recoveryPerson).run()
 await api('recover','',{email:recoveryEmail})
 assert.ok((await dispatchNotices(mailEnv,{person:recoveryPerson,fetcher:async()=>new Response('',{status:429})})).deferred)
 assert.deepEqual(await api('invitation','',{invite:oldInvite}),{email:recoveryEmail})
 assert.equal((await dispatchNotices(mailEnv,{person:recoveryPerson,fetcher:send})).sent,1)
 assert.notEqual(lastInvite,oldInvite)
 await api('invitation','',{invite:oldInvite},410)
 await api('activate','',{email:recoveryEmail,invite:lastInvite,code:'e'.repeat(64)})
 await api('invitation','',{invite:lastInvite},410)
 console.log('OK workerd + D1, activación, alta, curso, inscripción, agenda, asistencia, tareas, solicitud, PDF, cuota, archivo, pago, desactivar y reactivar')
}finally{await mf.dispose()}
