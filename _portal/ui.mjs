// El conector de Cloudflare envía este módulo como tres constantes de texto.
// Este adaptador local mantiene idénticos los recursos de prueba y los del Worker.
import {readFileSync} from 'node:fs'
const text = name=>readFileSync(new URL(name,import.meta.url),'utf8')
export const html=text('./portal.html').replace('<!-- ilustración -->',text('../media/taller.svg'))
export const css=text('./portal.css')
export const js=text('./portal.js')+'\n'+text('./academia.js')
if(process.argv.includes('--bundle'))console.log('export const '+Object.entries({html,css,js}).map(([k,v])=>k+'='+JSON.stringify(v)).join(','))
