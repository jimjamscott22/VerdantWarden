import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';
import { VESSEL_RADIUS } from './terrain';

export const WALL_BOTTOM_Y = 0.34;
export const WALL_TOP_Y = 3.18;
export const ROOF_APEX_Y = 4.42;

export interface WardianVessel {
  group: THREE.Group;
  glassHitMeshes: THREE.Object3D[];
  update: (dt: number, condensationTarget: number, lidVentOpen: boolean) => void;
  dispose: () => void;
}

/**
 * Constructs a vintage Victorian hexagonal faceted Wardian case as a rich
 * 14-part composite THREE.Group:
 *  - Naturalist slate table plane + soft radial contact shadow
 *  - Stepped turned hexagonal aged walnut plinth + 6 antique brass feet
 *  - Lower waterproof brass soil tray rim & corner rivets
 *  - 6 chamfered vertical brass mullions + upper cornice ring + filigree corner gussets
 *  - 6 pyramidal lantern roof rafters + top lantern collar + LatheGeometry brass finial
 *  - Hinged upper ventilation glass pane + beveled optical glass walls with dynamic condensation
 */
export function createWardianVessel(
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean
): WardianVessel {
  const group = new THREE.Group();
  group.name = 'WardianVessel';
  const disposables: Array<{ dispose: () => void }> = [];
  const glassHitMeshes: THREE.Object3D[] = [];

  // Shared PBR Materials with deliberate roughness/metalness contrast (>= 0.25 delta between adjacent parts)
  const walnutMat = new THREE.MeshStandardMaterial({
    map: textures.walnutAlbedo,
    bumpMap: textures.walnutBump,
    bumpScale: 0.015,
    roughness: 0.56,
    metalness: 0.05,
  });

  const brassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4a94e,
    bumpMap: textures.brassBump,
    bumpScale: 0.008,
    roughness: 0.24,
    metalness: 0.92,
    clearcoat: 0.35,
    clearcoatRoughness: 0.22,
    envMapIntensity: 1.25,
  });

  const darkBrassMat = new THREE.MeshStandardMaterial({
    color: 0x8a6a2a,
    bumpMap: textures.brassBump,
    bumpScale: 0.01,
    roughness: 0.42,
    metalness: 0.85,
    envMapIntensity: 1.0,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4fffd,
    roughness: 0.08,
    roughnessMap: textures.condensationRoughness,
    bumpMap: textures.condensationBump,
    bumpScale: 0.006,
    metalness: 0.0,
    ior: 1.52,
    transmission: isSoftwareGl ? 0 : 0.88,
    thickness: 0.08,
    attenuationColor: new THREE.Color(0xdcf5ee),
    attenuationDistance: 4.5,
    transparent: true,
    opacity: isSoftwareGl ? 0.22 : 0.32,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.15,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const tableMat = new THREE.MeshStandardMaterial({
    map: textures.tableSlateAlbedo,
    roughness: 0.86,
    metalness: 0.06,
    color: 0x1e2524,
  });

  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });

  disposables.push(walnutMat, brassMat, darkBrassMat, glassMat, tableMat, shadowMat);

  // 1. Botanical Study Slate Table Plane & Radial Contact Shadow (grounded at Y = 0)
  const tableGeo = new THREE.CircleGeometry(18, 64);
  tableGeo.rotateX(-Math.PI / 2);
  const tableMesh = new THREE.Mesh(tableGeo, tableMat);
  tableMesh.position.y = -0.025;
  tableMesh.receiveShadow = true;
  group.add(tableMesh);
  disposables.push(tableGeo);

  const shadowGeo = new THREE.PlaneGeometry(6.8, 6.8);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = -0.005;
  group.add(shadowMesh);
  disposables.push(shadowGeo);

  // Helper for regular hexagonal prism vertices (vertices at angle k * 60 deg)
  const hexVert = (i: number, radius: number, y: number) => {
    const a = (i * Math.PI) / 3;
    return new THREE.Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius);
  };

  // Helper for strut connecting two 3D points
  const createStrut = (
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    radius: number,
    mat: THREE.Material,
    radialSegs = 6
  ) => {
    const dir = new THREE.Vector3().subVectors(p2, p1);
    const len = dir.length();
    const geo = new THREE.CylinderGeometry(radius, radius, len, radialSegs);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    disposables.push(geo);
    return mesh;
  };

  // 2. Six Turned Antique Brass Ball-and-Collar Feet (resting flush at Y = 0)
  const footProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.09, 0.0),
    new THREE.Vector2(0.115, 0.04),
    new THREE.Vector2(0.105, 0.09),
    new THREE.Vector2(0.075, 0.125),
    new THREE.Vector2(0.11, 0.155),
    new THREE.Vector2(0.0, 0.155),
  ];
  const footGeo = new THREE.LatheGeometry(footProfile, 16);
  disposables.push(footGeo);
  for (let i = 0; i < 6; i++) {
    const pt = hexVert(i, VESSEL_RADIUS * 0.96, 0);
    const foot = new THREE.Mesh(footGeo, darkBrassMat);
    foot.position.copy(pt);
    foot.castShadow = true;
    foot.receiveShadow = true;
    group.add(foot);
  }

  // 3. Stepped Aged Walnut Hexagonal Plinth Base (3 stacked chamfered tiers)
  const plinthBottomGeo = new THREE.CylinderGeometry(VESSEL_RADIUS + 0.16, VESSEL_RADIUS + 0.24, 0.12, 6);
  plinthBottomGeo.rotateY(Math.PI / 6);
  const plinthBottom = new THREE.Mesh(plinthBottomGeo, walnutMat);
  plinthBottom.position.y = 0.17;
  plinthBottom.castShadow = true;
  plinthBottom.receiveShadow = true;
  group.add(plinthBottom);

  const plinthMidGeo = new THREE.CylinderGeometry(VESSEL_RADIUS + 0.06, VESSEL_RADIUS + 0.14, 0.12, 6);
  plinthMidGeo.rotateY(Math.PI / 6);
  const plinthMid = new THREE.Mesh(plinthMidGeo, walnutMat);
  plinthMid.position.y = 0.28;
  plinthMid.castShadow = true;
  plinthMid.receiveShadow = true;
  group.add(plinthMid);

  // Brass trim collar around plinth lip
  const baseCollarGeo = new THREE.CylinderGeometry(VESSEL_RADIUS + 0.07, VESSEL_RADIUS + 0.07, 0.055, 6, 1, true);
  baseCollarGeo.rotateY(Math.PI / 6);
  const baseCollar = new THREE.Mesh(baseCollarGeo, brassMat);
  baseCollar.position.y = WALL_BOTTOM_Y;
  group.add(baseCollar);
  disposables.push(plinthBottomGeo, plinthMidGeo, baseCollarGeo);

  // 4. Brass Structural Frame: Lower Ring, 6 Corner Mullions, Upper Cornice Ring, Roof Rafters
  const roofCrownRadius = 0.28;
  const rivetGeo = new THREE.SphereGeometry(0.024, 10, 10);
  const gussetGeo = new THREE.OctahedronGeometry(0.065, 0);
  disposables.push(rivetGeo, gussetGeo);

  for (let i = 0; i < 6; i++) {
    const next = (i + 1) % 6;
    const b1 = hexVert(i, VESSEL_RADIUS, WALL_BOTTOM_Y);
    const b2 = hexVert(next, VESSEL_RADIUS, WALL_BOTTOM_Y);
    const t1 = hexVert(i, VESSEL_RADIUS, WALL_TOP_Y);
    const t2 = hexVert(next, VESSEL_RADIUS, WALL_TOP_Y);
    const c1 = hexVert(i, roofCrownRadius, ROOF_APEX_Y);
    const c2 = hexVert(next, roofCrownRadius, ROOF_APEX_Y);

    // Lower brass sill beam
    group.add(createStrut(b1, b2, 0.036, brassMat, 6));
    // Vertical chamfered corner column
    group.add(createStrut(b1, t1, 0.042, brassMat, 6));
    // Upper cornice beam
    group.add(createStrut(t1, t2, 0.04, brassMat, 6));
    // Subtle decorative lower gallery rail just above soil tray
    const g1 = hexVert(i, VESSEL_RADIUS + 0.008, WALL_BOTTOM_Y + 0.36);
    const g2 = hexVert(next, VESSEL_RADIUS + 0.008, WALL_BOTTOM_Y + 0.36);
    group.add(createStrut(g1, g2, 0.015, darkBrassMat, 6));

    // Pyramidal lantern roof rafter
    group.add(createStrut(t1, c1, 0.032, brassMat, 6));
    // Top lantern collar segment
    group.add(createStrut(c1, c2, 0.026, brassMat, 6));

    // Corner decorative filigree knot / cap at eaves
    const gusset = new THREE.Mesh(gussetGeo, darkBrassMat);
    gusset.position.copy(t1);
    gusset.scale.set(1, 1.35, 1);
    group.add(gusset);

    // Brass rivets on corner column
    for (const ry of [WALL_BOTTOM_Y + 0.14, WALL_BOTTOM_Y + 0.36, WALL_TOP_Y - 0.14]) {
      const rv = new THREE.Mesh(rivetGeo, darkBrassMat);
      const rPos = hexVert(i, VESSEL_RADIUS + 0.035, ry);
      rv.position.copy(rPos);
      group.add(rv);
    }
  }

  // 5. Turned Victorian Brass Lantern Cap & Finial (LatheGeometry)
  const finialProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.28, 0.0),
    new THREE.Vector2(0.24, 0.07),
    new THREE.Vector2(0.14, 0.14),
    new THREE.Vector2(0.17, 0.19),
    new THREE.Vector2(0.09, 0.25),
    new THREE.Vector2(0.11, 0.34),
    new THREE.Vector2(0.06, 0.43),
    new THREE.Vector2(0.028, 0.56),
    new THREE.Vector2(0.0, 0.62),
  ];
  const finialGeo = new THREE.LatheGeometry(finialProfile, 24);
  const finialMesh = new THREE.Mesh(finialGeo, brassMat);
  finialMesh.position.y = ROOF_APEX_Y - 0.01;
  finialMesh.castShadow = true;
  group.add(finialMesh);
  disposables.push(finialGeo);

  // Decorative brass hanging ring inside apex
  const ringGeo = new THREE.TorusGeometry(0.11, 0.014, 10, 24);
  const ringMesh = new THREE.Mesh(ringGeo, darkBrassMat);
  ringMesh.position.y = ROOF_APEX_Y - 0.12;
  group.add(ringMesh);
  disposables.push(ringGeo);

  // 6. Six Vertical Beveled Glass Wall Panes
  const wallHeight = WALL_TOP_Y - WALL_BOTTOM_Y - 0.04;
  const sideWidth = VESSEL_RADIUS - 0.04; // side length of regular hexagon equals circumradius
  const wallPaneGeo = new THREE.PlaneGeometry(sideWidth, wallHeight);
  disposables.push(wallPaneGeo);

  for (let i = 0; i < 6; i++) {
    const faceAngle = (i * Math.PI) / 3 + Math.PI / 6;
    const apothem = VESSEL_RADIUS * Math.cos(Math.PI / 6) - 0.01;
    const pane = new THREE.Mesh(wallPaneGeo, glassMat);
    pane.position.set(
      Math.cos(faceAngle) * apothem,
      (WALL_BOTTOM_Y + WALL_TOP_Y) * 0.5,
      Math.sin(faceAngle) * apothem
    );
    pane.rotation.y = -faceAngle + Math.PI / 2;
    pane.renderOrder = 10;
    pane.name = `WardianGlassWall_${i}`;
    group.add(pane);
    glassHitMeshes.push(pane);
  }

  // 7. Six Trapezoidal Faceted Roof Glass Panes (Pane 0 is mounted on a hinged brass vent pivot!)
  let hingedRoofPivot: THREE.Group | null = null;
  let currentVentAngle = 0;

  for (let i = 0; i < 6; i++) {
    const next = (i + 1) % 6;
    const p1 = hexVert(i, VESSEL_RADIUS - 0.02, WALL_TOP_Y + 0.01);
    const p2 = hexVert(next, VESSEL_RADIUS - 0.02, WALL_TOP_Y + 0.01);
    const p3 = hexVert(next, roofCrownRadius + 0.01, ROOF_APEX_Y - 0.01);
    const p4 = hexVert(i, roofCrownRadius + 0.01, ROOF_APEX_Y - 0.01);

    if (i === 0) {
      // Build pane 0 in local hinge space around top edge midpoint so it swings open gracefully!
      const hingeMid = new THREE.Vector3().addVectors(p3, p4).multiplyScalar(0.5);
      const hingeAxis = new THREE.Vector3().subVectors(p3, p4).normalize();
      const pivot = new THREE.Group();
      pivot.position.copy(hingeMid);

      // Build geometry relative to hingeMid
      const lp1 = p1.clone().sub(hingeMid);
      const lp2 = p2.clone().sub(hingeMid);
      const lp3 = p3.clone().sub(hingeMid);
      const lp4 = p4.clone().sub(hingeMid);

      const trapGeo = new THREE.BufferGeometry();
      trapGeo.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          [
            lp1.x, lp1.y, lp1.z,
            lp2.x, lp2.y, lp2.z,
            lp3.x, lp3.y, lp3.z,
            lp4.x, lp4.y, lp4.z,
          ],
          3
        )
      );
      trapGeo.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.85, 1, 0.15, 1], 2)
      );
      trapGeo.setIndex([0, 1, 2, 0, 2, 3]);
      trapGeo.computeVertexNormals();

      const ventPane = new THREE.Mesh(trapGeo, glassMat);
      ventPane.renderOrder = 10;
      ventPane.name = 'WardianVentPane';
      pivot.add(ventPane);
      glassHitMeshes.push(ventPane);

      // Brass sash frame around the hinged vent pane
      pivot.add(createStrut(lp1, lp2, 0.018, darkBrassMat, 6));
      pivot.add(createStrut(lp2, lp3, 0.016, darkBrassMat, 6));
      pivot.add(createStrut(lp4, lp1, 0.016, darkBrassMat, 6));

      pivot.userData.hingeAxis = hingeAxis;
      group.add(pivot);
      hingedRoofPivot = pivot;
      disposables.push(trapGeo);
    } else {
      const trapGeo = new THREE.BufferGeometry();
      trapGeo.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          [
            p1.x, p1.y, p1.z,
            p2.x, p2.y, p2.z,
            p3.x, p3.y, p3.z,
            p4.x, p4.y, p4.z,
          ],
          3
        )
      );
      trapGeo.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.85, 1, 0.15, 1], 2)
      );
      trapGeo.setIndex([0, 1, 2, 0, 2, 3]);
      trapGeo.computeVertexNormals();

      const roofPane = new THREE.Mesh(trapGeo, glassMat);
      roofPane.renderOrder = 10;
      roofPane.name = `WardianRoofPane_${i}`;
      group.add(roofPane);
      glassHitMeshes.push(roofPane);
      disposables.push(trapGeo);
    }
  }

  let currentCondensation = 0.25;
  const _quat = new THREE.Quaternion();

  const update = (dt: number, condensationTarget: number, lidVentOpen: boolean) => {
    // Smoothly damp condensation fogging & droplets on the inner glass
    const dampFactor = 1 - Math.exp(-2.8 * dt);
    currentCondensation += (condensationTarget - currentCondensation) * dampFactor;

    glassMat.roughness = THREE.MathUtils.lerp(0.06, 0.56, currentCondensation);
    glassMat.bumpScale = THREE.MathUtils.lerp(0.002, 0.022, currentCondensation);
    glassMat.opacity = isSoftwareGl
      ? THREE.MathUtils.lerp(0.18, 0.42, currentCondensation)
      : THREE.MathUtils.lerp(0.24, 0.48, currentCondensation);

    // Smoothly swing hinged roof ventilation sash
    if (hingedRoofPivot) {
      const targetAngle = lidVentOpen ? 0.42 : 0;
      currentVentAngle += (targetAngle - currentVentAngle) * (1 - Math.exp(-5.0 * dt));
      const axis = hingedRoofPivot.userData.hingeAxis as THREE.Vector3;
      _quat.setFromAxisAngle(axis, currentVentAngle);
      hingedRoofPivot.quaternion.copy(_quat);
    }
  };

  return {
    group,
    glassHitMeshes,
    update,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
