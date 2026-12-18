const admin=()=>Boolean(data.user.owner)
const localDay=()=>new Date(Date.now()-10800000).toISOString().slice(0,10)
const money=n=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(n/100)
const groupsList=()=>data.groups.map(g=>[g.id,g.course+' · '+g.schedule])
const students=()=>data.roster.map(m=>[m.id,m.student+' · '+m.course+' · '+m.schedule+' · '+(data.people.find(p=>p.id===m.person)?.email??'')+(m.active?'':' · finalizado')])
const field=(key,label,max=100,type='text',value='',optional=false)=>`<label>${label}<input type="${type}" name="${key}" value="${esc(value)}" maxlength="${max}" ${optional?'':'required'}></label>`
const linkField=(name='link',label='Enlace opcional',value='')=>field(name,label,700,'url',value,true)
const openLink=(url,label)=>/^https:\/\//.test(url)?`<a class="external" href="${esc(url)}" rel="noopener noreferrer" target="_blank">${label} · ${esc(new URL(url).hostname)} →</a>`:''
const box=(title,body)=>`<article><h2>${title}</h2>${body}</article>`
const fold=(title,body)=>`<details><summary>${esc(title)}</summary>${body}</details>`
const longText=(key,label)=>`<label>${label}<textarea name="${key}" required maxlength="1200"></textarea></label>`
const mini=(action,id,button,values='')=>form(action,hidden('id',id)+values,button)
const counter=(label,n,target)=>`<button class="metric" data-jump="${target}"><b>${n}</b>${label} →</button>`
function dashboard(){
  const today=localDay()
  const metrics=[
    counter('Clases hoy',data.lessons.filter(l=>l.state==='programada'&&l.starts.startsWith(today)).length,'Clases'),
    counter('Pedidos abiertos',data.requests.filter(r=>!r.reply).length,'Solicitudes'),
    staff()?counter('Para corregir',data.work.filter(w=>!w.result).length,'Tareas'):
      counter('Tareas pendientes',pendingTasks(),'Tareas'),
    admin()?counter('Pagos a revisar',data.dues.filter(d=>d.state==='En revisión').length,'Cuotas'):
      staff()?counter('Grupos',data.groups.length,'Mis grupos'):counter('Certificados',data.awards.length,'Certificados')
  ]
  const notices=data.resources.filter(m=>m.kind==='Aviso').slice(0,3)
  const prev=data.attendance.filter(a=>a.state==='presente').length
  const late=data.dues?.filter(d=>d.state==='Pendiente'&&d.due<today)??[]
  const next=data.lessons.filter(l=>l.state==='programada'&&new Date(l.starts+'-03:00').getTime()>=Date.now()-90*60000).slice(0,4)
  const upcoming=next.map(l=>{
    const g=data.groups.find(i=>i.id===l.group_id)
    return `<div class="line"><small>${when(l.starts)}</small><h3>${esc(g.course)}</h3><p>${esc(l.topic)}</p>${goodLink('Entrar a clase',g.room)||'<a href="https://cerebroscreativos.org/aula/">Abrir el aula →</a>'}</div>`
  }).join('')
  const actions=admin()?`<div class="quick"><button data-jump="Personas">Dar de alta</button><button data-jump="Inscripciones">Inscribir</button><button data-jump="Certificados">Emitir certificado</button><button data-jump="Cuotas">Cargar cuota</button></div>`:''
  const steps=admin()&&!data.roster.length?`<article class="getting-started"><h2>Empezá tu primera comisión</h2>
    <p>Primero agregá a las familias y a los docentes en Personas. En Inscripciones, creá el grupo con su horario y asigná a cada estudiante. Después, en Clases, agendá los encuentros.</p></article>`:''
  return actions+steps+`<div class="metrics">${metrics.join('')}</div>`+
    (late.length?`<button class="warn" data-jump="Cuotas">Cuotas vencidas · ${late.length} · Revisar →</button>`:'')+
    `<div class="grid">${box('Próximas clases',upcoming||'<p>No hay clases programadas por ahora. Consultá los horarios de tus cursos y enlaces de acceso en la sección de grupos o cursos.</p>')}
    <div>${!staff()?box('Mi progreso',`<p>${prev} asistencias en los últimos 120 días · ${data.work.filter(w=>w.result==='Aprobada').length} tareas aprobadas</p>${data.members.map(m=>{
      const present=data.attendance.filter(a=>a.enrollment===m.id&&a.state==='presente').length
      const total=data.attendance.filter(a=>a.enrollment===m.id).length
      return `<div class="line"><strong>${esc(m.student)} · ${esc(data.groups.find(g=>g.id===m.group_id)?.course)}</strong><p>${total?present+' de '+total+' clases con asistencia registrada':'Aún sin asistencias registradas'}</p>${learningProgress(m)}</div>`
    }).join('')}`):''}
    ${admin()?box('Academia',`<p>${data.roster.filter(m=>m.active).length} inscripciones activas · ${data.groups.length} grupos</p><p>${data.people.filter(p=>p.role==='colaborador'&&p.active).length} integrantes del equipo</p>
       <p>Correos pendientes o en proceso · ${data.mail.length}</p>
       ${data.mail.length?fold('Estado de los avisos',data.mail.map(m=>`<p>${esc(m.name)} · ${esc(m.event)} · ${esc(m.status)}</p>`).join('')):''}
       ${fold('Últimas operaciones',data.audit.map(a=>`<p>${new Date(a.at*1000).toLocaleString('es-AR',{timeZone:'America/Argentina/Cordoba'})} · ${esc(a.action)}</p>`).join('')||'Sin movimientos.')}`):''}
    ${box('Avisos',notices.map(m=>`<div class="line"><small>${esc(data.groups.find(g=>g.id===m.group_id)?.course)}</small><strong>${esc(m.title)}</strong><p>${esc(m.body)}</p>${openLink(m.link,'Abrir')}</div>`).join('')||'<p>Acá vas a encontrar las novedades de tus cursos.</p>')}
    </div></div>`
}
function pendingTasks(){
  return data.resources.filter(m=>m.kind==='Tarea').reduce((n,m)=>n+members(m.group_id).filter(s=>{
    const w=data.work.find(w=>w.enrollment===s.id&&w.task===m.id)
    return !w||w.result==='Para revisar'
  }).length,0)
}
function workRow(task,m){
  const submission=data.work.find(w=>w.task===task.id&&w.enrollment===m.id)
  const state=submission?(submission.result||'Entregada'):'Sin entregar'
  let body=`<div class="line"><strong>${esc(m.student)} · ${esc(state)}</strong>`
  if(submission)body+=`<p>${esc(submission.body)}</p>${openLink(submission.link,'Ver entrega')}${submission.feedback?`<p><strong>Devolución</strong><br>${esc(submission.feedback)}</p>`:''}`
  if(staff()&&submission&&!submission.result)body+=fold('Corregir entrega',form('review',hidden('id',submission.id)+choose('Estado','result',[['Aprobada','Aprobada'],['Para revisar','Pedir otra entrega']])+longText('feedback','Devolución'),'Enviar devolución'))
  if(!staff()&&(!submission||submission.result==='Para revisar'))body+=fold('Entregar tarea',form('work',hidden('task',task.id)+hidden('enrollment',m.id)+longText('body','Respuesta')+linkField('link','Enlace al trabajo (opcional)')+'<p class="quiet">Si usás Drive, compartí el archivo solo con tu docente.</p>','Enviar entrega'))
  return body+'</div>'
}
const learningItem=m=>m.kind==='Material'||m.kind==='Grabación'
const progressFor=(m,s)=>data.progress.find(p=>p.material===m.id&&p.enrollment===s.id)
function learningProgress(student){
  const list=data.resources.filter(m=>learningItem(m)&&m.group_id===student.group_id).reverse()
  if(!list.length)return ''
  const remaining=list.filter(m=>!progressFor(m,student)?.completed)
  const done=list.length-remaining.length
  return `<p>${done} de ${list.length} materiales completados</p>
    <progress value="${done}" max="${list.length}" aria-label="Avance de ${esc(student.student)}"></progress>
    ${remaining.length?`<button class="outline" data-jump="Materiales" data-resume="${esc(remaining[0].id)}">Continuar · ${esc(remaining[0].title)} →</button>`:'<strong>¡Estás al día!</strong>'}`
}
function practiceFields(){
  return `<details id="practice"><summary>Agregar una práctica opcional</summary>
    <p>El estudiante podrá reintentar con una pista. Completá todos los campos si querés incluirla.</p>
    ${field('question','Pregunta',250,'text','',true)}
    ${['a','b','c'].map(k=>field(k,'Opción '+k.toUpperCase(),140,'text','',true)).join('')}
    <label>Respuesta correcta<select name="answer">${options([['','Elegir'],['a','Opción A'],['b','Opción B'],['c','Opción C']])}</select></label>
    ${field('hint','Pista para volver a intentar',320,'text','',true)}</details>`
}
function practiceCard(item){
  if(!learningItem(item))return ''
  const list=members(item.group_id)
  if(staff()){
    const counts=list.filter(s=>progressFor(item,s)?.completed).length
    return (item.question?`<p>${esc(item.question)}</p><p>Respuesta correcta · ${esc(item[item.answer])}</p>`:'')+
      fold(`Avance del grupo · ${counts} de ${list.length}`,list.map(s=>{
        const p=progressFor(item,s)
        return `<p>${esc(s.student)} · ${p?.completed?'Completado':p?.attempts?'En práctica':'Pendiente'}</p>`
      }).join('')||'Sin estudiantes')
  }
  return list.map(s=>{
    const p=progressFor(item,s)
    const ids=hidden('enrollment',s.id)+hidden('material',item.id)
    const practice=item.question?choose(esc(item.question),'answer',[['','Elegí una respuesta'],['a',item.a],['b',item.b],['c',item.c]]):''
    const hint=p?.attempts?`<p>Volvé a probar. Una pista para ayudarte</p><p>${esc(item.hint)}</p>`:''
    return `<div class="line"><strong>${esc(s.student)}</strong>${p?.completed?`<p>✓ ${item.question?'¡Respuesta correcta! ':''}Material completado</p>`:
      form('progress',ids+hint+practice,item.question?'Comprobar respuesta':'Marcar como completado')}</div>`
  }).join('')
}
el('section').addEventListener('change',e=>{
  if(!e.target.matches('select[name=kind]')||!el('practice'))return
  const hide=e.target.value==='Aviso'
  el('practice').hidden=hide
  for(const item of el('practice').querySelectorAll('input,select'))item.disabled=hide
})
function resources(tasks){
  if(!data.groups.length)return noGroups
  const kinds=tasks?hidden('kind','Tarea')+field('due','Entrega opcional',10,'date','',true):choose('Tipo','kind',['Material','Grabación','Aviso'].map(k=>[k,k]))
  const create=staff()?`<article>${fold(tasks?'＋ Asignar tarea':'＋ Publicar material o aviso',form('material',choose('Grupo','group',groupsList())+kinds+field('title','Título',110)+longText('body',tasks?'Consigna':'Descripción')+linkField()+(tasks?'':practiceFields())+'<p class="quiet">Solo lo verá el grupo elegido. Verificá los permisos de los enlaces.</p>','Publicar en el grupo'))}</article>`:''
  const cards=data.resources.filter(m=>(m.kind==='Tarea')===tasks).map(m=>`<article data-row tabindex="-1" id="item-${esc(m.id)}">
    <small>${esc(data.groups.find(g=>g.id===m.group_id)?.course)} · ${esc(m.kind)}</small>
    <h3>${esc(m.title)}</h3>${m.due?`<p>Entrega · ${date(m.due)}</p>`:''}<p class="text">${esc(m.body)}</p>${openLink(m.link,'Abrir recurso')}
    ${tasks?members(m.group_id).map(s=>workRow(m,s)).join(''):practiceCard(m)}
    ${staff()?fold('Opciones',mini('archive',m.id,'Archivar para todo el grupo')):''}</article>`)
  return create+searchRows(tasks?'Buscar tarea':'Buscar material')+`<div class="grid">${cards.join('')||'<p>No hay publicaciones todavía.</p>'}</div>`
}
function billing(){
  const formCharge=admin()&&data.roster.some(e=>e.active)?box('Nueva cuota',
    form('charge',choose('Estudiante','enrollment',students().filter(([id])=>data.roster.some(e=>e.id===id&&e.active)))+
      field('concept','Concepto y período',85)+field('amount','Importe en pesos argentinos, sin miles',12)+field('due','Vencimiento',10,'date')+
      field('instructions','Indicaciones para transferir',400,'text','',true)+linkField('pay_link','Enlace de pago opcional')+
      '<p class="quiet">Cargá al menos un medio de pago. Los datos serán visibles para el titular de la inscripción.</p>','Crear cuota')):''
  const rows=data.dues.map(d=>{
    const pending=d.state==='Pendiente',review=d.state==='En revisión'
    const state=pending&&d.due<localDay()?'Vencida':d.state
    const action=admin()?fold('Registrar decisión',mini('resolve',d.id,'Confirmar decisión',choose('Nuevo estado','state',[['Pagada','Confirmar pago'],...(review?[['Pendiente','Solicitar corrección']]:[]),['Anulada','Anular cuota']])+field('resolution','Detalle para la familia',200))):
      pending?`<p class="text">${esc(d.instructions)}</p>${openLink(d.pay_link,'Ir al medio de pago')}
      ${fold('Informar pago',mini('report',d.id,'Enviar para revisión',field('reference','Número de operación o referencia',160)+'<label>Comprobante opcional (PDF, PNG o JPG de hasta 600 KB)<input type="file" name="file" accept="image/jpeg,image/png,application/pdf"></label><p class="quiet">Ocultá datos que no hagan falta para verificar la operación.</p>'))}`:
      '<p>Recibimos tu aviso. La academia está verificando el pago.</p>'
    return `<article data-row><small>${esc(d.student)} · ${esc(d.course)}</small><h3>${esc(d.concept)} · ${money(d.cents)}</h3>
      <p>Vence el ${date(d.due)} · <strong>${state}</strong></p>
      ${d.paid?'<p>Pago confirmado el '+new Date(d.paid*1000).toLocaleDateString('es-AR',{timeZone:'America/Argentina/Cordoba'})+'</p>':''}
      ${d.reference?'<p>Referencia · '+esc(d.reference)+'</p>':''}
      ${d.proof?`<a download href="/api/proof/${esc(d.id)}">Descargar comprobante ↓</a>`:''}
      ${d.resolution?`<p>${esc(d.resolution)}</p>`:''}${pending||review?action:''}</article>`
  }).join('')
  const open=data.dues.filter(d=>['Pendiente','En revisión'].includes(d.state))
  return `<div class="grid"><section><h2>${money(open.reduce((n,d)=>n+d.cents,0))} por confirmar</h2>${searchRows('Buscar cuota')}${rows||'<p>Todavía no hay cuotas registradas.</p>'}</section>${formCharge}</div>`
}

function searchRows(label){
  return `<input class="filter" type="search" placeholder="${label}" aria-label="${label}"><p class="nothing" hidden>No hay coincidencias.</p>`
}
function people(){
  return `<div class="grid">${box('Dar de alta',form('person',field('name','Nombre del titular adulto o colaborador',90)+field('email','Correo de acceso',254,'email')+
    choose('Tipo de cuenta','role',[['cliente','Cliente o familiar'],['colaborador','Colaborador docente']])+
    '<p class="quiet">La invitación se enviará por correo. Para menores usá el correo del adulto responsable.</p>','Confirmar alta'))}
    ${box('Cuentas',searchRows('Buscar por nombre o mail')+data.people.map(p=>`<div data-row class="line"><strong>${esc(p.name)}</strong>
       <p>${esc(p.email)}${p.phone?' · '+esc(p.phone):''}</p>
       <small>${p.owner?'Administración':p.role} · ${!p.active?'Inactiva':p.ready?'Activa':'Invitación en proceso'}</small>
       ${p.owner?'':fold('Gestionar acceso',mini('access',p.id,'Confirmar cambio',choose('Acción','action',p.active?[['renovar','Invalidar clave y enviar una nueva'],['desactivar','Desactivar acceso']]:[['activar','Reactivar e invitar']])))} </div>`).join(''))}</div>`
}
function groupForm(g={}){
  const teachers=data.people.filter(p=>p.active&&p.role==='colaborador').map(p=>[p.id,p.name+' · '+p.email])
  return form('group',g.id?hidden('id',g.id)+hidden('course',g.course)+groupInputs():field('course','Curso',110)+groupInputs(),g.id?'Guardar grupo':'Crear grupo')
  function groupInputs(){
    return field('schedule','Días y horarios en Argentina',115,'text',g.schedule)+choose('Docente','teacher',teachers,g.teacher_id)+
      linkField('room','Enlace a Jitsi, Meet o Zoom',g.room)+linkField('classroom','Enlace al aula de Classroom',g.classroom)
  }
}
function enrollment(){
  const clients=data.people.filter(p=>p.role==='cliente'&&p.active).map(p=>[p.id,p.name+' · '+p.email])
  const enroll=clients.length&&data.groups.length?
    form('enroll',choose('Titular','person',clients)+field('student','Nombre completo del estudiante',90)+choose('Curso y horario','group',groupsList()),'Confirmar inscripción'):
    '<p>Primero creá la cuenta del titular en Personas y el grupo con su horario.</p>'
  return `<div class="grid"><div>${box('Inscribir estudiante',enroll)}${box('Crear grupo',groupForm())}</div>
  <div>${box('Inscripciones',searchRows('Buscar estudiante o curso')+data.roster.map(r=>`<div class="line" data-row><strong>${esc(r.student)}</strong>
    <p>${esc(r.course)} · ${esc(r.schedule)}</p><small>${esc(data.people.find(p=>p.id===r.person)?.email)} · ${r.active?'En curso':'Finalizada'}</small>
    ${fold('Gestionar inscripción',mini('membership',r.id,r.active?'Finalizar inscripción':'Reactivar inscripción',hidden('active',r.active?'no':'yes')))}</div>`).join(''))}
    ${box('Horarios y docentes',data.groups.map(g=>fold(g.course+' · '+g.schedule,groupForm(g))).join('')||'Todavía no hay grupos.')}</div></div>`
}
function issue(){
  const create=data.roster.length?form('award',choose('Inscripción','enrollment',students())+field('title','Nombre del certificado',88)+field('issued','Fecha de emisión',10,'date',localDay())+
    '<p class="quiet">Al emitirlo confirmás que el estudiante completó esta formación. Verificá nombre, curso y correo. La familia podrá descargar el PDF y recibirá un aviso si tiene las notificaciones activas.</p>','Emitir certificado'):'Primero inscribí al estudiante.'
  return `<div class="grid">${box('Nuevo certificado',create)}${box('Historial',searchRows('Buscar certificado')+data.issued.map(a=>`<div class="line" data-row>
    <strong>${esc(a.student)}</strong><p>${esc(a.course)} · ${esc(a.title)} · ${date(a.issued)}</p><small>${esc(a.id.toUpperCase())}</small>
    ${a.revoked?'Revocado':fold('Opciones',mini('revoke',a.id,'Revocar certificado'))}</div>`).join(''))}</div>`
}
el('section').addEventListener('input',e=>{
  if(!e.target.matches('.filter'))return
  const norm=v=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
  const rows=Array.from(e.target.parentElement.querySelectorAll('[data-row]'))
  for(const row of rows)row.hidden=!norm(row.textContent).includes(norm(e.target.value))
  e.target.nextElementSibling.hidden=rows.some(row=>!row.hidden)
})
el('section').addEventListener('click',e=>{
  const jump=e.target.closest('[data-jump]')
  if(!jump)return
  tab=jump.dataset.jump
  render()
  if(jump.dataset.resume)focusMaterial(jump.dataset.resume)
  else window.scrollTo(0,0)
})
function focusMaterial(id){
  const item=el('item-'+id)
  item?.focus({preventScroll:true})
  item?.scrollIntoView({block:'center'})
}
const confirmAction={
  person:'¿Confirmás el alta y la invitación al correo indicado?',
  access:'¿Confirmás el cambio de acceso? Se cerrarán las sesiones vigentes de esa persona.',
  group:'¿Guardás estos datos para el grupo?',enroll:'¿Confirmás la inscripción en el grupo elegido?',
  membership:'¿Actualizás el estado de esta inscripción?',award:'¿Confirmás la emisión de este certificado?',
  revoke:'¿Revocás el certificado? Ya no se podrá descargar.',charge:'¿Confirmás la cuota y el medio de pago?',
  resolve:'¿Confirmás el cambio de estado de la cuota?',archive:'¿Archivás la publicación para el grupo?',
  cancel:'¿Suspender esta clase para todo el grupo?'
}
async function proofFile(file){
  if(!file?.size)return ''
  if(file.size>614400||!['application/pdf','image/jpeg','image/png'].includes(file.type))throw Error('Usá un PDF, JPG o PNG de hasta 600 KB.')
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result)
    reader.onerror=()=>reject(Error('No se pudo leer el archivo.'))
    reader.readAsDataURL(file)
  })
}

async function passwordKey(email,password){
  const encoder=new TextEncoder()
  const key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits'])
  const salt=encoder.encode('CerebrosCreativos/1/'+email.trim().toLowerCase())
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},key,256)
  return Array.from(new Uint8Array(bits),n=>n.toString(16).padStart(2,'0')).join('')
}
function loginMode(mode){
  const form=el('enter')
  const activating=mode==='activate',recover=mode==='recover'
  form.dataset.action=mode
  form.action='/api/'+mode
  form.querySelector('h1').textContent=activating?'Creá tu contraseña':recover?'Recuperar acceso':'Acceder'
  el('hint').textContent=activating?'Usá el código que recibiste por correo. Elegí una contraseña de al menos 12 caracteres.':recover?'Ingresá el correo de tu cuenta. Los códigos salen con los avisos de la academia, aproximadamente cada dos horas entre las 7 y las 23 h de Argentina.':'Ingresá con el correo que registraste en la academia.'
  el('passRow').hidden=recover
  el('passRow').querySelector('span').textContent=activating?'Nueva contraseña':'Contraseña'
  form.elements.code.disabled=recover
  form.elements.code.autocomplete=activating?'new-password':'current-password'
  form.elements.code.value=''
  for(const field of ['invite','repeat']){
    form.elements[field].value=''
    el(field+'Row').hidden=!activating
    form.elements[field].disabled=!activating
    form.elements[field].required=activating
  }
  form.querySelector('[type=submit]').textContent=activating?'Guardar y entrar →':recover?'Solicitar código':'Entrar al portal →'
  for(const btn of form.querySelectorAll('[data-mode]'))btn.hidden=btn.dataset.mode===mode
  alertUser('')
}
for(const btn of el('enter').querySelectorAll('[data-mode]'))btn.onclick=()=>loginMode(btn.dataset.mode)
if(location.hash==='#activar')loginMode('activate')

const isUpcoming=l=>l.state==='programada' && Date.parse(l.starts+'-03:00')>Date.now()
function calendarText(){
  const stamp=d=>d.toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z')
  const safe=value=>value.replace(/\\/g,'\\\\').replace(/[\r\n]+/g,' ').replace(/[,;]/g,c=>'\\'+c)
  const timestamp=stamp(new Date())
  const lines=['BEGIN:VCALENDAR','PRODID:-//Cerebros Creativos//Agenda//ES','VERSION:2.0','CALSCALE:GREGORIAN']
  for(const item of data.lessons.filter(isUpcoming)){
    const group=data.groups.find(g=>g.id===item.group_id)
    lines.push('BEGIN:VEVENT','UID:'+item.id+'@portal.cerebroscreativos.org',
      'DTSTAMP:'+timestamp,'DTSTART:'+stamp(new Date(item.starts+'-03:00')),
      'SUMMARY:'+safe('Cerebros Creativos · '+group.course),'CLASS:PRIVATE',
      'URL:https://portal.cerebroscreativos.org/','END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  const encoder=new TextEncoder()
  return lines.map(line=>{
    let result='',bytes=0
    for(const char of line){
      const n=encoder.encode(char).length
      if(bytes+n>75){result+='\r\n ';bytes=1}
      result+=char;bytes+=n
    }
    return result
  }).join('\r\n')+'\r\n'
}
el('section').addEventListener('click',e=>{
  if(e.target.id!=='calendar')return
  const a=document.createElement('a')
  const url=URL.createObjectURL(new Blob([calendarText()],{type:'text/calendar;charset=utf-8'}))
  a.href=url
  a.download='agenda-cerebros-creativos.ics'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
})
