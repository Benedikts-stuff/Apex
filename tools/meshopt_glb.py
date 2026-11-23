"""Meshopt compression for the packed models (bikes, rider): smaller downloads, same look.

compress(glb_bytes) -> glb_bytes
  Positions to 14 bits, normals to 10, vertex colours to 8 (the baked AO), indices and vertices reordered and encoded with
  EXT_meshopt_compression. js/assets.js decodes it with js/vendor/meshopt_decoder.js (meshoptimizer, MIT).
  A model that is already compressed, or carries texture coordinates (its UVs could be moved to a texture transform the loader
  does not read), is returned unchanged.

Needs Node.js: the work is done by glTF Transform's command line tool, fetched by npx the first time (a pinned version).
"""
import json, os, struct, subprocess, tempfile

GLTF_TRANSFORM = '@gltf-transform/cli@4.1.1'


def _json(glb):
    if glb[:4] != b'glTF': raise ValueError('not a GLB')
    n = struct.unpack('<I', glb[12:16])[0]
    return json.loads(glb[20:20 + n])


def wanted(glb):
    j = _json(glb)
    if 'EXT_meshopt_compression' in (j.get('extensionsUsed') or []): return False
    for m in j.get('meshes', []):
        for p in m['primitives']:
            if any(k.startswith('TEXCOORD') for k in p['attributes']): return False
    return True


def compress(glb):
    if not wanted(glb): return glb
    with tempfile.TemporaryDirectory() as d:
        src, dst = os.path.join(d, 'in.glb'), os.path.join(d, 'out.glb')
        open(src, 'wb').write(glb)
        subprocess.run(['npx', '--yes', GLTF_TRANSFORM, 'meshopt', src, dst, '--level', 'high'], check=True, capture_output=True)
        out = open(dst, 'rb').read()
    return out if len(out) < len(glb) else glb
