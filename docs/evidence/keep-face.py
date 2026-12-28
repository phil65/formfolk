import numpy as np
b=np.load("gnm_body.npz");o=np.load("oxr.npz");mp=np.load("map.npy");gn=[str(x) for x in b["vertex_group_names"]];g=b["vertex_groups"]
E=o["expression_basis"]; d=np.linalg.norm(E,axis=2).max(0); D=np.zeros(37105); D[mp]=d
for t in(.0005,.001,.002,.004): print("move more than",t*1000,"mm:",int((D>t).sum()))
L=(D>.002); 
for n in("scleras","irises","pupils","upper_lip","lower_lip"): L|=g[gn.index(n)]>.5
teeth=(g[gn.index("upper_teeth_and_gums")]>.5)|(g[gn.index("lower_teeth_and_gums")]>.5)|(g[gn.index("tongue")]>.5)|(g[gn.index("eye_exteriors")]>.5); L&=~teeth
print("locked",L.sum()); L.astype("u1").tofile("lock.bin")
W=b["deformation_rig/skinning_weights"].T; # attributes: positions of a smile + 6 strongest expression shapes' deltas is what matters inside; weights by dominant joint
A=np.zeros((37105,4),"<f4"); 
rng=np.random.default_rng(1); A[:]=W@rng.normal(size=(W.shape[1],4)); A.tofile("attr.bin")
