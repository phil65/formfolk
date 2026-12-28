# People from measures: given ones exactly, the build as soft wishes, a seed for variety. Needs gnm_body.npz beside it.
import numpy as np
from scipy.spatial import ConvexHull
b=np.load("gnm_body.npz"); V=b["template_vertex_positions"].astype(float); T=b["triangles"]; I=b["vertex_identity_basis"].astype(float); idn=[str(x) for x in b["identity_names"]]
sk=[i for i,n in enumerate(idn) if n.startswith("skel")]; bo=[i for i,n in enumerate(idn) if n.startswith("body")][:40]
M=b["skeletal_pca_mapping"].astype(float)                    # rows are modes, columns bones
L=[i for i in sk if idn[i].startswith("skel_left")]; R=[idn.index(idn[i].replace("left","right")) for i in L]
A=M.copy(); A[:,L]=A[:,R]=(M[:,L]+M[:,R])/2                  # as long on the left as on the right
w,U=np.linalg.eigh(A.T@A); o=np.argsort(-w)[:20]; modes=(U[:,o]*np.sqrt(w[o])).T   # again standard normal
print("bone variance kept by 20 symmetric modes",(w[o].sum()/w.sum()).round(4),"left/right difference",np.abs(modes[:,L]-modes[:,R]).max())
B=np.concatenate([modes@I[sk].reshape(61,-1),I[bo].reshape(len(bo),-1)])
def ring(y,xmax):
    E=np.unique(np.sort(np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]),1),axis=0); a,c=V[E[:,0]],V[E[:,1]]; h=(a[:,1]-y)*(c[:,1]-y)<0; E,a,c=E[h],a[h],c[h]; t=(y-a[:,1])/(c[:,1]-a[:,1]); p=a+(c-a)*t[:,None]; k=np.abs(p[:,0])<xmax; E,t,p=E[k],t[k],p[k]; u=ConvexHull(p[:,[0,2]]).vertices; return E[u],t[u]
RG=[ring(1.27,.2),ring(1.08,.25),ring(.88,.25)]; N=["height","chest","waist","hip"]
def meas(v):
    r=[np.ptp(v[:,1])]
    for E,t in RG: p=v[E[:,0]]*(1-t)[:,None]+v[E[:,1]]*t[:,None]; r.append(np.linalg.norm(p-np.roll(p,-1,0),axis=1).sum())
    return np.array(r)
BUILD={"woman":[1.629,.947,.861,1.021],"man":[1.756,1.059,.941,1.020]}   # ANSUR II means FROM MEMORY: look them up
SOFT=.03                                                      # metres a wish may be missed by at one deviation
def solve(given,build=None,seed=None):
    q=np.zeros(len(B)) if seed is None else np.random.default_rng(seed).normal(size=len(B))*.6
    want,s=[],[]
    for i,n in enumerate(N):
        if n in given: want.append((i,given[n]));s.append(1e-6)
        elif build: want.append((i,BUILD[build][i]));s.append(SOFT)
    k=[i for i,_ in want]; t=np.array([x for _,x in want]); S=np.diag(np.array(s)**2); p=q.copy()
    for it in range(8):
        v=(V.ravel()+p@B).reshape(-1,3); m=meas(v)
        if not k: break
        J=np.array([(meas(v+(.05*x).reshape(-1,3))-m)/.05 for x in B]).T[k]; n=q+J.T@np.linalg.solve(J@J.T+S,t-m[k]-J@(q-p)); 
        if np.abs(n-p).max()<1e-4: break
        p=n
    return v,m,p,it
if __name__=="__main__":
    print("average",dict(zip(N,meas(V).round(3)))); out=[]
    for a in (({},"woman"),({},"man"),({"height":1.80,"waist":.70},"woman"),({"height":1.68,"waist":.74},"woman",1),({"height":1.68,"waist":.74},"woman",2),({"height":1.68,"waist":.74},"woman",3)):
        v,m,p,it=solve(*a); print(a,"->",m.round(4),"steps",it,"largest mode",np.abs(p).max().round(2)); out.append(v)
    np.save("solved2.npy",np.array(out))
