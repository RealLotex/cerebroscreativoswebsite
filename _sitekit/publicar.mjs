// Ejecutar en un clon limpio de main. No usa credenciales Cloudflare.
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {poster} from './social.mjs'
const input=process.argv[2]?path.resolve(process.argv[2]):null
process.chdir(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'))
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Cordoba'}).format(new Date())
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'))
const entries=fs.readdirSync('_sitekit/notas').map(file=>json('_sitekit/notas/'+file))
const prior=entries.find(n=>n.date===today)
const result=(status,slug)=>console.log(JSON.stringify({status,date:today,commit:git('rev-parse','HEAD'),url:'https://cerebroscreativos.org/blog/'+slug+'/'}))
if(prior){
  for(const name of ['index.html','posteo.txt','posteo.jpg'])assert.ok(fs.statSync('blog/'+prior.slug+'/'+name).size>0)
  result('ya_existe',prior.slug)
  process.exit(0)
}
if(!input){console.log('Sin nota para '+today);process.exit(0)}
const note=json(input)
assert.equal(note.date,today)
assert.ok(typeof note.slug==='string' && /^[a-z0-9-]{3,72}$/.test(note.slug) && !fs.existsSync('blog/'+note.slug))
assert.ok(!entries.some(n=>n.social.trim()===note.social.trim()),'Posteo repetido')
assert.ok(!entries.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,2).some(n=>n.image===note.image),'Elegí una foto que no esté en las últimas dos notas')
const preview=process.argv.includes('--preparar')
assert.equal(git('status','--porcelain'),'','Usá un clon limpio')
if(!preview){
  assert.equal(git('branch','--show-current'),'main')
  assert.ok(/^https:\/\/github.com\/RealLotex\/cerebroscreativoswebsite(\.git)?$/.test(git('remote','get-url','origin')))
  assert.equal(git('ls-remote','origin','refs/heads/main').split(/\s/)[0],git('rev-parse','HEAD'))
}
const file='_sitekit/notas/'+note.slug+'.json'
fs.writeFileSync(file,JSON.stringify(note,null,2)+'\n',{flag:'wx'})
await import('./build.mjs')
await poster(note)
const folder='blog/'+note.slug+'/'
const paths=[file,'index.html','sitemap.xml','blog/index.html','blog/feed.xml',...['index.html','posteo.txt','posteo.jpg'].map(n=>folder+n)]
const changed=git('diff','--name-only').split('\n')
assert.ok(changed.every(f=>paths.includes(f)||/^blog\/[a-z0-9-]+\/index\.html$/.test(f)),changed)
for(const f of changed)if(!paths.includes(f))paths.push(f)
assert.ok(fs.readFileSync('index.html','utf8').includes('/'+folder))
for(const f of paths)assert.ok(fs.statSync(f).size>0)
if(preview){console.log('Validado sin commit ni push');process.exit(0)}
git('add','--',...paths)
git('diff','--cached','--check')
git('commit','-m','Blog · '+today+' · '+note.slug,'--',...paths)
git('push','origin','HEAD:refs/heads/main')
result('en_github',note.slug)
