import assert from 'node:assert/strict'
import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {execFileSync} from 'node:child_process'
const db=new DatabaseSync(':memory:')
for(const name of ['schema.sql','academy.sql','security.sql','learning.sql','transfers.sql'])db.exec(fs.readFileSync('_portal/'+name,'utf8'))
const code=execFileSync(process.execPath,['_portal/operar.mjs'],{encoding:'utf8'})
const invoke=Function('cloudflare','accountId','input','return ('+code.replace('__PEDIDO_CONFIRMADO__','input')+')()')
const api={async request({body:{sql,params}}){
  return {success:true,result:[{success:true,results:db.prepare(sql).all(...params)}]}
}}
const input={confirmado:true,titular:'owner@example.test',accion:'alta',correo:'familia@example.test',rol:'cliente',nombre:'María del Río'}
const expect=async (props,result)=>assert.deepEqual(await invoke(api,'local',{...input,...props}),{estado:result})
await expect({confirmado:false},'revisar_pedido')
await expect({},'titular_sin_alta')
assert.equal(db.prepare('SELECT count(*) n FROM people').get().n,0)
db.exec("INSERT INTO people(id,name,email,role) VALUES('x','Persona','owner@example.test','colaborador'); INSERT INTO owners VALUES('x')")
await expect({},'alta_registrada')
await expect({},'cuenta_existente')
await expect({nombre:'Otro nombre'},'correo_en_uso')
const student={accion:'inscribir',estudiante:"Lucía D'Amico",curso:'Música'}
await expect(student,'grupo_no_encontrado')
db.exec("INSERT INTO groups_cc(id,course,schedule,teacher) VALUES('g','Música','Jueves','x'),('h','Música','Lunes','x')")
await expect(student,'precisar_grupo')
await expect({...student,horario:'Jueves'},'inscripcion_registrada')
await expect({...student,horario:'Jueves'},'ya_inscripto')
const award={...student,accion:'certificar',titulo:'Formación inicial'}
await expect(award,'verificar_finalizacion_titulo_y_fecha')
await expect({...award,finalizacionConfirmada:true,fecha:'2099-01-01'},'verificar_finalizacion_titulo_y_fecha')
await expect({...award,finalizacionConfirmada:true,estudiante:'Otra persona'},'inscripcion_no_encontrada')
await expect({...award,finalizacionConfirmada:true},'certificado_emitido')
await expect({...award,finalizacionConfirmada:true},'verificar_certificado_existente')
assert.equal(db.prepare("SELECT count(*) n FROM outbox WHERE event='certificado'").get().n,1)
assert.equal(db.prepare('SELECT count(*) n FROM audit').get().n,3)
console.log('OK · operaciones de Codex, titular, coincidencia única, autorización, duplicados y auditoría')
