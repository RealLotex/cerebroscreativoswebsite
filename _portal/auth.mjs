export const hex = bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('')
export async function digest(text){
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))))
}
export const token=()=>hex(crypto.getRandomValues(new Uint8Array(32)))
export const cookie=(value,age)=>'__Host-cc='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age
export async function allow(db,key,max,window){
  const bucket=await digest(key+':'+Math.floor(Date.now()/1000/window))
  const result=await db.prepare('INSERT INTO limits(bucket,hits,expires) VALUES(?,1,unixepoch()+?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits')
    .bind(bucket,window,max).first()
  return !!result
}
