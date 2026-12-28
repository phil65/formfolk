# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy", "scipy"]
# ///
"""data/body.bin from Google's GNM files: the only place that reads them.

    uv run scripts/data.py --gnm <folder with GNM's files>

The folder has gnm_body.npz and gnm_openxr_head.npz of GNM 4.0 (huggingface.co/google/gnm-v4, v4_0/, Apache 2.0); their
checksums are pinned below. `bun` has to be on the path: the mesh is reduced by meshoptimizer (scripts/simplify.ts).
Writes data/body.bin (docs/internals.md says what is in it) and src/model/names.ts. With --coarse it writes
data/body-coarse.bin instead and nothing else: the same body with about 8,000 vertices.

    uv run --with "etils[enp,epath,epy]" --with jaxtyping --with absl-py --with huggingface_hub \
      --with importlib_resources --with typing_extensions --with typeguard --with immutabledict \
      scripts/data.py --gnm <folder with GNM's files> --reference <clone of google/GNM>

also writes data/posed.json: people in poses as GNM's own numpy code (a clone of github.com/google/GNM) has them.

scripts/head-to-body.npy says which body vertex each vertex of GNM's head model is. It was found once by matching the
383 expression vectors of the moving vertices and walking over shared triangles (docs/evidence/exact-map.py,
map-all-head-vertices.py) and is checked here: every triangle of the head has to be one of the body.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from scipy.spatial import ConvexHull, cKDTree

ROOT = Path(__file__).resolve().parent.parent
SHA = {
    "gnm_body.npz": "262c7a3ff1a3b28926b3b251324a58c465eace7a8d1950c9da28f41db3556353",
    "gnm_openxr_head.npz": "92b12b276fa9612c529ff58ff68847691ba31ec3551f498f8f7e32a5dc544229",
}
STEP = 5e-5  # metres: positions, modes and face shapes are whole numbers of this
CENTRE = np.array([0.0, 0.85, 0.0])
VERTICES = 20_000
# --coarse: about this many vertices, and only what a face shape moves by more than COARSE_MOVED metres stays whole.
COARSE_VERTICES = 8_000
COARSE_MOVED = 8e-3
SOLE = 0.012  # metres: the skin this far over the lowest point of the template is what stands on the floor
GUMS_DEEP = 0.009  # metres: the gums are no nearer than this to the skin of the face
BONE_MODES, BODY_MODES, FACE_MODES = 20, 40, 40
LIMBS = ["torso", "neck", "head", "arm_left", "arm_right", "hand_left", "hand_right", "leg_left", "leg_right",
         "foot_left", "foot_right"]  # fmt: skip
GROUPS = [
    "upper_lip", "lower_lip", "irises", "pupils", "scleras", "teeth", "gums", "tongue", "mouth_sock", "ears",
    "eye_sockets", "hockey_mask", "head", "forehead_region", "left_brow_region", "middle_brow_region",
    "right_brow_region", "left_temple_region", "right_temple_region", "left_orbital_region", "right_orbital_region",
    "nose_region", "left_cheek_region", "right_cheek_region", "left_zygomatic_region", "right_zygomatic_region",
    "upper_lip_region", "lower_lip_region", "chin_region", "left", "right", "feet_bases",
]  # fmt: skip


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def unit(v):
    return v / np.linalg.norm(v)


def simplify(V, T, lock, attributes, target, error):
    """Indices of the triangles left: a subset of the vertices stays, none is moved."""
    with tempfile.TemporaryDirectory() as folder:
        f = Path(folder)
        V.astype("<f4").tofile(f / "v.bin")
        T.astype("<u4").tofile(f / "t.bin")
        lock.astype("u1").tofile(f / "lock.bin")
        attributes.astype("<f4").tofile(f / "attr.bin")
        job = {"target": int(target), "error": error, "attributes": attributes.shape[1], "weight": 0.02}
        (f / "job.json").write_text(json.dumps(job))
        subprocess.run(["bun", str(ROOT / "scripts/simplify.ts"), folder], check=True, capture_output=True, cwd=ROOT)
        return np.fromfile(f / "out.bin", "<u4").reshape(-1, 3)


def pull_gums(V, G) -> np.ndarray:
    """Moves the gums away from the skin where they lie close under it; says which vertices.

    Under the chin's skin the gums are 3 mm deep, and a smile presses that skin in by 5 mm: they showed as a red speck
    below the corner of the mouth, larger on a head that `style` has grown. What the open mouth shows is behind the
    lips and stays.
    """
    gums = np.flatnonzero(G["gums"])
    outer = np.flatnonzero(G["skin"] & G["head"] & ~G["mouth_sock"] & ~G["upper_lip"] & ~G["lower_lip"])
    deep, nearest = cKDTree(V[outer]).query(V[gums])
    close = deep < GUMS_DEEP
    away = V[gums[close]] - V[outer[nearest[close]]]
    V[gums[close]] += away / deep[close, None] * (GUMS_DEEP - deep[close, None])
    return gums[close]


def piece(V, T, mask, lock, attributes, vertices):
    """One component with about `vertices` vertices; None keeps all of it."""
    tri = T[mask[T].all(1)]
    if vertices is None:
        return tri
    ids = np.flatnonzero(mask)
    local = np.full(len(V), -1)
    local[ids] = np.arange(len(ids))
    lo, hi, best = int(vertices), int(vertices * 2.6), None
    for _ in range(7):  # the number of vertices follows the number of triangles: look for it
        target = (lo + hi) // 2
        out = simplify(V[ids], local[tri], lock[ids], attributes[ids], target, 0.05)
        n = len(np.unique(out))
        if best is None or abs(n - vertices) < abs(best[0] - vertices):
            best = (n, out)
        if n > vertices:
            hi = target
        else:
            lo = target
        if abs(n - vertices) < vertices * 0.01:
            break
    return ids[best[1]]


class Mesh:
    """What the script needs of the reduced body: it is rebuilt after the reduction, the functions are the same."""

    def __init__(self, V, T, W64, J, joints):
        self.V, self.T, self.W, self.J, self.joints = V, T, W64, J, joints

    def j(self, name):
        return self.J[self.joints.index(name)]

    def loop(self, mask, point, normal):
        """Where a plane cuts the masked skin: (a, b, t) on edges, the ring nearest to `point`."""
        V = self.V
        tri = self.T[mask[self.T].all(1)]
        side = (V - point) @ normal
        rings: dict[tuple[int, int], int] = {}
        parent: list[int] = []

        def find(x):
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x

        for t in tri:
            cut = []
            for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                if side[a] * side[b] < 0:
                    key = (min(a, b), max(a, b))
                    if key not in rings:
                        rings[key] = len(parent)
                        parent.append(len(parent))
                    cut.append(rings[key])
            for x in cut[1:]:
                parent[find(x)] = find(cut[0])
        keys = list(rings)
        E = np.array(keys)
        t = side[E[:, 0]] / (side[E[:, 0]] - side[E[:, 1]])
        p = V[E[:, 0]] * (1 - t)[:, None] + V[E[:, 1]] * t[:, None]
        root = np.array([find(i) for i in range(len(keys))])
        best = min(set(root), key=lambda r: np.linalg.norm(p[root == r].mean(0) - point))
        keep = root == best
        return E[keep], t[keep], p[keep]


def girth_of(p, u, w):
    hull = ConvexHull(np.c_[p @ u, p @ w]).vertices
    q = p[hull]
    return float(np.linalg.norm(q - np.roll(q, -1, 0), axis=1).sum())


def plane(normal):
    n = unit(np.asarray(normal, float))
    ref = np.array([0.0, 0, 1]) if abs(n[2]) < 0.9 else np.array([1.0, 0, 0])
    u = unit(np.cross(ref, n))
    return n, u, np.cross(n, u)


def limbs_of(m: Mesh, skin):
    """For each vertex: its limb, how far down it (0 to 1) and how far around (0 at the front, towards the left)."""
    names, W = m.joints, m.W
    sets = {
        "torso": ["hips", "spine_1", "spine_2", "spine_3", "left_shoulder", "right_shoulder"],
        "neck": ["neck"],
        "head": ["head", "left_eye", "right_eye"],
    }
    for s in ("left", "right"):
        sets[f"arm_{s}"] = [f"{s}_arm", f"{s}_elbow"]
        sets[f"hand_{s}"] = [n for n in names if n.startswith(f"{s}_hand")]
        sets[f"leg_{s}"] = [f"{s}_leg", f"{s}_knee"]
        sets[f"foot_{s}"] = [f"{s}_foot", f"{s}_toe_base"]
    share = np.stack([W[[names.index(n) for n in sets[limb]]].sum(0) for limb in LIMBS])
    limb = share.argmax(0)
    V = m.V
    along = np.zeros(len(V))
    around = np.zeros(len(V))
    up = np.array([0.0, 1, 0])

    def frame(axis_down):
        u = -unit(axis_down)  # up when the limb hangs
        f = unit(np.array([0.0, 0, 1]) - u[2] * u)
        return u, f, np.cross(u, f)

    def chain(mask, a, b, c):
        """Two bones a-b-c: 0 at a, 0.5 at b, 1 at c."""
        p = V[mask]
        s1 = (p - a) @ (b - a) / ((b - a) @ (b - a))
        s2 = (p - b) @ (c - b) / ((c - b) @ (c - b))
        d1 = np.linalg.norm(p - (a + np.clip(s1, 0, 1)[:, None] * (b - a)), axis=1)
        d2 = np.linalg.norm(p - (b + np.clip(s2, 0, 1)[:, None] * (c - b)), axis=1)
        lower = (d2 < d1) & (s2 > 0)
        along[mask] = np.where(lower, 0.5 + 0.5 * np.clip(s2, 0, 1), 0.5 * np.clip(s1, 0, 1))
        for part, origin, axis in ((~lower, a, b - a), (lower, b, c - b)):
            _, f, left = frame(axis)
            q = p[part] - origin
            angle = np.arctan2(q @ left, q @ f)
            around[np.flatnonzero(mask)[part]] = (angle / (2 * np.pi)) % 1

    crotch = crotch_of(m, skin)
    top = m.j("neck")[1]
    spine = np.array([m.j(n) for n in ("hips", "spine_1", "spine_2", "spine_3", "neck", "head")])
    for name in ("torso", "neck", "head"):
        mask = limb == LIMBS.index(name)
        p = V[mask]
        if name == "torso":
            along[mask] = np.clip((top - p[:, 1]) / (top - V[crotch, 1]), 0, 1)
        elif name == "neck":
            along[mask] = np.clip((m.j("head")[1] - p[:, 1]) / (m.j("head")[1] - top), 0, 1)
        else:
            head_top = V[skin & (limb == LIMBS.index("head"))][:, 1].max()
            along[mask] = np.clip((head_top - p[:, 1]) / (head_top - m.j("head")[1]), 0, 1)
        cz = np.interp(p[:, 1], spine[:, 1], spine[:, 2])
        around[mask] = (np.arctan2(p[:, 0], p[:, 2] - cz) / (2 * np.pi)) % 1
    for s in ("left", "right"):
        chain(limb == LIMBS.index(f"arm_{s}"), m.j(f"{s}_arm"), m.j(f"{s}_elbow"), m.j(f"{s}_hand"))
        chain(limb == LIMBS.index(f"leg_{s}"), m.j(f"{s}_leg"), m.j(f"{s}_knee"), m.j(f"{s}_foot"))
        mask = limb == LIMBS.index(f"hand_{s}")
        a, b = m.j(f"{s}_hand"), m.j(f"{s}_hand_middle_4")
        q = V[mask] - a
        along[mask] = np.clip(q @ (b - a) / ((b - a) @ (b - a)), 0, 1)
        _, f, left = frame(b - a)
        around[mask] = (np.arctan2(q @ left, q @ f) / (2 * np.pi)) % 1
        mask = limb == LIMBS.index(f"foot_{s}")
        z = V[mask][:, 2]
        along[mask] = (z - z.min()) / (z.max() - z.min())
        q = V[mask] - m.j(f"{s}_foot")
        around[mask] = (np.arctan2(q[:, 0], q @ up) / (2 * np.pi)) % 1
    return limb, along, around


def crotch_of(m: Mesh, skin):
    """The lowest point of the trunk between the legs."""
    V = m.V
    mid = skin & (np.abs(V[:, 0]) < 0.004) & (V[:, 1] < m.j("hips")[1]) & (V[:, 1] > m.j("left_knee")[1])
    ids = np.flatnonzero(mid)
    return int(ids[V[ids, 1].argmin()])


def measures_of(m: Mesh, skin, limb, soles):
    """The eleven measures of `Body`, as data: how each is taken on the reduced mesh."""
    V = m.V
    li = LIMBS.index
    arms = np.isin(limb, [li("arm_left"), li("arm_right"), li("hand_left"), li("hand_right")])
    trunk = skin & ~arms & (np.abs(V[:, 0]) < 0.33)
    crotch = crotch_of(m, skin)
    out: dict[str, dict] = {}

    def girth(name, mask, point, normal):
        n, u, w = plane(normal)
        E, t, p = m.loop(mask, np.asarray(point, float), n)
        out[name] = {
            "type": "girth",
            "points": [[int(a), int(b), round(float(x), 5)] for (a, b), x in zip(E, t)],
            "u": [round(float(x), 6) for x in u],
            "w": [round(float(x), 6) for x in w],
            "template": round(girth_of(p, u, w), 4),
        }
        return out[name]["template"]

    def level(y):
        n, u, w = plane([0, 1, 0])
        _, _, p = m.loop(trunk, np.array([0, y, 0.0]), n)
        return girth_of(p, u, w)

    def best(lo, hi, pick):
        ys = np.arange(lo, hi, 0.005)
        return float(ys[pick([level(y) for y in ys])])

    y_chest = best(m.j("spine_3")[1] + 0.02, m.j("left_arm")[1] - 0.07, np.argmax)
    y_waist = best(m.j("spine_1")[1], m.j("spine_2")[1] + 0.03, np.argmin)
    y_hip = best(V[crotch, 1] + 0.02, m.j("hips")[1] + 0.05, np.argmax)
    print(f"  levels: chest {y_chest:.3f} waist {y_waist:.3f} hip {y_hip:.3f} crotch {V[crotch, 1]:.3f}")
    girth("chest", trunk, [0, y_chest, 0], [0, 1, 0])
    girth("underbust", trunk, [0, y_chest - 0.075, 0], [0, 1, 0])
    girth("waist", trunk, [0, y_waist, 0], [0, 1, 0])
    girth("hip", trunk, [0, y_hip, 0], [0, 1, 0])
    a, b = m.j("neck"), m.j("head")
    near = skin & (np.linalg.norm(V - (a + 0.5 * (b - a)), axis=1) < 0.12)
    girth("neck", near, a + 0.45 * (b - a), b - a)
    a, b = m.j("left_arm"), m.j("left_elbow")
    girth("upperArm", skin & (limb == li("arm_left")), a + 0.5 * (b - a), b - a)
    a, b = m.j("left_leg"), m.j("left_knee")
    girth("thigh", skin & (limb == li("leg_left")), a + 0.3 * (b - a), b - a)

    head = skin & (limb == li("head"))
    tops = np.flatnonzero(head)[np.argsort(-V[head][:, 1])[:12]]
    floor = [int(i) for i in soles]
    out["height"] = {"type": "span", "top": [int(i) for i in tops], "bottom": floor}
    out["inseam"] = {"type": "span", "top": [crotch], "bottom": floor}
    J = m.joints.index
    arm = [[["joint", J(f"left_{a}"), 1.0]] for a in ("arm", "elbow", "hand")]
    out["arm"] = {"type": "path", "segments": [[arm[0], arm[1]], [arm[1], arm[2]]]}
    # Across the upper arms as they hang: between the shoulder joints, and on each side from the bone out to the skin.
    segments = [[[["joint", J("left_arm"), 1.0]], [["joint", J("right_arm"), 1.0]]]]
    for s in ("left", "right"):
        a, b = m.j(f"{s}_arm"), m.j(f"{s}_elbow")
        d = unit(b - a)
        side = np.array([1.0 if s == "left" else -1.0, 0, 0])
        outward = unit(side - (side @ d) * d)
        mask = np.flatnonzero(skin & (limb == li(f"arm_{s}")))
        q = V[mask] - a
        s_along = q @ d
        ring = mask[(s_along > 0.03) & (s_along < 0.09)]
        score = (V[ring] - a) @ outward
        v = int(ring[score.argmax()])
        t = float((V[v] - a) @ d / np.linalg.norm(b - a))
        on_bone = [["joint", J(f"{s}_arm"), 1 - t], ["joint", J(f"{s}_elbow"), t]]
        segments.append([on_bone, [["vertex", v, 1.0]]])
    out["shoulders"] = {"type": "path", "segments": segments}
    return out


def face_of(m: Mesh, lm, groups, skin, limb):
    """Landmarks by name, and each field of `Face` as a sum of coordinates of them."""
    V = m.V
    points: dict[str, list] = {}
    for i, combo in enumerate(lm):
        points[f"f{i}"] = [["vertex", int(v), round(float(w), 4)] for v, w in combo]

    def vertex(name, mask, key):
        ids = np.flatnonzero(mask)
        points[name] = [["vertex", int(ids[np.argmax(key(V[ids]))]), 1.0]]

    head = skin & (limb == LIMBS.index("head"))
    vertex("crown", head, lambda p: p[:, 1])
    vertex("occiput", head & (V[:, 1] > m.j("left_eye")[1] - 0.02) & (V[:, 1] < m.j("left_eye")[1] + 0.03), lambda p: -p[:, 2])
    for s, sign in (("left", 1), ("right", -1)):
        ear = groups["ears"] & (V[:, 0] * sign > 0)
        vertex(f"ear_{s}_top", ear, lambda p: p[:, 1])
        vertex(f"ear_{s}_bottom", ear, lambda p: -p[:, 1])
        vertex(f"ear_{s}_out", ear, lambda p: p[:, 0] * sign)
        cheek = groups[f"{s}_cheek_region"]
        centre = V[cheek].mean(0)
        vertex(f"cheek_{s}", cheek, lambda p: -np.linalg.norm(p - centre, axis=1))
        points[f"eye_{s}"] = [["joint", m.joints.index(f"{s}_eye"), 1.0]]
    mid = np.abs(V[:, 0]) < 0.004
    vertex("hairline", groups["hockey_mask"] & mid, lambda p: p[:, 1])
    vertex("chin_front", groups["chin_region"] & mid, lambda p: p[:, 2])

    X, Y, Z = 0, 1, 2
    fields = {
        "shape.width": [("f15", X, 1), ("f1", X, -1)],
        "shape.length": [("crown", Y, 1), ("f8", Y, -1)],
        "shape.depth": [("f27", Z, 1), ("occiput", Z, -1)],
        "jaw.width": [("f12", X, 1), ("f4", X, -1)],
        "jaw.chin": [("chin_front", Z, 1), ("f33", Z, -1)],
        "jaw.height": [("f57", Y, 1), ("f8", Y, -1)],
        "cheeks.width": [("cheek_left", X, 1), ("cheek_right", X, -1)],
        "cheeks.full": [("cheek_left", Z, 0.5), ("cheek_right", Z, 0.5), ("f15", Z, -0.25), ("f1", Z, -0.25),
                        ("f54", Z, -0.25), ("f48", Z, -0.25)],  # fmt: skip
        "nose.length": [("f27", Y, 1), ("f33", Y, -1)],
        "nose.width": [("f35", X, 1), ("f31", X, -1)],
        "nose.depth": [("f30", Z, 1), ("f31", Z, -0.5), ("f35", Z, -0.5)],
        "mouth.width": [("f54", X, 1), ("f48", X, -1)],
        "mouth.full": [("f51", Y, 1), ("f57", Y, -1)],
        "eyes.size": [("f45", X, 1), ("f42", X, -1), ("f39", X, 1), ("f36", X, -1),
                      ("f43", Y, 0.5), ("f44", Y, 0.5), ("f47", Y, -0.5), ("f46", Y, -0.5),
                      ("f37", Y, 0.5), ("f38", Y, 0.5), ("f41", Y, -0.5), ("f40", Y, -0.5)],  # fmt: skip
        "eyes.apart": [("eye_left", X, 1), ("eye_right", X, -1)],
        "eyes.tilt": [("f45", Y, 1), ("f42", Y, -1), ("f36", Y, 1), ("f39", Y, -1)],
        "brows.height": [("f19", Y, 0.5), ("f24", Y, 0.5), ("f37", Y, -0.25), ("f38", Y, -0.25), ("f43", Y, -0.25),
                         ("f44", Y, -0.25)],  # fmt: skip
        "ears.size": [("ear_left_top", Y, 0.5), ("ear_left_bottom", Y, -0.5), ("ear_right_top", Y, 0.5),
                      ("ear_right_bottom", Y, -0.5), ("ear_left_out", X, 0.5), ("ear_right_out", X, -0.5),
                      ("f16", X, -0.5), ("f0", X, 0.5)],  # fmt: skip
    }
    return points, {k: [[p, a, c] for p, a, c in v] for k, v in fields.items()}


def scalp_of(m: Mesh, groups, skin, limb):
    """Where hair grows: the head's skin behind the face, above the ears' lobes and the nape."""
    V = m.V
    head = skin & groups["head"] & ~groups["hockey_mask"] & ~groups["ears"] & ~groups["mouth_sock"]
    ear_low = V[groups["ears"]][:, 1].min()
    ear_z = V[groups["ears"]][:, 2].mean()
    # Behind the ears the hairline falls to the nape, in front of them it stops at the lobe.
    nape = ear_low - 0.045 * np.clip((ear_z - V[:, 2]) / 0.06, 0, 1) + 0.012
    return head & (V[:, 1] > nape) & (limb != LIMBS.index("torso"))


def top4(W88):
    """Four joints for each vertex, as bytes that add up to 255."""
    k = np.argsort(-W88, axis=0)[:4].T
    w = np.take_along_axis(W88.T, k, 1)
    lost = 1 - w.sum(1)
    w = w / w.sum(1, keepdims=True)
    q = np.floor(w * 255).astype(int)
    rest = 255 - q.sum(1)
    order = np.argsort(-(w * 255 - q), axis=1)
    for i in range(3):
        q[np.arange(len(q)), order[:, i]] += rest > i
    k[q == 0] = 0
    return k.astype("u1"), q.astype("u1"), float(lost.max())


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--gnm", type=Path, required=True)
    ap.add_argument("--reference", type=Path, help="a clone of github.com/google/GNM: also write the test fixture")
    ap.add_argument("--vertices", type=int)
    ap.add_argument("--coarse", action="store_true", help="write data/body-coarse.bin instead: fewer vertices")
    args = ap.parse_args()
    args.vertices = args.vertices or (COARSE_VERTICES if args.coarse else VERTICES)
    for name, want in SHA.items():
        if sha256(args.gnm / name) != want:
            sys.exit(f"{name} is not the file of GNM 4.0 that this script was written for")
    b = np.load(args.gnm / "gnm_body.npz")
    o = np.load(args.gnm / "gnm_openxr_head.npz")
    head_map = np.load(ROOT / "scripts/head-to-body.npy")

    V = b["template_vertex_positions"].astype(float)
    T = b["triangles"].astype(int)
    gn = [str(x) for x in b["vertex_group_names"]]
    G = {n: b["vertex_groups"][i] > 0.5 for i, n in enumerate(gn)}
    joints = [str(x) for x in b["joint_names"]]
    idn = [str(x) for x in b["identity_names"]]
    shapes = [str(x) for x in o["expression_names"]]
    P = "deformation_rig/"
    W88 = b[P + "skinning_weights"].astype(float)
    W64 = b["skinning_weights"].astype(float)
    J = b["template_joint_positions"].astype(float)

    body_triangles = {tuple(sorted(t)) for t in T.tolist()}
    kept = sum(tuple(sorted(head_map[t].tolist())) in body_triangles for t in o["triangles"])
    if kept != len(o["triangles"]) or len(np.unique(head_map)) != len(head_map):
        sys.exit("scripts/head-to-body.npy does not fit these files")
    E = np.zeros((len(shapes), len(V), 3))
    E[:, head_map] = o["expression_basis"]
    moved = np.linalg.norm(E, axis=2).max(0)

    lm = np.loadtxt(ROOT / "scripts/head_sparse_68.txt")
    lm_vertices = head_map[lm[:, 0::2].astype(int)]
    lm_weights = lm[:, 1::2]

    # --- fewer vertices -------------------------------------------------------------------------------------------
    print("reducing the mesh")
    full = Mesh(V, T, W64, J, joints)
    skin = G["skin"]
    limb_full, _, _ = limbs_of(full, skin)
    lock = (moved > (COARSE_MOVED if args.coarse else 1e-3)) | G["upper_lip"] | G["lower_lip"] | G["eye_sockets"] | G["feet_bases"]
    lock[lm_vertices.ravel()] = True
    lock[crotch_of(full, skin)] = True
    # The face's landmarks by place have to stay too.
    points_full, _ = face_of(full, [list(zip(v, w)) for v, w in zip(lm_vertices, lm_weights)], G, skin, limb_full)
    for combo in points_full.values():
        for kind, index, _ in combo:
            if kind == "vertex":
                lock[index] = True
    attributes = W88.T @ np.random.default_rng(1).normal(size=(88, 4))
    eyes = (G["left_eye"] | G["right_eye"]) & G["eye_interiors"]
    teeth = G["upper_teeth_and_gums"] | G["lower_teeth_and_gums"]
    none = np.zeros(len(V), bool)
    # The teeth themselves stay whole: with fewer triangles a smile shows gaps. The gums behind them need few.
    # The coarse body is seen from further away: a third of the teeth, a fifth of the tongue.
    teeth_kept = int(teeth.sum() * 0.3) if args.coarse else int(G["teeth"].sum() + G["gums"].sum() * 0.25)
    tongue_kept = int(G["tongue"].sum() * (0.2 if args.coarse else 0.4))
    fixed = int(eyes.sum() + G["teeth"].sum() + G["gums"].sum() * 0.25 + G["tongue"].sum() * 0.4)
    if args.coarse:
        fixed = int(eyes.sum()) + teeth_kept + tongue_kept
    pieces = [
        ("skin", piece(V, T, skin, lock, attributes, args.vertices - fixed)),
        ("eyes", piece(V, T, eyes, none, attributes, None)),
        ("teeth", piece(V, T, teeth, none if args.coarse else G["teeth"], attributes, teeth_kept)),
        ("tongue", piece(V, T, G["tongue"], none, attributes, tongue_kept)),
    ]
    order: list[int] = []
    parts = []
    triangles = []
    for name, tri in pieces:
        ids = np.unique(tri)
        ids = np.concatenate([ids[moved[ids] > STEP / 2], ids[moved[ids] <= STEP / 2]])
        parts.append({
            "name": name,
            "start": len(order),
            "count": len(ids),
            "moving": int((moved[ids] > STEP / 2).sum()),
            "indexStart": sum(len(t) for t in triangles) * 3,
            "indexCount": len(tri) * 3,
        })  # fmt: skip
        order += ids.tolist()
        triangles.append(tri)
    keep = np.array(order)
    new = np.full(len(V), -1)
    new[keep] = np.arange(len(keep))
    T2 = new[np.concatenate(triangles)]
    assert T2.min() >= 0
    n = len(keep)
    print("  vertices", n, {p["name"]: (p["count"], p["moving"]) for p in parts}, "triangles", len(T2))
    V2 = V[keep].copy()
    G2 = {name: mask[keep] for name, mask in G.items()}
    pulled = pull_gums(V2, G2)
    m = Mesh(V2, T2, W64[:, keep], J, joints)
    skin2 = G2["skin"]

    # --- shape modes ----------------------------------------------------------------------------------------------
    I = b["vertex_identity_basis"]
    JI = b["joint_identity_basis"].astype(float)
    sk = [i for i, x in enumerate(idn) if x.startswith("skel")]
    left = [i for i in sk if idn[i].startswith("skel_left")]
    right = [idn.index(idn[i].replace("left", "right")) for i in left]
    M = b["skeletal_pca_mapping"].astype(float)  # rows are modes, columns bones
    A = M.copy()
    A[:, left] = A[:, right] = (M[:, left] + M[:, right]) / 2
    w, U = np.linalg.eigh(A.T @ A)
    top = np.argsort(-w)[:BONE_MODES]
    bones = (U[:, top] * np.sqrt(w[top])).T
    bones *= np.sign(bones[np.arange(len(bones)), np.abs(bones).argmax(1)])[:, None]  # a sign that does not depend on LAPACK
    print(f"  {BONE_MODES} symmetric bone modes keep {w[top].sum() / w.sum():.4f} of the variance")
    pick = lambda prefix, count: [idn.index(f"{prefix}_{i:03d}") for i in range(count)]
    body, face, eye = pick("body", BODY_MODES), pick("face", FACE_MODES), pick("eyes", 3)
    mode_names = (
        [f"bone_{i:02d}" for i in range(BONE_MODES)]
        + [f"body_{i:02d}" for i in range(BODY_MODES)]
        + [f"face_{i:02d}" for i in range(FACE_MODES)]
        + [f"eyes_{i}" for i in range(3)]
    )
    Ik = I[:, keep].astype(float)
    modes = np.concatenate([np.tensordot(bones, Ik[sk], 1), Ik[body], Ik[face], Ik[eye]])
    joint_modes = np.concatenate([np.tensordot(bones, JI[sk], 1), JI[body], JI[face], JI[eye]])
    # GNM's own coefficients for each mode, for the reference.
    to_gnm = np.zeros((len(mode_names), len(idn)))
    to_gnm[:BONE_MODES, sk] = bones
    for row, col in enumerate(body + face + eye):
        to_gnm[BONE_MODES + row, col] = 1

    # --- skin weights, rig ------------------------------------------------------------------------------------------
    skin_joints, skin_weights, lost = top4(W88[:, keep])
    print(f"  four joints per vertex lose at most {lost:.3f} of a vertex's weight")
    limb, along, around = limbs_of(m, skin2)
    scalp = scalp_of(m, G2, skin2, limb)
    G2["scalp"] = scalp
    # What can touch the floor: GNM's own group of the soles misses the lowest vertices by 2 mm.
    soles = np.flatnonzero(skin2 & (V2[:, 1] < V2[skin2, 1].min() + SOLE))
    measures = measures_of(m, skin2, limb, soles)
    lm2 = [[(int(new[v]), float(x)) for v, x in zip(vs, ws)] for vs, ws in zip(lm_vertices, lm_weights)]
    points, fields = face_of(m, lm2, G2, skin2, limb)
    print("  template:", {k: v.get("template") for k, v in measures.items() if "template" in v})

    # --- blocks -------------------------------------------------------------------------------------------------------
    blocks: list[tuple[str, np.ndarray]] = []
    q = lambda a: np.round(np.asarray(a) / STEP).astype("<i2")
    assert np.abs((V2 - CENTRE) / STEP).max() < 32767 and np.abs(modes / STEP).max() < 32767
    blocks.append(("positions", q(V2 - CENTRE)))
    blocks.append(("index", T2.astype("<u2")))
    blocks.append(("modes", q(modes)))
    blocks.append(("jointModes", joint_modes.astype("<f4")))
    blocks.append(("joints", J.astype("<f4")))
    blocks.append(("axes", b["bone_aligned_template_joint_orientations"][:, :, 2].astype("<f4")))
    blocks.append(("skinJoints", skin_joints))
    blocks.append(("skinWeights", skin_weights))
    shape_table = []
    shape_vertices, shape_deltas = [], []
    Ek = q(E[:, keep])
    for i in range(len(shapes)):
        ids = np.flatnonzero(np.abs(Ek[i]).max(1) > 0)
        shape_table.append([sum(len(x) for x in shape_vertices), len(ids)])
        shape_vertices.append(ids.astype("<u2"))
        shape_deltas.append(Ek[i][ids])
    blocks.append(("shapeVertices", np.concatenate(shape_vertices)))
    blocks.append(("shapeDeltas", np.concatenate(shape_deltas)))
    group_names = [g for g in GROUPS if g in G2] + ["scalp"]
    blocks.append(("groups", np.stack([G2[g] for g in group_names]).astype("u1")))
    blocks.append(("limb", limb.astype("u1")))
    blocks.append(("along", np.round(along * 65535).astype("<u2")))
    blocks.append(("around", np.round(around * 65535).astype("<u2")))

    table = {}
    offset = 0
    payload = bytearray()
    for name, a in blocks:
        a = np.ascontiguousarray(a)
        table[name] = {"type": a.dtype.name, "offset": offset, "count": int(a.size)}
        payload += a.tobytes()
        payload += b"\0" * (-len(payload) % 4)
        offset = len(payload)
    header = {
        "source": "GNM Body 4.0 (preview), Google LLC, Apache 2.0",
        "step": STEP,
        "centre": CENTRE.tolist(),
        "vertices": n,
        "parts": parts,
        "joints": joints,
        "parents": b["joint_parent_indices"].tolist(),
        "skinning": {
            "names": [str(x) for x in b[P + "joint_names"]],
            "follows": b[P + "control_joint_indices"].tolist(),
            "driver": b[P + "twist_driver_indices"].tolist(),
            "fraction": [round(float(x), 6) for x in b[P + "twist_fractions"]],
        },
        "modes": mode_names,
        "shapes": shapes,
        "shapeTable": shape_table,
        "groups": group_names,
        "limbs": LIMBS,
        "measures": measures,
        "points": points,
        "fields": fields,
        "blocks": table,
    }
    header["id"] = "gnm4-" + hashlib.sha256(json.dumps(header, sort_keys=True).encode() + payload).hexdigest()[:10]
    text = json.dumps(header, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    raw = b"FFBD" + struct.pack("<II", 1, len(text)) + text + bytes(payload)
    packed = gzip.compress(raw, 9, mtime=0)
    (ROOT / "data").mkdir(exist_ok=True)
    out = "data/body-coarse.bin" if args.coarse else "data/body.bin"
    (ROOT / out).write_bytes(packed)
    print(f"{out}: {len(packed) / 1e6:.2f} MB ({len(raw) / 1e6:.1f} MB unpacked), id {header['id']}")
    if args.coarse:
        return  # the names and the test fixture are those of body.bin

    lines = ["// Written by scripts/data.py with data/body.bin: the names in their order.", ""]
    for const, values in (
        ("JOINTS", joints),
        ("SKINNING_JOINTS", header["skinning"]["names"]),
        ("SHAPES", shapes),
        ("GROUPS", group_names),
        ("LIMBS", LIMBS),
        ("MEASURES", list(measures)),
        ("FACE_FIELDS", list(fields)),
    ):
        # As `bun run fmt` writes it: on one line if it fits into 120 columns, else a name a line.
        short = f"export const {const} = [{', '.join(repr(v) for v in values)}] as const"
        lines += [short, ""] if len(short) <= 120 else [f"export const {const} = [", *(f"  {v!r}," for v in values), "] as const", ""]
    lines += [
        "export type JointName = (typeof JOINTS)[number]",
        "export type ShapeName = (typeof SHAPES)[number]",
        "export type GroupName = (typeof GROUPS)[number]",
        "export type LimbName = (typeof LIMBS)[number]",
        "export type MeasureName = (typeof MEASURES)[number]",
        "export type FaceField = (typeof FACE_FIELDS)[number]",
        "",
    ]
    (ROOT / "src/model/names.ts").write_text("\n".join(lines))

    if args.reference:
        reference(args, b, keep, pulled, to_gnm, mode_names, joints)


def reference(args, b, keep, pulled, to_gnm, mode_names, joints) -> None:
    """People in poses, as GNM's own code has them: the test of the rig and of what the reduction and rounding cost."""
    sys.path.insert(0, str(args.reference))
    from gnm.shape import gnm_numpy

    g = gnm_numpy.GNM.from_custom_file(str(args.gnm / "gnm_body.npz"))
    rng = np.random.default_rng(7)
    # Not the gums that pull_gums moved: GNM has them elsewhere.
    some = np.sort(rng.choice(np.setdiff1d(np.arange(len(keep)), pulled), 400, replace=False))
    cases = []
    for i in range(6):
        modes = rng.normal(size=len(mode_names)) * (0 if i == 0 else 0.8)
        turns = rng.normal(size=(64, 3)) * (0 if i == 1 else 0.3)
        translation = rng.normal(size=3) * 0.2
        rotations = np.asarray(g.world_aligned_to_bone_aligned_rotations(turns.astype("f4")))
        identity = (modes @ to_gnm).astype("f4")
        posed = np.asarray(g(identity=identity, rotations=rotations, translation=translation.astype("f4")))
        angle = np.linalg.norm(turns, axis=1, keepdims=True)
        quats = np.concatenate([turns / np.maximum(angle, 1e-12) * np.sin(angle / 2), np.cos(angle / 2)], 1)
        cases.append({
            "modes": [round(float(x), 6) for x in modes],
            "turns": [round(float(x), 7) for x in quats.ravel()],
            "root": [round(float(x), 6) for x in translation],
            "vertices": [round(float(x), 6) for x in posed[keep[some]].ravel()],
        })  # fmt: skip
    out = ROOT / "data/posed.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"vertices": some.tolist(), "cases": cases}))
    print(f"{out.relative_to(ROOT)}: {len(cases)} people in poses, {len(some)} vertices each")


if __name__ == "__main__":
    main()
