// Genera el código para cloudflare.execute. Nunca incluye tokens ni datos personales.
import fs from 'node:fs'
import {html,css,js} from './ui.mjs'
const modules={'ui.mjs':'export const '+Object.entries({html,css,js}).map(([k,v])=>k+'='+JSON.stringify(v)).join(',')}
for(const name of ['worker','academy','auth','pdf','resend'])modules[name+'.mjs']=fs.readFileSync(new URL(name+'.mjs',import.meta.url),'utf8')
const metadata={
  main_module:'worker.mjs',compatibility_date:'2026-12-18',
  keep_bindings:['secret_text','plain_text'],
  bindings:[{name:'DB',type:'d1',id:'15476478-32f7-4db1-a58f-c95c607ba0a2'}],
  observability:{enabled:true,head_sampling_rate:0.1,logs:{enabled:true,invocation_logs:false},traces:{enabled:true,head_sampling_rate:0.01}}
}
console.log(`async()=>{
  const form=new FormData()
  form.append('metadata',new Blob([JSON.stringify(${JSON.stringify(metadata)})],{type:'application/json'}))
  for(const [name,src] of Object.entries(${JSON.stringify(modules)}))
    form.append(name,new Blob([src],{type:'application/javascript+module'}),name)
  const v=(await cloudflare.request({method:'PUT',path:'/accounts/'+accountId+'/workers/scripts/cerebros-portal',body:form})).result
  return {id:v.id,etag:v.etag,deployment:v.deployment_id,updated:v.modified_on}
}`)
