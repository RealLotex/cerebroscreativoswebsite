// Herramienta para Codex cuando el titular solicita una operación en el chat.
// Requiere los permisos del conector Cloudflare. No se publica como API del portal.
import {fileURLToPath} from 'node:url'
import {certificate} from './pdf.mjs'

export async function operar(query,crearPDF,r){
  const status=estado=>({estado})
  const text=(value,max)=>typeof value==='string'&&value===value.trim()&&value.length>0&&value.length<=max&&!/[\x00-\x1f]/.test(value)
  const email=value=>text(value,254)&&/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value)
  if(r?.confirmado!==true||!email(r.titular)||!email(r.correo)||!['alta','inscribir','certificar'].includes(r.accion))return status('revisar_pedido')
  const [owner]=await query(`SELECT p.id FROM people p JOIN owners o ON p.id=o.person WHERE p.active=1 AND p.role='colaborador' AND p.email=?`,[r.titular])
  if(!owner)return status('titular_sin_alta')
  const log=async (action,target)=>query('INSERT INTO audit(actor,action,target) VALUES(?,?,?)',[owner.id,'Codex · '+action,target])
  const address=r.correo.toLowerCase()
  const [p]=await query('SELECT id,role,name,active FROM people WHERE email=?',[address])
  if(p&&!p.active)return status('cuenta_inactiva')
  if(r.accion==='alta'){
    if(!['cliente','colaborador'].includes(r.rol)||!text(r.nombre,90))return status('revisar_datos')
    if(p)return status(p.name===r.nombre&&p.role===r.rol?'cuenta_existente':'correo_en_uso')
    const [row]=await query(`INSERT INTO people(name,email,role)
      SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM owners o JOIN people p ON o.person=p.id WHERE p.id=? AND p.active=1)
      ON CONFLICT DO NOTHING RETURNING id`,[r.nombre,address,r.rol,owner.id])
    if(!row)return status('revisar_cuenta')
    await log('alta',row.id)
    return status('alta_registrada')
  }
  if(!p||p.role!=='cliente')return status('verificar_cuenta_del_cliente')
  if(!text(r.estudiante,90)||!text(r.curso,110)||(r.horario!==undefined&&!text(r.horario,115)))return status('revisar_inscripcion')
  const horario=r.horario??''
  if(r.accion==='inscribir'){
    const groups=await query(`SELECT g.id FROM groups_cc g JOIN people p ON p.id=g.teacher
      WHERE p.active=1 AND p.role='colaborador' AND g.course=? AND (?='' OR g.schedule=?) LIMIT 2`,[r.curso,horario,horario])
    if(groups.length!==1)return status(groups.length?'precisar_grupo':'grupo_no_encontrado')
    const [old]=await query('SELECT active FROM enrollments WHERE person=? AND group_id=? AND student=?',[p.id,groups[0].id,r.estudiante])
    if(old)return status(old.active?'ya_inscripto':'inscripcion_finalizada')
    const [row]=await query(`INSERT INTO enrollments(person,group_id,student)
      SELECT p.id,g.id,? FROM people p,groups_cc g WHERE p.id=? AND p.email=? AND p.active=1 AND p.role='cliente'
      AND g.id=? AND g.course=? AND (?='' OR g.schedule=?) AND EXISTS(SELECT 1 FROM owners WHERE person=?)
      ON CONFLICT DO NOTHING RETURNING id`,[r.estudiante,p.id,address,groups[0].id,r.curso,horario,horario,owner.id])
    if(!row)return status('revisar_inscripcion')
    await log('inscripción',row.id)
    return status('inscripcion_registrada')
  }
  const today=new Date(Date.now()-10800000).toISOString().slice(0,10)
  const fecha=r.fecha??today
  if(r.finalizacionConfirmada!==true||!text(r.titulo,88)||!text(fecha,10)||!/^20\d\d-\d\d-\d\d$/.test(fecha)||
     !Number.isFinite(Date.parse(fecha))||new Date(fecha).toISOString().slice(0,10)!==fecha||fecha>today)return status('verificar_finalizacion_titulo_y_fecha')
  const found=await query(`SELECT e.id FROM enrollments e JOIN groups_cc g ON e.group_id=g.id
    WHERE e.person=? AND e.student=? AND g.course=? AND (?='' OR g.schedule=?) LIMIT 2`,[p.id,r.estudiante,r.curso,horario,horario])
  if(found.length!==1)return status(found.length?'precisar_inscripcion':'inscripcion_no_encontrada')
  try{crearPDF({id:'0'.repeat(32),student:r.estudiante,course:r.curso,title:r.titulo,issued:fecha})}
  catch{return status('texto_pdf_incompatible')}
  const [row]=await query(`INSERT INTO awards(enrollment,student,course,title,issued)
    SELECT e.id,e.student,g.course,?,? FROM enrollments e JOIN groups_cc g ON e.group_id=g.id JOIN people p ON p.id=e.person
    WHERE e.id=? AND p.active=1 AND p.id=? AND p.email=? AND e.student=? AND g.course=?
    AND EXISTS(SELECT 1 FROM owners WHERE person=?) ON CONFLICT DO NOTHING RETURNING id`,
    [r.titulo,fecha,found[0].id,p.id,address,r.estudiante,r.curso,owner.id])
  if(!row)return status('verificar_certificado_existente')
  await log('certificado',row.id)
  return status('certificado_emitido')
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  console.log(`async()=>{
    const query=async(sql,params)=>{
      const res=await cloudflare.request({method:'POST',path:'/accounts/'+accountId+'/d1/database/15476478-32f7-4db1-a58f-c95c607ba0a2/query',body:{sql,params}})
      if(!res.success||res.result?.[0]?.success!==true)throw Error('Verificar el estado en D1 antes de reintentar')
      return res.result[0].results
    }
    return (${operar.toString()})(query,${certificate.toString()},__PEDIDO_CONFIRMADO__)
  }`)
}
