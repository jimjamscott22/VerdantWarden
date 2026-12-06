import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';
import type { CreatureInfo } from '../types/terrarium';
import {
  clampInsideHex,
  groundHeightAt,
  isInsideHex,
  POOL_CENTER,
  POOL_RADIUS,
  type StonePerch,
} from './terrain';
import { WALL_TOP_Y } from './vessel';

export interface FaunaCallbacks {
  onFrogSplash?: () => void;
}

export interface FaunaSystem {
  group: THREE.Group;
  creatures: CreatureInfo[];
  hitProxies: THREE.Object3D[];
  getCreatureWorldPosition: (id: string, out: THREE.Vector3) => boolean;
  startleNear: (worldPoint: THREE.Vector3) => void;
  update: (
    dt: number,
    elapsed: number,
    rainIntensity: number,
    nightFactor: number,
    growth: number
  ) => void;
  dispose: () => void;
}

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

interface MothEntity {
  info: CreatureInfo;
  group: THREE.Group;
  leftForewing: THREE.Mesh;
  rightForewing: THREE.Mesh;
  leftHindwing: THREE.Mesh;
  rightHindwing: THREE.Mesh;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  target: THREE.Vector3;
  state: 'flying' | 'perched';
  stateTimer: number;
  wingPhase: number;
  startleBoost: number;
}

interface LadybugEntity {
  info: CreatureInfo;
  group: THREE.Group;
  legs: THREE.Mesh[];
  position: THREE.Vector3;
  heading: number;
  targetHeading: number;
  speed: number;
  state: 'crawling' | 'paused';
  stateTimer: number;
  walkPhase: number;
}

interface FrogEntity {
  info: CreatureInfo;
  group: THREE.Group;
  headGroup: THREE.Group;
  throatMesh: THREE.Mesh;
  leftLegGroup: THREE.Group;
  rightLegGroup: THREE.Group;
  currentPerchIdx: number;
  position: THREE.Vector3;
  heading: number;
  targetHeading: number;
  hopping: boolean;
  hopTime: number;
  hopDuration: number;
  hopStart: THREE.Vector3;
  hopEnd: THREE.Vector3;
  hopHeight: number;
  idleTimer: number;
  breathPhase: number;
}

function buildCrystalMothMesh(
  textures: ProceduralTextureSet,
  tintHex: number,
  disposables: Array<{ dispose: () => void }>
) {
  const root = new THREE.Group();

  // Body material (pearlescent velvet)
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xe2ece9,
    roughness: 0.72,
    metalness: 0.08,
  });
  const antennaMat = new THREE.MeshStandardMaterial({
    color: 0xd4a94e,
    roughness: 0.45,
    metalness: 0.65,
  });
  const wingMat = new THREE.MeshPhysicalMaterial({
    map: textures.mothWingAlbedo,
    color: tintHex,
    emissive: tintHex,
    emissiveIntensity: 0.22,
    roughness: 0.16,
    metalness: 0.12,
    iridescence: 1.0,
    iridescenceIOR: 1.38,
    iridescenceThicknessRange: [140, 480],
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });
  disposables.push(bodyMat, antennaMat, wingMat);

  // 1. Thorax + 2. Tapered Abdomen + 3. Head
  const thoraxGeo = new THREE.SphereGeometry(0.022, 10, 8);
  thoraxGeo.scale(0.85, 0.8, 1.35);
  const thorax = new THREE.Mesh(thoraxGeo, bodyMat);
  root.add(thorax);

  const abdomenGeo = new THREE.ConeGeometry(0.016, 0.068, 8);
  abdomenGeo.rotateX(-Math.PI / 2);
  const abdomen = new THREE.Mesh(abdomenGeo, bodyMat);
  abdomen.position.set(0, -0.004, -0.052);
  root.add(abdomen);

  const headGeo = new THREE.SphereGeometry(0.015, 8, 8);
  const head = new THREE.Mesh(headGeo, bodyMat);
  head.position.set(0, 0.004, 0.032);
  root.add(head);

  // 4 & 5. Feathery golden antennae
  const antGeo = new THREE.CylinderGeometry(0.0012, 0.0022, 0.042, 4);
  const leftAnt = new THREE.Mesh(antGeo, antennaMat);
  leftAnt.position.set(0.012, 0.018, 0.048);
  leftAnt.rotation.set(0.6, 0, -0.42);
  root.add(leftAnt);

  const rightAnt = new THREE.Mesh(antGeo, antennaMat);
  rightAnt.position.set(-0.012, 0.018, 0.048);
  rightAnt.rotation.set(0.6, 0, 0.42);
  root.add(rightAnt);

  // 6 & 7. Sculpted Forewings (pivoting cleanly at shoulder x = 0)
  const foreShape = new THREE.Shape();
  foreShape.moveTo(0, 0);
  foreShape.bezierCurveTo(0.045, 0.045, 0.125, 0.068, 0.148, 0.024);
  foreShape.bezierCurveTo(0.158, -0.008, 0.095, -0.048, 0.02, -0.032);
  foreShape.closePath();
  const foreGeo = new THREE.ShapeGeometry(foreShape, 8);
  foreGeo.rotateX(-Math.PI / 2);

  // 8 & 9. Sculpted Hindwings with crystal swallowtail tip
  const hindShape = new THREE.Shape();
  hindShape.moveTo(0, 0);
  hindShape.bezierCurveTo(0.04, -0.01, 0.098, -0.035, 0.088, -0.082);
  hindShape.bezierCurveTo(0.072, -0.115, 0.038, -0.105, 0.018, -0.065);
  hindShape.closePath();
  const hindGeo = new THREE.ShapeGeometry(hindShape, 8);
  hindGeo.rotateX(-Math.PI / 2);

  const rightForewing = new THREE.Mesh(foreGeo, wingMat);
  rightForewing.position.set(0.01, 0.006, 0.012);
  root.add(rightForewing);

  const leftForewing = new THREE.Mesh(foreGeo, wingMat);
  leftForewing.scale.x = -1;
  leftForewing.position.set(-0.01, 0.006, 0.012);
  root.add(leftForewing);

  const rightHindwing = new THREE.Mesh(hindGeo, wingMat);
  rightHindwing.position.set(0.008, 0.003, -0.008);
  root.add(rightHindwing);

  const leftHindwing = new THREE.Mesh(hindGeo, wingMat);
  leftHindwing.scale.x = -1;
  leftHindwing.position.set(-0.008, 0.003, -0.008);
  root.add(leftHindwing);

  disposables.push(thoraxGeo, abdomenGeo, headGeo, antGeo, foreGeo, hindGeo);

  return { root, leftForewing, rightForewing, leftHindwing, rightHindwing };
}

function buildLadybugMesh(
  textures: ProceduralTextureSet,
  disposables: Array<{ dispose: () => void }>
) {
  const root = new THREE.Group();

  const shellMat = new THREE.MeshPhysicalMaterial({
    map: textures.ladybugShellAlbedo,
    roughness: 0.16,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const darkChitinMat = new THREE.MeshStandardMaterial({
    color: 0x16181a,
    roughness: 0.38,
    metalness: 0.12,
  });
  const whiteDotMat = new THREE.MeshStandardMaterial({
    color: 0xf4f4f0,
    roughness: 0.5,
  });
  disposables.push(shellMat, darkChitinMat, whiteDotMat);

  // 1. Glossy domed spotted elytra (hemisphere scaled into beetle shell)
  const shellGeo = new THREE.SphereGeometry(0.048, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
  shellGeo.scale(0.86, 0.72, 1.08);
  const shell = new THREE.Mesh(shellGeo, shellMat);
  shell.position.set(0, 0.014, -0.004);
  shell.castShadow = true;
  root.add(shell);

  // 2. Underside belly plate
  const bellyGeo = new THREE.CylinderGeometry(0.036, 0.032, 0.014, 12);
  bellyGeo.scale(0.9, 1, 1.15);
  const belly = new THREE.Mesh(bellyGeo, darkChitinMat);
  belly.position.set(0, 0.012, -0.002);
  root.add(belly);

  // 3. Pronotum collar + white cheek markings + head
  const pronotumGeo = new THREE.SphereGeometry(0.026, 10, 8);
  pronotumGeo.scale(1.05, 0.72, 0.78);
  const pronotum = new THREE.Mesh(pronotumGeo, darkChitinMat);
  pronotum.position.set(0, 0.022, 0.038);
  root.add(pronotum);

  const cheekGeo = new THREE.SphereGeometry(0.0065, 6, 6);
  const leftCheek = new THREE.Mesh(cheekGeo, whiteDotMat);
  leftCheek.position.set(-0.016, 0.028, 0.042);
  const rightCheek = new THREE.Mesh(cheekGeo, whiteDotMat);
  rightCheek.position.set(0.016, 0.028, 0.042);
  root.add(leftCheek, rightCheek);

  const headGeo = new THREE.SphereGeometry(0.015, 8, 8);
  const head = new THREE.Mesh(headGeo, darkChitinMat);
  head.position.set(0, 0.018, 0.056);
  root.add(head);

  // Antennae
  const antGeo = new THREE.CylinderGeometry(0.0018, 0.0022, 0.022, 4);
  const antL = new THREE.Mesh(antGeo, darkChitinMat);
  antL.position.set(-0.008, 0.024, 0.068);
  antL.rotation.set(0.95, 0, 0.35);
  const antR = new THREE.Mesh(antGeo, darkChitinMat);
  antR.position.set(0.008, 0.024, 0.068);
  antR.rotation.set(0.95, 0, -0.35);
  root.add(antL, antR);

  // 6 Animated Micro Legs
  const legGeo = new THREE.CylinderGeometry(0.0025, 0.0018, 0.034, 4);
  const legs: THREE.Mesh[] = [];
  const legZ = [0.026, 0.0, -0.026];
  for (let i = 0; i < 3; i++) {
    for (let s = -1; s <= 1; s += 2) {
      const leg = new THREE.Mesh(legGeo, darkChitinMat);
      leg.position.set(s * 0.034, 0.01, legZ[i]);
      leg.rotation.z = s * 0.85;
      root.add(leg);
      legs.push(leg);
    }
  }

  disposables.push(shellGeo, bellyGeo, pronotumGeo, cheekGeo, headGeo, antGeo, legGeo);
  return { root, legs };
}

function buildMicroFrogMesh(
  hueShift: number,
  disposables: Array<{ dispose: () => void }>
) {
  const root = new THREE.Group();

  const skinColor = new THREE.Color(0x289958).offsetHSL(hueShift, 0.05, 0);
  const bellyColor = new THREE.Color(0xc5e898);

  // Moist amphibian skin (clearcoated jade green)
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: skinColor,
    roughness: 0.24,
    metalness: 0.02,
    clearcoat: 0.92,
    clearcoatRoughness: 0.12,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: bellyColor,
    roughness: 0.42,
    metalness: 0.0,
  });
  const eyeGoldMat = new THREE.MeshPhysicalMaterial({
    color: 0xfbbf24,
    emissive: 0x78350f,
    emissiveIntensity: 0.2,
    roughness: 0.1,
    clearcoat: 1.0,
  });
  const pupilMat = new THREE.MeshStandardMaterial({
    color: 0x090b0c,
    roughness: 0.05,
  });
  disposables.push(skinMat, bellyMat, eyeGoldMat, pupilMat);

  // 1. Sculpted Seated Torso
  const torsoGeo = new THREE.SphereGeometry(0.064, 14, 12);
  torsoGeo.scale(0.88, 0.72, 1.28);
  const torso = new THREE.Mesh(torsoGeo, skinMat);
  torso.position.set(0, 0.056, -0.01);
  torso.rotation.x = -0.32;
  torso.castShadow = true;
  root.add(torso);

  // 2. Articulated Head Group (turns independently toward moths!)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.088, 0.056);

  const headGeo = new THREE.SphereGeometry(0.052, 12, 10);
  headGeo.scale(1.06, 0.68, 1.02);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Breathing vocal sac throat
  const throatGeo = new THREE.SphereGeometry(0.036, 10, 8);
  throatGeo.scale(0.95, 0.65, 0.9);
  const throatMesh = new THREE.Mesh(throatGeo, bellyMat);
  throatMesh.position.set(0, -0.02, 0.012);
  headGroup.add(throatMesh);

  // Prominent golden tree-frog eyes + pupils
  const eyeGeo = new THREE.SphereGeometry(0.019, 10, 8);
  const pupilGeo = new THREE.SphereGeometry(0.011, 8, 8);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeGoldMat);
    eye.position.set(side * 0.036, 0.028, 0.018);
    headGroup.add(eye);

    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(side * 0.044, 0.031, 0.028);
    headGroup.add(pupil);
  }
  root.add(headGroup);

  // 3. Front Forearms & Tiny Toe Pads
  const armGeo = new THREE.CapsuleGeometry(0.011, 0.048, 4, 6);
  const footPadGeo = new THREE.CylinderGeometry(0.018, 0.02, 0.008, 7);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(armGeo, skinMat);
    arm.position.set(side * 0.052, 0.038, 0.05);
    arm.rotation.set(0.28, 0, side * 0.18);
    arm.castShadow = true;
    root.add(arm);

    const pad = new THREE.Mesh(footPadGeo, bellyMat);
    pad.position.set(side * 0.058, 0.005, 0.068);
    root.add(pad);
  }

  // 4. Articulated Folding Hind Legs (extend smoothly during leaps!)
  const thighGeo = new THREE.CapsuleGeometry(0.02, 0.064, 5, 8);
  const shinGeo = new THREE.CapsuleGeometry(0.012, 0.068, 4, 6);

  const buildHindLeg = (side: number) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(side * 0.055, 0.036, -0.042);

    const thigh = new THREE.Mesh(thighGeo, skinMat);
    thigh.position.set(side * 0.014, 0.006, 0.014);
    thigh.rotation.set(1.15, side * 0.25, 0);
    thigh.castShadow = true;
    legGroup.add(thigh);

    const shin = new THREE.Mesh(shinGeo, skinMat);
    shin.position.set(side * 0.022, -0.018, -0.008);
    shin.rotation.set(-1.35, 0, side * 0.15);
    legGroup.add(shin);

    const hindPad = new THREE.Mesh(footPadGeo, bellyMat);
    hindPad.position.set(side * 0.026, -0.032, 0.022);
    legGroup.add(hindPad);

    return legGroup;
  };

  const leftLegGroup = buildHindLeg(-1);
  const rightLegGroup = buildHindLeg(1);
  root.add(leftLegGroup, rightLegGroup);

  disposables.push(torsoGeo, headGeo, throatGeo, eyeGeo, pupilGeo, armGeo, footPadGeo, thighGeo, shinGeo);
  return { root, headGroup, throatMesh, leftLegGroup, rightLegGroup };
}

export function createFaunaSystem(
  textures: ProceduralTextureSet,
  stonePerches: StonePerch[],
  driftwoodPerches: THREE.Vector3[],
  mushroomPerches: THREE.Vector3[],
  callbacks: FaunaCallbacks = {}
): FaunaSystem {
  const group = new THREE.Group();
  group.name = 'TerrariumFauna';
  const disposables: Array<{ dispose: () => void }> = [];
  const creatures: CreatureInfo[] = [];
  const hitProxies: THREE.Object3D[] = [];
  const creatureRoots = new Map<string, THREE.Object3D>();

  const allAerialPerches: THREE.Vector3[] = [...driftwoodPerches, ...mushroomPerches];

  // Shared invisible proxy sphere for crisp Layer-1 click raycasting
  const proxyGeo = new THREE.SphereGeometry(0.18, 8, 8);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  disposables.push(proxyGeo, proxyMat);

  const attachHitProxy = (parent: THREE.Object3D, info: CreatureInfo, radiusScale = 1) => {
    const proxy = new THREE.Mesh(proxyGeo, proxyMat);
    proxy.scale.setScalar(radiusScale);
    proxy.layers.set(1);
    proxy.userData.creatureId = info.id;
    parent.add(proxy);
    hitProxies.push(proxy);
    creatureRoots.set(info.id, parent);
  };

  // =========================================================================
  // 1. FOUR IRIDESCENT CRYSTAL MOTHS
  // =========================================================================
  const mothDefs = [
    { id: 'moth-1', name: 'Opaline Moth', latinName: 'Crystallina opalis', tint: 0x99f6e4 },
    { id: 'moth-2', name: 'Aurelia Moth', latinName: 'Crystallina aurea', tint: 0xfde68a },
    { id: 'moth-3', name: 'Azure Wing', latinName: 'Crystallina caelia', tint: 0xbae6fd },
    { id: 'moth-4', name: 'Amethyst Flutter', latinName: 'Crystallina viola', tint: 0xddd6fe },
  ];

  const moths: MothEntity[] = [];
  for (let i = 0; i < mothDefs.length; i++) {
    const d = mothDefs[i];
    const info: CreatureInfo = {
      id: d.id,
      name: d.name,
      species: 'moth',
      latinName: d.latinName,
      behavior: 'Gliding through canopy light',
    };
    creatures.push(info);

    const built = buildCrystalMothMesh(textures, d.tint, disposables);
    const angle = (i / mothDefs.length) * Math.PI * 2;
    const startPos = new THREE.Vector3(Math.cos(angle) * 0.72, 1.75 + i * 0.25, Math.sin(angle) * 0.72);
    built.root.position.copy(startPos);
    group.add(built.root);
    attachHitProxy(built.root, info, 1.15);

    moths.push({
      info,
      group: built.root,
      leftForewing: built.leftForewing,
      rightForewing: built.rightForewing,
      leftHindwing: built.leftHindwing,
      rightHindwing: built.rightHindwing,
      position: startPos.clone(),
      velocity: new THREE.Vector3(0.3, 0.05, 0.2),
      target: new THREE.Vector3(0, 2.0, 0),
      state: 'flying',
      stateTimer: 3 + i * 2.1,
      wingPhase: i * 1.6,
      startleBoost: 0,
    });
  }

  // =========================================================================
  // 2. FOUR SPOTTED LADYBUGS
  // =========================================================================
  const ladybugDefs = [
    { id: 'ladybug-1', name: 'Ruby Seven-Spot', x: -0.62, z: 0.24 },
    { id: 'ladybug-2', name: 'Scarlet Forager', x: 0.25, z: -0.58 },
    { id: 'ladybug-3', name: 'Moss Climber', x: -0.14, z: 0.88 },
    { id: 'ladybug-4', name: 'Clover Beetle', x: 0.92, z: -0.18 },
  ];

  const ladybugs: LadybugEntity[] = [];
  for (let i = 0; i < ladybugDefs.length; i++) {
    const d = ladybugDefs[i];
    const info: CreatureInfo = {
      id: d.id,
      name: d.name,
      species: 'ladybug',
      latinName: 'Coccinella septempunctata',
      behavior: 'Foraging across moss & soil',
    };
    creatures.push(info);

    const built = buildLadybugMesh(textures, disposables);
    const y = groundHeightAt(d.x, d.z) + 0.008;
    const pos = new THREE.Vector3(d.x, y, d.z);
    built.root.position.copy(pos);
    group.add(built.root);
    attachHitProxy(built.root, info, 0.85);

    ladybugs.push({
      info,
      group: built.root,
      legs: built.legs,
      position: pos,
      heading: i * 1.4,
      targetHeading: i * 1.4 + 0.5,
      speed: 0.14 + (i % 2) * 0.035,
      state: 'crawling',
      stateTimer: 2.5 + i * 1.1,
      walkPhase: i * 2.0,
    });
  }

  // =========================================================================
  // 3. TWO MICRO TREE FROGS
  // =========================================================================
  const frogDefs = [
    { id: 'frog-1', name: 'Jade Micro Frog', latinName: 'Hyla microviridis', perchIdx: 0, hue: 0 },
    { id: 'frog-2', name: 'Dewdrop Hopper', latinName: 'Hyla emeraldina', perchIdx: 1, hue: 0.045 },
  ];

  const frogs: FrogEntity[] = [];
  for (let i = 0; i < frogDefs.length; i++) {
    const d = frogDefs[i];
    const info: CreatureInfo = {
      id: d.id,
      name: d.name,
      species: 'frog',
      latinName: d.latinName,
      behavior: 'Resting on riverside pebble',
    };
    creatures.push(info);

    const built = buildMicroFrogMesh(d.hue, disposables);
    const perch = stonePerches[d.perchIdx % stonePerches.length];
    const startPos = perch
      ? perch.position.clone()
      : new THREE.Vector3(0.2 + i * 0.5, groundHeightAt(0.2, 0.5), 0.5);
    built.root.position.copy(startPos);
    group.add(built.root);
    attachHitProxy(built.root, info, 1.1);

    frogs.push({
      info,
      group: built.root,
      headGroup: built.headGroup,
      throatMesh: built.throatMesh,
      leftLegGroup: built.leftLegGroup,
      rightLegGroup: built.rightLegGroup,
      currentPerchIdx: d.perchIdx % Math.max(1, stonePerches.length),
      position: startPos.clone(),
      heading: i === 0 ? 0.6 : -2.2,
      targetHeading: i === 0 ? 0.6 : -2.2,
      hopping: false,
      hopTime: 0,
      hopDuration: 0.58,
      hopStart: startPos.clone(),
      hopEnd: startPos.clone(),
      hopHeight: 0.34,
      idleTimer: 3.5 + i * 2.4,
      breathPhase: i * 2.1,
    });
  }

  const pickRandomAerialTarget = (out: THREE.Vector3, nightFactor: number) => {
    for (let k = 0; k < 12; k++) {
      const x = (Math.random() - 0.5) * 2.8;
      const z = (Math.random() - 0.5) * 2.8;
      if (isInsideHex(x, z, 0.34)) {
        const minY = groundHeightAt(x, z) + 0.45;
        // At night, moths hover slightly lower around glowing mushrooms
        const maxY = nightFactor > 0.5 ? 2.45 : WALL_TOP_Y - 0.35;
        out.set(x, minY + Math.random() * Math.max(0.4, maxY - minY), z);
        return;
      }
    }
    out.set(0, 1.85, 0);
  };

  const triggerFrogHop = (frog: FrogEntity) => {
    if (stonePerches.length < 2 || frog.hopping) return;
    // Choose a stone perch not currently occupied by another frog
    const candidates: number[] = [];
    for (let idx = 0; idx < stonePerches.length; idx++) {
      if (idx === frog.currentPerchIdx) continue;
      const occupied = frogs.some((other) => other !== frog && other.currentPerchIdx === idx);
      if (!occupied) candidates.push(idx);
    }
    if (candidates.length === 0) return;

    const nextIdx = candidates[Math.floor(Math.random() * candidates.length)];
    frog.currentPerchIdx = nextIdx;
    frog.hopStart.copy(frog.position);
    frog.hopEnd.copy(stonePerches[nextIdx].position);
    const dist = frog.hopStart.distanceTo(frog.hopEnd);
    frog.hopDuration = THREE.MathUtils.clamp(0.42 + dist * 0.25, 0.45, 0.78);
    frog.hopHeight = Math.min(0.48, 0.22 + dist * 0.22);
    frog.hopTime = 0;
    frog.hopping = true;
    frog.heading = Math.atan2(frog.hopEnd.x - frog.hopStart.x, frog.hopEnd.z - frog.hopStart.z);
    frog.targetHeading = frog.heading;
    frog.info.behavior = 'Leaping between river stones';
  };

  // Startle nearby fauna when user taps the glass or terrain
  const startleNear = (worldPoint: THREE.Vector3) => {
    for (const m of moths) {
      if (m.position.distanceTo(worldPoint) < 2.2) {
        m.state = 'flying';
        m.stateTimer = 4.5 + Math.random() * 3;
        m.startleBoost = 1.0;
        pickRandomAerialTarget(m.target, 0);
      }
    }
    for (const f of frogs) {
      if (!f.hopping && f.position.distanceTo(worldPoint) < 2.4) {
        triggerFrogHop(f);
      }
    }
  };

  // =========================================================================
  // PER-FRAME ZERO-GC UPDATE
  // =========================================================================
  const update = (
    dt: number,
    elapsed: number,
    rainIntensity: number,
    nightFactor: number,
    growth: number
  ) => {
    // 1. Update Iridescent Crystal Moths
    for (let i = 0; i < moths.length; i++) {
      const m = moths[i];
      m.startleBoost = Math.max(0, m.startleBoost - dt * 0.85);
      m.stateTimer -= dt;

      if (m.state === 'flying') {
        // Choose new waypoint or decide to perch on driftwood/mushroom
        if (m.position.distanceTo(m.target) < 0.22 || m.stateTimer <= 0) {
          if (allAerialPerches.length > 0 && Math.random() < (rainIntensity > 0.4 ? 0.55 : 0.34)) {
            const p = allAerialPerches[Math.floor(Math.random() * allAerialPerches.length)];
            // Adjust perch height slightly for mushroom growth
            m.target.set(p.x, p.y - (1 - growth) * 0.12, p.z);
            m.stateTimer = 3.2 + Math.random() * 2.5;
          } else {
            pickRandomAerialTarget(m.target, nightFactor);
            m.stateTimer = 2.6 + Math.random() * 3.0;
          }
        }

        // Smooth organic boids-like steering
        _v1.subVectors(m.target, m.position);
        const dist = _v1.length();
        if (dist < 0.08 && allAerialPerches.some((p) => Math.hypot(p.x - m.target.x, p.z - m.target.z) < 0.05)) {
          m.state = 'perched';
          m.stateTimer = 3.0 + Math.random() * 4.5;
          m.velocity.set(0, 0, 0);
          m.info.behavior = rainIntensity > 0.4 ? 'Sheltering under canopy' : 'Resting on botanical perch';
        } else {
          _v1.normalize();
          // Add gentle figure-8 flutter wander
          _v1.x += Math.sin(elapsed * 2.1 + i * 2.4) * 0.25;
          _v1.y += Math.cos(elapsed * 2.7 + i * 1.9) * 0.18;
          _v1.z += Math.cos(elapsed * 1.9 + i * 3.1) * 0.25;
          _v1.normalize();

          const desiredSpeed = (0.58 + m.startleBoost * 0.75) * (1 - rainIntensity * 0.2);
          _v1.multiplyScalar(desiredSpeed);
          m.velocity.lerp(_v1, 1 - Math.exp(-3.4 * dt));
          m.position.addScaledVector(m.velocity, dt);

          // Keep strictly inside hexagonal glass vessel & above soil
          clampInsideHex(m.position, 0.26);
          const floorY = groundHeightAt(m.position.x, m.position.z) + 0.34;
          const roofMaxY = WALL_TOP_Y + 0.55 * (1 - Math.hypot(m.position.x, m.position.z) / 2.2);
          m.position.y = THREE.MathUtils.clamp(m.position.y, floorY, Math.min(3.45, roofMaxY));

          // Face velocity direction smoothly
          if (m.velocity.lengthSq() > 0.002) {
            const targetYaw = Math.atan2(m.velocity.x, m.velocity.z);
            const diff = Math.atan2(
              Math.sin(targetYaw - m.group.rotation.y),
              Math.cos(targetYaw - m.group.rotation.y)
            );
            m.group.rotation.y += diff * (1 - Math.exp(-8 * dt));
            m.group.rotation.x = THREE.MathUtils.clamp(-m.velocity.y * 0.45, -0.35, 0.35);
          }

          m.info.behavior = nightFactor > 0.5 ? 'Attracted to fungal bioluminescence' : 'Gliding through canopy light';
        }

        // Rapid crystal wing flutter
        m.wingPhase += dt * (24 + m.startleBoost * 14);
        const flap = Math.sin(m.wingPhase) * 0.92;
        m.rightForewing.rotation.z = flap;
        m.leftForewing.rotation.z = -flap;
        m.rightHindwing.rotation.z = flap * 0.85;
        m.leftHindwing.rotation.z = -flap * 0.85;
      } else {
        // Perched: slow peaceful breathing fold/open of wings
        m.wingPhase += dt * 2.2;
        const slowFold = 0.35 + Math.sin(m.wingPhase) * 0.24;
        m.rightForewing.rotation.z = slowFold;
        m.leftForewing.rotation.z = -slowFold;
        m.rightHindwing.rotation.z = slowFold * 0.9;
        m.leftHindwing.rotation.z = -slowFold * 0.9;
        m.group.rotation.x *= 1 - Math.exp(-6 * dt);

        if (m.stateTimer <= 0) {
          m.state = 'flying';
          m.stateTimer = 4.0 + Math.random() * 4.0;
          pickRandomAerialTarget(m.target, nightFactor);
        }
      }
      m.group.position.copy(m.position);
    }

    // 2. Update Spotted Ladybugs (Terrain-hugging crawlers)
    for (let i = 0; i < ladybugs.length; i++) {
      const b = ladybugs[i];
      b.stateTimer -= dt;

      if (b.state === 'crawling') {
        if (b.stateTimer <= 0) {
          b.state = 'paused';
          b.stateTimer = 1.4 + Math.random() * 2.8;
          b.info.behavior = 'Grooming antennae on moss';
        } else {
          // Gentle steering meander
          b.targetHeading += Math.sin(elapsed * 0.8 + i * 2.3) * dt * 0.65;
          const diff = Math.atan2(
            Math.sin(b.targetHeading - b.heading),
            Math.cos(b.targetHeading - b.heading)
          );
          b.heading += diff * (1 - Math.exp(-5 * dt));

          const stepSpeed = b.speed * (rainIntensity > 0.5 ? 0.55 : 1.0);
          const nx = b.position.x + Math.sin(b.heading) * stepSpeed * dt;
          const nz = b.position.z + Math.cos(b.heading) * stepSpeed * dt;

          // Avoid hexagonal wall boundary and woodland puddle water
          const pdx = nx - POOL_CENTER.x;
          const pdz = nz - POOL_CENTER.y;
          const inWater = Math.hypot(pdx, pdz) < POOL_RADIUS * 1.05;

          if (!isInsideHex(nx, nz, 0.24) || inWater) {
            b.targetHeading = b.heading + Math.PI * 0.65 + (Math.random() - 0.5) * 0.8;
          } else {
            b.position.x = nx;
            b.position.z = nz;
          }

          // Compute exact ground height + local surface normal for realistic slope alignment
          const h0 = groundHeightAt(b.position.x, b.position.z);
          const hx = groundHeightAt(b.position.x + 0.04, b.position.z);
          const hz = groundHeightAt(b.position.x, b.position.z + 0.04);
          b.position.y = h0 + 0.008;

          _v1.set(0.04, hx - h0, 0);
          _v2.set(0, hz - h0, 0.04);
          _v3.crossVectors(_v2, _v1).normalize(); // surface normal

          b.group.position.copy(b.position);
          b.group.quaternion.setFromUnitVectors(_up, _v3);
          b.group.rotateY(b.heading);

          // Animate scuttling micro legs
          b.walkPhase += dt * 18;
          for (let li = 0; li < b.legs.length; li++) {
            const side = li % 2 === 0 ? -1 : 1;
            const pairOffset = Math.floor(li / 2) * 1.4;
            b.legs[li].rotation.x = Math.sin(b.walkPhase + pairOffset + side * Math.PI * 0.5) * 0.35;
          }
          b.info.behavior = rainIntensity > 0.5 ? 'Seeking leaf shelter' : 'Foraging across moss & soil';
        }
      } else {
        if (b.stateTimer <= 0) {
          b.state = 'crawling';
          b.stateTimer = 3.2 + Math.random() * 4.5;
          b.targetHeading = b.heading + (Math.random() - 0.5) * 1.8;
        }
      }
    }

    // 3. Update Micro Tree Frogs (Breathing, Moth-Tracking, Parabolic Stone Hopping)
    for (let i = 0; i < frogs.length; i++) {
      const f = frogs[i];
      f.breathPhase += dt * 3.6;

      // Subtle throat vocal-sac pulsing
      const breath = 1 + Math.sin(f.breathPhase) * 0.16;
      f.throatMesh.scale.set(0.95 * breath, 0.65 * breath, 0.9 * breath);

      if (f.hopping) {
        f.hopTime += dt;
        const t = Math.min(1, f.hopTime / f.hopDuration);
        // Parabolic ballistic jump arc
        f.position.lerpVectors(f.hopStart, f.hopEnd, t);
        f.position.y += 4 * f.hopHeight * t * (1 - t);

        // Extend hind legs cleanly mid-leap and fold back on landing
        const legExt = Math.sin(t * Math.PI);
        f.leftLegGroup.rotation.x = -legExt * 1.1;
        f.rightLegGroup.rotation.x = -legExt * 1.1;

        // Pitch body upward at launch, downward on descent
        const pitch = (0.5 - t) * 0.85;
        f.group.position.copy(f.position);
        f.group.rotation.set(pitch, f.heading, 0);

        if (t >= 1) {
          f.hopping = false;
          f.leftLegGroup.rotation.x = 0;
          f.rightLegGroup.rotation.x = 0;
          f.group.rotation.set(0, f.heading, 0);
          f.idleTimer = rainIntensity > 0.35 ? 2.4 + Math.random() * 3.0 : 4.8 + Math.random() * 5.2;
          f.info.behavior = rainIntensity > 0.35 ? 'Basking in fresh raindrops' : 'Watching crystal moths overhead';

          // Trigger soft water splash audio if landing close to pool edge
          const distPool = Math.hypot(f.position.x - POOL_CENTER.x, f.position.z - POOL_CENTER.y);
          if (distPool < POOL_RADIUS * 1.25 && callbacks.onFrogSplash) {
            callbacks.onFrogSplash();
          }
        }
      } else {
        f.idleTimer -= dt;
        // Turn head curiously toward the closest flying moth!
        let nearestMoth: MothEntity | null = null;
        let minDist = Infinity;
        for (const m of moths) {
          const d = f.position.distanceTo(m.position);
          if (d < minDist) {
            minDist = d;
            nearestMoth = m;
          }
        }
        if (nearestMoth) {
          const dx = nearestMoth.position.x - f.position.x;
          const dz = nearestMoth.position.z - f.position.z;
          const dy = nearestMoth.position.y - f.position.y;
          const worldYaw = Math.atan2(dx, dz);
          const relYaw = Math.atan2(
            Math.sin(worldYaw - f.heading),
            Math.cos(worldYaw - f.heading)
          );
          const clampedYaw = THREE.MathUtils.clamp(relYaw, -0.55, 0.55);
          const clampedPitch = THREE.MathUtils.clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -0.45, 0.15);
          f.headGroup.rotation.y += (clampedYaw - f.headGroup.rotation.y) * (1 - Math.exp(-4.5 * dt));
          f.headGroup.rotation.x += (clampedPitch - f.headGroup.rotation.x) * (1 - Math.exp(-4.5 * dt));
        }

        // Smooth gentle body heading
        const hDiff = Math.atan2(
          Math.sin(f.targetHeading - f.heading),
          Math.cos(f.targetHeading - f.heading)
        );
        f.heading += hDiff * (1 - Math.exp(-3.5 * dt));
        f.group.position.copy(f.position);
        f.group.rotation.set(0, f.heading, 0);

        if (f.idleTimer <= 0) {
          triggerFrogHop(f);
        }
      }
    }
  };

  const getCreatureWorldPosition = (id: string, out: THREE.Vector3): boolean => {
    const obj = creatureRoots.get(id);
    if (!obj) return false;
    obj.getWorldPosition(out);
    return true;
  };

  return {
    group,
    creatures,
    hitProxies,
    getCreatureWorldPosition,
    startleNear,
    update,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
