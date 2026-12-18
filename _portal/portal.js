'use strict'
const el=id=>document.getElementById(id)
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const date=s=>new Date(s+'T12:00:00Z').toLocaleDateString('es-AR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})
const when=s=>date(s.slice(0,10))+' · '+s.slice(11)+' h'
const states=['presente','ausente','justificada']
const staff=()=>data.user.role==='colaborador'
const hidden=(key,value)=>`<input type="hidden" name="${key}" value="${esc(value)}">`
const options=(items,selected='')=>items.map(([k,v])=>`<option value="${esc(k)}" ${k===selected?'selected':''}>${esc(v)}</option>`).join('')
const choose=(label,key,items,selected)=>{
  const explicit=items.length>1&&!selected&&['person','enrollment','group','teacher'].includes(key)
  return `<label>${label}<select required name="${key}">${explicit?'<option value="">Elegí una opción</option>':''}${options(items,selected)}</select></label>`
}
const form=(action,items,button)=>`<form data-action="${action}" method="post">${items}<button>${button}</button></form>`
const message=(key,label)=>`<label>${label}<textarea name="${key}" required minlength="2" maxlength="500"></textarea></label>`
const members=group=>data.members.filter(m=>m.group_id===group)
const goodLink=(label,href)=>/^https:\/\/(meet\.jit\.si|classroom\.google\.com|meet\.google\.com|[a-z0-9.-]+\.zoom\.us|zoom\.us)\//.test(href)?`<a class="button" rel="noopener noreferrer" target="_blank" href="${esc(href)}">${label} →</a>`:''
let data=null,tab='',generation=0,feedbackTimer
let invitation='',targetTab=''

function alertUser(msg,error=false){
  clearTimeout(feedbackTimer)
  if(!error && msg) feedbackTimer=setTimeout(()=>{el('status').textContent=''},3200)
  el('status').className=error?'error':''
  el('status').textContent=msg
  if(msg && !el('login').hidden)el('status').scrollIntoView({block:'nearest'})
}
function reset(){
  data=null;tab=''
  el('panel').hidden=el('out').hidden=true
  el('login').hidden=el('back').hidden=false
  el('enter').reset()
  el('section').replaceChildren()
  el('greeting').replaceChildren()
  document.querySelector('nav').replaceChildren()
}
async function call(path,body){
  const r=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'})
  const result=await r.json()
  if(!r.ok){
    if(r.status===401 && path!=='login'){
      reset()
      if(path==='me')return null
    }
    const error=Error(result.error||'No pudimos guardar el cambio.')
    error.status=r.status
    throw error
  }
  return result
}
function groupCard(g){
  const students=members(g.id).map(m=>esc(m.student)).join(', ')
  const next=data.lessons.find(l=>l.group_id===g.id&&l.state==='programada'&&new Date(l.starts+'-03:00').getTime()>=Date.now()-90*60000)
  return `<article><small>${staff()?'Grupo':students}</small><h3>${esc(g.course)}</h3>
    <p>${esc(g.schedule)||'Horario a coordinar'}${!staff()&&g.teacher?' · '+esc(g.teacher):''}</p>
    ${staff()?`<p>${students||'Sin estudiantes asignados'}</p>`:''}
    ${next?`<div class="line"><small>Próximo encuentro</small><strong>${when(next.starts)}</strong><p>${esc(next.topic)}</p></div>`:''}
    <div class="row">${goodLink('Entrar a clase',g.room)||'<a href="https://cerebroscreativos.org/aula/" class="button">Ir al aula →</a>'}${goodLink('Classroom',g.classroom)}</div></article>`
}
const noGroups='<article><p>Todavía no tenés cursos asignados. Si ya confirmaste tu inscripción, escribinos a <a href="mailto:contacto@cerebroscreativos.org">contacto@cerebroscreativos.org</a>.</p></article>'
function groups(){
  return `<div class="grid">${data.groups.map(groupCard).join('')||noGroups}</div>
    <div class="box"><strong>Ayuda para entrar a una clase</strong><p><a href="https://cerebroscreativos.org/primeraclase.html">Desde la computadora →</a> · <a href="https://cerebroscreativos.org/ingresardesdecelular.html">Desde el celular →</a></p></div>`
}
function agenda(){
  if(!data.groups.length)return noGroups
  const create=staff()?form('lesson',choose('Grupo','group',data.groups.map(g=>[g.id,g.course+' · '+g.schedule]))+
    '<label>Fecha y hora de Argentina<input required type="datetime-local" name="starts"></label><label>Tema<input required name="topic" maxlength="100" minlength="2"></label>'+
    choose('Repetición','weeks',Array.from({length:16},(_,i)=>[i+1,i?`${i+1} clases · una por semana`:'Una sola clase']))+
    '<p class="quiet">Las clases semanales se repiten el mismo día y a la misma hora. Podés suspender fechas individuales.</p>','Agendar clase'):''
  const entries=data.lessons.map(l=>{
    const g=data.groups.find(i=>i.id===l.group_id)
    const attendance=members(g.id).map(m=>{
      const state=data.attendance.find(a=>a.enrollment===m.id&&a.lesson===l.id)?.state
      if(!staff())return `<p>${esc(m.student)} · ${state||'Asistencia sin registrar'}</p>`
      return `<form data-action="attendance">${hidden('enrollment',m.id)}${hidden('lesson',l.id)}
        <p>${esc(m.student)}</p><div class="marks">${states.map(v=>`<button type="submit" name="state" value="${v}" aria-pressed="${v===state}" class="${v===state?'':'outline'}">${v[0].toUpperCase()+v.slice(1)}</button>`).join('')}</div></form>`
    }).join('')
    const recorded=data.attendance.some(a=>a.lesson===l.id)
    return `<div class="line"><small>${when(l.starts)}</small><strong>${esc(g.course)} · ${esc(l.topic)}</strong>
      ${l.state==='suspendida'?'<p>Clase suspendida</p>':staff()?`<details data-lesson="${esc(l.id)}"><summary>Tomar asistencia</summary>${attendance||'Sin estudiantes'}${recorded?'':form('cancel',hidden('id',l.id),'Suspender clase')}</details>`:attendance}</div>`
  })
  const idx=data.lessons.findIndex(l=>new Date(l.starts+'-03:00').getTime()>Date.now()-90*60000)
  const upcoming=idx<0?[]:entries.slice(idx),past=(idx<0?entries:entries.slice(0,idx)).reverse()
  const download=data.lessons.some(isUpcoming)?'<button class="outline" type="button" id="calendar">Descargar agenda (.ics) ↓</button><p class="quiet">Guardá los horarios de inicio en tu calendario. Si hay cambios, volvé a descargar la agenda.</p>':''
  return `<div class="grid"><article><h2>Agenda</h2><p class="quiet">Horarios de Argentina</p>${download}${upcoming.join('')||'<p>No hay próximas clases agendadas.</p>'}</article>
  ${staff()?`<article><h2>Agendar una clase</h2>${create}</article>`:''}
  <article><h2>Clases anteriores</h2><p class="quiet">Últimos 120 días</p>${past.join('')||'<p>Todavía no hay clases registradas.</p>'}</article></div>`
}
function requests(){
  if(!data.members.length)return noGroups
  const who=m=>m.student+' · '+data.groups.find(g=>g.id===m.group_id).course
  const newRequest=staff()?'':`<article><h2>Nuevo pedido</h2>${form('request',choose('Estudiante y curso','enrollment',data.members.map(m=>[m.id,who(m)]))+
    choose('Motivo','kind',['Consulta','Ausencia','Recuperar clase','Certificado'].map(s=>[s,s]))+
    message('message','Mensaje')+'<p class="quiet">Indicá la fecha si corresponde. Evitá datos sensibles o médicos. La emisión de certificados requiere aprobación.</p>','Enviar solicitud')}</article>`
  return `<div class="grid">${newRequest}<article><h2>Solicitudes</h2>${data.requests.map(r=>{
    const member=data.members.find(m=>m.id===r.enrollment)
    return `<div class="line"><small>${esc(who(member))} · ${new Date(r.created*1000).toLocaleDateString('es-AR',{timeZone:'America/Argentina/Cordoba'})}</small>
      <strong>${esc(r.kind)} · ${r.reply?'Respondida':'Pendiente'}</strong><p>${esc(r.message)}</p>
      ${r.reply?`<strong>Respuesta</strong><p>${esc(r.reply)}</p>`:staff()?form('reply',hidden('id',r.id)+message('reply','Respuesta para la familia'),'Responder'):''}</div>`
  }).join('')||'<p>Todavía no hay solicitudes.</p>'}</article></div>`
}
function awards(){
  return `<div class="grid">${data.awards.map(a=>`<article><small>${esc(a.student)} · ${date(a.issued)}</small><h3>${esc(a.title)}</h3><p>${esc(a.course)}</p><a href="/api/pdf/${esc(a.id)}" class="button" download>Descargar PDF ↓</a></article>`).join('')||'<article><h3>Todavía no hay certificados</h3><p>Cuando se emita uno, lo vas a encontrar acá. Podés pedirlo en Solicitudes.</p></article>'}</div>`
}
function profile(){
  const u=data.user
  return `<article><h2>Mis datos</h2><p>${esc(u.name)} · ${esc(u.email)}</p>
    ${form('profile',`<label>Teléfono opcional<input type="tel" maxlength="30" name="phone" value="${esc(u.phone)}"></label>
    <label><input type="checkbox" name="notices" ${u.notices?'checked':''}>Recibir avisos de actividad por correo</label>`,'Guardar cambios')}
    <div class="line">${fold('Cambiar contraseña',form('password',
      hidden('email',u.email)+'<label>Contraseña actual<input name="current" type="password" autocomplete="current-password" required maxlength="128"></label>'+
      '<label>Nueva contraseña (12 caracteres o más)<input name="code" type="password" autocomplete="new-password" required minlength="12" maxlength="128"></label>'+
      '<label>Repetí la nueva contraseña<input name="repeat" type="password" autocomplete="new-password" required minlength="12" maxlength="128"></label>'+
      '<p>Al guardar se cerrarán todas tus sesiones.</p>','Actualizar contraseña'))}</div>
    <div class="line"><a href="mailto:contacto@cerebroscreativos.org?subject=Actualizar%20acceso">Solicitar cambio de correo</a></div></article>`
}
function render(){
  const tabs={Inicio:dashboard,...(admin()?{Personas:people,Inscripciones:enrollment}:{}),
    [staff()?'Mis grupos':'Mis cursos']:groups,Clases:agenda,Materiales:()=>resources(false),Tareas:()=>resources(true),
    Solicitudes:requests,...(admin()?{Cuotas:billing,Certificados:issue}:staff()?{}:{Cuotas:billing,Certificados:awards}),Perfil:profile}
  if(!Object.hasOwn(tabs,tab))tab=Object.keys(tabs)[0]
  el('panel').hidden=el('out').hidden=false
  el('login').hidden=el('back').hidden=true
  el('greeting').innerHTML=`<small>${admin()?'Administración':staff()?'Equipo docente':'Portal de autogestión'}</small><h1>Hola, ${esc(data.user.name)}</h1>`
  document.querySelector('nav').innerHTML=Object.keys(tabs).map(k=>`<button ${k===tab?'aria-current="page"':''}>${k}</button>`).join('')
  el('section').innerHTML=tabs[tab]()
}
async function refresh(){
  const version=++generation
  const latest=await call('me')
  if(version!==generation)return
  if(latest){
    data=latest
    if(targetTab){tab=targetTab;targetTab=''}
    render()
  }
}
document.querySelector('nav').onclick=e=>{
  if(e.target.matches('button')){
    tab=e.target.textContent
    alertUser('Actualizando…')
    refresh().then(()=>{
      document.querySelector('nav [aria-current]')?.focus()
      alertUser('')
    }).catch(err=>alertUser(err.message,true))
  }
}
const saved={activate:'Contraseña guardada. Ya podés usar el portal.',login:'',profile:'Datos guardados.',attendance:'Asistencia guardada.',request:'Solicitud enviada.',reply:'Respuesta enviada.',lesson:'Clase agendada.',cancel:'Clase suspendida.'}
document.addEventListener('submit',async e=>{
  e.preventDefault()
  const form=e.target,op=form.dataset.action
  const values=Object.fromEntries(new FormData(form,e.submitter))
  if(op==='profile')values.notices=form.elements.notices.checked
  if(op==='membership')values.active=values.active==='yes'
  if(op==='lesson'){
    values.weeks=Number(values.weeks)
    if(values.weeks>1){
      const last=new Date(Date.parse(values.starts+'Z')+604800000*(values.weeks-1)).toISOString().slice(0,10)
      if(!confirm(`¿Agendar ${values.weeks} clases semanales hasta el ${date(last)} inclusive?`))return
    }
  }
  if(confirmAction[op]&&!confirm(confirmAction[op]))return
  const button=e.submitter||form.querySelector('button[type=submit]')||form.querySelector('button')
  button.disabled=true
  try{
    if(op==='recover'){
      await call('recover',{email:values.email})
      loginMode('sent')
      return
    }
    if(op==='password'){
      if(values.code!==values.repeat)throw Error('Las contraseñas no coinciden.')
      if(values.code===values.current)throw Error('Elegí una contraseña diferente a la actual.')
      const [current,code]=await Promise.all([values.current,values.code].map(value=>passwordKey(data.user.email,value)))
      await call('password',{current,code})
      ++generation
      reset()
      loginMode('login')
      alertUser('Contraseña actualizada. Ingresá de nuevo para continuar.')
      clearTimeout(feedbackTimer)
      return
    }
    if(op==='login'||op==='activate'){
      if(op==='activate')values.invite=invitation
      values.code=await passwordKey(values.email,values.code)
    }
    if(op==='payment')values.current=await passwordKey(data.user.email,values.current)
    if(op==='report')values.file=await proofFile(values.file)
    await call(op,values)
    if(op==='login'||op==='activate'){form.reset();loginMode('login')}
    await refresh()
    if(op==='progress'&&data){
      const completed=data.progress.some(p=>p.material===values.material&&p.enrollment===values.enrollment&&p.completed)
      alertUser(completed?'¡Listo! Guardamos tu avance.':'Probá de nuevo con la pista.')
      focusMaterial(values.material)
      return
    }
    if(op==='attendance')for(const detail of document.querySelectorAll('details'))if(detail.dataset.lesson===values.lesson)detail.open=true
    if(op==='payment')alertUser('Guardamos los datos para las próximas transferencias.')
    else if(op==='report')alertUser('Comprobante enviado. Te avisaremos cuando se revise el pago.')
    else alertUser(op==='lesson'&&values.weeks>1?values.weeks+' clases agendadas.':saved[op]??'Cambios guardados.')
  }catch(err){
    if(op==='activate'&&err.status===410)loginMode('expired')
    else alertUser(err.message,true)
  }
  finally{button.disabled=false}
})
el('out').onclick=async()=>{
  try{++generation;await call('logout',{});reset();alertUser('Sesión cerrada.')}
  catch{alertUser('No pudimos cerrar la sesión. Intentá de nuevo antes de dejar este equipo.',true)}
}
window.addEventListener('pageshow',async e=>{
  if(!e.persisted&&openingLink)return
  if(!e.persisted&&!el('login').hidden)return
  if(e.persisted){reset();loginMode('login')}
  try{await refresh();alertUser('')}
  catch{reset();alertUser('No se pudo consultar el portal. Revisá tu conexión.',true)}
})
