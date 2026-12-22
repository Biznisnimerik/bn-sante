# Objè 3D BN Santé

1. `npm i three@0.170 three-mesh-bvh@0.7.8 three-gpu-pathtracer@0.0.23 playwright-core` nan yon dosye ki gen 3 fichye sa yo.
2. `node glb.mjs` : modèl `scene.html` yo tounen `out/<non>.glb`.
3. `blender -b -P render.py -- famasi,klinik 40 560` (Blender 4.5) : `out/<non>.png`, fon transparan.
4. ffmpeg: echèl 512 px, bò yo fonn (alpha * min(1, distans bò / 64 px)) pou lonbraj la pa koupe kare, libwebp 86 nan `public/art/`.
