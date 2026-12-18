import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import {digest} from './auth.mjs'
const src=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8')
const dispatch=Function('return ('+src('avisos.js')+')')()
const db=new DatabaseSync(':memory:')
for(const name of ['schema.sql','academy.sql','security.sql','learning.sql'])db.exec(src(name))
const api={async request({body:{sql,params}}){
  const result=sql.split(';').filter(s=>s.trim()).map(q=>({success:true,results:db.prepare(q).all(...params)}))
  return {result}
}}
const mails=[]
const cloud=async({code})=>{
  const f=Function('cloudflare','accountId','return '+code)(api,'local')
  return {content:[{text:JSON.stringify(await f())}]}
}
const aliases=async()=>({structuredContent:{send_as:[{send_as_email:'contacto@cerebroscreativos.org',verification_status:'accepted'}]}})
const send=async m=>{mails.push(m);return {structuredContent:{id:'fake_'+mails.length}}}
const test=(push=send)=>dispatch({cloud,aliases,send:push})
const row=q=>db.prepare(q).get()
assert.equal((await test()).enviados,0)
db.exec("INSERT INTO people(id,name,email,role) VALUES('a','Ejemplo','a@example.test','cliente')")
db.exec("INSERT INTO groups_cc(id,course) VALUES('g','Arte')")
db.exec("INSERT INTO enrollments(id,person,group_id,student) VALUES('e','a','g','Privado')")
db.exec("INSERT INTO dues(enrollment,concept,cents,due) VALUES('e','Privado',30000,date('now','-3 hours','+1 day'))")
assert.equal((await test()).enviados,1)
assert.equal(mails[0].to,'a@example.test')
const content=mails[0].payload.body.content
assert.ok(!content.includes('Privado')&&content.includes('#activar'))
const code=content.match(/[0-9a-f]{4}(?:-[0-9a-f]{4}){7}/)[0].replaceAll('-','')
assert.equal(row('SELECT digest FROM activations').digest,await digest(code))
assert.equal((await test()).enviados,0)
db.exec("INSERT INTO awards(enrollment,student,title,course) VALUES('e','Privado','Inicial','Arte')")
assert.equal((await test()).enviados,1)
assert.ok(mails[1].subject.includes('certificado')&&!mails[1].payload.body.content.includes(code))
db.exec("INSERT INTO outbox(person,event,source) VALUES('a','agenda','g')")
const fail=await test(async()=>{throw Error('Sin confirmación')})
assert.equal(fail.revision,1)
assert.equal((await test()).enviados,0)
db.exec("UPDATE people SET notices=0; INSERT INTO outbox(person,event,source) VALUES('a','agenda','g')")
assert.equal((await test()).enviados,0)
console.log('OK · activación de un uso, recordatorio, agrupación, certificado, preferencias y entrega incierta')
