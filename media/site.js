const get = id => document.getElementById(id)
const menu = get('menu')
const toggle = visible => {
  menu.classList.toggle('open', visible)
  get('toggle').setAttribute('aria-expanded', String(visible))
}
get('toggle').onclick = () => toggle(!menu.classList.contains('open'))
document.addEventListener('click', e=>{if (!e.target.closest('#toggle')) toggle(false)})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && menu.classList.contains('open')){ toggle(false);get('toggle').focus() }
})
const simplify = s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
const search = document.querySelector('input[type="search"]')
if(search)search.oninput=()=>{
  const terms=simplify(search.value).trim().split(/\s+/)
  const items=[...document.querySelectorAll('[data-item]')]
  for(const item of items)item.hidden=!terms.every(term=>simplify(item.textContent).includes(term))
  get('empty').hidden=items.some(t=>!t.hidden)
}
if(get('share')) get('share').onclick=async()=>{
  try{
    if(navigator.share)await navigator.share({title:document.title,url:location.href})
    else {await navigator.clipboard.writeText(location.href);get('share').textContent='Enlace copiado'}
  }catch(e){ if(e.name!=='AbortError')prompt('Copiá el enlace',location.href) }
}
if(get('aula'))get('aula').onsubmit=e=>{
  e.preventDefault()
  const profe=simplify(get('teacher').value).replace(/\s+/g,'')
  if(['marcosrosich','eugenioporta'].includes(profe)){
    location.assign('https://meet.jit.si/moderated/e42502027a1ad7edbdb04e78648a9b7d5152339704b7645a7943320a59c3fef8')
  }else{
    get('aula').querySelector('[role="alert"]').textContent='Revisá el nombre y apellido o usá el enlace que te pasó tu profe.'
  }
}
// El píxel se carga solo con consentimiento y fuera del aula.
get('privacy').onclick=()=>get('cookies').showModal()
get('cookies').onclose=()=>{
  if(!['yes','no'].includes(get('cookies').returnValue))return
  try{localStorage.setItem('cc.public.pixel',get('cookies').returnValue);location.reload()}catch{}
}
try {
  if(localStorage.getItem('cc.public.pixel')==='yes' && !/aula|primeraclase|ingresardesdecelular|privacy-policy|terms-of-use/.test(location.pathname)){
    const fbq=window.fbq=function(){fbq.callMethod?fbq.callMethod.apply(fbq,arguments):fbq.queue.push(arguments)}
    fbq.queue=[];fbq.version='2.0';fbq.loaded=true;window._fbq=fbq
    const script=document.createElement('script')
    script.src='https://connect.facebook.net/en_US/fbevents.js'
    document.head.append(script)
    fbq('init','847369751637766')
    fbq('track','PageView')
    fbq('track','ViewContent')
    document.addEventListener('click',e=>{
      if(e.target.closest('a[href^="https://wa.me/"],a[href^="mailto:"],a[href^="tel:"]'))fbq('track','Contact')
    })
  }
}catch{}
