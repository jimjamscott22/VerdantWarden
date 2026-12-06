import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';

/** Outer circumradius of the hexagonal Wardian vessel glass walls */
export const VESSEL_RADIUS = 2.25;
/** Safe interior apothem for terrain & flora placement */
export const HEX_APOTHEM = VESSEL_RADIUS * Math.cos(Math.PI / 6); // ~1.948
/** Vertical elevation where the soil bed base begins (above walnut plinth) */
export const SOIL_BASE_Y = 0.34;
/** Waterline height for the shallow forest rock puddle */
export const POOL_WATER_Y = 0.72;
export const POOL_CENTER = new THREE.Vector2(0.55, 0.45);
export const POOL_RADIUS = 0.62;

/**
 * Checks whether (x, z) lies strictly inside the regular hexagonal prism
 * (rotated with flat edges aligned cleanly to vertices at angle k * PI / 3).
 */
export function isInsideHex(x: number, z: number, margin = 0.12): boolean {
  const maxApothem = HEX_APOTHEM - margin;
  const ax = Math.abs(x);
  const az = Math.abs(z);
  // Vertices at angles k * 60deg -> flat faces have normals at 30deg + k*60deg
  // Three face-normal pairs:
  // (0, 1), (sqrt(3)/2, 0.5), (-sqrt(3)/2, 0.5)
  const d1 = az;
  const d2 = ax * 0.8660254 + az * 0.5;
  return d1 <= maxApothem && d2 <= maxApothem;
}

/**
 * Projects any (x, z) softly back inside the hexagonal glass interior.
 */
export function clampInsideHex(target: THREE.Vector3, margin = 0.16): THREE.Vector3 {
  const maxApothem = HEX_APOTHEM - margin;
  // Evaluate distance along the 6 face normals (30, 90, 150, 210, 270, 330 deg)
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3 + Math.PI / 6;
    const nx = Math.cos(angle);
    const nz = Math.sin(angle);
    const proj = target.x * nx + target.z * nz;
    if (proj > maxApothem) {
      const excess = proj - maxApothem;
      target.x -= nx * excess;
      target.z -= nz * excess;
    }
  }
  return target;
}

/**
 * Deterministic continuous organic soil elevation inside the Wardian case.
 * Creates a gentle mossy knoll on the back-left, sloping into a shallow puddle on front-right.
 */
export function groundHeightAt(x: number, z: number): number {
  // Base elevation
  let h = 0.78;
  // Gentle mossy hill toward back-left (-x, -z)
  const dxHill = x + 0.58;
  const dzHill = z + 0.42;
  const hillDist2 = dxHill * dxHill + dzHill * dzHill;
  h += 0.34 * Math.exp(-hillDist2 * 0.75);

  // Secondary gentle rise on right-back
  const dxHill2 = x - 0.82;
  const dzHill2 = z + 0.65;
  h += 0.18 * Math.exp(-(dxHill2 * dxHill2 + dzHill2 * dzHill2) * 1.1);

  // Subtle multi-frequency organic micro-undulation
  h += Math.sin(x * 2.4 + 0.4) * Math.cos(z * 2.2 - 0.3) * 0.045;
  h += Math.sin((x + z) * 4.5) * 0.018;

  // Carve shallow basin for the woodland puddle around POOL_CENTER
  const pdx = x - POOL_CENTER.x;
  const pdz = z - POOL_CENTER.y;
  const pDist = Math.sqrt(pdx * pdx + pdz * pdz);
  if (pDist < POOL_RADIUS * 1.45) {
    const t = Math.max(0, 1 - pDist / (POOL_RADIUS * 1.45));
    const smooth = t * t * (3 - 2 * t);
    h -= smooth * 0.22;
  }

  return Math.max(SOIL_BASE_Y + 0.16, h);
}

export interface StonePerch {
  position: THREE.Vector3;
  radius: number;
}

export interface TerrainSystem {
  group: THREE.Group;
  stonePerches: StonePerch[];
  driftwoodPerches: THREE.Vector3[];
  update: (elapsed: number, rainIntensity: number) => void;
  dispose: () => void;
}

export function createTerrainSystem(
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean
): TerrainSystem {
  const group = new THREE.Group();
  group.name = 'TerrariumTerrain';
  const disposables: Array<{ dispose: () => void }> = [];

  const innerRadius = VESSEL_RADIUS - 0.085;

  // 1. Cutaway Drainage & Soil Strata (visible through lower glass facets)
  // Layer A: Drainage river gravel bed
  const gravelGeo = new THREE.CylinderGeometry(innerRadius, innerRadius, 0.14, 6);
  gravelGeo.rotateY(Math.PI / 6);
  const gravelMat = new THREE.MeshStandardMaterial({
    color: 0x625e57,
    map: textures.stoneAlbedo,
    roughness: 0.88,
    metalness: 0.04,
  });
  const gravelMesh = new THREE.Mesh(gravelGeo, gravelMat);
  gravelMesh.position.y = SOIL_BASE_Y + 0.07;
  gravelMesh.receiveShadow = true;
  group.add(gravelMesh);
  disposables.push(gravelGeo, gravelMat);

  // Layer B: Activated horticultural charcoal strip
  const charcoalGeo = new THREE.CylinderGeometry(innerRadius + 0.002, innerRadius + 0.002, 0.06, 6);
  charcoalGeo.rotateY(Math.PI / 6);
  const charcoalMat = new THREE.MeshStandardMaterial({
    color: 0x1b1c1d,
    roughness: 0.95,
    metalness: 0.05,
  });
  const charcoalMesh = new THREE.Mesh(charcoalGeo, charcoalMat);
  charcoalMesh.position.y = SOIL_BASE_Y + 0.17;
  group.add(charcoalMesh);
  disposables.push(charcoalGeo, charcoalMat);

  // Layer C: Sculpted Hexagonal Topsoil Mound (custom skirt + undulating top surface)
  const rings = 20;
  const sectors = 36; // multiple of 6 so vertices align sharply with hex corners!
  const topPositions: number[] = [];
  const topUvs: number[] = [];
  const topIndices: number[] = [];

  // Helper to get exact hexagonal radius at angle theta (vertices at k * PI / 3)
  const hexRadiusAtAngle = (theta: number, rScale: number) => {
    const sectorAngle = Math.PI / 3;
    const localAngle = (((theta % sectorAngle) + sectorAngle) % sectorAngle) - sectorAngle / 2;
    const rEdge = (innerRadius * Math.cos(Math.PI / 6)) / Math.cos(localAngle);
    return rEdge * rScale;
  };

  // Center vertex (index 0)
  const cy = groundHeightAt(0, 0);
  topPositions.push(0, cy, 0);
  topUvs.push(0.5, 0.5);

  for (let r = 1; r <= rings; r++) {
    const t = r / rings;
    for (let s = 0; s < sectors; s++) {
      const theta = (s / sectors) * Math.PI * 2;
      const rad = hexRadiusAtAngle(theta, t);
      const x = Math.cos(theta) * rad;
      const z = Math.sin(theta) * rad;
      const y = groundHeightAt(x, z);
      topPositions.push(x, y, z);
      topUvs.push(0.5 + x / (innerRadius * 2), 0.5 + z / (innerRadius * 2));
    }
  }

  // Center fan
  for (let s = 0; s < sectors; s++) {
    const next = (s + 1) % sectors;
    topIndices.push(0, 1 + next, 1 + s);
  }
  // Concentric rings
  for (let r = 1; r < rings; r++) {
    const rowStart = 1 + (r - 1) * sectors;
    const nextRowStart = 1 + r * sectors;
    for (let s = 0; s < sectors; s++) {
      const next = (s + 1) % sectors;
      const a = rowStart + s;
      const b = rowStart + next;
      const c = nextRowStart + s;
      const d = nextRowStart + next;
      topIndices.push(a, b, d, a, d, c);
    }
  }

  // Add side soil skirt from outer ring down to charcoal layer
  const skirtBaseY = SOIL_BASE_Y + 0.19;
  const outerRingStart = 1 + (rings - 1) * sectors;
  const skirtStartIdx = topPositions.length / 3;
  for (let s = 0; s < sectors; s++) {
    const srcIdx = (outerRingStart + s) * 3;
    const x = topPositions[srcIdx];
    const z = topPositions[srcIdx + 2];
    topPositions.push(x, skirtBaseY, z);
    topUvs.push(s / sectors, 0);
  }
  for (let s = 0; s < sectors; s++) {
    const next = (s + 1) % sectors;
    const topA = outerRingStart + s;
    const topB = outerRingStart + next;
    const botA = skirtStartIdx + s;
    const botB = skirtStartIdx + next;
    topIndices.push(topA, topB, botB, topA, botB, botA);
  }

  const soilGeo = new THREE.BufferGeometry();
  soilGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPositions, 3));
  soilGeo.setAttribute('uv', new THREE.Float32BufferAttribute(topUvs, 2));
  soilGeo.setIndex(topIndices);
  soilGeo.computeVertexNormals();

  const soilMat = new THREE.MeshStandardMaterial({
    map: textures.soilAlbedo,
    bumpMap: textures.soilBump,
    bumpScale: 0.035,
    roughness: 0.92,
    metalness: 0.02,
  });
  const soilMesh = new THREE.Mesh(soilGeo, soilMat);
  soilMesh.receiveShadow = true;
  soilMesh.castShadow = true;
  group.add(soilMesh);
  disposables.push(soilGeo, soilMat);

  // 2. Shallow Crystalline Woodland Puddle with Animated Shimmer
  const waterGeo = new THREE.CircleGeometry(POOL_RADIUS * 1.18, 32);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x2a6666,
    roughness: 0.08,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    transparent: true,
    opacity: isSoftwareGl ? 0.72 : 0.78,
    reflectivity: 0.95,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(POOL_CENTER.x, POOL_WATER_Y, POOL_CENTER.y);
  waterMesh.receiveShadow = true;
  group.add(waterMesh);
  disposables.push(waterGeo, waterMat);

  // Expanding concentric rain ripple rings on puddle surface
  const rippleGeo = new THREE.RingGeometry(0.02, 0.034, 24);
  rippleGeo.rotateX(-Math.PI / 2);
  const ripplePool: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    age: number;
    life: number;
  }> = [];
  for (let i = 0; i < 6; i++) {
    const rMat = new THREE.MeshBasicMaterial({
      color: 0xd9f7f5,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const rMesh = new THREE.Mesh(rippleGeo, rMat);
    rMesh.position.set(POOL_CENTER.x, POOL_WATER_Y + 0.005, POOL_CENTER.y);
    group.add(rMesh);
    ripplePool.push({ mesh: rMesh, mat: rMat, age: i * 0.35, life: 1.1 + (i % 3) * 0.25 });
    disposables.push(rMat);
  }
  disposables.push(rippleGeo);

  // 3. Sculpted River Stones (organic displaced icosahedrons grounded flush into soil)
  const stonePerches: StonePerch[] = [];
  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneAlbedo,
    bumpMap: textures.soilBump,
    bumpScale: 0.015,
    roughness: 0.62,
    metalness: 0.06,
  });
  disposables.push(stoneMat);

  const stoneSpecs: Array<{
    x: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    ry: number;
    isPerch?: boolean;
  }> = [
    // Large stepping stones framing the woodland pool (ideal frog perches)
    { x: 0.14, z: 0.72, sx: 0.31, sy: 0.17, sz: 0.25, ry: 0.4, isPerch: true },
    { x: 0.96, z: 0.24, sx: 0.28, sy: 0.16, sz: 0.23, ry: 1.3, isPerch: true },
    { x: 0.48, z: -0.06, sx: 0.25, sy: 0.15, sz: 0.21, ry: 2.1, isPerch: true },
    { x: -0.35, z: 0.46, sx: 0.24, sy: 0.14, sz: 0.22, ry: 0.9, isPerch: true },
    { x: 0.78, z: 0.92, sx: 0.21, sy: 0.12, sz: 0.19, ry: 2.7, isPerch: true },
    // Smaller accent pebbles
    { x: -0.92, z: 0.36, sx: 0.19, sy: 0.12, sz: 0.16, ry: 0.5 },
    { x: -0.22, z: -0.98, sx: 0.22, sy: 0.13, sz: 0.18, ry: 1.7 },
    { x: 0.38, z: 1.12, sx: 0.16, sy: 0.09, sz: 0.14, ry: 1.1 },
    { x: 1.15, z: -0.32, sx: 0.18, sy: 0.11, sz: 0.16, ry: 0.3 },
    { x: -1.14, z: -0.25, sx: 0.17, sy: 0.1, sz: 0.15, ry: 2.4 },
  ];

  for (let idx = 0; idx < stoneSpecs.length; idx++) {
    const s = stoneSpecs[idx];
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      // Organic river-worn flattening & mild asymmetry
      const n =
        1 +
        0.11 * Math.sin(vx * 3.1 + idx) * Math.cos(vz * 2.7 - idx) +
        0.06 * Math.sin(vy * 4.2 + vx * 2.1);
      // Slightly flatten top and bottom so stones rest naturally
      const yFlat = vy > 0 ? Math.pow(vy, 0.85) : vy * 0.72;
      pos.setXYZ(i, vx * n, yFlat * n, vz * n);
    }
    geo.computeVertexNormals();
    const stoneMesh = new THREE.Mesh(geo, stoneMat);
    const gy = groundHeightAt(s.x, s.z);
    stoneMesh.position.set(s.x, gy + s.sy * 0.36, s.z);
    stoneMesh.scale.set(s.sx, s.sy, s.sz);
    stoneMesh.rotation.y = s.ry;
    stoneMesh.castShadow = true;
    stoneMesh.receiveShadow = true;
    group.add(stoneMesh);
    disposables.push(geo);

    if (s.isPerch) {
      stonePerches.push({
        position: new THREE.Vector3(s.x, gy + s.sy * 1.24, s.z),
        radius: Math.min(s.sx, s.sz),
      });
    }
  }

  // 4. Gnarled Moss-Draped Driftwood Branch (Composite 3-part TubeGeometry sculpture)
  const driftwoodGroup = new THREE.Group();
  const barkMat = new THREE.MeshStandardMaterial({
    map: textures.barkAlbedo,
    bumpMap: textures.barkBump,
    bumpScale: 0.03,
    roughness: 0.88,
    metalness: 0.03,
  });
  disposables.push(barkMat);

  const mainBranchCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.12, groundHeightAt(-1.12, -0.58) - 0.06, -0.58),
    new THREE.Vector3(-0.62, groundHeightAt(-0.62, -0.35) + 0.34, -0.35),
    new THREE.Vector3(-0.08, groundHeightAt(-0.08, -0.15) + 0.62, -0.15),
    new THREE.Vector3(0.46, groundHeightAt(0.46, -0.42) + 0.88, -0.42),
    new THREE.Vector3(0.84, groundHeightAt(0.84, -0.64) + 1.04, -0.64),
  ]);

  const buildTaperedBranch = (
    curve: THREE.CatmullRomCurve3,
    tubularSegs: number,
    baseRadius: number,
    tipRadius: number
  ) => {
    const tubeGeo = new THREE.TubeGeometry(curve, tubularSegs, 1, 9, false);
    const pos = tubeGeo.attributes.position;
    const frames = curve.computeFrenetFrames(tubularSegs, false);
    const center = new THREE.Vector3();
    const vert = new THREE.Vector3();
    for (let i = 0; i <= tubularSegs; i++) {
      const t = i / tubularSegs;
      curve.getPointAt(t, center);
      const rad = THREE.MathUtils.lerp(baseRadius, tipRadius, Math.pow(t, 0.8));
      const gnarl = 1 + 0.14 * Math.sin(t * 14.0);
      for (let j = 0; j <= 9; j++) {
        const idx = i * 10 + j;
        vert.fromBufferAttribute(pos, idx);
        vert.sub(center).multiplyScalar(rad * gnarl).add(center);
        // Subtle organic ridge along normal
        vert.addScaledVector(frames.normals[i], Math.sin(j * 2.1 + t * 8) * rad * 0.08);
        pos.setXYZ(idx, vert.x, vert.y, vert.z);
      }
    }
    tubeGeo.computeVertexNormals();
    return tubeGeo;
  };

  const mainBranchGeo = buildTaperedBranch(mainBranchCurve, 28, 0.115, 0.028);
  const mainBranchMesh = new THREE.Mesh(mainBranchGeo, barkMat);
  mainBranchMesh.castShadow = true;
  mainBranchMesh.receiveShadow = true;
  driftwoodGroup.add(mainBranchMesh);
  disposables.push(mainBranchGeo);

  // Secondary fork twig
  const forkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.18, groundHeightAt(-0.18, -0.18) + 0.56, -0.18),
    new THREE.Vector3(-0.36, groundHeightAt(-0.36, 0.12) + 0.86, 0.12),
    new THREE.Vector3(-0.48, groundHeightAt(-0.48, 0.28) + 1.06, 0.28),
  ]);
  const forkGeo = buildTaperedBranch(forkCurve, 16, 0.056, 0.016);
  const forkMesh = new THREE.Mesh(forkGeo, barkMat);
  forkMesh.castShadow = true;
  forkMesh.receiveShadow = true;
  driftwoodGroup.add(forkMesh);
  disposables.push(forkGeo);

  // Root anchor buttress
  const rootCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.68, groundHeightAt(-0.68, -0.38) + 0.28, -0.38),
    new THREE.Vector3(-0.82, groundHeightAt(-0.82, 0.02) + 0.08, 0.02),
    new THREE.Vector3(-0.92, groundHeightAt(-0.92, 0.18) - 0.06, 0.18),
  ]);
  const rootGeo = buildTaperedBranch(rootCurve, 14, 0.072, 0.026);
  const rootMesh = new THREE.Mesh(rootGeo, barkMat);
  rootMesh.castShadow = true;
  rootMesh.receiveShadow = true;
  driftwoodGroup.add(rootMesh);
  disposables.push(rootGeo);

  group.add(driftwoodGroup);

  const driftwoodPerches: THREE.Vector3[] = [
    mainBranchCurve.getPointAt(0.45).add(new THREE.Vector3(0, 0.08, 0)),
    mainBranchCurve.getPointAt(0.75).add(new THREE.Vector3(0, 0.06, 0)),
    forkCurve.getPointAt(0.82).add(new THREE.Vector3(0, 0.05, 0)),
  ];

  // Update water ripples & shimmer
  let prevElapsed = 0;
  const update = (elapsed: number, rainIntensity: number) => {
    const dt = Math.min(0.05, Math.max(0, elapsed - prevElapsed));
    prevElapsed = elapsed;

    // Subtle puddle reflection shimmer
    waterMat.roughness = 0.06 + Math.sin(elapsed * 2.2) * 0.015 + rainIntensity * 0.05;

    for (let i = 0; i < ripplePool.length; i++) {
      const rp = ripplePool[i];
      if (rainIntensity > 0.05) {
        rp.age += dt * (0.9 + rainIntensity * 0.9);
        if (rp.age >= rp.life) {
          rp.age = 0;
          const angle = ((elapsed * 13.7 + i * 2.31) % 1) * Math.PI * 2;
          const dist = Math.sqrt((i * 0.37 + elapsed * 0.19) % 1) * (POOL_RADIUS * 0.78);
          rp.mesh.position.set(
            POOL_CENTER.x + Math.cos(angle) * dist,
            POOL_WATER_Y + 0.006,
            POOL_CENTER.y + Math.sin(angle) * dist
          );
        }
        const progress = rp.age / rp.life;
        const scale = 0.5 + progress * 4.4;
        rp.mesh.scale.setScalar(scale);
        rp.mat.opacity = Math.sin(progress * Math.PI) * 0.42 * rainIntensity;
      } else {
        rp.mat.opacity = Math.max(0, rp.mat.opacity - dt * 1.4);
      }
    }
  };

  return {
    group,
    stonePerches,
    driftwoodPerches,
    update,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
