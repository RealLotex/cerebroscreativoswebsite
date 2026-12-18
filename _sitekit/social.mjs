import {chromium} from 'playwright'
import {readFileSync,existsSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=resolve(dirname(fileURLToPath(import.meta.url)), '..')
function uri(file,mime){
  return 'data:'+mime+';base64,'+readFileSync(resolve(root,file)).toString('base64')
}
export async function poster(note){
  const {image,slug,category,title}=note
  if(!/^[a-z0-9-]+$/.test(slug)||!/^[a-zñ0-9-]+$/.test(image))throw Error('Ruta inválida')
  const executablePath=process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined)
  const browser=await chromium.launch({executablePath})
  try{
    const p=await browser.newPage({viewport:{width:1080,height:1350}})
    await p.setContent(`<!doctype html><html lang="es"><meta charset="utf-8"><style>
      @font-face{font-family:Archivo;font-weight:100 900;src:url("${uri('media/fonts/archivo.woff2','font/woff2')}")}
      *{box-sizing:border-box}
      body{background:#dff7ed;color:#112d2a;margin:0;font:700 40px Archivo;letter-spacing:-1.6px}
      header,footer{display:flex;align-items:center;gap:19px;position:absolute;left:68px;right:68px}
      header{top:55px;font-weight:800}
      header img{border-radius:16px}
      .photo{position:absolute;top:170px;left:68px;width:944px;height:577px;object-fit:cover;border-radius:36px}
      #tag{position:absolute;top:808px;left:68px;color:#007462}
      h1{position:absolute;width:944px;top:872px;left:66px;line-height:1.01;letter-spacing:-.05em;font-size:95px;margin:0;font-weight:800;text-wrap:balance}
      footer{bottom:56px;justify-content:space-between;color:#007462;font-size:35px}
      svg{position:absolute;right:84px;top:656px;transform:rotate(12deg)}
      </style><header><img src="${uri('cc-favicon.png','image/png')}" width="64" height="64">Cerebros Creativos</header>
      <img class="photo" src="${uri('images/'+image+'.jpg','image/jpeg')}">
      <svg viewBox="0 0 150 150" width="162" height="162"><path fill="#ffce53" d="M62 0h26v52l44-26 13 23-44 26 44 26-13 23-44-26v52H62V98l-44 26-13-23 44-26L5 49l13-23 44 26Z"/></svg>
      <div id="tag"></div><h1></h1><footer><span>Leé la nota en el blog</span><span>cerebroscreativos.org</span></footer></html>`)
    await p.evaluate(async ({title,category})=>{
      const h=document.querySelector('h1')
      h.textContent=title
      document.querySelector('#tag').textContent=category
      await document.fonts.ready
      for(let size=94;size>=52&&(h.offsetHeight>319||h.scrollWidth>944);size-=2)h.style.fontSize=size+'px'
      if(h.offsetHeight>319||h.scrollWidth>944||!document.querySelector('.photo').naturalWidth)throw Error('Controlá la portada')
    }, {title,category})
    const path=resolve(root,'blog',slug,'posteo.jpg')
    await p.screenshot({path,type:'jpeg',quality:92})
    console.log('Placa lista',slug)
  }finally{await browser.close()}
}
if(process.argv[1]===fileURLToPath(import.meta.url))for(const f of process.argv.slice(2))await poster(JSON.parse(readFileSync(f,'utf8')))
