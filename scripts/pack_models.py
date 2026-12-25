"""
Pack the KayKit models so the browser never has to request .bin / .glb files.

Why: download-manager extensions (e.g. IDM in Brave/Chrome) intercept requests for
.bin files and "steal" them, so the 3D models fail to load. Embedding the binary data
inside the .gltf (as base64) means only .gltf (JSON) and .png files are requested.

Usage (from the project root):
    python scripts/pack_models.py

- every  public/models/kaykit/**/*.gltf  with an external .bin -> buffer embedded, .bin removed
- characters/Rogue.glb -> characters/Rogue.gltf with only the animations the game uses
"""
import base64
import glob
import json
import os
import struct

ROOT = os.path.join(os.path.dirname(__file__), '..', 'public', 'models', 'kaykit')
KEEP_ANIMS = {'Idle', 'Walking_A', 'Running_A', 'Walking_Backwards', 'Cheer', 'Interact', 'Jump_Idle'}


def data_uri(data: bytes) -> str:
    return 'data:application/octet-stream;base64,' + base64.b64encode(data).decode('ascii')


def embed_gltf(path: str) -> None:
    doc = json.load(open(path, encoding='utf-8'))
    changed = False
    for buf in doc['buffers']:
        uri = buf.get('uri', '')
        if not uri or uri.startswith('data:'):
            continue
        bin_path = os.path.join(os.path.dirname(path), uri)
        buf['uri'] = data_uri(open(bin_path, 'rb').read())
        os.remove(bin_path)
        changed = True
    if changed:
        json.dump(doc, open(path, 'w', encoding='utf-8'), separators=(',', ':'))
        print('embedded', os.path.relpath(path, ROOT))


def read_glb(path: str):
    raw = open(path, 'rb').read()
    magic, _, _ = struct.unpack('<III', raw[:12])
    assert magic == 0x46546C67, 'not a GLB file'
    off = 12
    doc, binary = None, b''
    while off < len(raw):
        length, kind = struct.unpack('<II', raw[off:off + 8])
        chunk = raw[off + 8:off + 8 + length]
        if kind == 0x4E4F534A:
            doc = json.loads(chunk)
        elif kind == 0x004E4942:
            binary = chunk
        off += 8 + length
    return doc, binary


def slim_and_embed(doc: dict, binary: bytes) -> dict:
    """Drop unused animations, then repack only the data that is still referenced."""
    doc['animations'] = [a for a in doc.get('animations', []) if a.get('name') in KEEP_ANIMS]

    used_acc = set()
    for mesh in doc.get('meshes', []):
        for prim in mesh['primitives']:
            used_acc.update(prim['attributes'].values())
            if 'indices' in prim:
                used_acc.add(prim['indices'])
            for target in prim.get('targets', []):
                used_acc.update(target.values())
    for skin in doc.get('skins', []):
        if 'inverseBindMatrices' in skin:
            used_acc.add(skin['inverseBindMatrices'])
    for anim in doc['animations']:
        for s in anim['samplers']:
            used_acc.update((s['input'], s['output']))

    acc_order = sorted(used_acc)
    acc_map = {old: new for new, old in enumerate(acc_order)}
    used_views = {doc['accessors'][a]['bufferView'] for a in acc_order if 'bufferView' in doc['accessors'][a]}
    used_views |= {img['bufferView'] for img in doc.get('images', []) if 'bufferView' in img}
    view_order = sorted(used_views)
    view_map = {old: new for new, old in enumerate(view_order)}

    out = bytearray()
    views = []
    for old in view_order:
        v = dict(doc['bufferViews'][old])
        start = v.get('byteOffset', 0)
        chunk = binary[start:start + v['byteLength']]
        while len(out) % 4:
            out.append(0)
        v['byteOffset'] = len(out)
        v['buffer'] = 0
        out += chunk
        views.append(v)

    accessors = []
    for old in acc_order:
        a = dict(doc['accessors'][old])
        if 'bufferView' in a:
            a['bufferView'] = view_map[a['bufferView']]
        accessors.append(a)

    for mesh in doc.get('meshes', []):
        for prim in mesh['primitives']:
            prim['attributes'] = {k: acc_map[v] for k, v in prim['attributes'].items()}
            if 'indices' in prim:
                prim['indices'] = acc_map[prim['indices']]
            prim['targets'] = [{k: acc_map[v] for k, v in t.items()} for t in prim.get('targets', [])]
            if not prim['targets']:
                del prim['targets']
    for skin in doc.get('skins', []):
        if 'inverseBindMatrices' in skin:
            skin['inverseBindMatrices'] = acc_map[skin['inverseBindMatrices']]
    for anim in doc['animations']:
        for s in anim['samplers']:
            s['input'] = acc_map[s['input']]
            s['output'] = acc_map[s['output']]
    for img in doc.get('images', []):
        if 'bufferView' in img:
            img['bufferView'] = view_map[img['bufferView']]

    doc['accessors'] = accessors
    doc['bufferViews'] = views
    doc['buffers'] = [{'byteLength': len(out), 'uri': data_uri(bytes(out))}]
    return doc


def main():
    for path in glob.glob(os.path.join(ROOT, '**', '*.gltf'), recursive=True):
        embed_gltf(path)
    for glb in glob.glob(os.path.join(ROOT, '**', '*.glb'), recursive=True):
        doc, binary = read_glb(glb)
        before = len(binary)
        doc = slim_and_embed(doc, binary)
        target = glb[:-4] + '.gltf'
        json.dump(doc, open(target, 'w', encoding='utf-8'), separators=(',', ':'))
        os.remove(glb)
        print(f'packed {os.path.relpath(glb, ROOT)} -> {os.path.basename(target)}: '
              f'{before / 1e6:.2f} MB -> {os.path.getsize(target) / 1e6:.2f} MB '
              f'({len(doc["animations"])} animations kept)')


if __name__ == '__main__':
    main()
