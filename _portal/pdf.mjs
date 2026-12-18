// Un PDF A4 horizontal generado solo después de verificar titularidad.
// Fuentes base PDF con WinAnsi para nombres en castellano. Sin recursos externos.
export function certificate({id,student,course,title,issued}){
  const ink='0.055 0.18 0.17',teal='0 0.435 0.365',paper='0.995 0.99 0.966',mint='0.81 0.96 0.89',gold='1 0.76 0.32'
  const cmds=[]
  const rect=(x,y,w,h,c)=>cmds.push(`${c} rg ${x} ${y} ${w} ${h} re f`)
  function text(x,y,str,size,font='B',color=ink,width=686) {
    const clean=str.normalize('NFC').replace(/[–—]/g,'-').replace(/[‘’]/g,"'").replace(/[“”]/g,'"')
    if(/[^\x20-\x7e\xa0-\xff]/.test(clean))throw new Error('Unsupported PDF text')
    const s=clean.replace(/[()\\]/g,'\\$&')
    const len=Array.from(clean).reduce((w,ch)=>w+(/[iljI .,']/i.test(ch)?.29:/[mwMW@]/.test(ch)?.94:/[A-ZÁÉÍÓÚÑ]/.test(ch)?.76:.59),0)
    const fit=Math.min(size,width/len).toFixed(2)
    cmds.push(`BT ${color} rg /${font} ${fit} Tf ${x} ${y} Td (${s}) Tj ET`)
  }
  rect(0,0,842,595,paper)
  rect(0,0,18,595,teal)
  rect(47,40,750,1,teal);rect(47,554,750,1,teal)
  rect(68,484,38,38,teal)
  text(72,495,'cc',26,'B',paper)
  text(117,495,'Cerebros Creativos',20)
  text(619,499,'FORMACIÓN ONLINE',13,'B',teal)
  rect(68,443,55,5,gold)
  text(68,390,title,39,'B',ink,680)
  text(69,339,'Cerebros Creativos certifica que',17,'R')
  text(67,273,student,49,'I',teal,698)
  rect(68,252,690,0.8,'0.67 0.79 0.75')
  text(69,216,'completó la formación en',17,'R')
  text(68,176,course,28)
  const [y,m,d]=issued.split('-')
  text(69,111,'FECHA DE EMISIÓN',10,'B',teal)
  text(69,89,d+'/'+m+'/'+y,15,'R')
  text(270,111,'CÓDIGO DE CERTIFICADO',10,'B',teal)
  text(270,89,id.toUpperCase(),12,'R')
  text(69,57,'Formación no formal   ·   Consultas de autenticidad en contacto@cerebroscreativos.org',10,'R')
  // Sello vectorial.
  const points=Array.from({length:40},(_,i)=>{
    const a=i*Math.PI/20,r=i%2===0?46:39
    return `${(716+r*Math.cos(a)).toFixed(2)} ${(110+r*Math.sin(a)).toFixed(2)} ${i?'l':'m'}`
  })
  cmds.push(`${mint} rg ${teal} RG 1.7 w ${points.join(' ')} h B`)
  cmds.push(`${teal} RG 6 w 1 J 1 j 699 109 m 711 97 l 735 124 l S`)
  const stream=cmds.join('\n')+'\n'
  const objs=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /B 4 0 R /R 5 0 R /I 6 0 R >> >> /Contents 7 0 R >>',
    ...['Helvetica-Bold','Helvetica','Times-Italic'].map(f=>`<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`),
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`
  ]
  let doc='%PDF-1.4\n%âãÏÓ\n'
  let xref='xref\n0 8\n0000000000 65535 f \n'
  objs.forEach((obj,i)=>{
    xref+=String(doc.length).padStart(10,'0')+' 00000 n \n'
    doc+=`${i+1} 0 obj\n${obj}\nendobj\n`
  })
  doc+=xref+`trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n${doc.length}\n%%EOF\n`
  return Uint8Array.from(doc,c=>c.charCodeAt(0))
}
