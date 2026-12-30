# Evidence for the design (2026-12-28)

Quick probes from before the build, not code to take over: `../design.md`, section 3, has what they showed. The Python
ones run with numpy and scipy in a folder that has `gnm_body.npz`, `gnm_head.npz` (as `head.npz`) and
`gnm_openxr_head.npz` (as `oxr.npz`) from huggingface.co/google/gnm-v4, `v4_0/`.

| File | Shows |
| --- | --- |
| `solve.py` | the solver: measures, build as wishes, seed |
| `exact-map.py`, then `map-all-head-vertices.py` | head to body vertices: first those that move, then the rest over the triangles. The rest starts from nearest points within each part, which are exact for eyes, teeth and tongue. The finished map is `scripts/head-to-body.npy` |
| `rig-check.py` | the rig formula of the design against GNM's own code: at most 0.0009 mm apart |
| `keep-face.py`, `simplify.mjs` | 37,105 / 20,087 / 12,571 / 7,552 vertices with the moving face kept |
| `sizes.py` | bytes of model and figure |
| `clip-retarget.ts` | of 2026-12-30, with Bun: recorded and hand-made clips on our figures, and how far their feet slide (`../ideas.md`, "Clips") |
