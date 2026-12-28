import numpy as np,gzip,re,sys
b=np.load("gnm_body.npz");o=np.load("oxr.npz");mp=np.load("map.npy");idn=[str(x) for x in b["identity_names"]];V=b["template_vertex_positions"];I=b["vertex_identity_basis"]
gz=lambda a:len(gzip.compress(np.ascontiguousarray(a).tobytes(),9))/1e6
E=np.zeros((68,37105,3),"f4"); E[:,mp]=o["expression_basis"]; W=b["deformation_rig/skinning_weights"].T
pick=[i for i,n in enumerate(idn) if n.startswith("skel") or n.startswith("eyes") or (re.match("body|face",n) and int(n[-3:])<40)]
for f in("full",40000,25000):
    T=b["triangles"] if f=="full" else np.fromfile(f"i{f}.bin","<u4").reshape(-1,3); u,inv=np.unique(T,return_inverse=True); n=len(u)
    q=(I[pick][:,u]/5e-5).round().astype("<i2"); e=(E[:,u]/5e-5).round().astype("<i2"); k=np.argsort(-W[u],1)[:,:4]; w=(np.take_along_axis(W[u],k,1)*255).round().astype("u1"); rest=gz(V[u].astype("<f4"))+gz(inv.astype("<u2"))+gz(k.astype("u1"))+gz(w)
    nz=(np.abs(e).max(2)>1).sum(); print(f,n,"verts | model: shapes",round(gz(q),2),"expr",round(gz(e),2),"rest",round(rest,2),"sum MB gz",round(gz(q)+gz(e)+rest,2),"raw shapes MB",q.nbytes//10**6,"| baked figure raw MB: base",round(n*(6+4+8+4+4)/1e6+inv.size*2/1e6,2),"sparse expr pos",round(nz*8/1e6,2),"entries",nz)
