// Navegación sobre una base aislada en memoria. Nunca contacta a clientes.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import fs from 'node:fs'
const executablePath=process.env.CHROMIUM_PATH||(fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined)
const browser=await chromium.launch({executablePath})
try{
  for(const width of [375,1280]){
    const server=fork(new URL('../test.mjs',import.meta.url),['--serve'],{env:{...process.env,TEST_PORT:'0'}})
    try{
      const [port]=await once(server,'message',{signal:AbortSignal.timeout(15000)})
      const origin='http://127.0.0.1:'+port
      const page=await browser.newPage({viewport:{width,height:890}})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      page.on('dialog',dialog=>dialog.accept())
      await page.route('https://**/*',r=>r.abort())
      page.setDefaultTimeout(7500)
      const button=name=>page.getByRole('button',{name,exact:true}).first().click()
      const tab=async name=>{
        await page.locator('nav').getByRole('button',{name,exact:true}).click()
        await page.locator('nav [aria-current]').filter({hasText:name}).waitFor()
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,name)
      }
      const login=async (id,pass='f'.repeat(32))=>{
        await page.fill('#enter [name=email]',id+'@example.test')
        await page.fill('#enter [name=code]',pass)
        await button('Entrar al portal →')
        await page.locator('#panel').waitFor()
      }
      const logout=async()=>{
        await button('Cerrar sesión')
        await page.locator('#login').waitFor()
      }
      const download=async selector=>{
        const [file]=await Promise.all([page.waitForEvent('download'),page.locator(selector).first().click()])
        return fs.readFileSync(await file.path())
      }
      await page.goto(origin)
      await login('x')
      await tab('Personas')
      await page.fill('form[data-action=person] [name=name]','Cuenta temporal')
      await page.fill('form[data-action=person] [name=email]','alta@example.test')
      await button('Confirmar alta')
      await page.getByText('alta@example.test').first().waitFor()
      for(const section of ['Inscripciones','Mis grupos','Clases','Materiales','Tareas','Solicitudes','Cuotas','Certificados','Perfil'])await tab(section)
      await logout()
      await login('t')
      await tab('Clases')
      const start=new Date(Date.now()+86400000).toISOString().slice(0,10)+'T14:00'
      await page.fill('input[name=starts]',start)
      await page.fill('input[name=topic]','Primer proyecto')
      await page.selectOption('select[name=weeks]','4')
      await button('Agendar clase')
      await page.getByText('4 clases agendadas.').waitFor()
      await page.locator('summary').last().click()
      await page.locator('select[name=state]').last().selectOption('presente')
      await page.getByRole('button',{name:'Guardar',exact:true}).last().click()
      await page.getByText('Asistencia guardada.').waitFor()
      await tab('Materiales')
      await page.getByText('＋ Publicar material o aviso').click()
      await page.getByText('Agregar una práctica opcional').click()
      for(const [k,v] of Object.entries({title:'Sombras',body:'Dibujá la sombra de una caja.',question:'¿Qué hace falta para ver la sombra?',a:'Sonido',b:'Papel',c:'Luz',hint:'Usá una linterna'})){
        await page.fill('#section [name='+k+']',v)
      }
      await page.selectOption('select[name=answer]','c')
      await button('Publicar en el grupo')
      await page.getByText('Respuesta correcta · Luz').waitFor()
      await logout()
      await login('a')
      await button('Continuar · Sombras →')
      await page.selectOption('select[name=answer]','b')
      await button('Comprobar respuesta')
      await page.getByText('Usá una linterna').waitFor()
      await page.selectOption('select[name=answer]','c')
      await button('Comprobar respuesta')
      await page.getByText(/Material completado/).waitFor()
      await tab('Inicio')
      await page.getByText('1 de 1 materiales completados').waitFor()
      await tab('Clases')
      const ics=(await download('#calendar')).toString('utf8')
      assert.equal(ics.match(/BEGIN:VEVENT/g).length,4)
      assert.ok(ics.includes('T170000Z')&&!ics.includes('María')&&!ics.includes('jit.si'))
      await tab('Certificados')
      assert.equal((await download('[download]')).toString('ascii',0,4),'%PDF')
      await tab('Solicitudes')
      await page.fill('[name=message]','Consulta <b>solo texto</b>')
      await button('Enviar solicitud')
      await page.getByText('Solicitud enviada.').waitFor()
      await page.getByText('Consulta <b>solo texto</b>').waitFor()
      await tab('Perfil')
      await page.getByText('Cambiar contraseña').click()
      await page.fill('[name=current]','f'.repeat(32))
      for(const name of ['code','repeat'])await page.fill('#section [name='+name+']','g'.repeat(25))
      await button('Actualizar contraseña')
      await page.getByText(/Contraseña actualizada/).waitFor()
      await login('a','g'.repeat(25))
      await logout()
      await login('t')
      await tab('Solicitudes')
      await page.fill('[name=reply]','Recibido, gracias.')
      await button('Responder')
      await page.getByText('Respuesta enviada.').waitFor()
      await logout()
      assert.deepEqual(errors,[])
      await page.close()
      console.log('OK',width,'px · administración, docentes y familias')
    }finally{server.kill()}
  }
}finally{await browser.close()}
