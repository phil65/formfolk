import {MeshoptSimplifier as S} from "meshoptimizer"; import fs from "fs"; await S.ready
const rd=(f,C)=>{const b=fs.readFileSync(f);return new C(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))}; const v=rd("v.bin",Float32Array),t=rd("t.bin",Uint32Array),lock=rd("lock.bin",Uint8Array)
const head=rd("head.bin",Uint8Array); const attr=rd("attr.bin",Float32Array)
for(const n of [40000,25000,15000]){const [i,e]=S.simplifyWithAttributes(t,v,3,attr,4,[.02,.02,.02,.02],lock,n*3,0.05,[]); const u=new Set(i); let h=0; for(const x of u) h+=head[x]; console.log(n,"triangles",i.length/3,"vertices",u.size,"in head",h,"error",e); fs.writeFileSync(`i${n}.bin`,Buffer.from(i.buffer,i.byteOffset,i.byteLength))}
