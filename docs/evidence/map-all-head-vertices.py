import numpy as np
from collections import deque,defaultdict
b=np.load("gnm_body.npz");o=np.load("oxr.npz");m=np.load("map2.npy");mv=np.load("mv.npy"); gn=[str(x) for x in b["vertex_group_names"]]; head=b["vertex_groups"][gn.index("head")]>.5
TB=b["triangles"]; TH=o["triangles"]; TB=TB[head[TB].all(1)]
def edges(T):
    e=defaultdict(list)
    for t in T.tolist():
        for i in range(3): e[(t[i],t[(i+1)%3])].append(t[(i+2)%3])
    return e
eb,eh=edges(TB),edges(TH); M={int(i):int(m[i]) for i in np.flatnonzero(mv)}; bad=0
q=deque(k for k in eh if k[0] in M and k[1] in M); seen=set(q); star=defaultdict(list)
for k in eh: star[k[0]].append(k); star[k[1]].append(k)
while q:
    k=q.popleft(); c=eb.get((M[k[0]],M[k[1]]))
    if not c or len(c)!=1 or len(eh[k])!=1: continue
    x=eh[k][0]
    if x in M: bad+=M[x]!=c[0]; continue
    M[x]=c[0]
    for z in star[x]:
        if z not in seen and z[0] in M and z[1] in M: seen.add(z); q.append(z)
print("mapped",len(M),"of",len(o["template_vertex_positions"]),"unique",len(set(M.values())),"contradictions",bad)
un=[i for i in range(17821) if i not in M]; lab=[str(x) for x in o["vertex_group_names"]]; print("unmapped groups",{n:int((o["vertex_groups"][lab.index(n)][un]>.5).sum()) for n in("left_eye","right_eye","upper_teeth_and_gums","lower_teeth_and_gums","tongue","skin")})
sb={tuple(sorted(x)) for x in TB.tolist()}; ok=sum(tuple(sorted(M[i] for i in t)) in sb for t in TH.tolist() if all(i in M for i in t)); print("triangles kept",ok,"of",len(TH))
f=np.load("map.npy").copy(); 
for k,v in M.items(): f[k]=v
np.save("map3.npy",f); print("all unique with nearest point for the rest",len(np.unique(f)))
sb2=sum(tuple(sorted(f[t].tolist())) in sb for t in TH); print("all triangles kept",sb2,"of",len(TH))
