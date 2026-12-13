"""
Brikstep's "3D to cloth" step, run by Blender without its window:

    blender --background --factory-startup --python cloth.py -- <input> <output.glb> <faces> <keep> <pin> [<body>]

It turns a generated 3D model of a piece of cloth (which has an outside and an inside surface, like
any closed model) into a single-layer mesh that game engines can simulate as cloth:

 1. Import the model (and the body it hangs on, when given).
 2. Voxel remesh: closes holes and overlaps, giving a clean, dense closed surface.
 3. Keep one layer: delete the faces that point the wrong way (see <keep> below) and small loose bits.
 4. QuadriFlow remesh: evenly sized quads, which cloth simulation needs (decimate when it refuses).
 5. Pin: mark the vertices that should not move (where the cloth is attached) in a colour
    attribute "pinned" (white = pinned, black = free), exported as the glTF vertex colour, and in a
    vertex group "pin" for the .blend file saved next to the output.
 6. Unwrap UVs (so the Texturing tab can paint it), export as .glb, and save a .blend.

<keep>: which faces stay.
    outside - those pointing away from the body (when given) or from the model's vertical centre line
              (skirts, dresses, coats, sleeves of a poncho).
    front   - those pointing to the front (Blender's -Y; a flag or banner seen from the front).
    back    - those pointing to the back (Blender's +Y; a cape seen from behind).
<pin>: which vertices are pinned.
    body - those closest to the body (needs <body>), such as a cape's shoulders or a skirt's waistband.
    top  - the top band of the cloth.
    none - none.

The last line printed is "BRIKSTEP_RESULT {json}" with the counts, which Brikstep shows.
"""

import json
import sys

import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def fail(message):
    print("BRIKSTEP_ERROR " + message)
    sys.exit(1)


def arguments():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if len(args) < 5:
        fail("Expected: <input> <output.glb> <faces> <keep> <pin> [<body>]")
    source, output, faces, keep, pin = args[:5]
    body = args[5] if len(args) > 5 and args[5] else None
    if keep not in ("outside", "front", "back"):
        fail("keep must be outside, front or back, not " + keep)
    if pin not in ("body", "top", "none"):
        fail("pin must be body, top or none, not " + pin)
    if pin == "body" and not body:
        fail("Pinning to the body needs a body model.")
    return source, output, max(100, int(faces)), keep, pin, body


def import_model(path):
    """Imports a model file and returns its mesh objects joined into one, with transforms applied."""
    before = set(bpy.data.objects)
    lower = path.lower()
    if lower.endswith((".glb", ".gltf")):
        bpy.ops.import_scene.gltf(filepath=path)
    elif lower.endswith(".obj"):
        bpy.ops.wm.obj_import(filepath=path)
    elif lower.endswith(".fbx"):
        bpy.ops.import_scene.fbx(filepath=path)
    elif lower.endswith(".stl"):
        bpy.ops.wm.stl_import(filepath=path)
    elif lower.endswith(".ply"):
        bpy.ops.wm.ply_import(filepath=path)
    else:
        fail("Cannot read this kind of model: " + path)
    meshes = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    if not meshes:
        fail("The file has no mesh: " + path)
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    # Imported models often hang under empties (glTF does); unparent while keeping the position.
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def make_active(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def bvh_of(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    return tree


def main():
    source, output, faces, keep, pin, body_path = arguments()
    bpy.ops.wm.read_factory_settings(use_empty=True)

    cloth = import_model(source)
    cloth.name = "Cloth"
    body = None
    if body_path:
        body = import_model(body_path)
        body.name = "Body"
    # Work at a size of 100 units and scale back at the end: QuadriFlow refuses any edge shorter
    # than 0.0001 units, and the voxel remesh of a small model (in metres) makes such edges.
    original_size = max(cloth.dimensions)
    if original_size <= 0:
        fail("The model has no size.")
    scale = 100 / original_size
    for obj in (cloth, body):
        if obj:
            make_active(obj)
            obj.scale = (scale, scale, scale)
            bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    size = 100
    body_tree = bvh_of(body) if body else None

    # 2. Voxel remesh, fine enough to keep thin cloth closed (a few voxels across its thickness).
    make_active(cloth)
    cloth.data.remesh_voxel_size = size / 250
    bpy.ops.object.voxel_remesh()
    # 3. Keep one layer, on the dense voxel mesh (its faces follow the surface closely).
    bm = bmesh.new()
    bm.from_mesh(cloth.data)
    bm.normal_update()
    centre = sum((v.co for v in bm.verts), Vector()) / max(1, len(bm.verts))

    def away(face):
        """The direction the kept faces should point to, at this face."""
        at = face.calc_center_median()
        if keep == "front":
            return Vector((0, -1, 0))
        if keep == "back":
            return Vector((0, 1, 0))
        if body_tree:
            nearest = body_tree.find_nearest(at)[0]
            if nearest is not None and (at - nearest).length > 1e-9:
                return (at - nearest).normalized()
        flat = Vector((at.x - centre.x, at.y - centre.y, 0))
        return flat.normalized() if flat.length > 1e-9 else Vector((0, 0, 1))

    # Faces at a steep angle (the rim, where the two layers meet) go too: 0.2 is about 78 degrees.
    drop = [f for f in bm.faces if f.normal.dot(away(f)) < 0.2]
    bmesh.ops.delete(bm, geom=drop, context="FACES")

    # Remove small loose pieces left at the rim: keep pieces of at least 5% of the largest one.
    pieces = []
    unseen = set(bm.faces)
    while unseen:
        start = unseen.pop()
        piece, todo = [start], [start]
        while todo:
            for edge in todo.pop().edges:
                for other in edge.link_faces:
                    if other in unseen:
                        unseen.remove(other)
                        piece.append(other)
                        todo.append(other)
        pieces.append(piece)
    if not pieces:
        fail("No faces were left. Try another 'keep' choice.")
    largest = max(len(p) for p in pieces)
    small = [f for p in pieces if len(p) < largest * 0.05 for f in p]
    bmesh.ops.delete(bm, geom=small, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    # A vertex where two pieces only touch (a "bow tie" at the rim) is not allowed by QuadriFlow:
    # take away the faces around such vertices until none is left.
    for _ in range(10):
        bad = [v for v in bm.verts if v.link_faces and not v.is_manifold and not v.is_boundary]
        bad += [v for v in bm.verts if v.is_boundary and len([e for e in v.link_edges if e.is_boundary]) > 2]
        if not bad:
            break
        bmesh.ops.delete(bm, geom=list({f for v in bad for f in v.link_faces}), context="FACES")
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(cloth.data)
    bm.free()
    cloth.data.update()
    # Merge what is left of very short edges, which QuadriFlow also refuses.
    make_active(cloth)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=0.001)
    bpy.ops.object.mode_set(mode="OBJECT")

    # 4. QuadriFlow: evenly sized quads, keeping the open edge. It may refuse a mesh with only a
    # warning (the mesh then stays as it was), so check the count and decimate instead.
    make_active(cloth)
    before = len(cloth.data.polygons)
    try:
        bpy.ops.object.quadriflow_remesh(target_faces=faces, use_mesh_symmetry=False, use_preserve_sharp=False,
                                         use_preserve_boundary=True, smooth_normals=False, seed=0)
    except RuntimeError as error:
        print("QuadriFlow failed: " + str(error).strip())
    if len(cloth.data.polygons) == before:
        print("QuadriFlow did not remesh; decimating instead (triangles, less even).")
        modifier = cloth.modifiers.new("Decimate", "DECIMATE")
        modifier.ratio = min(1.0, faces / max(1, len(cloth.data.polygons)))
        bpy.ops.object.modifier_apply(modifier=modifier.name)

    # 5. Pin.
    mesh = cloth.data
    pinned = set()
    if pin == "top":
        top = max(v.co.z for v in mesh.vertices)
        height = top - min(v.co.z for v in mesh.vertices)
        pinned = {v.index for v in mesh.vertices if v.co.z >= top - height * 0.03}
    elif pin == "body":
        distances = [(body_tree.find_nearest(v.co)[3] or 0.0) for v in mesh.vertices]
        closest = min(distances)
        pinned = {i for i, d in enumerate(distances) if d <= closest + size * 0.015}
    group = cloth.vertex_groups.new(name="pin")
    if pinned:
        group.add(list(pinned), 1.0, "REPLACE")
    colours = mesh.color_attributes.new(name="pinned", type="FLOAT_COLOR", domain="POINT")
    for v in mesh.vertices:
        value = 1.0 if v.index in pinned else 0.0
        colours.data[v.index].color = (value, value, value, 1.0)
    mesh.color_attributes.active_color = colours

    # 6. Back to the original size; UVs, a two-sided material, export.
    make_active(cloth)
    cloth.scale = (1 / scale, 1 / scale, 1 / scale)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.01)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth()
    material = bpy.data.materials.new("Cloth")
    material.use_backface_culling = False   # exported as a double-sided glTF material
    mesh.materials.clear()
    mesh.materials.append(material)

    if body:
        bpy.data.objects.remove(body, do_unlink=True)
    make_active(cloth)
    bpy.ops.export_scene.gltf(filepath=output, export_format="GLB", use_selection=True,
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False)
    blend = output[:output.rfind(".")] + ".blend" if "." in output else output + ".blend"
    bpy.ops.wm.save_as_mainfile(filepath=blend, check_existing=False)

    print("BRIKSTEP_RESULT " + json.dumps({
        "faces": len(mesh.polygons), "vertices": len(mesh.vertices), "pinned": len(pinned), "blend": blend,
    }))


main()
