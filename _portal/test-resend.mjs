// Datos sintéticos y proveedor simulado; nunca envía correo real.
import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import {digest} from './auth.mjs'
import {dispatchNotices,maintainNotices} from './resend.mjs'
import app from './worker.mjs'
const sql=new DatabaseSync(':memory:')
for(const name of ['schema','academy','security','learning','transfers'])sql.exec(fs.readFileSync(new URL(name+'.sql',import.meta.url),'utf8'))
const db={prepare(q){const stmt=sql.prepare(q);let params=[];return {bind(...args){params=args;return this},first(){return stmt.get(...params)||null},all(){return {results:stmt.all(...params)}},run(){return {meta:{changes:stmt.run(...params).changes}}}}},batch(stmts){return stmts.map(s=>s.all())}}
const run=(q,...a)=>sql.prepare(q).run(...a),first=(q,...a)=>sql.prepare(q).get(...a)
const env={DB:db,RESEND_ENABLED:'1',RESEND_API_KEY:'fake_test_secret'}
const mails=[]
const mock=async(url,init)=>{assert.equal(url,'https://api.resend.com/emails');assert.equal(init.headers.Authorization,'Bearer fake_test_secret');assert.match(init.headers['Idempotency-Key'],/^cerebros-portal\/[0-9a-f-]+$/);const m=JSON.parse(init.body);mails.push(m);return Response.json({id:'resend-'+mails.length})}
const dispatch=(options={})=>dispatchNotices(env,{fetcher:mock,...options})
const a='a'.repeat(32),b='b'.repeat(32),c='c'.repeat(32)
run("INSERT INTO people(id,role,email,name) VALUES(?,?,?,?),(?,?,?,?),(?,?,?,?)",a,'cliente','a@example.test','Privado A',b,'cliente','b@example.test','Privado B',c,'cliente','c@example.test','Privado C')
const disabled=await dispatchNotices({...env,RESEND_ENABLED:'0'},{fetcher:mock});assert.ok(disabled.disabled);assert.equal(mails.length,0)
// Concurrent requests cannot send the same claim twice.
await Promise.all([dispatch({person:a}),dispatch({person:a})]);assert.equal(mails.length,1)
assert.deepEqual(mails[0].to,['a@example.test']);assert.ok(!mails[0].html.includes('Privado A'))
const code=mails[0].html.match(/#acceso=([0-9a-f]{32})/)[1]
const originalExpiry=first('SELECT expires FROM activations WHERE person=?',a).expires
assert.equal(first('SELECT digest FROM activations WHERE person=?',a).digest,await digest(code))
assert.equal(first('SELECT status FROM outbox WHERE person=?',a).status,'enviado')
assert.equal(first('SELECT status FROM outbox WHERE person=?',b).status,'pendiente')
// 429 is a definitive rejection; leave the original pending and remove only this activation.
assert.ok((await dispatch({person:b,fetcher:async()=>new Response('',{status:429})})).deferred)
assert.equal(first('SELECT status FROM outbox WHERE person=?',b).status,'pendiente');assert.equal(first('SELECT digest FROM activations WHERE person=?',b),undefined)
// Network uncertainty is reviewed, not rescheduled or sent through a different provider.
assert.equal((await dispatch({person:c,fetcher:async()=>{throw Error('network')}})).review,1)
assert.equal(first('SELECT status FROM outbox WHERE person=?',c).status,'revisar')
assert.equal((await dispatch({person:c})).sent,0)
assert.equal((await dispatch({person:b})).sent,1)
run("UPDATE people SET notices=0 WHERE id=?",b);run("INSERT INTO outbox(person,event,source) VALUES(?,?,?)",b,'agenda','example')
assert.equal((await dispatch({person:b})).sent,0)
// Real worker's recovery endpoint invokes dispatch immediately, but responds identically for unknown accounts.
run("UPDATE outbox SET created=unixepoch()-7200 WHERE person=?",a)
const ctx={promises:[],waitUntil(p){this.promises.push(p)}}
const fetchOriginal=globalThis.fetch;globalThis.fetch=async()=>new Response('',{status:429})
try{
 const invitation=invite=>app.fetch(new Request('https://portal.cerebroscreativos.org/api/invitation',{method:'POST',headers:{origin:'https://portal.cerebroscreativos.org','content-type':'application/json','CF-Connecting-IP':'127.0.0.1'},body:JSON.stringify({invite})}),env,ctx)
 const request=email=>new Request('https://portal.cerebroscreativos.org/api/recover',{method:'POST',headers:{origin:'https://portal.cerebroscreativos.org','content-type':'application/json','CF-Connecting-IP':'127.0.0.1'},body:JSON.stringify({email})})
 let response=await app.fetch(request('nonexistent@example.test'),env,ctx);assert.deepEqual(await response.json(),{ok:true});assert.equal(ctx.promises.length,0)
 response=await app.fetch(request('a@example.test'),env,ctx);assert.deepEqual(await response.json(),{ok:true});assert.equal(ctx.promises.length,1);await Promise.all(ctx.promises)
 // A replacement rejected with 429 must not revoke a still-valid delivered link.
 assert.equal(mails.length,2)
 assert.equal(first("SELECT status FROM outbox WHERE person=? AND event='clave'",a).status,'pendiente')
 assert.equal((await invitation(code)).status,200)
 assert.equal(first('SELECT expires FROM activations WHERE person=?',a).expires,originalExpiry)
 globalThis.fetch=mock
 assert.equal((await dispatch({person:a})).sent,1)
 assert.equal((await invitation(code)).status,410)
 assert.equal((await invitation(mails[2].html.match(/#acceso=([0-9a-f]{32})/)[1])).status,200)
 assert.equal(mails.length,3);assert.deepEqual(mails[2].to,['a@example.test']);assert.notEqual(mails[2].html.match(/#acceso=([0-9a-f]{32})/)[1],code)
 assert.equal(first("SELECT status FROM outbox WHERE person=? AND event='clave'",a).status,'enviado')
 response=await app.fetch(request('a@example.test'),env,ctx);assert.deepEqual(await response.json(),{ok:true});assert.equal(ctx.promises.length,1)
}finally{globalThis.fetch=fetchOriginal}
// Revocation during provider rejection must not resurrect the older link.
run("INSERT INTO outbox(person,event,source) VALUES(?,'clave',?)",a,a)
const revoked=await dispatch({person:a,fetcher:async()=>{
 run('UPDATE people SET login_hash=? WHERE id=?','d'.repeat(64),a)
 return new Response('',{status:429})
}})
assert.ok(revoked.deferred)
assert.equal(first('SELECT digest FROM activations WHERE person=?',a),undefined)
// Non-urgent reminders continue to be generated by the worker cron.
run("UPDATE people SET notices=1 WHERE id=?",b)
run("INSERT INTO groups_cc(id,course) VALUES('g','Arte')")
run("INSERT INTO enrollments(id,person,group_id,student) VALUES('e',?,'g','Estudiante privado')",b)
run("INSERT INTO dues(enrollment,concept,cents,due) VALUES('e','Cuota privada',30000,date('now','-3 hours','+1 day'))")
await maintainNotices(db);await maintainNotices(db)
assert.equal(first("SELECT count(*) AS n FROM reminders WHERE category='vence'").n,1)
assert.equal((await dispatch({person:b})).sent,1)
assert.ok(mails.at(-1).html.includes('vence mañana'));assert.ok(!mails.at(-1).html.includes('Cuota privada'))
console.log('OK · Resend simulado, recuperación inmediata, reserva concurrente, 429, incertidumbre, privacidad y cron')
