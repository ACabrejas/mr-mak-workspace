"""Blender side of prepare_models.py: one Blender run works through a list of models.

    blender -b --factory-startup --python blender_web_model.py -- <jobs.json> <results.jsonl>

For each job it opens the model (GLB, glTF, FBX, OBJ or .blend), optionally gives untextured
materials the texture files of a folder (Unity naming: _Albedo/_BaseColor, _Normal,
_MetallicSmoothness or _Metallic, _Roughness, _Emission), measures it, writes a web copy
(GLB with Draco-compressed meshes and WebP textures of at most 2048 px) unless the job keeps
the original, and renders a square thumbnail with a transparent background from the same
three-quarter angle the viewer opens on. One JSON line per model goes to <results.jsonl>.
"""
import json
import math
import os
import re
import sys
import time
import traceback

import bpy
from mathutils import Euler, Matrix, Vector

MAX_TEXTURE = 2048
THUMB = 384
FOV = math.radians(40)
# The viewer's opening direction, three.js (x, y, z) = (0.55, 0.32, 1), in Blender's Z-up axes.
VIEW_DIR = Vector((0.55, -1.0, 0.32)).normalized()
# three.js (Y up) to Blender (Z up): x stays, y -> z, z -> -y.
BASIS = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))

SLOTS = [
    ('base', r'(albedo|basecolou?r|base_colou?r|diffuse|colou?r|_col|_bc)$'),   # _BC: textures named T_<piece>_BC
    ('normal', r'(normal|nrm|_n)$'),
    ('metalsmooth', r'(metallicsmoothness|metalsmooth|metallic_smoothness)$'),
    ('metallic', r'(metallic|metalness|_metal)$'),
    ('roughness', r'(roughness|_rough)$'),
    ('emission', r'(emission|emissive|_emit)$'),
]
IMAGE = re.compile(r'\.(png|jpe?g|tga|tiff?|webp|bmp|exr)$', re.I)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def open_model(path, names=None):
    """The visible meshes of a model file; with `names`, only the objects so named (the rest is
    hidden from the thumbnail and left out of the web copy)."""
    ext = os.path.splitext(path)[1].lower()
    if ext == '.blend':
        bpy.ops.wm.open_mainfile(filepath=path)
    elif ext in ('.glb', '.gltf'):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == '.fbx':
        bpy.ops.import_scene.fbx(filepath=path)
    elif ext == '.obj':
        bpy.ops.wm.obj_import(filepath=path)
    else:
        raise ValueError(f'unsupported model type {ext}')
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH' and (o.name in names if names else o.visible_get())]
    if names:
        missing = sorted(set(names) - {o.name for o in meshes})
        if missing:
            raise ValueError(f'no mesh named {", ".join(missing)}')
        for o in bpy.context.scene.objects:
            if o.type == 'MESH' and o not in meshes:
                o.hide_render = True
    if not meshes:
        raise ValueError('the file has no visible mesh')
    return meshes


def texture_sets(folders):
    """{prefix: {slot: path}} from the image files of the given folders."""
    sets = {}
    for folder in folders:
        if not os.path.isdir(folder):
            continue
        for name in sorted(os.listdir(folder)):
            if not IMAGE.search(name):
                continue
            stem = os.path.splitext(name)[0]
            low = stem.lower()
            for slot, pattern in SLOTS:
                m = re.search(pattern, low)
                if m:
                    prefix = stem[:m.start()].rstrip('_- ')
                    sets.setdefault(prefix, {}).setdefault(slot, os.path.join(folder, name))
                    break
    return {p: s for p, s in sets.items() if 'base' in s or 'normal' in s}


def words(text):
    return {w for w in re.split(r'[^a-z0-9]+', re.sub(r'([a-z])([A-Z])', r'\1 \2', text or '').lower()) if len(w) > 2}


def pick_set(sets, material, obj):
    if len(sets) == 1:
        return next(iter(sets.values()))
    wanted = words(material.name) | words(obj.name)
    best = max(sets.items(), key=lambda item: (len(words(item[0]) & wanted), -len(item[0])))
    return best[1]


def base_textured(material):
    """True when the material's base colour comes from an image that loaded. An FBX often names
    texture files that are not beside it (Blender then draws pink), or carries only the normal
    map because the engine adds the colour."""
    if not material.use_nodes:
        return False
    bsdf = next((n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf is None:
        return False

    def upstream(socket, depth=0):
        for link in socket.links:
            node = link.from_node
            if node.type == 'TEX_IMAGE':
                if node.image and node.image.size[0] > 0:
                    return True
            elif depth < 4 and any(upstream(s, depth + 1) for s in node.inputs if s.is_linked):
                return True
        return False
    return upstream(bsdf.inputs['Base Color'])


def load_image(path, colour):
    image = bpy.data.images.load(path, check_existing=True)
    image.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    return image


def metal_rough_image(path):
    """Unity keeps metallic in R and smoothness in A; glTF wants roughness in G, metallic in B."""
    import numpy as np
    src = bpy.data.images.load(path, check_existing=False)
    w, h = src.size
    px = np.empty(w * h * 4, dtype=np.float32)
    src.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    out = np.ones_like(px)
    out[:, 0] = 1.0
    # A map without smoothness in its alpha (all opaque) would read as a mirror: use 0.6 instead.
    out[:, 1] = 0.6 if px[:, 3].min() > 0.99 else 1.0 - px[:, 3]
    out[:, 2] = px[:, 0]
    image = bpy.data.images.new(os.path.basename(path).rsplit('.', 1)[0] + '_gltf', w, h, alpha=False)
    image.colorspace_settings.name = 'Non-Color'
    image.pixels.foreach_set(out.ravel())
    image.pack()
    bpy.data.images.remove(src)
    return image


def apply_textures(meshes, folders):
    sets = texture_sets(folders)
    if not sets:
        return 0
    done = set()
    for obj in meshes:
        if not obj.material_slots:
            obj.data.materials.append(bpy.data.materials.new(obj.name))
        for slot in obj.material_slots:
            mat = slot.material
            if mat is None:
                mat = slot.material = bpy.data.materials.new(obj.name)
            if mat.name in done or base_textured(mat):
                continue
            tex = pick_set(sets, mat, obj)
            if 'base' not in tex:
                continue
            done.add(mat.name)
            mat.use_nodes = True
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            # Start from a clean Principled material: the imported one may hold empty image nodes.
            nodes.clear()
            bsdf = nodes.new('ShaderNodeBsdfPrincipled')
            out = nodes.new('ShaderNodeOutputMaterial')
            links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
            bsdf.inputs['Roughness'].default_value = 0.6

            def image_node(image):
                node = nodes.new('ShaderNodeTexImage')
                node.image = image
                return node
            if 'base' in tex:
                links.new(image_node(load_image(tex['base'], True)).outputs['Color'], bsdf.inputs['Base Color'])
            if 'normal' in tex:
                nm = nodes.new('ShaderNodeNormalMap')
                links.new(image_node(load_image(tex['normal'], False)).outputs['Color'], nm.inputs['Color'])
                links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
            metal = tex.get('metalsmooth') or tex.get('metallic')
            if metal:
                sep = nodes.new('ShaderNodeSeparateColor')
                links.new(image_node(metal_rough_image(metal)).outputs['Color'], sep.inputs['Color'])
                links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
                links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
            elif 'roughness' in tex:
                links.new(image_node(load_image(tex['roughness'], False)).outputs['Color'], bsdf.inputs['Roughness'])
            if 'emission' in tex:
                links.new(image_node(load_image(tex['emission'], True)).outputs['Color'], bsdf.inputs['Emission Color'])
                bsdf.inputs['Emission Strength'].default_value = 1.0
    return len(done)


def shrink_images():
    for image in bpy.data.images:
        if image.size[0] > MAX_TEXTURE or image.size[1] > MAX_TEXTURE:
            scale = MAX_TEXTURE / max(image.size)
            image.scale(max(1, round(image.size[0] * scale)), max(1, round(image.size[1] * scale)))


def measure(meshes):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    tris = verts = 0
    biggest = 0
    for obj in meshes:
        mesh = obj.evaluated_get(depsgraph).to_mesh()
        mesh.calc_loop_triangles()
        tris += len(mesh.loop_triangles)
        verts += len(mesh.vertices)
        obj.evaluated_get(depsgraph).to_mesh_clear()
    for image in bpy.data.images:
        if image.users and image.size[0]:
            biggest = max(biggest, image.size[0], image.size[1])
    return {'triangles': tris, 'vertices': verts, 'textureSize': biggest}


def select_only(objects):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def export_web(meshes, path):
    keep = set(meshes)
    for o in list(meshes):
        p = o.parent
        while p:
            keep.add(p)
            p = p.parent
    for o in bpy.context.scene.objects:
        if o.type == 'ARMATURE' and any(m.find_armature() == o for m in meshes):
            keep.add(o)
    select_only(list(keep))
    shrink_images()
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_apply=True,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
        export_image_format='WEBP', export_image_quality=85, export_animations=False,
        export_cameras=False, export_lights=False, export_yup=True)


def world_box(meshes):
    lo = Vector((math.inf,) * 3)
    hi = Vector((-math.inf,) * 3)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in meshes:
        ev = obj.evaluated_get(depsgraph)
        for corner in ev.bound_box:
            p = ev.matrix_world @ Vector(corner)
            lo = Vector(map(min, lo, p))
            hi = Vector(map(max, hi, p))
    return lo, hi


def render_thumbnail(meshes, rotation, path):
    scene = bpy.context.scene
    if rotation:
        pivot = bpy.data.objects.new('thumb_pivot', None)
        scene.collection.objects.link(pivot)
        roots = {o for o in scene.objects if o.parent is None and o is not pivot}
        for o in roots:
            o.parent = pivot
        # three.js's 'XYZ' order is Rx·Ry·Rz, which is Blender's 'ZYX'.
        r = Euler([math.radians(a or 0) for a in rotation], 'ZYX').to_matrix()
        pivot.matrix_world = (BASIS @ r @ BASIS.inverted()).to_4x4()
        bpy.context.view_layer.update()
    for o in scene.objects:
        if o.type in ('CAMERA', 'LIGHT'):
            o.hide_render = True
    # The frame's shape first: the framing below measures in it.
    scene.render.resolution_x = scene.render.resolution_y = THUMB
    scene.render.resolution_percentage = 100
    lo, hi = world_box(meshes)
    centre = (lo + hi) / 2
    corners = [Vector((x, y, z)) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]
    radius = max((c - centre).length for c in corners) or 1

    cam_data = bpy.data.cameras.new('thumb_cam')
    cam_data.angle = FOV
    cam_data.clip_start = radius * 0.01
    cam_data.clip_end = radius * 100
    cam = bpy.data.objects.new('thumb_cam', cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    dist = radius / math.sin(FOV / 2)
    cam.location = centre + VIEW_DIR * dist
    cam.rotation_euler = (centre - cam.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.view_layer.update()
    # Pull in until the model fills about 86 % of the frame.
    from bpy_extras.object_utils import world_to_camera_view
    for _ in range(3):
        pts = [world_to_camera_view(scene, cam, c) for c in corners]
        span = max(max(abs(p.x - 0.5), abs(p.y - 0.5)) for p in pts) * 2
        if span <= 0:
            break
        dist = max(radius * 1.05, dist * span / 0.86)
        cam.location = centre + VIEW_DIR * dist
        bpy.context.view_layer.update()

    sun = bpy.data.lights.new('thumb_key', 'SUN')
    sun.energy = 3.2
    key = bpy.data.objects.new('thumb_key', sun)
    key.rotation_euler = (Vector((0, 0, 0)) - Vector((6, -5, 8))).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(key)
    rim = bpy.data.lights.new('thumb_rim', 'SUN')
    rim.energy = 1.2
    back = bpy.data.objects.new('thumb_rim', rim)
    back.rotation_euler = (Vector((0, 0, 0)) - Vector((-6, 5, -3))).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(back)
    world = bpy.data.worlds.new('thumb_world')
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (0.42, 0.42, 0.45, 1)
    bg.inputs['Strength'].default_value = 0.9
    scene.world = world

    scene.render.engine = 'BLENDER_EEVEE'
    try:
        scene.eevee.taa_render_samples = 24
    except AttributeError:
        pass
    scene.render.resolution_x = scene.render.resolution_y = THUMB
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in scene.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Filmic'
    scene.render.image_settings.file_format = 'WEBP'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.quality = 82
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def run(job):
    started = time.time()
    reset()
    meshes = open_model(job['file'], job.get('objects'))
    textured = apply_textures(meshes, job.get('textures') or [])
    result = {'id': job['id'], 'ok': True, 'texturedMaterials': textured}
    if job.get('web'):
        shrink_images()
    result.update(measure(meshes))
    if job.get('web'):
        export_web(meshes, job['web'])
        result['bytes'] = os.path.getsize(job['web'])
    if job.get('thumb'):
        render_thumbnail(meshes, job.get('rotation'), job['thumb'])
    result['seconds'] = round(time.time() - started, 1)
    return result


def main():
    args = sys.argv[sys.argv.index('--') + 1:]
    jobs = json.load(open(args[0], encoding='utf-8'))
    with open(args[1], 'a', encoding='utf-8') as out:
        for job in jobs:
            try:
                result = run(job)
            except Exception as error:
                traceback.print_exc()
                result = {'id': job['id'], 'ok': False, 'error': f'{type(error).__name__}: {error}'}
            out.write(json.dumps(result) + '\n')
            out.flush()
            print(f"[models3d] {job['id']}: {'ok' if result['ok'] else result['error']}", flush=True)


main()
