import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';
import {
  groundHeightAt,
  isInsideHex,
  POOL_CENTER,
  POOL_RADIUS,
} from './terrain';

export interface FloraSystem {
  group: THREE.Group;
  mushroomPerches: THREE.Vector3[];
  update: (elapsed: number, growth: number, windStrength: number, nightFactor: number) => void;
  dispose: () => void;
}

// Module-scope scratch objects to guarantee zero per-frame GC allocations
const _dummy = new THREE.Object3D();
const _pos = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _side = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _rotMat = new THREE.Matrix4();
const _color = new THREE.Color();

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface MossInstanceData {
  x: number;
  y: number;
  z: number;
  rotY: number;
  baseScale: number;
  heightScale: number;
  growthDelay: number;
  phase: number;
}

interface FernFrondDef {
  origin: THREE.Vector3;
  azimuth: number;
  length: number;
  arch: number;
  segments: number;
  growthDelay: number;
  phase: number;
  stemStartIdx: number;
  pinnaStartIdx: number;
}

interface MushroomActor {
  group: THREE.Group;
  capMesh: THREE.Mesh;
  gillMat: THREE.MeshStandardMaterial;
  capMat: THREE.MeshPhysicalMaterial;
  baseScale: number;
  growthDelay: number;
  phase: number;
  glowColor: THREE.Color;
}

/**
 * Builds the procedural temperate rainforest biome inside the Wardian case:
 * - Instanced velvety moss carpet (420 organic tufts with color/scale variation)
 * - 6 composite unfurling fiddlehead ferns (instanced rachis segments + paired pinnae)
 * - 14 composite 3-part bioluminescent mushrooms (LatheGeometry cap, gills, curved stem)
 * - Delicate woodland clover tufts & rising bioluminescent spore motes
 */
export function createFloraSystem(textures: ProceduralTextureSet): FloraSystem {
  const group = new THREE.Group();
  group.name = 'TerrariumFlora';
  const disposables: Array<{ dispose: () => void }> = [];
  const rand = mulberry32(909);

  // =========================================================================
  // 1. INSTANCED VELVET MOSS CARPET (420 sculpted multi-lobe moss cushions)
  // =========================================================================
  const mossGeo = new THREE.DodecahedronGeometry(0.068, 1);
  // Flatten bottom of moss cushion so pivot is cleanly at bottom-center flush with ground
  {
    const pos = mossGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const bump = 1 + 0.18 * Math.sin(x * 38) * Math.cos(z * 38);
      const ny = y < 0 ? y * 0.25 : y * 0.85;
      pos.setXYZ(i, x * bump, (ny + 0.018) * bump, z * bump);
    }
    mossGeo.computeVertexNormals();
  }
  const mossMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.02,
    bumpMap: textures.soilBump,
    bumpScale: 0.015,
  });
  disposables.push(mossGeo, mossMat);

  const mossData: MossInstanceData[] = [];
  let attempts = 0;
  while (mossData.length < 420 && attempts < 2200) {
    attempts++;
    const x = (rand() - 0.5) * 3.7;
    const z = (rand() - 0.5) * 3.7;
    if (!isInsideHex(x, z, 0.14)) continue;

    // Leave the crystalline puddle interior open, cluster lusher along its rim
    const pdx = x - POOL_CENTER.x;
    const pdz = z - POOL_CENTER.y;
    const pDist = Math.sqrt(pdx * pdx + pdz * pdz);
    if (pDist < POOL_RADIUS * 0.98) continue;

    const y = groundHeightAt(x, z);
    mossData.push({
      x,
      y: y - 0.012,
      z,
      rotY: rand() * Math.PI * 2,
      baseScale: 0.65 + rand() * 1.15,
      heightScale: 0.55 + rand() * 0.85,
      growthDelay: rand() * 0.42,
      phase: rand() * Math.PI * 2,
    });
  }

  const mossInstanced = new THREE.InstancedMesh(mossGeo, mossMat, mossData.length);
  mossInstanced.castShadow = true;
  mossInstanced.receiveShadow = true;
  mossInstanced.frustumCulled = false;

  const mossPalette = [0x264f2c, 0x356933, 0x457d39, 0x2c5c34, 0x568b3b];
  for (let i = 0; i < mossData.length; i++) {
    _color.setHex(mossPalette[i % mossPalette.length]);
    _color.offsetHSL((rand() - 0.5) * 0.04, (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.06);
    mossInstanced.setColorAt(i, _color);
  }
  if (mossInstanced.instanceColor) mossInstanced.instanceColor.needsUpdate = true;
  group.add(mossInstanced);

  // =========================================================================
  // 2. COMPOSITE PROCEDURAL UNFURLING FERNS (Logarithmic Fiddlehead Spiral)
  // =========================================================================
  // Custom tapered botanical leaflet (pinna) geometry with pointed tip & midrib crease
  const pinnaShape = new THREE.Shape();
  pinnaShape.moveTo(0, 0);
  pinnaShape.quadraticCurveTo(0.024, 0.045, 0.015, 0.115);
  pinnaShape.quadraticCurveTo(0.004, 0.155, 0, 0.175);
  pinnaShape.quadraticCurveTo(-0.004, 0.155, -0.015, 0.115);
  pinnaShape.quadraticCurveTo(-0.024, 0.045, 0, 0);
  const pinnaGeo = new THREE.ShapeGeometry(pinnaShape, 5);
  // Rotate so leaflet extends along +Z from origin with slight natural V-cup
  pinnaGeo.rotateX(Math.PI / 2);
  {
    const pos = pinnaGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      const droop = -pz * pz * 0.9;
      const crease = Math.abs(px) * 0.25;
      pos.setY(i, droop + crease);
    }
    pinnaGeo.computeVertexNormals();
  }

  const stemSegGeo = new THREE.CylinderGeometry(0.0075, 0.0105, 1, 5);
  stemSegGeo.translate(0, 0.5, 0); // pivot at bottom of segment

  const fernLeafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.54,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const fernStemMat = new THREE.MeshStandardMaterial({
    color: 0x3b612e,
    roughness: 0.72,
    metalness: 0.02,
  });
  disposables.push(pinnaGeo, stemSegGeo, fernLeafMat, fernStemMat);

  const fernClusterSites: Array<{ x: number; z: number; fronds: number; scale: number }> = [
    { x: -0.78, z: -0.68, fronds: 7, scale: 1.15 }, // Hero back-left lush fern
    { x: -1.16, z: 0.34, fronds: 6, scale: 0.95 },  // Mid-left cluster
    { x: 0.92, z: -0.78, fronds: 6, scale: 1.02 },  // Back-right canopy fern
    { x: -0.18, z: -1.18, fronds: 5, scale: 0.92 },  // Rear crest fern
    { x: 1.24, z: 0.56, fronds: 5, scale: 0.78 },   // Front-right border fern
    { x: -0.58, z: 1.08, fronds: 5, scale: 0.74 },  // Front-left accent fern
  ];

  const fronds: FernFrondDef[] = [];
  let totalStemSegs = 0;
  let totalPinnae = 0;
  const segsPerFrond = 11;

  for (let c = 0; c < fernClusterSites.length; c++) {
    const site = fernClusterSites[c];
    const gy = groundHeightAt(site.x, site.z);
    for (let f = 0; f < site.fronds; f++) {
      const azimuth = (f / site.fronds) * Math.PI * 2 + c * 0.7 + (rand() - 0.5) * 0.35;
      const length = (0.72 + rand() * 0.45) * site.scale;
      fronds.push({
        origin: new THREE.Vector3(
          site.x + Math.cos(azimuth) * 0.04,
          gy - 0.02,
          site.z + Math.sin(azimuth) * 0.04
        ),
        azimuth,
        length,
        arch: 0.78 + rand() * 0.48,
        segments: segsPerFrond,
        growthDelay: (f / site.fronds) * 0.25 + rand() * 0.12,
        phase: rand() * Math.PI * 2,
        stemStartIdx: totalStemSegs,
        pinnaStartIdx: totalPinnae,
      });
      totalStemSegs += segsPerFrond;
      totalPinnae += (segsPerFrond - 1) * 2;
    }
  }

  const stemInstanced = new THREE.InstancedMesh(stemSegGeo, fernStemMat, totalStemSegs);
  stemInstanced.castShadow = true;
  stemInstanced.frustumCulled = false;

  const pinnaInstanced = new THREE.InstancedMesh(pinnaGeo, fernLeafMat, totalPinnae);
  pinnaInstanced.castShadow = true;
  pinnaInstanced.receiveShadow = true;
  pinnaInstanced.frustumCulled = false;

  // Color variation from rich emerald base to vibrant chartreuse young tips
  for (let fi = 0; fi < fronds.length; fi++) {
    const fr = fronds[fi];
    const baseHue = 0.31 + (fi % 5) * 0.012;
    for (let s = 1; s < fr.segments; s++) {
      const t = s / (fr.segments - 1);
      _color.setHSL(baseHue - t * 0.03, 0.54 + t * 0.14, 0.22 + t * 0.18);
      const pIdx = fr.pinnaStartIdx + (s - 1) * 2;
      pinnaInstanced.setColorAt(pIdx, _color);
      pinnaInstanced.setColorAt(pIdx + 1, _color);
    }
  }
  if (pinnaInstanced.instanceColor) pinnaInstanced.instanceColor.needsUpdate = true;

  group.add(stemInstanced);
  group.add(pinnaInstanced);

  // =========================================================================
  // 3. COMPOSITE BIOLUMINESCENT TEMPERATE MUSHROOMS (3-Part LatheGeometry)
  // =========================================================================
  const mushroomPerches: THREE.Vector3[] = [];
  const mushrooms: MushroomActor[] = [];

  // Shared LatheGeometry cap (graceful fluted bell dome)
  const capPoints = [
    new THREE.Vector2(0.0, 0.14),
    new THREE.Vector2(0.055, 0.132),
    new THREE.Vector2(0.11, 0.102),
    new THREE.Vector2(0.155, 0.055),
    new THREE.Vector2(0.175, 0.012),
    new THREE.Vector2(0.16, 0.0),
    new THREE.Vector2(0.04, 0.03),
  ];
  const capGeo = new THREE.LatheGeometry(capPoints, 18);

  // Shared ribbed gill underside ring
  const gillGeo = new THREE.ConeGeometry(0.155, 0.045, 16, 1, true);
  gillGeo.rotateX(Math.PI);

  // Shared curved graceful stipe
  const stipeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.018, 0.11, 0.008),
    new THREE.Vector3(0.008, 0.24, -0.006),
    new THREE.Vector3(0, 0.35, 0),
  ]);
  const stipeGeo = new THREE.TubeGeometry(stipeCurve, 10, 0.022, 8, false);
  const stipeMat = new THREE.MeshStandardMaterial({
    color: 0xd9e8e3,
    roughness: 0.78,
    metalness: 0.02,
  });
  disposables.push(capGeo, gillGeo, stipeGeo, stipeMat);

  const mushroomSpecs: Array<{
    x: number;
    z: number;
    scale: number;
    tiltX: number;
    tiltZ: number;
    amber?: boolean;
    delay: number;
  }> = [
    // Primary glowing fairy-ring cluster beside driftwood
    { x: -0.42, z: -0.18, scale: 1.08, tiltX: 0.08, tiltZ: -0.1, delay: 0.05 },
    { x: -0.56, z: -0.04, scale: 0.82, tiltX: -0.1, tiltZ: -0.16, delay: 0.16 },
    { x: -0.28, z: -0.08, scale: 0.65, tiltX: 0.12, tiltZ: 0.14, delay: 0.28 },
    { x: -0.49, z: -0.32, scale: 0.56, tiltX: -0.14, tiltZ: 0.06, delay: 0.38 },
    // Poolside luminous bonnet cluster
    { x: 0.04, z: 0.22, scale: 0.92, tiltX: 0.06, tiltZ: 0.12, delay: 0.1 },
    { x: -0.08, z: 0.34, scale: 0.68, tiltX: -0.12, tiltZ: 0.15, delay: 0.22 },
    { x: 0.16, z: 0.12, scale: 0.54, tiltX: 0.16, tiltZ: -0.08, delay: 0.34 },
    // Warm amber honey-cap cluster near right rear stones
    { x: 0.74, z: -0.36, scale: 1.0, tiltX: -0.06, tiltZ: 0.09, amber: true, delay: 0.12 },
    { x: 0.88, z: -0.25, scale: 0.74, tiltX: 0.1, tiltZ: 0.18, amber: true, delay: 0.26 },
    { x: 0.62, z: -0.48, scale: 0.58, tiltX: -0.15, tiltZ: -0.1, amber: true, delay: 0.4 },
    // Front-left micro cluster
    { x: -0.78, z: 0.68, scale: 0.85, tiltX: 0.09, tiltZ: -0.12, delay: 0.18 },
    { x: -0.9, z: 0.58, scale: 0.6, tiltX: -0.08, tiltZ: -0.18, delay: 0.32 },
    { x: -0.68, z: 0.78, scale: 0.48, tiltX: 0.14, tiltZ: 0.12, delay: 0.46 },
    { x: 0.42, z: -0.84, scale: 0.78, tiltX: -0.1, tiltZ: 0.07, amber: true, delay: 0.24 },
  ];

  for (let i = 0; i < mushroomSpecs.length; i++) {
    const ms = mushroomSpecs[i];
    const mGroup = new THREE.Group();
    const gy = groundHeightAt(ms.x, ms.z);
    mGroup.position.set(ms.x, gy - 0.015, ms.z);
    mGroup.rotation.set(ms.tiltX, rand() * Math.PI * 2, ms.tiltZ);

    const glowColor = new THREE.Color(ms.amber ? 0xf59e0b : 0x22d3ee);

    const capMat = new THREE.MeshPhysicalMaterial({
      map: textures.mushroomCapAlbedo,
      color: ms.amber ? 0xffd79a : 0xa5f3fc,
      emissive: glowColor,
      emissiveIntensity: 0.12,
      roughness: 0.34,
      metalness: 0.02,
      clearcoat: 0.6,
      clearcoatRoughness: 0.25,
    });
    const gillMat = new THREE.MeshStandardMaterial({
      color: ms.amber ? 0xfef3c7 : 0xcffafe,
      emissive: glowColor,
      emissiveIntensity: 0.25,
      roughness: 0.65,
      side: THREE.DoubleSide,
    });
    disposables.push(capMat, gillMat);

    const stemMesh = new THREE.Mesh(stipeGeo, stipeMat);
    stemMesh.castShadow = true;
    mGroup.add(stemMesh);

    const capMesh = new THREE.Mesh(capGeo, capMat);
    capMesh.position.y = 0.325;
    capMesh.castShadow = true;
    mGroup.add(capMesh);

    const gillMesh = new THREE.Mesh(gillGeo, gillMat);
    gillMesh.position.y = 0.34;
    mGroup.add(gillMesh);

    group.add(mGroup);

    mushrooms.push({
      group: mGroup,
      capMesh,
      gillMat,
      capMat,
      baseScale: ms.scale,
      growthDelay: ms.delay,
      phase: rand() * Math.PI * 2,
      glowColor,
    });

    if (ms.scale >= 0.85) {
      mushroomPerches.push(new THREE.Vector3(ms.x, gy + 0.46 * ms.scale, ms.z));
    }
  }

  // =========================================================================
  // 4. RISING BIOLUMINESCENT SPORE MOTES (Points)
  // =========================================================================
  const sporeCount = 75;
  const sporePositions = new Float32Array(sporeCount * 3);
  const sporeSeeds = new Float32Array(sporeCount * 4); // x0, z0, speed, phase
  for (let i = 0; i < sporeCount; i++) {
    let sx = 0;
    let sz = 0;
    for (let k = 0; k < 20; k++) {
      sx = (rand() - 0.5) * 3.1;
      sz = (rand() - 0.5) * 3.1;
      if (isInsideHex(sx, sz, 0.28)) break;
    }
    const baseY = groundHeightAt(sx, sz) + 0.15;
    sporePositions[i * 3] = sx;
    sporePositions[i * 3 + 1] = baseY + rand() * 1.9;
    sporePositions[i * 3 + 2] = sz;
    sporeSeeds[i * 4] = sx;
    sporeSeeds[i * 4 + 1] = sz;
    sporeSeeds[i * 4 + 2] = 0.08 + rand() * 0.14;
    sporeSeeds[i * 4 + 3] = rand() * Math.PI * 2;
  }
  const sporeGeo = new THREE.BufferGeometry();
  sporeGeo.setAttribute('position', new THREE.BufferAttribute(sporePositions, 3));
  const sporeMat = new THREE.PointsMaterial({
    map: textures.sporeGlow,
    color: 0x67e8f9,
    size: 0.075,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sporePoints = new THREE.Points(sporeGeo, sporeMat);
  sporePoints.renderOrder = 5;
  group.add(sporePoints);
  disposables.push(sporeGeo, sporeMat);

  // =========================================================================
  // PER-FRAME ZERO-GC UPDATE
  // =========================================================================
  const update = (
    elapsed: number,
    growth: number,
    windStrength: number,
    nightFactor: number
  ) => {
    const gClamped = THREE.MathUtils.clamp(growth, 0.04, 1.0);

    // 1. Update Velvet Moss Carpet thickness
    for (let i = 0; i < mossData.length; i++) {
      const m = mossData[i];
      const localG = THREE.MathUtils.clamp((gClamped - m.growthDelay * 0.55) / (1 - m.growthDelay * 0.55), 0.12, 1);
      const ease = localG * (2 - localG);
      const breathe = 1 + Math.sin(elapsed * 1.4 + m.phase) * 0.025 * windStrength;
      _dummy.position.set(m.x, m.y, m.z);
      _dummy.rotation.set(0, m.rotY, 0);
      _dummy.scale.set(
        m.baseScale * (0.38 + ease * 0.62) * breathe,
        m.heightScale * (0.28 + ease * 0.72),
        m.baseScale * (0.38 + ease * 0.62) * breathe
      );
      _dummy.updateMatrix();
      mossInstanced.setMatrixAt(i, _dummy.matrix);
    }
    mossInstanced.instanceMatrix.needsUpdate = true;

    // 2. Update Unfurling Procedural Ferns (Logarithmic Fiddlehead Spiral + Wind Sway)
    for (let fi = 0; fi < fronds.length; fi++) {
      const fr = fronds[fi];
      const localG = THREE.MathUtils.clamp(
        (gClamped - fr.growthDelay) / (1 - fr.growthDelay),
        0.04,
        1.0
      );
      // Smooth botanical growth curve
      const unfurl = localG * localG * (3 - 2 * localG);
      const segLen = (fr.length * (0.18 + 0.82 * unfurl)) / fr.segments;
      const cosAz = Math.cos(fr.azimuth);
      const sinAz = Math.sin(fr.azimuth);

      // Gentle breeze sway along frond axis
      const sway =
        Math.sin(elapsed * (1.7 + windStrength * 2.2) + fr.phase) *
        (0.03 + windStrength * 0.14) *
        unfurl;

      let curX = fr.origin.x;
      let curY = fr.origin.y;
      let curZ = fr.origin.z;

      // Pitch starts near vertical and arches outward; un-grown tips coil inward like a fiddlehead!
      let pitch = 0.22 + (1 - unfurl) * 0.15 + sway * 0.45;

      for (let s = 0; s < fr.segments; s++) {
        const frac = s / (fr.segments - 1);
        // Tight spiral curl concentrated near the tip when unfurl < 1
        const curlStart = THREE.MathUtils.clamp(unfurl * 1.15 - 0.1, 0, 1);
        const uncoiledAmount = THREE.MathUtils.clamp((curlStart - frac * 0.75) / 0.25, 0, 1);
        const fiddleheadCurl = (1 - uncoiledAmount) * 0.68;

        const archStep = (fr.arch * 0.125 + sway * 0.08 * frac) * uncoiledAmount;
        pitch += archStep + fiddleheadCurl;

        const horiz = Math.sin(pitch) * segLen;
        const vert = Math.cos(pitch) * segLen;
        const nextX = curX + cosAz * horiz;
        const nextY = curY + vert;
        const nextZ = curZ + sinAz * horiz;

        _dir.set(nextX - curX, nextY - curY, nextZ - curZ);
        const actualLen = _dir.length() || 0.001;
        _dir.divideScalar(actualLen);

        // Place rachis stem segment
        _dummy.position.set(curX, curY, curZ);
        _quat.setFromUnitVectors(_up, _dir);
        _dummy.quaternion.copy(_quat);
        const taper = 1 - frac * 0.65;
        _dummy.scale.set(taper, actualLen * 1.06, taper);
        _dummy.updateMatrix();
        stemInstanced.setMatrixAt(fr.stemStartIdx + s, _dummy.matrix);

        // Place paired pinnae leaflets on segments 1..N-1
        if (s > 0) {
          const leafScaleEnvelope = Math.sin(frac * Math.PI * 0.92 + 0.12);
          const leafUnfold = THREE.MathUtils.clamp(uncoiledAmount * 1.25, 0.05, 1.0);
          const leafSize = (0.55 + fr.length * 0.58) * leafScaleEnvelope * leafUnfold;

          // Compute lateral right vector perpendicular to rachis direction
          _side.crossVectors(_dir, _up);
          if (_side.lengthSq() < 0.0001) {
            _side.set(-sinAz, 0, cosAz);
          } else {
            _side.normalize();
          }

          const pIdx = fr.pinnaStartIdx + (s - 1) * 2;
          const midX = (curX + nextX) * 0.5;
          const midY = (curY + nextY) * 0.5;
          const midZ = (curZ + nextZ) * 0.5;

          for (let sideSign = -1; sideSign <= 1; sideSign += 2) {
            // Build orthonormal basis for leaflet pointing outward & slightly forward along rachis
            _pos.copy(_side).multiplyScalar(sideSign).addScaledVector(_dir, 0.35).normalize();
            const basisUp = _dummy.up.copy(_up).addScaledVector(_dir, -0.25).normalize();
            const basisRight = _rotMat.elements; // compute cross via temp
            const bx = basisUp.y * _pos.z - basisUp.z * _pos.y;
            const by = basisUp.z * _pos.x - basisUp.x * _pos.z;
            const bz = basisUp.x * _pos.y - basisUp.y * _pos.x;
            const bLen = Math.hypot(bx, by, bz) || 1;
            const rx = bx / bLen;
            const ry = by / bLen;
            const rz = bz / bLen;
            const ux = _pos.y * rz - _pos.z * ry;
            const uy = _pos.z * rx - _pos.x * rz;
            const uz = _pos.x * ry - _pos.y * rx;

            basisRight[0] = rx * leafSize;
            basisRight[1] = ry * leafSize;
            basisRight[2] = rz * leafSize;
            basisRight[3] = 0;

            basisRight[4] = ux * leafSize;
            basisRight[5] = uy * leafSize;
            basisRight[6] = uz * leafSize;
            basisRight[7] = 0;

            basisRight[8] = _pos.x * leafSize;
            basisRight[9] = _pos.y * leafSize;
            basisRight[10] = _pos.z * leafSize;
            basisRight[11] = 0;

            basisRight[12] = midX;
            basisRight[13] = midY;
            basisRight[14] = midZ;
            basisRight[15] = 1;

            pinnaInstanced.setMatrixAt(pIdx + (sideSign < 0 ? 0 : 1), _rotMat);
          }
        }

        curX = nextX;
        curY = nextY;
        curZ = nextZ;
      }
    }
    stemInstanced.instanceMatrix.needsUpdate = true;
    pinnaInstanced.instanceMatrix.needsUpdate = true;

    // 3. Update Bioluminescent Mushrooms (Sprouting + Cap Bloom + Night Glow)
    for (let i = 0; i < mushrooms.length; i++) {
      const m = mushrooms[i];
      const localG = THREE.MathUtils.clamp((gClamped - m.growthDelay) / (1 - m.growthDelay), 0, 1);
      const sprout = localG * localG * (3 - 2 * localG);
      const s = m.baseScale * (0.04 + 0.96 * sprout);
      m.group.scale.set(s * (0.65 + 0.35 * sprout), s, s * (0.65 + 0.35 * sprout));
      // Cap opens wider as mushroom matures
      const capSpread = 0.55 + 0.55 * sprout;
      m.capMesh.scale.set(capSpread, 0.85 + 0.2 * sprout, capSpread);

      // Gentle bioluminescent breathing pulse strongest at dusk/night
      const pulse = 0.85 + Math.sin(elapsed * 2.1 + m.phase) * 0.15;
      const glow = (0.08 + nightFactor * 1.45) * sprout * pulse;
      m.capMat.emissiveIntensity = glow * 0.55;
      m.gillMat.emissiveIntensity = glow * 1.35;
    }

    // 4. Update Rising Bioluminescent Spores
    const spPos = sporeGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sporeCount; i++) {
      const x0 = sporeSeeds[i * 4];
      const z0 = sporeSeeds[i * 4 + 1];
      const spd = sporeSeeds[i * 4 + 2];
      const ph = sporeSeeds[i * 4 + 3];
      const minY = groundHeightAt(x0, z0) + 0.12;
      const maxY = 2.95;
      const span = maxY - minY;
      const y = minY + (((elapsed * spd + ph) % span) + span) % span;
      const drift = 0.08 + windStrength * 0.16;
      const x = x0 + Math.sin(elapsed * 0.75 + ph) * drift;
      const z = z0 + Math.cos(elapsed * 0.68 + ph * 1.3) * drift;
      spPos.setXYZ(i, x, y, z);
    }
    spPos.needsUpdate = true;
    sporeMat.opacity = THREE.MathUtils.clamp((0.12 + nightFactor * 0.78) * gClamped, 0.04, 0.9);
  };

  // Run one initial pose at default mature growth
  update(0, 0.78, 0.25, 0.15);

  return {
    group,
    mushroomPerches,
    update,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
