import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const base = process.env.BASE_URL || 'http://127.0.0.1:8333'
const out = process.env.SHOTS || './screenshots'
fs.mkdirSync(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || (fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined)})
const urls=[...fs.readFileSync('sitemap.xml','utf8').matchAll(/<loc>https:\/\/cerebroscreativos.org([^<]+)<\/loc>/g)].map(m=>m[1]).filter(p=>p!='/inscripciones')
const errors=[]
try{
  for(const width of [1366,1024,768,390,320]){
    const page=await browser.newPage({viewport:{width,height:880}})
    page.setDefaultTimeout(4500)
    page.on('pageerror',err=>errors.push(err.message))
    page.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
    await page.route(/facebook\.net|facebook\.com/,r=>{errors.push('Pixel sin permiso');r.abort()})
    for(const url of urls){
      const res=await page.goto(base+url)
      assert.equal(res.status(),200,url)
      await page.evaluate(()=>document.fonts.ready)
      const ok=await page.evaluate(()=>{
        const button=document.querySelector('.access')?.getBoundingClientRect()
        return document.documentElement.scrollWidth<=innerWidth+1 && document.querySelectorAll('h1').length===1 &&
          button?.x>innerWidth/2 && button.right<=innerWidth && button.top>=0 && button.y<50 &&
          document.querySelector('.access')?.href==='https://portal.cerebroscreativos.org/' &&
          [...document.querySelectorAll('img')].every(e=>!e.complete||e.naturalWidth>0)
      })
      if(!ok)errors.push([width,url])
      if(['/','/blog/','/cursos/','/aula/','/blog/cambiar-una-regla/','/propuesta.html','/arte-digital.html'].includes(url)){
        await page.screenshot({path:out+'/'+width+'-'+(url.replaceAll('/','_'))+'.png'})
      }
    }
    await page.goto(base+'/')
    assert.equal(await page.locator('.latest article').count(),3)
    assert.equal(await page.locator('.plans a').count(),3)
    if(width<1100)await page.getByRole('button',{name:'Menú'}).click()
    await page.getByRole('link',{name:'Blog',exact:true}).click()
    await page.fill('input[type="search"]','zzznunca')
    assert.ok(await page.locator('#empty').isVisible())
    await page.fill('input[type="search"]','musica')
    assert.ok(await page.locator('[data-item]:visible').count()>=1)
    await page.goto(base+'/cursos/')
    await page.fill('input[type="search"]','robotica')
    assert.ok(await page.locator('a[href="/electronica-robotica.html"]').isVisible())
    await page.goto(base+'/aula/')
    await page.fill('#teacher','Desconocido')
    await page.press('#teacher','Enter')
    assert.match(await page.locator('[role="alert"]').innerText(),/Revisá/)
    await page.close()
    console.log(width,urls.length,'páginas',errors)
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
