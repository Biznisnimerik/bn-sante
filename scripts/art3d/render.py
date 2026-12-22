# blender -b -P render.py -- <non,...> <samples> <size> : estidyo Cycles, fon transparan, lonbraj sou atè a
import bpy, sys, math, os, time
a = sys.argv[sys.argv.index('--') + 1:]; here = os.path.dirname(os.path.abspath(__file__))
def lin(h): h = h.lstrip('#'); return [((int(h[i:i+2], 16) / 255 + .055) / 1.055) ** 2.4 if int(h[i:i+2], 16) > 10 else int(h[i:i+2], 16) / 3294 for i in (0, 2, 4)] + [1]
#        koulè, rough, metal, coat, transmission, subsurface
MAT = {'porcelain': ('#f3f6f4', .16, 0, .6, 0, .05), 'white': ('#eef3f0', .38, 0, .15, 0, 0), 'green': ('#0b7a52', .2, 0, .8, 0, 0), 'deep': ('#0a3d2c', .5, 0, 0, 0, 0), 'mint': ('#93dfc1', .22, 0, .7, 0, .08), 'steel': ('#d3d8d6', .14, 1, 0, 0, 0), 'brush': ('#bcc4c0', .34, 1, 0, 0, 0), 'rubber': ('#0a4a35', .42, 0, .2, 0, 0), 'black': ('#141d1a', .5, 0, 0, 0, 0), 'heart': ('#c4142c', .2, 0, 1, 0, .1), 'leaf': ('#2c9558', .42, 0, .2, 0, .1), 'leaf2': ('#1b7443', .42, 0, .2, 0, .1), 'foil': ('#dbe1de', .26, 1, 0, 0, 0), 'glass': ('#ffffff', .01, 0, 0, 1, 0), 'liquid': ('#7fe6bd', .05, 0, .3, .3, 0), 'amber': ('#eaa52f', .22, 0, .7, 0, .05), 'paper': ('#fbfcfb', .8, 0, 0, 0, 0), 'ink': ('#a9beb5', .8, 0, 0, 0, 0), 'red': ('#d8303c', .3, 0, .4, 0, 0)}
def area(sc, loc, size, power, target=(0, 0, 1.2)):
    l = bpy.data.lights.new('a', 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y, l.energy = size[0], size[1], power * .6
    o = bpy.data.objects.new('a', l); o.location = loc; sc.collection.objects.link(o); d = o.location.copy(); d.x -= target[0]; d.y -= target[1]; d.z -= target[2]; o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
for n in a[0].split(','):
    t = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; bpy.ops.import_scene.gltf(filepath=f'{here}/out/{n}.glb')
    for m in bpy.data.materials:
        k = MAT.get(m.name.split('.')[0])
        if not k: continue
        m.use_nodes = True; b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'); i = b.inputs; i['Base Color'].default_value = lin(k[0]); i['Roughness'].default_value = k[1]; i['Metallic'].default_value = k[2]; i['Coat Weight'].default_value = k[3]; i['Coat Roughness'].default_value = .04; i['Transmission Weight'].default_value = k[4]; i['Subsurface Weight'].default_value = k[5]; i['Subsurface Scale'].default_value = .15; i['IOR'].default_value = 1.45
    bpy.ops.mesh.primitive_plane_add(size=40); bpy.context.object.is_shadow_catcher = True
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (.93, 1, .97, 1); bg.inputs[1].default_value = .4
    area(sc, (-4.5, -4, 6.5), (4, 4), 520); area(sc, (5, -2.5, 4), (1.4, 5), 210); area(sc, (1, 5.5, 5), (6, 2), 330); area(sc, (0, -7, 1.2), (5, 1), 40)
    c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(c); sc.camera = c; c.location = (0, -11.2, 3.5); c.data.sensor_width = 36; c.data.angle = math.radians(24); v = c.location.copy(); v.z -= 1.32; c.rotation_euler = v.to_track_quat('Z', 'Y').to_euler()
    r = sc.render; r.engine = 'CYCLES'; r.film_transparent = True; r.resolution_x = r.resolution_y = int(a[2]); r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'; r.filepath = f'{here}/out/{n}.png'; r.threads_mode = 'FIXED'; r.threads = 3
    sc.view_settings.view_transform = 'Standard'; y = sc.cycles; y.device = 'CPU'; y.samples = int(a[1]); y.use_adaptive_sampling = True; y.adaptive_threshold = .03; y.use_denoising = True; y.denoiser = 'OPENIMAGEDENOISE'; y.max_bounces = 8; y.caustics_reflective = y.caustics_refractive = False; y.film_transparent_glass = True
    bpy.ops.render.render(write_still=True); print('FINI', n, round(time.time() - t), 's', flush=True)
