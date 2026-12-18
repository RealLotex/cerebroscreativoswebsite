import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {pbkdf2Sync} from 'node:crypto'
import {createServer} from 'node:http'
import app from './worker.mjs'
import {digest} from './auth.mjs'

const sql = new DatabaseSync(':memory:')
sql.exec(fs.readFileSync(new URL('schema.sql',import.meta.url),'utf8'))
sql.exec(fs.readFileSync(new URL('academy.sql',import.meta.url),'utf8'))
sql.exec(fs.readFileSync(new URL('security.sql',import.meta.url),'utf8'))
sql.exec(fs.readFileSync(new URL('learning.sql',import.meta.url),'utf8'))
sql.exec(fs.readFileSync(new URL('transfers.sql',import.meta.url),'utf8'))
sql.exec('PRAGMA foreign_keys=ON')
const exec=(s,...v)=>sql.prepare(s).run(...v)
const one=(s,...v)=>sql.prepare(s).get(...v)
const DB={
  prepare(q){
    const stmt=sql.prepare(q)
    let args=[]
    return {
      bind(...values){args=values;return this},
      first(){return stmt.get(...args)||null},
      all(){return {results:stmt.all(...args)}},
      run(){return {meta:{changes:stmt.run(...args).changes}}}
    }
  },
  batch(statements){return statements.map(s=>s.all())}
}
// Datos efímeros, solo en memoria.
const origin='https://portal.cerebroscreativos.org'
const didacticKey='f'.repeat(64)
const fakeKey=async i=>digest(process.argv.includes('--serve')?pbkdf2Sync('f'.repeat(32),'CerebrosCreativos/1/'+i+'@example.test',600000,32,'sha256').toString('hex'):didacticKey)
for(const [id,name,role] of [['a','Familia Ejemplo','cliente'],['b','Familia Vecina','cliente'],['t','Docente de Prueba','colaborador'],['u','Otro docente','colaborador']]){
  exec('INSERT INTO people(id,name,role,email,login_hash) VALUES(?,?,?,?,?)',id,name,role,id+'@example.test',await fakeKey(id))
}
exec("INSERT INTO groups_cc(id,teacher,course,schedule,room) VALUES('g','t','Arte y dibujo digital','Jueves, 17 h','https://meet.jit.si/ejemplo'),('h','u','Sonido','Lunes, 16 h','')")
exec("INSERT INTO enrollments(id,person,group_id,student) VALUES('e','a','g','María Sofía Núñez'),('f','b','h','Estudiante B')")
exec("INSERT INTO lessons(id,group_id,starts,topic) VALUES('l','g',strftime('%Y-%m-%dT17:00','now','-1 day'),'Animación en capas'),('m','h',strftime('%Y-%m-%dT17:00','now','-1 day'),'Ritmo')")
exec("INSERT INTO awards(id,enrollment,student,course,title) VALUES(?,?,?,?,?)",'c'.repeat(32),'e','María Sofía Núñez','Arte y dibujo digital','Certificado inicial')
assert.equal(one("SELECT count(*) n FROM outbox WHERE event='alta'").n,4)
exec("INSERT INTO people(id,name,email,role,login_hash) VALUES('x','Titular','x@example.test','colaborador',?)",await fakeKey('x'))
exec("INSERT INTO owners(person) VALUES('x')")
assert.equal(one("SELECT person FROM outbox WHERE event='certificado'").person,'a')

if(process.argv.includes('--serve')){
  exec("INSERT INTO activations(person,digest,expires) VALUES('b',?,unixepoch()+300)",await digest('9'.repeat(32)))
  const server=createServer(async (req,res)=>{
    const chunks=[]
    for await (const chunk of req) chunks.push(chunk)
    const h={...req.headers}
    if(h.origin==='http://127.0.0.1:'+server.address().port)h.origin=origin
    const r=await app.fetch(new Request(origin+req.url,{method:req.method,headers:h,body:chunks.length?Buffer.concat(chunks):undefined}),{DB})
    res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()))
  })
  server.listen(Number(process.env.TEST_PORT??8334),'127.0.0.1',()=>process.send?.(server.address().port))
}else{
  const api=(path,cookie='',body,from=origin,ip='127.0.0.1')=>app.fetch(new Request(origin+'/api/'+path,{
    method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
    headers:{'Content-Type':'application/json',cookie,origin:from,'cf-connecting-ip':ip}
  }),{DB})
  const login=async id=>{
    const r=await api('login','',{email:id+'@example.test',code:didacticKey})
    assert.equal(r.status,200)
    const c=r.headers.get('set-cookie')
    for(const token of ['HttpOnly','Secure','SameSite=Strict','__Host-'])assert.ok(c.includes(token))
    return c.split(';')[0]
  }
  const code=async (path,cookie,data,expected)=>assert.equal((await api(path,cookie,data)).status,expected,path)
  await code('me','',null,401)
  await code('login','',{email:'a@example.test',code:'b'.repeat(64)},401)
  const a=await login('a'),b=await login('b'),t=await login('t'),u=await login('u')
  const me=async c=>(await api('me',c)).json()
  const first=await me(a)
  assert.equal(first.members[0].student,'María Sofía Núñez')
  assert.equal(first.awards.length,1)
  assert.equal((await me(b)).awards.length,0)
  assert.ok(!JSON.stringify(await me(t)).includes('a@example.test'))
  assert.ok(!JSON.stringify(await me(u)).includes('Núñez'))
  assert.equal((await api('profile',a,{phone:'123456789',notices:false},'https://otro.example')).status,403)
  const pdf='pdf/'+'c'.repeat(32)
  for(const denied of [b,t,u]) await code(pdf,denied,null,404)
  const r=await api(pdf,a)
  assert.equal(r.headers.get('content-type'),'application/pdf')
  assert.match(r.headers.get('cache-control'),/no-store/)
  const bytes=Buffer.from(await r.arrayBuffer())
  assert.match(bytes.toString('latin1'),/María Sofía Núñez/)
  if(process.env.SAMPLE_PDF)fs.writeFileSync(process.env.SAMPLE_PDF,bytes)
  const req={enrollment:'e',kind:'Ausencia',message:'No podemos asistir el jueves.'}
  await code('request',b,req,403)
  await code('request',a,req,200)
  await code('request',a,req,409)
  assert.equal(one("SELECT person FROM outbox WHERE event='solicitud'").person,'t')
  const answer={id:(await me(t)).requests[0].id,reply:'Gracias por avisar.'}
  await code('reply',u,answer,403)
  await code('reply',a,answer,403)
  await code('reply',t,answer,200)
  assert.equal((await me(a)).requests[0].reply,answer.reply)
  const presence={enrollment:'e',lesson:'l',state:'presente'}
  await code('attendance',a,presence,403)
  await code('attendance',u,presence,403)
  await code('attendance',t,{...presence,lesson:'m'},403)
  await code('attendance',t,presence,200)
  assert.equal((await me(a)).attendance[0].state,'presente')
  await code('profile',a,{phone:'123456789',notices:false,role:'colaborador'},200)
  assert.equal((await me(a)).user.role,'cliente')
  const meeting={group:'g',starts:new Date(Date.now()+7*86400000).toISOString().slice(0,10)+'T15:30',topic:'Taller de ilustración'}
  await code('lesson',u,meeting,403)
  await code('lesson',t,meeting,200)
  assert.equal(one("SELECT count(*) n FROM outbox WHERE person='a' AND status='pendiente' AND event='agenda'").n,0)
  const lesson=(await me(a)).lessons.find(l=>l.topic===meeting.topic)
  assert.ok(lesson)
  await code('cancel',u,{id:lesson.id},403)
  await code('cancel',t,{id:lesson.id},200)
  assert.equal((await me(a)).lessons.find(l=>l.id===lesson.id).state,'suspendida')
  const series={...meeting,starts:meeting.starts.slice(0,10)+'T16:30',weeks:4}
  await code('lesson',u,series,403)
  await code('lesson',t,{...series,weeks:17},400)
  await code('lesson',t,series,200)
  await code('lesson',t,{...series,weeks:6},409)
  const repeats=(await me(a)).lessons.filter(l=>l.starts.endsWith('16:30'))
  assert.equal(repeats.length,4)
  assert.equal(Date.parse(repeats[3].starts+'Z')-Date.parse(repeats[0].starts+'Z'),21*86400000)
  assert.equal((await me(b)).lessons.length,1)
  const x=await login('x')
  assert.equal((await me(x)).people.length,5)
  const newKey='1'.repeat(64)
  await code('password',u,{current:newKey,code:didacticKey},403)
  await code('password',u,{current:didacticKey,code:newKey},200)
  await code('me',u,null,401)
  await code('login','',{email:'u@example.test',code:didacticKey},401)
  await code('login','',{email:'u@example.test',code:newKey},200)
  const renewed=await api('login','',{email:'u@example.test',code:newKey})
  assert.equal(renewed.status,200)
  const other=renewed.headers.get('set-cookie').split(';')[0]
  assert.equal((await me(t)).people,undefined)
  for(const c of [a,t,other,b])await code('person',c,{email:'no@example.test',name:'Nadie',role:'cliente'},403)
  await code('person',x,{email:'c@example.test',name:'C',role:'cliente'},200)
  const client=one("SELECT id FROM people WHERE email='c@example.test'").id
  await code('group',x,{course:'Programación',schedule:'Miércoles',teacher:'t',room:'https://meet.jit.si/ejemplo',classroom:''},200)
  exec('INSERT INTO activations VALUES(?,?,unixepoch()+300)',client,await digest('c'.repeat(32)))
  const activation={email:'c@example.test',code:'c'.repeat(64),invite:'c'.repeat(32)}
  await code('invitation','',{invite:'d'.repeat(32)},410)
  await code('invitation','',{invite:activation.invite},200)
  assert.deepEqual(await (await api('invitation','',{invite:activation.invite})).json(),{email:activation.email})
  await code('activate','',{...activation,email:'a@example.test'},410)
  await code('activate','',activation,200)
  await code('activate','',activation,410)
  await code('invitation','',{invite:activation.invite},410)
  await code('recover','',{email:'nadie@example.test'},200)
  const group=one("SELECT id FROM groups_cc WHERE course='Programación'").id
  await code('enroll',x,{person:client,student:'Prueba',group},200)
  const enroll=one("SELECT id FROM enrollments WHERE person=?",client).id
  const award={enrollment:enroll,title:'Certificado inicial',issued:'2026-01-20'}
  await code('award',t,award,403)
  await code('award',x,award,200)
  await code('award',x,award,409)
  assert.equal((await me(x)).issued.length,2)
  await code('revoke',x,{id:one("SELECT id FROM awards WHERE enrollment=?",enroll).id},200)
  const bank={destination:'ejemplo.cuenta',holder:'Titular de prueba',bank:'Entidad local',current:didacticKey}
  const charge={enrollment:'e',concept:'Taller',due:'2026-12-20',amount:'19450,50',revision:'1'}
  await code('charge',x,charge,409)
  await code('payment',t,bank,403)
  await code('payment',b,bank,403)
  await code('payment',x,{...bank,current:'5'.repeat(64)},403)
  await code('payment',x,{...bank,destination:'1111111111111111111111'},400)
  await code('payment',x,bank,200)
  assert.equal((await me(t)).payment,undefined)
  assert.equal((await me(b)).payment,undefined)
  assert.equal((await me(x)).payment[0].destination,bank.destination)
  await code('charge',x,{...charge,pay_link:'https://example.test/'},400)
  await code('charge',t,charge,403)
  await code('charge',x,charge,200)
  assert.equal((await me(b)).dues.length,0)
  assert.equal((await me(t)).dues,undefined)
  const bill=(await me(a)).dues[0]
  await code('payment',x,{...bank,destination:'nuevo.destino'},200)
  await code('charge',x,{...charge,concept:'Nuevo cargo'},409)
  assert.equal((await me(a)).dues[0].instructions.split('\n')[0],bank.destination)
  assert.equal((await me(x)).payment[0].revision,2)
  assert.equal((await me(a)).payment,undefined)
  assert.equal(bill.cents,1945050)
  const report={id:bill.id,reference:'transferencia de prueba',file:'data:application/pdf;base64,'+bytes.toString('base64')}
  await code('report',a,{...report,file:''},400)
  await code('report',a,{...report,file:'data:image/png;base64,dGVzdA=='},400)
  await code('report',b,report,403)
  await code('report',a,report,200)
  await code('report',a,report,403)
  await code('proof/'+bill.id,b,null,404)
  await code('proof/'+bill.id,t,null,404)
  const proof=await api('proof/'+bill.id,x)
  assert.deepEqual(Buffer.from(await proof.arrayBuffer()),bytes)
  await code('resolve',x,{id:bill.id,state:'Pendiente',resolution:'El archivo es ilegible'},200)
  await code('proof/'+bill.id,a,null,404)
  await code('report',a,{...report,reference:''},200)
  const resolved={id:bill.id,state:'Pagada',resolution:'Verificado'}
  await code('resolve',a,resolved,403)
  await code('resolve',x,resolved,200)
  assert.equal((await me(a)).dues[0].state,'Pagada')
  const mat={group:'g',title:'Mi tarea',kind:'Tarea',body:'Probá un pincel',link:'',due:''}
  await code('material',other,mat,403)
  await code('material',t,{...mat,link:'javascript:bad'},400)
  await code('material',t,mat,200)
  const task=(await me(a)).resources[0].id
  assert.equal((await me(b)).resources.length,0)
  const work={enrollment:'e',task,body:'Entrega',link:''}
  await code('work',b,work,403)
  await code('work',a,work,200)
  assert.equal((await me(other)).work.length,0)
  const review={id:(await me(t)).work[0].id,result:'Aprobada',feedback:'¡Muy bien!'}
  await code('review',other,review,403)
  await code('review',t,review,200)
  assert.equal((await me(a)).work[0].result,'Aprobada')
  await code('work',a,work,403)
  const material={...mat,kind:'Material',title:'Formas',question:'¿Cuántos lados tiene un triángulo?',a:'2',b:'3',c:'4',hint:'Contá los vértices',answer:'b'}
  await code('material',t,{...material,a:'3'},400)
  await code('material',other,material,403)
  await code('material',t,material,200)
  const quiz=(await me(a)).resources.find(m=>m.question)
  assert.equal(quiz.answer,undefined)
  assert.equal((await me(t)).resources.find(m=>m.question).answer,'b')
  const attempt={material:quiz.id,enrollment:'e'}
  await code('progress',b,{...attempt,answer:'a'},403)
  await code('progress',b,{...attempt,enrollment:'f',answer:'a'},403)
  await code('progress',a,attempt,403)
  await code('progress',a,{...attempt,answer:'a'},200)
  assert.equal((await me(a)).progress[0].completed,null)
  assert.equal((await me(b)).progress.length,0)
  assert.equal((await me(other)).progress.length,0)
  await code('progress',a,{...attempt,answer:'b'},200)
  assert.ok((await me(t)).progress[0].completed>0)
  assert.equal((await me(t)).progress[0].attempts,2)
  await code('progress',a,{...attempt,answer:'a'},403)
  await code('material',t,{...mat,kind:'Grabación',title:'Clase 1'},200)
  const replay=(await me(a)).resources.find(m=>m.kind==='Grabación')
  await code('progress',a,{material:replay.id,enrollment:'e'},200)
  await code('archive',t,{id:quiz.id},200)
  assert.equal((await me(a)).progress.length,1)
  assert.equal((await me(a)).resources.some(m=>m.question),false)
  await code('access',x,{id:client,action:'desactivar'},200)
  await code('access',x,{id:client,action:'activar'},200)
  assert.equal(one("SELECT COUNT(*) n FROM outbox WHERE person=? AND event='clave' AND status='pendiente'",client).n,1)
  exec("UPDATE awards SET revoked=1")
  await code(pdf,a,null,404)
  await code('logout',a,{},200)
  await code('me',a,null,401)
  exec("UPDATE people SET active=0 WHERE id='t'")
  await code('me',t,null,401)
  exec("UPDATE sessions SET expires=0")
  await code('me',b,null,401)
  let last
  for(let i=0;i<15;i++)last=await api('login','',{email:'b@example.test',code:'0'.repeat(64)},origin,'192.0.2.20')
  assert.equal(last.status,429)
  console.log('OK · sesiones, permisos, familias, docentes, agenda, asistencia, solicitudes, avisos y PDF')
}
