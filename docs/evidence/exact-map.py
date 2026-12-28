import numpy as np
b=np.load("gnm_body.npz");o=np.load("oxr.npz");h=np.load("head.npz")
print({k:h[k].shape for k in h.files if h[k].ndim>1 and h[k].size>1000})
print("head and openxr head: same template",np.abs(h["template_vertex_positions"]-o["template_vertex_positions"]).max(),"same triangles",np.array_equal(h["triangles"],o["triangles"]))
gn=[str(x) for x in b["vertex_group_names"]]; hv=np.flatnonzero(b["vertex_groups"][gn.index("head")]>.5)
eb=b["expression_basis"] if "expression_basis" in b.files else b[[k for k in b.files if "expression" in k and "basis" in k][0]]; eh=h[[k for k in h.files if "expression" in k and "basis" in k][0]]
print(eb.shape,eh.shape,"names same",list(b["expression_names"])==list(h["expression_names"]))
A=eb[:,hv].transpose(1,0,2).reshape(len(hv),-1); B=eh.transpose(1,0,2).reshape(eh.shape[1],-1)
print("same order diff",np.abs(A-B).max()) if A.shape==B.shape else None
from scipy.spatial import cKDTree
P=np.random.default_rng(0).normal(size=(A.shape[1],12)); d,k=cKDTree(A@P).query(B@P); mv=np.abs(B).max(1)>1e-6
print("moving head verts",mv.sum(),"unique matches",len(np.unique(k[mv])),"max diff of matched",np.abs(A[k[mv]]-B[mv]).max())
old=np.load("map.npy"); m=old.copy(); m[mv]=hv[k[mv]]; print("differs from nearest-point map on moving verts",(old[mv]!=m[mv]).sum(),"openxr shapes on verts that don't move in head basis (max mm)",np.linalg.norm(o["expression_basis"],axis=2).max(0)[~mv].max()*1000)
sb={tuple(sorted(x)) for x in b["triangles"]}; T=o["triangles"]; tm=T[mv[T].all(1)]; print("triangles kept",sum(tuple(sorted(x)) in sb for x in m[tm]),"of",len(tm)); np.save("map2.npy",m); np.save("mv.npy",mv)
