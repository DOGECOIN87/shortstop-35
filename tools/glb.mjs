// Read a .glb in node: its JSON and any accessor as plain floats (meshopt
// compression and normalised integers undone). Shared by the tools and tests
// that check the page's model fixes against the real file.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { MeshoptDecoder } from '../vendor/jsm/libs/meshopt_decoder.module.js';

export async function readGlb(file) {
  await MeshoptDecoder.ready;
  const glb = fs.readFileSync(file);
  const jsonLen = glb.readUInt32LE(12), gltf = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'));
  const bin = glb.subarray(20 + jsonLen + 8, 20 + jsonLen + 8 + glb.readUInt32LE(20 + jsonLen));
  const view = i => {
    const bv = gltf.bufferViews[i], ext = bv.extensions?.EXT_meshopt_compression;
    if (!ext) return bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
    const out = new Uint8Array(ext.count * ext.byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, ext.count, ext.byteStride, bin.subarray(ext.byteOffset || 0, (ext.byteOffset || 0) + ext.byteLength), ext.mode, ext.filter || 'NONE');
    return out;
  };
  const attr = i => {
    const a = gltf.accessors[i], bv = gltf.bufferViews[a.bufferView], raw = view(a.bufferView);
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const T = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType];
    const stride = (bv.byteStride || n * T.BYTES_PER_ELEMENT) / T.BYTES_PER_ELEMENT;
    const arr = new T(raw.buffer, raw.byteOffset + (a.byteOffset || 0), (a.count - 1) * stride + n);
    const norm = v => !a.normalized ? v : T === Int16Array ? Math.max(v / 32767, -1) : T === Uint16Array ? v / 65535 : T === Int8Array ? Math.max(v / 127, -1) : T === Uint8Array ? v / 255 : v;
    const out = new Float32Array(a.count * n);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = norm(arr[k * stride + c]);
    return out;
  };
  const sha256 = crypto.createHash('sha256').update(glb).digest('hex');
  return { gltf, attr, sha256, bytes: glb.length };
}
