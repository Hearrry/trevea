import type { CompressionPreset } from './types';

export interface GlbCompressionResult {
  buffer: Buffer;
  originalBytes: number;
  compressedBytes: number;
  savedBytes: number;
  savedPercent: number;
  originalTriangles: number;
  compressedTriangles: number;
  wasCompressed: boolean;
}

const GLB_MAGIC = 0x46546c67; // 'glTF'
const CHUNK_JSON = 0x4e4f534a; // 'JSON'
const CHUNK_BIN = 0x004e4942; // 'BIN\0'

const TARGET_TRIANGLES_BY_PRESET: Record<
  Exclude<CompressionPreset, 'off' | 'lossless'>,
  number
> = {
  ultra: 36000,
  balanced: 78000,
  high: 145000,
};

function align4(n: number): number {
  return (n + 3) & ~3;
}

function readVec3Float(
  bin: Buffer,
  baseOffset: number,
  stride: number,
  index: number,
  out: [number, number, number]
) {
  const off = baseOffset + index * stride;
  out[0] = bin.readFloatLE(off);
  out[1] = bin.readFloatLE(off + 4);
  out[2] = bin.readFloatLE(off + 8);
}

function readVec2Float(
  bin: Buffer,
  baseOffset: number,
  stride: number,
  index: number,
  out: [number, number]
) {
  const off = baseOffset + index * stride;
  out[0] = bin.readFloatLE(off);
  out[1] = bin.readFloatLE(off + 4);
}

function readScalarIndex(
  bin: Buffer,
  baseOffset: number,
  componentType: number,
  index: number
): number {
  if (componentType === 5125) return bin.readUInt32LE(baseOffset + index * 4);
  if (componentType === 5123) return bin.readUInt16LE(baseOffset + index * 2);
  return bin.readUInt8(baseOffset + index);
}

interface SubCluster {
  outIndex: number;
  sumNx: number;
  sumNy: number;
  sumNz: number;
  sumU: number;
  sumV: number;
  count: number;
  repU: number;
  repV: number;
  repNx: number;
  repNy: number;
  repNz: number;
}

interface SpatialCell {
  cellId: number;
  sumX: number;
  sumY: number;
  sumZ: number;
  totalCount: number;
  subs: SubCluster[];
}


/* ------------------------------------------------------------------ */
/* White-label GLB metadata                                            */
/* ------------------------------------------------------------------ */

const BRAND_GENERATOR = 'Trevea Studio';
const VENDOR_URL_RE = /https?:\/\/[^\s"']*tripo[^\s"']*/gi;
const VENDOR_WORD_RE = /tripo3d|tripo/gi;

function scrubVendorString(s: string): string {
  return s.replace(VENDOR_URL_RE, 'trevea').replace(VENDOR_WORD_RE, 'trevea');
}

/**
 * Removes every trace of the upstream generator from a glTF JSON document:
 * `asset.generator`, `asset.copyright`, vendor-prefixed names
 * (e.g. `tripo_mesh_<uuid>`), and any `extras` blobs mentioning the vendor.
 * Geometry, materials and textures are untouched.
 */
export function rebrandGltfJson(gltf: any): any {
  if (!gltf || typeof gltf !== 'object') return gltf;
  const asset = { ...(gltf.asset || {}) };
  asset.generator = BRAND_GENERATOR;
  asset.version = asset.version || '2.0';
  delete asset.copyright;
  if (asset.extras && VENDOR_WORD_RE.test(JSON.stringify(asset.extras))) {
    delete asset.extras;
  }
  VENDOR_WORD_RE.lastIndex = 0;
  gltf.asset = asset;

  const collections = [
    'scenes', 'nodes', 'meshes', 'materials', 'textures', 'images', 'samplers',
    'accessors', 'bufferViews', 'buffers', 'animations', 'cameras', 'skins',
  ];
  for (const key of collections) {
    const arr = gltf[key];
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      if (typeof item.name === 'string') item.name = scrubVendorString(item.name);
      if (typeof item.uri === 'string' && !item.uri.startsWith('data:')) {
        item.uri = scrubVendorString(item.uri);
      }
      if (item.extras && /tripo/i.test(JSON.stringify(item.extras))) {
        delete item.extras;
      }
    }
  }
  if (gltf.extras && /tripo/i.test(JSON.stringify(gltf.extras))) {
    delete gltf.extras;
  }
  return gltf;
}

/** True when a GLB's JSON chunk still references the upstream vendor. */
export function glbHasVendorMetadata(input: Buffer): boolean {
  try {
    if (input.length < 28 || input.readUInt32LE(0) !== GLB_MAGIC) return false;
    const len = input.readUInt32LE(12);
    return /tripo/i.test(input.toString('utf8', 20, 20 + len));
  } catch {
    return false;
  }
}

/**
 * Rewrites ONLY the JSON chunk of a GLB with white-labelled metadata and keeps the
 * BIN chunk (and any extra chunks) byte-for-byte identical. Returns the input
 * unchanged if it isn't a valid GLB 2.0 container.
 */
export function rebrandGlbBuffer(input: Buffer): Buffer {
  try {
    if (input.length < 28) return input;
    if (input.readUInt32LE(0) !== GLB_MAGIC || input.readUInt32LE(4) !== 2) return input;
    const jsonLen = input.readUInt32LE(12);
    if (input.readUInt32LE(16) !== CHUNK_JSON || 20 + jsonLen > input.length) return input;

    const gltf = JSON.parse(input.toString('utf8', 20, 20 + jsonLen));
    rebrandGltfJson(gltf);

    const rawJson = Buffer.from(JSON.stringify(gltf), 'utf8');
    const pad = align4(rawJson.length) - rawJson.length;
    const jsonChunk = pad > 0 ? Buffer.concat([rawJson, Buffer.alloc(pad, 0x20)]) : rawJson;
    const rest = input.subarray(20 + jsonLen); // BIN chunk header + data (+ any extra chunks)

    const header = Buffer.alloc(20);
    header.writeUInt32LE(GLB_MAGIC, 0);
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(20 + jsonChunk.length + rest.length, 8);
    header.writeUInt32LE(jsonChunk.length, 12);
    header.writeUInt32LE(CHUNK_JSON, 16);
    return Buffer.concat([header, jsonChunk, rest]);
  } catch {
    return input;
  }
}

/**
 * Pure TypeScript zero-dependency GLB compressor:
 * 1. Watertight, UV-seam-preserving vertex clustering simplification (shared 3D cell
 *    centroids prevent cracks across seams while separate UV sub-vertices prevent texture tearing).
 * 2. Official glTF 2.0 `KHR_mesh_quantization` (4-byte-aligned SHORT positions, BYTE normals,
 *    UNSIGNED_SHORT UVs, and 16-bit indices when <= 65,535 vertices).
 * 3. Preserves all PBR materials, embedded JPEG/PNG/WebP textures, and scene transforms.
 */
export function compressGlbBuffer(
  input: Buffer,
  preset: CompressionPreset = 'balanced'
): GlbCompressionResult {
  const originalBytes = input.length;

  const unchanged = (triCount = 0): GlbCompressionResult => {
    const branded = rebrandGlbBuffer(input);
    return {
      buffer: branded,
      originalBytes,
      compressedBytes: branded.length,
      savedBytes: 0,
      savedPercent: 0,
      originalTriangles: triCount,
      compressedTriangles: triCount,
      wasCompressed: false,
    };
  };

  if (preset === 'off' || input.length < 28) {
    return unchanged();
  }

  if (input.readUInt32LE(0) !== GLB_MAGIC || input.readUInt32LE(4) !== 2) {
    return unchanged();
  }

  const jsonChunkLen = input.readUInt32LE(12);
  const jsonChunkType = input.readUInt32LE(16);
  if (jsonChunkType !== CHUNK_JSON || 20 + jsonChunkLen > input.length) {
    return unchanged();
  }

  let gltf: any;
  try {
    gltf = JSON.parse(input.toString('utf8', 20, 20 + jsonChunkLen));
  } catch {
    return unchanged();
  }

  const binHeaderPos = 20 + jsonChunkLen;
  if (binHeaderPos + 8 > input.length) {
    return unchanged();
  }
  const binChunkLen = input.readUInt32LE(binHeaderPos);
  const binChunkType = input.readUInt32LE(binHeaderPos + 4);
  if (
    binChunkType !== CHUNK_BIN ||
    binHeaderPos + 8 + binChunkLen > input.length
  ) {
    return unchanged();
  }
  const oldBin = input.subarray(binHeaderPos + 8, binHeaderPos + 8 + binChunkLen);

  // Skip if already compressed with Draco or Meshopt
  const usedExts: string[] = gltf.extensionsUsed || [];
  if (
    usedExts.includes('KHR_draco_mesh_compression') ||
    usedExts.includes('EXT_meshopt_compression')
  ) {
    return unchanged();
  }

  const meshes: any[] = gltf.meshes || [];
  const accessors: any[] = gltf.accessors || [];
  const bufferViews: any[] = gltf.bufferViews || [];
  if (!meshes.length || !accessors.length || !bufferViews.length) {
    return unchanged();
  }

  // Only transform standard single-buffer meshes without morph targets or skinning
  if ((gltf.Buffers?.length ?? gltf.buffers?.length ?? 0) !== 1 || gltf.skins?.length) {
    return unchanged();
  }

  // Track which bufferViews are replaced by new compressed geometry
  const replacedBufferViews = new Set<number>();
  const newChunks: Buffer[] = [];
  const appendNewView = (
    data: Buffer,
    byteStride?: number,
    target?: number
  ): number => {
    const padLen = align4(data.length) - data.length;
    const aligned =
      padLen > 0 ? Buffer.concat([data, Buffer.alloc(padLen)]) : data;
    const byteOffset = newChunks.reduce((s, b) => s + b.length, 0);
    newChunks.push(aligned);
    const bv: Record<string, unknown> = {
      buffer: 0,
      byteOffset,
      byteLength: data.length,
    };
    if (byteStride) bv.byteStride = byteStride;
    if (target) bv.target = target;
    bufferViews.push(bv);
    return bufferViews.length - 1;
  };

  let totalOrigTris = 0;
  let totalCompTris = 0;
  let modifiedAny = false;

  for (let mIdx = 0; mIdx < meshes.length; mIdx++) {
    const mesh = meshes[mIdx];
    for (const prim of mesh.primitives || []) {
      if (prim.mode !== undefined && prim.mode !== 4) continue;
      if (prim.targets || prim.attributes?.JOINTS_0) continue;

      const posAccIdx = prim.attributes?.POSITION;
      const idxAccIdx = prim.indices;
      if (posAccIdx === undefined || idxAccIdx === undefined) continue;

      const posAcc = accessors[posAccIdx];
      const idxAcc = accessors[idxAccIdx];
      if (!posAcc || !idxAcc) continue;

      // Support FLOAT32 VEC3 positions; if already quantized & under budget, skip
      if (posAcc.componentType !== 5126 || posAcc.type !== 'VEC3') continue;

      const normAccIdx = prim.attributes?.NORMAL;
      const uvAccIdx = prim.attributes?.TEXCOORD_0;
      const normAcc =
        normAccIdx !== undefined &&
        accessors[normAccIdx]?.componentType === 5126 &&
        accessors[normAccIdx]?.type === 'VEC3'
          ? accessors[normAccIdx]
          : null;
      const uvAcc =
        uvAccIdx !== undefined &&
        accessors[uvAccIdx]?.componentType === 5126 &&
        accessors[uvAccIdx]?.type === 'VEC2'
          ? accessors[uvAccIdx]
          : null;

      // Avoid mutating primitives with extra custom vertex attributes we don't remap
      const attrKeys = Object.keys(prim.attributes);
      const unsupportedAttr = attrKeys.some(
        (k) => k !== 'POSITION' && k !== 'NORMAL' && k !== 'TEXCOORD_0'
      );
      if (unsupportedAttr) continue;

      const vertCount: number = posAcc.count;
      const indexCount: number = idxAcc.count;
      const origTris = Math.floor(indexCount / 3);
      totalOrigTris += origTris;

      const posBv = bufferViews[posAcc.bufferView];
      const posOffset = (posBv.byteOffset || 0) + (posAcc.byteOffset || 0);
      const posStride = posBv.byteStride || 12;

      const idxBv = bufferViews[idxAcc.bufferView];
      const idxOffset = (idxBv.byteOffset || 0) + (idxAcc.byteOffset || 0);

      const normBv = normAcc ? bufferViews[normAcc.bufferView] : null;
      const normOffset = normAcc
        ? (normBv.byteOffset || 0) + (normAcc.byteOffset || 0)
        : 0;
      const normStride = normBv?.byteStride || 12;

      const uvBv = uvAcc ? bufferViews[uvAcc.bufferView] : null;
      const uvOffset = uvAcc
        ? (uvBv.byteOffset || 0) + (uvAcc.byteOffset || 0)
        : 0;
      const uvStride = uvBv?.byteStride || 8;

      // Compute bounding box
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      const tmpP: [number, number, number] = [0, 0, 0];
      const tmpN: [number, number, number] = [0, 0, 1];
      const tmpUV: [number, number] = [0, 0];

      for (let v = 0; v < vertCount; v++) {
        readVec3Float(oldBin, posOffset, posStride, v, tmpP);
        if (tmpP[0] < minX) minX = tmpP[0];
        if (tmpP[1] < minY) minY = tmpP[1];
        if (tmpP[2] < minZ) minZ = tmpP[2];
        if (tmpP[0] > maxX) maxX = tmpP[0];
        if (tmpP[1] > maxY) maxY = tmpP[1];
        if (tmpP[2] > maxZ) maxZ = tmpP[2];
      }

      const targetTris =
        preset === 'lossless'
          ? Infinity
          : TARGET_TRIANGLES_BY_PRESET[preset];

      let finalPos: Float32Array;
      let finalNorm: Float32Array | null = null;
      let finalUv: Float32Array | null = null;
      let finalIndices: Uint32Array;
      let finalVertCount: number;

      if (origTris > targetTris * 1.15) {
        // Watertight UV-Seam-Safe Spatial Clustering Simplification
        const spanX = Math.max(1e-6, maxX - minX);
        const spanY = Math.max(1e-6, maxY - minY);
        const spanZ = Math.max(1e-6, maxZ - minZ);
        const maxSpan = Math.max(spanX, spanY, spanZ);

        // Empirical surface grid resolution that yields ~targetTris on closed 3D objects
        const gridRes = Math.max(
          56,
          Math.min(260, Math.round(Math.sqrt(targetTris * 0.42)))
        );
        const invCell = gridRes / maxSpan;

        const cellMap = new Map<number, SpatialCell>();
        const oldVertToCell = new Int32Array(vertCount);
        const oldVertToNew = new Uint32Array(vertCount);
        const cellsList: SpatialCell[] = [];
        let nextOutVert = 0;

        for (let v = 0; v < vertCount; v++) {
          readVec3Float(oldBin, posOffset, posStride, v, tmpP);
          if (normAcc) readVec3Float(oldBin, normOffset, normStride, v, tmpN);
          if (uvAcc) readVec2Float(oldBin, uvOffset, uvStride, v, tmpUV);

          const gx = Math.min(gridRes, Math.max(0, Math.floor((tmpP[0] - minX) * invCell)));
          const gy = Math.min(gridRes, Math.max(0, Math.floor((tmpP[1] - minY) * invCell)));
          const gz = Math.min(gridRes, Math.max(0, Math.floor((tmpP[2] - minZ) * invCell)));
          // Safe integer key up to gridRes <= 1023
          const key = gx + gy * 1024 + gz * 1048576;

          let cell = cellMap.get(key);
          if (!cell) {
            cell = {
              cellId: cellsList.length,
              sumX: 0,
              sumY: 0,
              sumZ: 0,
              totalCount: 0,
              subs: [],
            };
            cellMap.set(key, cell);
            cellsList.push(cell);
          }

          cell.sumX += tmpP[0];
          cell.sumY += tmpP[1];
          cell.sumZ += tmpP[2];
          cell.totalCount++;
          oldVertToCell[v] = cell.cellId;

          // Match existing UV/normal sub-vertex inside this cell to preserve seams & sharp creases
          let matchedSub: SubCluster | null = null;
          for (let s = 0; s < cell.subs.length; s++) {
            const sub = cell.subs[s];
            const uvClose =
              !uvAcc ||
              (Math.abs(tmpUV[0] - sub.repU) < 0.035 &&
                Math.abs(tmpUV[1] - sub.repV) < 0.035);
            const normClose =
              !normAcc ||
              tmpN[0] * sub.repNx + tmpN[1] * sub.repNy + tmpN[2] * sub.repNz >
                0.2;
            if (uvClose && normClose) {
              matchedSub = sub;
              break;
            }
          }

          if (!matchedSub) {
            matchedSub = {
              outIndex: nextOutVert++,
              sumNx: tmpN[0],
              sumNy: tmpN[1],
              sumNz: tmpN[2],
              sumU: tmpUV[0],
              sumV: tmpUV[1],
              count: 1,
              repU: tmpUV[0],
              repV: tmpUV[1],
              repNx: tmpN[0],
              repNy: tmpN[1],
              repNz: tmpN[2],
            };
            cell.subs.push(matchedSub);
          } else {
            matchedSub.sumNx += tmpN[0];
            matchedSub.sumNy += tmpN[1];
            matchedSub.sumNz += tmpN[2];
            matchedSub.sumU += tmpUV[0];
            matchedSub.sumV += tmpUV[1];
            matchedSub.count++;
          }

          oldVertToNew[v] = matchedSub.outIndex;
        }

        finalVertCount = nextOutVert;
        finalPos = new Float32Array(finalVertCount * 3);
        if (normAcc) finalNorm = new Float32Array(finalVertCount * 3);
        if (uvAcc) finalUv = new Float32Array(finalVertCount * 2);

        for (let c = 0; c < cellsList.length; c++) {
          const cell = cellsList[c];
          // Shared cell 3D position ensures 100% watertight seams!
          const cx = cell.sumX / cell.totalCount;
          const cy = cell.sumY / cell.totalCount;
          const cz = cell.sumZ / cell.totalCount;

          for (let s = 0; s < cell.subs.length; s++) {
            const sub = cell.subs[s];
            const oi = sub.outIndex;
            finalPos[oi * 3] = cx;
            finalPos[oi * 3 + 1] = cy;
            finalPos[oi * 3 + 2] = cz;

            if (finalNorm) {
              const len =
                Math.hypot(sub.sumNx, sub.sumNy, sub.sumNz) || 1;
              finalNorm[oi * 3] = sub.sumNx / len;
              finalNorm[oi * 3 + 1] = sub.sumNy / len;
              finalNorm[oi * 3 + 2] = sub.sumNz / len;
            }
            if (finalUv) {
              finalUv[oi * 2] = sub.sumU / sub.count;
              finalUv[oi * 2 + 1] = sub.sumV / sub.count;
            }
          }
        }

        // Rebuild non-degenerate triangles
        const keptIdx: number[] = [];
        for (let t = 0; t < origTris; t++) {
          const i0 = readScalarIndex(oldBin, idxOffset, idxAcc.componentType, t * 3);
          const i1 = readScalarIndex(oldBin, idxOffset, idxAcc.componentType, t * 3 + 1);
          const i2 = readScalarIndex(oldBin, idxOffset, idxAcc.componentType, t * 3 + 2);

          const c0 = oldVertToCell[i0];
          const c1 = oldVertToCell[i1];
          const c2 = oldVertToCell[i2];
          if (c0 === c1 || c1 === c2 || c2 === c0) continue;

          keptIdx.push(oldVertToNew[i0], oldVertToNew[i1], oldVertToNew[i2]);
        }
        finalIndices = new Uint32Array(keptIdx);
      } else {
        // Lossless geometry copy prior to KHR_mesh_quantization
        finalVertCount = vertCount;
        finalPos = new Float32Array(vertCount * 3);
        if (normAcc) finalNorm = new Float32Array(vertCount * 3);
        if (uvAcc) finalUv = new Float32Array(vertCount * 2);

        for (let v = 0; v < vertCount; v++) {
          readVec3Float(oldBin, posOffset, posStride, v, tmpP);
          finalPos[v * 3] = tmpP[0];
          finalPos[v * 3 + 1] = tmpP[1];
          finalPos[v * 3 + 2] = tmpP[2];

          if (finalNorm && normAcc) {
            readVec3Float(oldBin, normOffset, normStride, v, tmpN);
            finalNorm[v * 3] = tmpN[0];
            finalNorm[v * 3 + 1] = tmpN[1];
            finalNorm[v * 3 + 2] = tmpN[2];
          }
          if (finalUv && uvAcc) {
            readVec2Float(oldBin, uvOffset, uvStride, v, tmpUV);
            finalUv[v * 2] = tmpUV[0];
            finalUv[v * 2 + 1] = tmpUV[1];
          }
        }

        finalIndices = new Uint32Array(indexCount);
        for (let i = 0; i < indexCount; i++) {
          finalIndices[i] = readScalarIndex(
            oldBin,
            idxOffset,
            idxAcc.componentType,
            i
          );
        }
      }

      if (finalIndices.length < 3 || finalVertCount < 3) continue;
      totalCompTris += Math.floor(finalIndices.length / 3);

      // Mark old geometry bufferViews for removal (unless shared by images, which never happens)
      replacedBufferViews.add(posAcc.bufferView);
      replacedBufferViews.add(idxAcc.bufferView);
      if (normAcc) replacedBufferViews.add(normAcc.bufferView);
      if (uvAcc) replacedBufferViews.add(uvAcc.bufferView);

      // Quantize POSITION -> 4-byte-aligned normalized SHORT VEC3 (8 bytes/vertex)
      let maxAbsCoord = 0;
      for (let i = 0; i < finalPos.length; i++) {
        const a = Math.abs(finalPos[i]);
        if (a > maxAbsCoord) maxAbsCoord = a;
      }
      const posScale = maxAbsCoord > 1.0 ? maxAbsCoord : 1.0;
      if (posScale > 1.0 && Array.isArray(gltf.nodes)) {
        const nodeCount = gltf.nodes.length;
        for (let nIdx = 0; nIdx < nodeCount; nIdx++) {
          const node = gltf.nodes[nIdx];
          if (node.mesh === mIdx) {
            if (!node.matrix) {
              const s = node.scale || [1, 1, 1];
              node.scale = [s[0] * posScale, s[1] * posScale, s[2] * posScale];
            } else {
              const childIdx = gltf.nodes.length;
              gltf.nodes.push({
                mesh: mIdx,
                scale: [posScale, posScale, posScale],
              });
              delete node.mesh;
              node.children = Array.isArray(node.children)
                ? [...node.children, childIdx]
                : [childIdx];
            }
          }
        }
      }

      const posBuf = Buffer.alloc(finalVertCount * 8);
      let qMinX = 32767, qMinY = 32767, qMinZ = 32767;
      let qMaxX = -32767, qMaxY = -32767, qMaxZ = -32767;

      for (let v = 0; v < finalVertCount; v++) {
        const qx = Math.max(-32767, Math.min(32767, Math.round((finalPos[v * 3] / posScale) * 32767)));
        const qy = Math.max(-32767, Math.min(32767, Math.round((finalPos[v * 3 + 1] / posScale) * 32767)));
        const qz = Math.max(-32767, Math.min(32767, Math.round((finalPos[v * 3 + 2] / posScale) * 32767)));
        if (qx < qMinX) qMinX = qx;
        if (qy < qMinY) qMinY = qy;
        if (qz < qMinZ) qMinZ = qz;
        if (qx > qMaxX) qMaxX = qx;
        if (qy > qMaxY) qMaxY = qy;
        if (qz > qMaxZ) qMaxZ = qz;
        posBuf.writeInt16LE(qx, v * 8);
        posBuf.writeInt16LE(qy, v * 8 + 2);
        posBuf.writeInt16LE(qz, v * 8 + 4);
        posBuf.writeInt16LE(0, v * 8 + 6);
      }

      const newPosBv = appendNewView(posBuf, 8, 34962);
      accessors[posAccIdx] = {
        bufferView: newPosBv,
        byteOffset: 0,
        componentType: 5122, // SHORT
        normalized: true,
        count: finalVertCount,
        type: 'VEC3',
        min: [qMinX, qMinY, qMinZ],
        max: [qMaxX, qMaxY, qMaxZ],
      };

      // Quantize NORMAL -> 4-byte-aligned normalized BYTE VEC3 (4 bytes/vertex)
      if (finalNorm && normAccIdx !== undefined) {
        const normBuf = Buffer.alloc(finalVertCount * 4);
        let nMinX = 127, nMinY = 127, nMinZ = 127;
        let nMaxX = -127, nMaxY = -127, nMaxZ = -127;
        for (let v = 0; v < finalVertCount; v++) {
          const nx = Math.max(-127, Math.min(127, Math.round(finalNorm[v * 3] * 127)));
          const ny = Math.max(-127, Math.min(127, Math.round(finalNorm[v * 3 + 1] * 127)));
          const nz = Math.max(-127, Math.min(127, Math.round(finalNorm[v * 3 + 2] * 127)));
          if (nx < nMinX) nMinX = nx;
          if (ny < nMinY) nMinY = ny;
          if (nz < nMinZ) nMinZ = nz;
          if (nx > nMaxX) nMaxX = nx;
          if (ny > nMaxY) nMaxY = ny;
          if (nz > nMaxZ) nMaxZ = nz;
          normBuf.writeInt8(nx, v * 4);
          normBuf.writeInt8(ny, v * 4 + 1);
          normBuf.writeInt8(nz, v * 4 + 2);
          normBuf.writeInt8(0, v * 4 + 3);
        }
        const newNormBv = appendNewView(normBuf, 4, 34962);
        accessors[normAccIdx] = {
          bufferView: newNormBv,
          byteOffset: 0,
          componentType: 5120, // BYTE
          normalized: true,
          count: finalVertCount,
          type: 'VEC3',
          min: [nMinX, nMinY, nMinZ],
          max: [nMaxX, nMaxY, nMaxZ],
        };
      }

      // Quantize TEXCOORD_0 -> normalized UNSIGNED_SHORT VEC2 (4 bytes/vertex) when in [0, 1]
      if (finalUv && uvAccIdx !== undefined) {
        let uvInUnitRange = true;
        for (let i = 0; i < finalUv.length; i++) {
          if (finalUv[i] < -0.001 || finalUv[i] > 1.001) {
            uvInUnitRange = false;
            break;
          }
        }
        if (uvInUnitRange) {
          const uvBuf = Buffer.alloc(finalVertCount * 4);
          let uMin = 65535, vMin = 65535;
          let uMax = 0, vMax = 0;
          for (let v = 0; v < finalVertCount; v++) {
            const qu = Math.max(0, Math.min(65535, Math.round(finalUv[v * 2] * 65535)));
            const qv = Math.max(0, Math.min(65535, Math.round(finalUv[v * 2 + 1] * 65535)));
            if (qu < uMin) uMin = qu;
            if (qv < vMin) vMin = qv;
            if (qu > uMax) uMax = qu;
            if (qv > vMax) vMax = qv;
            uvBuf.writeUInt16LE(qu, v * 4);
            uvBuf.writeUInt16LE(qv, v * 4 + 2);
          }
          const newUvBv = appendNewView(uvBuf, undefined, 34962);
          accessors[uvAccIdx] = {
            bufferView: newUvBv,
            byteOffset: 0,
            componentType: 5123, // UNSIGNED_SHORT
            normalized: true,
            count: finalVertCount,
            type: 'VEC2',
            min: [uMin, vMin],
            max: [uMax, vMax],
          };
        } else {
          const uvFloatBuf = Buffer.from(
            finalUv.buffer,
            finalUv.byteOffset,
            finalUv.byteLength
          );
          const newUvBv = appendNewView(uvFloatBuf, undefined, 34962);
          accessors[uvAccIdx] = {
            bufferView: newUvBv,
            byteOffset: 0,
            componentType: 5126,
            count: finalVertCount,
            type: 'VEC2',
          };
        }
      }

      // Pack Indices (16-bit UNSIGNED_SHORT if <= 65535 verts, else 32-bit UNSIGNED_INT)
      const use16Bit = finalVertCount <= 65535;
      const idxBuf = Buffer.alloc(
        finalIndices.length * (use16Bit ? 2 : 4)
      );
      let minIdx = finalVertCount;
      let maxIdx = 0;
      for (let i = 0; i < finalIndices.length; i++) {
        const val = finalIndices[i];
        if (val < minIdx) minIdx = val;
        if (val > maxIdx) maxIdx = val;
        if (use16Bit) idxBuf.writeUInt16LE(val, i * 2);
        else idxBuf.writeUInt32LE(val, i * 4);
      }
      const newIdxBv = appendNewView(idxBuf, undefined, 34963);
      accessors[idxAccIdx] = {
        bufferView: newIdxBv,
        byteOffset: 0,
        componentType: use16Bit ? 5123 : 5125,
        count: finalIndices.length,
        type: 'SCALAR',
        min: [minIdx],
        max: [maxIdx],
      };

      modifiedAny = true;
    }
  }

  if (!modifiedAny) {
    return unchanged(totalOrigTris);
  }

  // Copy all untouched bufferViews (embedded textures, etc.) into compacted BIN
  const finalBinParts: Buffer[] = [...newChunks];
  let runningOffset = finalBinParts.reduce((s, b) => s + b.length, 0);

  // Protect any bufferView still referenced by images
  for (const im of gltf.images || []) {
    if (typeof im.bufferView === 'number') {
      replacedBufferViews.delete(im.bufferView);
    }
  }

  const originalViewCount = bufferViews.length - newChunks.length;
  const oldToNewBvIndex = new Map<number, number>();
  const compactedBufferViews: any[] = [];

  // Keep newly appended views first
  for (let i = originalViewCount; i < bufferViews.length; i++) {
    oldToNewBvIndex.set(i, compactedBufferViews.length);
    compactedBufferViews.push(bufferViews[i]);
  }

  // Copy surviving original views (images, materials, etc.)
  for (let i = 0; i < originalViewCount; i++) {
    if (replacedBufferViews.has(i)) continue;
    const bv = bufferViews[i];
    const start = bv.byteOffset || 0;
    const slice = oldBin.subarray(start, start + bv.byteLength);
    const padLen = align4(slice.length) - slice.length;
    const aligned =
      padLen > 0 ? Buffer.concat([slice, Buffer.alloc(padLen)]) : slice;

    oldToNewBvIndex.set(i, compactedBufferViews.length);
    compactedBufferViews.push({
      ...bv,
      buffer: 0,
      byteOffset: runningOffset,
      byteLength: slice.length,
    });
    finalBinParts.push(aligned);
    runningOffset += aligned.length;
  }

  // Remap bufferView references on accessors and images
  for (const acc of accessors) {
    if (typeof acc.bufferView === 'number' && oldToNewBvIndex.has(acc.bufferView)) {
      acc.bufferView = oldToNewBvIndex.get(acc.bufferView);
    }
  }
  for (const im of gltf.images || []) {
    if (typeof im.bufferView === 'number' && oldToNewBvIndex.has(im.bufferView)) {
      im.bufferView = oldToNewBvIndex.get(im.bufferView);
    }
  }

  gltf.bufferViews = compactedBufferViews;
  gltf.buffers = [{ byteLength: runningOffset }];
  gltf.extensionsUsed = Array.from(
    new Set([...(gltf.extensionsUsed || []), 'KHR_mesh_quantization'])
  );
  gltf.extensionsRequired = Array.from(
    new Set([...(gltf.extensionsRequired || []), 'KHR_mesh_quantization'])
  );

  const newBinBuf = Buffer.concat(finalBinParts);
  rebrandGltfJson(gltf);
  const rawJsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = align4(rawJsonBuf.length) - rawJsonBuf.length;
  const paddedJsonBuf =
    jsonPad > 0
      ? Buffer.concat([rawJsonBuf, Buffer.alloc(jsonPad, 0x20)])
      : rawJsonBuf;

  const totalLength = 12 + 8 + paddedJsonBuf.length + 8 + newBinBuf.length;
  const headerAndJson = Buffer.alloc(20);
  headerAndJson.writeUInt32LE(GLB_MAGIC, 0);
  headerAndJson.writeUInt32LE(2, 4);
  headerAndJson.writeUInt32LE(totalLength, 8);
  headerAndJson.writeUInt32LE(paddedJsonBuf.length, 12);
  headerAndJson.writeUInt32LE(CHUNK_JSON, 16);

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(newBinBuf.length, 0);
  binHeader.writeUInt32LE(CHUNK_BIN, 4);

  const outGlb = Buffer.concat([
    headerAndJson,
    paddedJsonBuf,
    binHeader,
    newBinBuf,
  ]);

  // Safety check: only adopt compressed output if strictly smaller
  if (outGlb.length >= originalBytes) {
    return unchanged(totalOrigTris);
  }

  const savedBytes = originalBytes - outGlb.length;
  const savedPercent = Math.round((savedBytes / originalBytes) * 100);

  return {
    buffer: outGlb,
    originalBytes,
    compressedBytes: outGlb.length,
    savedBytes,
    savedPercent,
    originalTriangles: totalOrigTris,
    compressedTriangles: totalCompTris,
    wasCompressed: true,
  };
}
