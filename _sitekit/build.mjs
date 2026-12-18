import fs from 'node:fs'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), '..'))
const read = p => fs.readFileSync(p, 'utf8')
const json = p => JSON.parse(read(p))
const write = (path, html) => {
  fs.mkdirSync(dirname(path), {recursive:true})
  fs.writeFileSync(path, html.trim() + '\n')
}
const base = 'https://cerebroscreativos.org'
const portal = 'https://portal.cerebroscreativos.org/'
const labels = {kids:'Kids',jr:'Jr',studio:'Studio'}
const levels = ['Para chicos','Para jóvenes','Para adultos']
const icons = {
  go: 'M4 12h16m-7-7 7 7-7 7', up:'M5 19 19 5M6 5h13v13',
  user:'M15.8 7a3.8 3.8 0 1 1-7.6 0 3.8 3.8 0 1 1 7.6 0ZM4.5 21v-2a6 6 0 0 1 6-5h3a6 6 0 0 1 6 5v2',
  video:'M4 6h9q2 0 2 2v8q0 2-2 2H4q-2 0-2-2V8q0-2 2-2M15 10l7-4v12l-7-4',
  menu:'M3 5h18M3 12h18M3 19h18', search:'M18 10.5a7.5 7.5 0 1 0-15 0 7.5 7.5 0 1 0 15 0M16 16l5 5',
  star:'M12 1v22M2.5 6.5l19 11m-19 0 19-11',
  layers:'M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5',
  contact:'M3 11a9 9 0 0 1 18 0 9 9 0 0 1-12 8.5l-6 1.5 1.5-5Q3 14 3 11ZM8 11h.1m4 0h.1m4 0h.1',
  back:'M20 12H4m7 7-7-7 7-7'
}
const icon = key => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]}"/></svg>`
const esc = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const programs = json('data/trayectos.json')
const courses = json('_sitekit/cursos.json')
const pathFor = slug => programs.find(p=>p.slug===slug).url
const wa = what => 'https://wa.me/5493404564631?text='+encodeURIComponent('¡Hola! Quisiera información sobre '+what+'.')
const photos = ['niños-diseñando-3d','arte-digital','produccion-musical','chica-jugando','chica-libros','chico-computadora-wide','chico-grabandose','chico-programando','color-grading','niño-programando']
const photo = name => '/images/'+encodeURIComponent(name)+'.jpg'
const date = s => new Date(s+'T12:00:00Z').toLocaleDateString('es-AR',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).replaceAll(' de ', ' ')
const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Cordoba'}).format(new Date())
const required = ['date','slug','title','category','image','alt','summary','sections','cta','social']
const seen = new Set()
const notes = fs.readdirSync('_sitekit/notas').map(file=>{
  const n = json('_sitekit/notas/'+file)
  assert.deepEqual(Object.keys(n).sort(), [...required].sort(),file)
  for(const key of required.filter(k=>k!=='sections')) assert.ok(typeof n[key]==='string' && n[key].trim() && !/[<>]/.test(n[key]),key)
  assert.ok(/^[a-z0-9-]{3,72}$/.test(n.slug) && file===n.slug+'.json',file)
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(n.date) && n.date<=today && new Date(n.date).toISOString().startsWith(n.date),n.date)
  assert.ok(n.title.length<=90 && n.summary.length<=205 && n.category.length<=24 && n.social.length<=1450)
  assert.ok(!seen.has(n.title.toLowerCase()), 'Título repetido')
  seen.add(n.title.toLowerCase())
  assert.ok(photos.includes(n.image) && fs.existsSync('images/'+n.image+'.jpg'))
  assert.ok(courses[n.cta] && n.sections.length>=2 && n.sections.every(a=>Array.isArray(a)&&a.length>=2&&a.every(s=>typeof s==='string'&&s.trim()&&!/[<>]/.test(s))))
  assert.ok(n.sections.flat().join(' ').split(/\s+/).length>=150)
  return {...n,url:'/blog/'+n.slug+'/'}
}).sort((a,b)=>b.date.localeCompare(a.date)||a.slug.localeCompare(b.slug))
const logo = `<a class="logo" href="/"><img src="/cc-favicon.png" width="38" height="38" alt="">Cerebros Creativos</a>`
const navItems = [['/','Inicio'],['/cursos/','Cursos'],['/blog/','Blog'],['/#metodo','Cómo aprendemos'],['/#contacto','Contacto']]
const pages = []
function page(url, title, description, body, active='', image=photo(photos[0]), article=false) {
  pages.push(url)
  const nav = navItems.map(([href,name])=>`<a href="${href}"${name===active?' aria-current="page"':''}>${name}</a>`).join('')
  const full = esc(title + ' · Cerebros Creativos')
  const descriptionHtml = esc(description)
  write((url.endsWith('/')?url+'index.html':url).slice(1),`<!doctype html>
<html lang="es-AR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${full}</title><meta name="description" content="${descriptionHtml}">
<link rel="canonical" href="${base+url}"><meta name="theme-color" content="#fbfbf8">
<meta property="og:locale" content="es_AR"><meta property="og:type" content="${article?'article':'website'}">
<meta property="og:title" content="${full}"><meta property="og:description" content="${descriptionHtml}">
<meta property="og:url" content="${base+url}"><meta property="og:image" content="${base+image}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" href="/cc-favicon.png">
<link rel="alternate" type="application/rss+xml" title="Blog de Cerebros Creativos" href="/blog/feed.xml">
<link rel="preload" href="/media/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/media/site.css"><script defer src="/media/site.js"></script></head>
<body><a class="skip" href="#principal">Saltar al contenido</a>
<header class="top"><div class="wrap bar">${logo}
<nav id="menu" aria-label="Principal">${nav}</nav>
<div class="actions"><a href="/aula/" class="classlink" aria-label="Ir a clase">${icon('video')}<span>Ir a clase</span></a>
<button id="toggle" aria-controls="menu" aria-expanded="false" aria-label="Menú">${icon('menu')}</button>
<a class="btn access" href="${portal}">${icon('user')}Acceder</a></div></div></header>
<main id="principal" class="wrap">${body}</main>
<footer id="contacto"><div class="wrap"><div class="contact">
<div><h2>¿Te ayudamos a elegir?</h2><p>Contanos qué te gustaría aprender y te orientamos.</p></div>
<a class="btn" href="${wa('los cursos de Cerebros Creativos')}">Hablar por WhatsApp ${icon('up')}</a>
</div><div class="foot">${logo}<a href="mailto:contacto@cerebroscreativos.org">contacto@cerebroscreativos.org</a>
<a href="tel:+5493404564631">+54 9 3404 56 4631</a>
<a href="https://www.instagram.com/cerebroscreativosorg/">Instagram ${icon('up')}</a>
<a href="https://www.facebook.com/cerebroscreativosorg">Facebook ${icon('up')}</a></div>
<div class="legal"><span>© Cerebros Creativos · Gálvez, Santa Fe, Argentina</span><a href="/privacy-policy.html">Privacidad</a><a href="/terms-of-use.html">Términos de uso</a><button id="privacy">Cookies</button></div></div></footer>
<dialog id="cookies"><h2>Cookies opcionales</h2><p>Podés permitir el píxel de Meta para medir nuestras campañas en la web pública. El portal de autogestión está separado.</p><a href="/privacy-policy.html">Leer la política de privacidad</a><form method="dialog"><button value="no" class="btn outline">Rechazar</button><button value="yes" class="btn">Permitir</button></form></dialog>
</body></html>`)
}
const filter = label=>`<label class="search">${icon('search')}<input type="search" aria-label="${label}" placeholder="${label}"></label>`
const cards = list => list.map((n,i)=>`<article class="note" data-item><a href="${n.url}">
<div class="pic"><img src="${photo(n.image)}" alt="${esc(n.alt)}" ${i===0?'fetchpriority="high"':i>=3?'loading="lazy"':''}></div>
<div class="copy"><div class="meta"><b>${esc(n.category)}</b><time datetime="${n.date}">${date(n.date)}</time></div>
<h3>${esc(n.title)}</h3><p>${esc(n.summary)}</p></div></a></article>`).join('\n')
const heading = (title,more='',url='')=>`<div class="heading"><h2>${icon('star')}${title}</h2>${more?`<a class="link" href="${url}">${more} ${icon('go')}</a>`:''}</div>`
const planDesc = ['Descubrí cómo programar juegos, dibujar y armar tus primeros circuitos.','Creá mundos en 3D, producí música o desarrollá tu propio videojuego.','Aplicá IA, diseño, marketing y análisis de datos a tu trabajo.']
const plans = `<div class="plans">${programs.slice(0,3).map(({slug,url},i)=>`<a href="${url}"><small>${levels[i]}</small><h3>${labels[slug]} ${icon('up')}</h3><p>${planDesc[i]}</p></a>`).join('')}</div>`
page('/','Cursos online de tecnología y creatividad','Programación, arte digital, videojuegos, robótica y mucho más. Clases online para chicos, jóvenes y adultos con acompañamiento docente.',
`<section class="hero">
<div class="intro"><h1>Aprendé a crear<br>con <span>tecnología<svg viewBox="0 0 300 14" preserveAspectRatio="none" aria-hidden="true"><path d="M3 10Q132 -2 296 8Q174 5 126 11" fill="none" stroke="#ffbe4d" stroke-width="6" stroke-linecap="round"/></svg></span>.</h1>
<p>Cursos online de programación, arte digital y robótica para chicos, jóvenes y adultos.</p>
<div class="row"><a class="btn" href="/cursos/">Explorá los cursos ${icon('go')}</a><a class="link" href="/#contacto">Hablemos ${icon('up')}</a></div></div>
<img class="art" src="/media/taller.svg" width="560" height="376" alt=""></section>
<section class="band recent">${heading('Últimas notas','Ver todo el blog','/blog/')}<div class="notes latest">${cards(notes.slice(0,3))}</div></section>
<section class="band">${heading('Elegí tu propuesta','Todos los cursos','/cursos/')}${plans}</section>
<section class="band method" id="metodo"><img src="${photo('chico-programando')}" alt="Un chico programa frente a la computadora" loading="lazy">
<div>${heading('Cómo aprendemos')}<p>Empezamos por algo que te dé curiosidad. Si te gustan los videojuegos, por ejemplo, podés diseñar un nivel, probarlo y cambiar las reglas con la ayuda de tu profe.</p><p>Elegí entre encuentros en grupos chicos, tutorías individuales y cursos a tu ritmo. Con cada etapa completada podés obtener un certificado digital.</p><a class="link" href="/cursos/">Conocé las modalidades ${icon('go')}</a></div></section>`,'Inicio')
const empty = '<p hidden id="empty" role="status">No encontramos coincidencias. Probá con otra palabra.</p>'
page('/blog/','Blog','Ideas, juegos y proyectos para aprender en familia con tecnología.',
`<div class="page-head"><div><h1>Blog</h1><p>Ideas y proyectos para probar en casa.</p></div>${filter('Buscar una nota')}</div>
<section class="notes" aria-label="Notas">${cards(notes)}</section>${empty}`,'Blog')
for (const n of notes) {
  const info = {'@context':'https://schema.org','@type':'BlogPosting',headline:n.title,description:n.summary,image:base+photo(n.image),datePublished:n.date,author:{'@type':'Organization',name:'Cerebros Creativos'},url:base+n.url}
  page(n.url,n.title,n.summary,`<article class="post"><a class="link" href="/blog/">${icon('back')} Volver al blog</a>
<div class="meta"><b>${esc(n.category)}</b><time datetime="${n.date}">${date(n.date)}</time></div>
<h1>${esc(n.title)}</h1><p class="lead">${esc(n.summary)}</p>
<img src="${photo(n.image)}" alt="${esc(n.alt)}" fetchpriority="high">
${n.sections.map(([h,...ps])=>`<h2>${esc(h)}</h2>${ps.map(p=>`<p>${esc(p)}</p>`).join('')}`).join('\n')}
<div class="row"><a href="${pathFor(n.cta)}" class="btn">Conocé la propuesta ${icon('go')}</a><button id="share" class="link">Compartir nota ${icon('up')}</button></div></article>
<script type="application/ld+json">${JSON.stringify(info).replaceAll('<','\\u003c')}</script>
${heading('Seguí leyendo')}<div class="notes related">${cards(notes.filter(p=>p!==n && p.date<=n.date).slice(0,2))}</div>`,'Blog',photo(n.image),true)
  write(`blog/${n.slug}/posteo.txt`,n.social+'\n\n'+base+n.url)
}
write('blog/feed.xml',`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Cerebros Creativos</title><link>${base}/blog/</link><description>Ideas para aprender creando</description>
${notes.slice(0,40).map(n=>`<item><title>${esc(n.title)}</title><link>${base+n.url}</link><guid>${base+n.url}</guid><description>${esc(n.summary)}</description><pubDate>${new Date(n.date+'T12:00:00Z').toUTCString()}</pubDate></item>`).join('\n')}
</channel></rss>`)

const imageMap = ['niño-programando','chico-programando','chica-jugando','chica-jugando','niño-programando','produccion-musical','arte-digital','chica-libros','chico-grabandose','niños-diseñando-3d','color-grading','chica-libros']
const tracks = programs.slice(3).map((v,i)=>({...v,...courses[v.slug],image:photo(imageMap[i])}))
const age = t=>t.edad_max?`De ${t.edad_min} a ${t.edad_max} años`:t.edad_min?`Desde ${t.edad_min} años`:'Consultá la edad'
const trackRows = items=>`<div class="tracks">${items.map(({url,title,desc,intro,image,...t})=>`<a data-item href="${url||wa(title)}">${image?`<img loading="lazy" src="${image}" alt="">`:''}<div><small>${url?age(t):'Studio · Consultá por WhatsApp'}</small><h3>${esc(title)}</h3><p>${esc(desc||intro)}</p></div>${icon(url?'go':'up')}</a>`).join('')}</div>`
const studio = courses.studio.tracks.map(([title,desc])=>({title,desc}))
const modes = `<section class="band" id="modalidad">${heading('Modalidades')}<div class="columns">
<div><h3>A tu ritmo</h3><p>Organizá tu semana con videos, materiales y actividades para hacer de forma independiente.</p></div>
<div><h3>Grupal en vivo</h3><p>Compartí una clase semanal de 90 minutos con tu grupo y un docente. Las grabaciones te sirven para repasar.</p></div>
<div><h3>Tutoría individual</h3><p>Trabajá en tu proyecto con un mentor. Los encuentros duran alrededor de una hora y se adaptan a tus objetivos.</p></div></div></section>`
page('/cursos/','Cursos y modalidades','Explorá los programas Kids, Jr y Studio. Elegí entre programación, videojuegos, música, ilustración y más.',
`<div class="page-head"><div><h1>Cursos online</h1><p>Elegí una propuesta o buscá por tema.</p></div>${filter('Buscar un curso')}</div>${plans}
<section class="band">${heading('Todos los cursos')}${trackRows([...tracks,...studio])}${empty}</section>${modes}`,'Cursos')
const requirements = v=>`<section class="band">${heading('Qué necesitás')}<ul class="req">${v.requirements.map(t=>`<li>${esc(t)}</li>`).join('')}</ul></section>`
function courseHead(title,tag,desc,image,what,back='/cursos/') {
  return `<a href="${back}" class="link return">${icon('back')} Todos los cursos</a><section class="course">
<div><small>${tag}</small><h1>${esc(title)}</h1><p>${esc(desc)}</p>
<div class="row"><a class="btn" href="${wa(what)}">Consultar inscripción ${icon('up')}</a><a class="link" href="#trayectos">Ver programa</a></div></div>
<img src="${image}" alt=""></section>`
}
for (const [i,{slug,url}] of programs.slice(0,3).entries()) {
  const v=courses[slug], label=labels[slug], isStudio=i===2
  const options = isStudio?studio:tracks.filter((_,j)=>i===0?![1,2].includes(j):![0,4].includes(j))
  if(i===1)options.push({title:'Desarrollo web y apps',desc:'Creá sitios y aplicaciones con HTML, CSS y JavaScript. Consultá por esta opción de Jr.',url:wa('Desarrollo web y apps para jóvenes'),image:photo('chico-programando')})
  const image = photo(['niños-diseñando-3d','chica-jugando','chica-libros'][i])
  page(url, label+' · '+levels[i],v.intro,courseHead(v.title,`${label} · ${levels[i]} · ${isStudio?'8 semanas en promedio':'5 meses por curso'}`,v.intro,image,'Cerebros Creativos '+label)+
    `<section class="band" id="trayectos">${heading('Cursos '+label)}${trackRows(options)}</section>${modes}
    <section class="band" id="metodo">${heading('Proyectos y certificados')}
    <p class="wide">${['Nos inspiramos en el método Montessori. Partimos de lo que les gusta a los chicos y los acompañamos a elegir, probar y revisar sus propios proyectos.','Trabajás en proyectos propios con devoluciones de tus mentores para armar un portafolio que puedas mostrar.','Cada formación se centra en un problema de tu trabajo. Podés combinar herramientas y pedir devoluciones sobre tu proyecto.'][i]}</p>
    <p class="wide">${isStudio?'La primera formación da lugar al certificado inicial y la segunda al profesional. A partir de la tercera podés obtener el de especialista.':'El recorrido contempla certificados a las 20, 40 y 60 clases. Cada programa detalla las etapas de su trayecto.'} Una vez emitido, podés descargar tu PDF desde <a href="${portal}">el portal</a>.</p></section>${requirements(v)}`,'Cursos',image)
}
for (const t of tracks) {
  page(t.url,t.title,t.intro,courseHead(t.title,age(t)+' · Online',t.intro,t.image,t.title)+
    `<section class="band">${heading('Qué vas a aprender')}<div class="columns">${t.skills.map(([h,p])=>`<div><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join('')}</div></section>
    <section class="band" id="trayectos">${heading('Programa del curso')}
    ${t.modules.map(([title,p,when,topics,cert],i)=>`<details ${i===0?'open':''}><summary><small>0${i+1}</small>${esc(title)}</summary><div><p>${esc(p)}</p><ul>${topics.map(t=>`<li>${esc(t)}</li>`).join('')}</ul><strong>${esc(when)} · ${esc(cert)}</strong></div></details>`).join('')}</section>
    ${requirements(t)}${modes}`,'Cursos',t.image)
}
for (const [file,title] of [['privacy-policy','Política de privacidad'],['terms-of-use','Términos de uso'],['primeraclase','Tu primera clase'],['ingresardesdecelular','Ingresar desde el celular']]) {
  const guide = !file.includes('-')
  page('/'+file+'.html',title,title+' de Cerebros Creativos',`<article class="post ${guide?'guide':''}">${guide?`<a class="link" href="/aula/">${icon('back')} Volver al aula</a><h1>${title}</h1>`:''}${read('_sitekit/'+file+'.html')}</article>`)
}
page('/aula/','Ir a clase','Entrá a la sala de tu profe y consultá las guías para tu primera clase.',
`<section class="hero"><div class="intro"><h1>Ir a clase</h1><p>Escribí el nombre y apellido de tu profe para entrar a la videollamada.</p>
<form id="aula"><label for="teacher">Nombre de tu profe</label><div class="row"><input id="teacher" required autocomplete="off" maxlength="70"><button class="btn">Entrar ${icon('video')}</button></div><p role="alert"></p></form></div><img class="art" src="/media/taller.svg" alt=""></section>
<section class="band">${heading('Guías de acceso')}<div class="row"><a class="link" href="/primeraclase.html">Desde la compu ${icon('go')}</a><a class="link" href="/ingresardesdecelular.html">Desde el celular ${icon('go')}</a></div></section>`)
write('sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...pages,'/inscripciones'].map(p=>`<url><loc>${base+p}</loc></url>`).join('\n')}
</urlset>`)
console.log(`${pages.length} páginas · ${notes.length} notas · ${tracks.length} fichas`)
