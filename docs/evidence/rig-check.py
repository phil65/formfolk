# The rig formula of ../design.md, section 4, against GNM's own numpy code, for random people and poses.
import sys,numpy as np
from gnm.shape import gnm_numpy
g=gnm_numpy.GNM.from_custom_file(sys.argv[1]); b=np.load(sys.argv[1]); rng=np.random.default_rng(0)
par=b["joint_parent_indices"]; ax=b["bone_aligned_template_joint_orientations"][:,:,2].astype(float); P="deformation_rig/"
W8=b[P+"skinning_weights"].T.astype(float); C=b[P+"control_joint_indices"]; K=b[P+"twist_driver_indices"]; F=b[P+"twist_fractions"].astype(float)
def rot(v):
    a=np.linalg.norm(v); 
    if a<1e-12: return np.eye(3)
    x,y,z=v/a; S=np.array([[0,-z,y],[z,0,-x],[-y,x,0]]); return np.eye(3)+np.sin(a)*S+(1-np.cos(a))*S@S
worst=0
for n in range(5):
    idt=np.zeros(352); m=b["skeletal_pca_mapping"]; idt[:61]=rng.normal(size=61)@m; idt[61:261]=rng.normal(size=200)*.7; ex=rng.normal(size=383)*.3
    wa=rng.normal(size=(64,3))*.35; tr=rng.normal(size=3)*.2
    ba=np.asarray(g.world_aligned_to_bone_aligned_rotations(wa.astype("f4")))
    ref=np.asarray(g(identity=idt.astype("f4"),expression=ex.astype("f4"),rotations=ba,translation=tr.astype("f4")))
    v=b["template_vertex_positions"]+np.tensordot(idt,b["vertex_identity_basis"],1)+np.tensordot(ex,b["expression_basis"],1); J=b["template_joint_positions"]+np.tensordot(idt,b["joint_identity_basis"],1)
    R=[rot(x) for x in wa]; W=[None]*64; pos=np.zeros((64,3))
    for j in range(64):
        p=par[j]
        if p<0: W[j]=R[j]; pos[j]=J[j]+tr
        else: W[j]=W[p]@R[j]; pos[j]=pos[p]+W[p]@(J[j]-J[p])
    out=np.zeros_like(v)
    for d in range(88):
        c,k=C[d],K[d]; D=W[c]
        if k>=0:
            a=np.linalg.norm(wa[k]); q=np.r_[wa[k]/a*np.sin(a/2),np.cos(a/2)]; th=2*np.arctan2(q[:3]@ax[c],q[3]); s=F[d]-(1 if k==c else 0); D=D@rot(ax[c]*s*th)
        out+=W8[:,d:d+1]*((v-J[c])@D.T+pos[c])
    e=np.linalg.norm(out-ref,axis=1).max()*1000; worst=max(worst,e)
print("largest difference to GNM over 5 people and poses: %.4f mm"%worst)
