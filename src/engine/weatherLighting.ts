import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';
import type { WeatherType } from '../types/terrarium';
import { groundHeightAt, isInsideHex } from './terrain';

export interface AtmosphereOutput {
  nightFactor: number;
  rainIntensity: number;
  condensationTarget: number;
}

export interface WeatherLightingSystem {
  update: (
    dt: number,
    elapsed: number,
    timeOfDay: number,
    weather: WeatherType,
    windStrength: number,
    humidity: number,
    growth: number
  ) => AtmosphereOutput;
  dispose: () => void;
}

const _bgColor = new THREE.Color();
const _sunColor = new THREE.Color();
const _skyColor = new THREE.Color();
const _groundColor = new THREE.Color();
const _dummy = new THREE.Object3D();

// Curated botanical studio sky/fog keyframe colors across the 24-hour diurnal cycle
const COLOR_MIDNIGHT = new THREE.Color(0x070c12);
const COLOR_DAWN = new THREE.Color(0x282124);
const COLOR_MORNING = new THREE.Color(0x1b2826);
const COLOR_NOON = new THREE.Color(0x1f302c);
const COLOR_GOLDEN = new THREE.Color(0x2a1f1a);
const COLOR_DUSK = new THREE.Color(0x141624);
const COLOR_STORM_TINT = new THREE.Color(0x0c1317);

const SUN_DAWN = new THREE.Color(0xffb470);
const SUN_NOON = new THREE.Color(0xfff4de);
const SUN_GOLDEN = new THREE.Color(0xff9d52);
const MOON_BLUE = new THREE.Color(0x88b4f0);

const SKY_DAY = new THREE.Color(0xbce8df);
const SKY_DUSK = new THREE.Color(0x8e79a8);
const SKY_NIGHT = new THREE.Color(0x243b5c);

const GROUND_DAY = new THREE.Color(0x263826);
const GROUND_NIGHT = new THREE.Color(0x0c1a1c);

export function createWeatherLightingSystem(
  scene: THREE.Scene,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean
): WeatherLightingSystem {
  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();
  root.name = 'WeatherAndLighting';
  scene.add(root);

  // =========================================================================
  // 1. BALANCED 3-POINT + DIURNAL LIGHTING RIG (<= 1 Shadow Caster for 60 FPS)
  // =========================================================================
  const keyLight = new THREE.DirectionalLight(0xfff4de, 2.4);
  keyLight.position.set(5, 8, 4);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.width = 2048;
  keyLight.shadow.mapSize.height = 2048;
  keyLight.shadow.camera.near = 1.0;
  keyLight.shadow.camera.far = 24;
  const d = 4.2;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d;
  keyLight.shadow.camera.bottom = -d;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.025;
  keyLight.shadow.radius = 3;
  root.add(keyLight);

  // Cool hemisphere fill paired against warm key light
  const hemiLight = new THREE.HemisphereLight(0xbce8df, 0x263826, 0.85);
  root.add(hemiLight);

  // Subtle rim backlight to separate glass bevels and brass finials from background
  const rimLight = new THREE.DirectionalLight(0xa3d5ff, 0.72);
  rimLight.position.set(-5.5, 4.5, -5.0);
  root.add(rimLight);

  // Two soft interior bioluminescent glow lights (non-shadow for silky 60fps)
  const bioLightCyan = new THREE.PointLight(0x22d3ee, 0, 3.6, 2);
  bioLightCyan.position.set(-0.35, 1.32, -0.05);
  root.add(bioLightCyan);

  const bioLightAmber = new THREE.PointLight(0xf59e0b, 0, 3.0, 2);
  bioLightAmber.position.set(0.75, 1.28, -0.32);
  root.add(bioLightAmber);

  // Horizon-matched FogExp2
  const fog = new THREE.FogExp2(0x1b2826, 0.045);
  scene.fog = fog;
  scene.background = new THREE.Color(0x1b2826);

  // =========================================================================
  // 2. PROCEDURAL STARFIELD DOME (Fades in cleanly at twilight & night)
  // =========================================================================
  const starCount = 340;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.15 + Math.random() * 0.85); // upper hemisphere only
    const r = 24 + Math.random() * 6;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xe2ecff,
    size: 0.14,
    transparent: true,
    opacity: 0,
    fog: false,
    depthWrite: false,
  });
  const starField = new THREE.Points(starGeo, starMat);
  root.add(starField);
  disposables.push(starGeo, starMat);

  // =========================================================================
  // 3. POOLED INSTANCED RAIN STREAKS (320 sleek droplets)
  // =========================================================================
  const rainCount = 320;
  const rainGeo = new THREE.CylinderGeometry(0.004, 0.002, 0.24, 4);
  const rainMat = new THREE.MeshBasicMaterial({
    color: 0xcbe8f0,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const rainInstanced = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
  rainInstanced.frustumCulled = false;
  rainInstanced.renderOrder = 8;
  root.add(rainInstanced);
  disposables.push(rainGeo, rainMat);

  const rainDrops: Array<{
    x: number;
    y: number;
    z: number;
    speed: number;
    inside: boolean;
  }> = [];

  for (let i = 0; i < rainCount; i++) {
    const inside = i < 140; // gentle interior mist-rain drips + exterior downpour
    let x = 0;
    let z = 0;
    if (inside) {
      for (let k = 0; k < 15; k++) {
        x = (Math.random() - 0.5) * 3.4;
        z = (Math.random() - 0.5) * 3.4;
        if (isInsideHex(x, z, 0.22)) break;
      }
    } else {
      const ang = Math.random() * Math.PI * 2;
      const rad = 2.6 + Math.random() * 5.2;
      x = Math.cos(ang) * rad;
      z = Math.sin(ang) * rad;
    }
    rainDrops.push({
      x,
      y: 0.9 + Math.random() * 6.5,
      z,
      speed: inside ? 3.2 + Math.random() * 1.4 : 6.8 + Math.random() * 2.5,
      inside,
    });
  }

  // =========================================================================
  // 4. VOLUMETRIC DRIFTING MIST WISPS (18 soft interior sprites)
  // =========================================================================
  const mistGroup = new THREE.Group();
  const mistSprites: Array<{
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    baseX: number;
    baseY: number;
    baseZ: number;
    phase: number;
    scale: number;
  }> = [];

  for (let i = 0; i < 18; i++) {
    let mx = 0;
    let mz = 0;
    for (let k = 0; k < 12; k++) {
      mx = (Math.random() - 0.5) * 2.5;
      mz = (Math.random() - 0.5) * 2.5;
      if (isInsideHex(mx, mz, 0.48)) break;
    }
    const my = groundHeightAt(mx, mz) + 0.32 + Math.random() * 1.15;
    const mat = new THREE.SpriteMaterial({
      map: textures.mistPuff,
      color: 0xdff2ef,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    const scale = 0.85 + Math.random() * 0.95;
    sprite.scale.set(scale * 1.3, scale * 0.85, 1);
    sprite.position.set(mx, my, mz);
    sprite.renderOrder = 6;
    mistGroup.add(sprite);
    mistSprites.push({
      sprite,
      mat,
      baseX: mx,
      baseY: my,
      baseZ: mz,
      phase: Math.random() * Math.PI * 2,
      scale,
    });
    disposables.push(mat);
  }
  root.add(mistGroup);

  // Smooth weather state transitions
  let smoothRain = 0;
  let smoothMist = 0.25;
  let lightningFlash = 0;
  let nextLightningTimer = 4.0;

  const update = (
    dt: number,
    elapsed: number,
    timeOfDay: number,
    weather: WeatherType,
    windStrength: number,
    humidity: number,
    growth: number
  ): AtmosphereOutput => {
    const h = ((timeOfDay % 24) + 24) % 24;

    // 1. Compute diurnal sun elevation & night factor
    // Sunrise ~ 6:00, Noon ~ 12:00, Sunset ~ 18:00
    const sunAngle = ((h - 6) / 24) * Math.PI * 2;
    const sunElev = Math.sin(sunAngle); // -1 at midnight, +1 at noon
    const daylight = THREE.MathUtils.smoothstep(sunElev, -0.18, 0.28);
    const nightFactor = 1 - daylight;

    // Interpolate background & horizon fog across diurnal cycle
    if (h < 5) {
      _bgColor.copy(COLOR_MIDNIGHT);
    } else if (h < 7.5) {
      _bgColor.lerpColors(COLOR_MIDNIGHT, COLOR_DAWN, (h - 5) / 2.5);
    } else if (h < 10.5) {
      _bgColor.lerpColors(COLOR_DAWN, COLOR_MORNING, (h - 7.5) / 3.0);
    } else if (h < 15.5) {
      _bgColor.lerpColors(COLOR_MORNING, COLOR_NOON, Math.sin(((h - 10.5) / 5.0) * Math.PI));
    } else if (h < 18.2) {
      _bgColor.lerpColors(COLOR_MORNING, COLOR_GOLDEN, (h - 15.5) / 2.7);
    } else if (h < 20.5) {
      _bgColor.lerpColors(COLOR_GOLDEN, COLOR_DUSK, (h - 18.2) / 2.3);
    } else {
      _bgColor.lerpColors(COLOR_DUSK, COLOR_MIDNIGHT, Math.min(1, (h - 20.5) / 2.5));
    }

    // Target weather intensities
    const targetRain = weather === 'storm' ? 1.0 : weather === 'rain' ? 0.62 : 0.0;
    const targetMist =
      weather === 'mist'
        ? 0.92
        : weather === 'rain'
        ? 0.52
        : weather === 'storm'
        ? 0.68
        : 0.08 + humidity * 0.25;

    const damp = 1 - Math.exp(-2.6 * dt);
    smoothRain += (targetRain - smoothRain) * damp;
    smoothMist += (targetMist - smoothMist) * damp;

    // Storm darkening & occasional distant sheet-lightning flash
    if (weather === 'storm') {
      nextLightningTimer -= dt;
      if (nextLightningTimer <= 0) {
        lightningFlash = 1.0;
        nextLightningTimer = 4.5 + Math.random() * 6.5;
      }
    }
    lightningFlash = Math.max(0, lightningFlash - dt * 5.2);

    const stormDim = weather === 'storm' ? 0.55 : weather === 'rain' ? 0.28 : weather === 'mist' ? 0.14 : 0;
    _bgColor.lerp(COLOR_STORM_TINT, stormDim);

    if (lightningFlash > 0.01) {
      _bgColor.offsetHSL(0, -0.05, lightningFlash * 0.14);
    }

    (scene.background as THREE.Color).copy(_bgColor);
    fog.color.copy(_bgColor);
    fog.density = 0.038 + smoothMist * 0.022 + smoothRain * 0.012;

    // 2. Position & color Key Light (Sun during day, Moon at night)
    if (sunElev >= -0.08) {
      const elev = Math.max(0.18, sunElev);
      const horiz = Math.cos(sunAngle);
      keyLight.position.set(horiz * 8.5, elev * 9.5 + 1.5, 4.2 + Math.sin(sunAngle) * 1.5);
      // Warm golden light near horizon, crisp warm-white near noon
      const warmMix = THREE.MathUtils.smoothstep(elev, 0.18, 0.72);
      const lowColor = h < 12 ? SUN_DAWN : SUN_GOLDEN;
      _sunColor.lerpColors(lowColor, SUN_NOON, warmMix);
      keyLight.color.copy(_sunColor);
      keyLight.intensity = (1.1 + daylight * 1.85) * (1 - stormDim * 0.45) + lightningFlash * 2.2;
    } else {
      // Cool silver-blue moonlight arc
      const moonAngle = sunAngle + Math.PI;
      keyLight.position.set(Math.cos(moonAngle) * 7.5, Math.max(2.6, Math.sin(moonAngle) * 8.5), -3.5);
      keyLight.color.copy(MOON_BLUE);
      keyLight.intensity = 0.72 + lightningFlash * 2.8;
    }

    // Hemisphere sky/ground contrast
    const duskWeight = Math.exp(-Math.pow((h - 18.2) / 1.8, 2)) + Math.exp(-Math.pow((h - 6.2) / 1.8, 2));
    _skyColor.lerpColors(SKY_NIGHT, SKY_DAY, daylight).lerp(SKY_DUSK, Math.min(0.7, duskWeight * 0.6));
    _groundColor.lerpColors(GROUND_NIGHT, GROUND_DAY, daylight);
    hemiLight.color.copy(_skyColor);
    hemiLight.groundColor.copy(_groundColor);
    hemiLight.intensity = 0.36 + daylight * 0.62 - stormDim * 0.18 + lightningFlash * 0.6;

    // Rim light adapts smoothly to golden hour or moonlit cyan
    rimLight.color.lerpColors(MOON_BLUE, SUN_GOLDEN, daylight * 0.7);
    rimLight.intensity = 0.42 + daylight * 0.38;

    // Modulate studio PMREM reflection intensity subtly for dramatic night mood while keeping brass gleaming
    scene.environmentIntensity = 0.34 + daylight * 0.56;

    // Bioluminescent interior mushroom glow lights ramp up at dusk & night
    const bioStrength = nightFactor * (0.35 + 0.65 * growth);
    bioLightCyan.intensity = bioStrength * (1.85 + Math.sin(elapsed * 2.1) * 0.22);
    bioLightAmber.intensity = bioStrength * (1.35 + Math.cos(elapsed * 1.7) * 0.18);

    // Starfield fade-in on clear/mist nights
    starMat.opacity = Math.max(0, (nightFactor - 0.25) * 1.15 * (1 - smoothRain * 0.85));
    starField.rotation.y = elapsed * 0.008;

    // 3. Update Pooled Rain Streaks
    rainMat.opacity = smoothRain * 0.46;
    if (smoothRain > 0.01) {
      const windTilt = (0.04 + windStrength * 0.22) * (weather === 'storm' ? 1.4 : 0.8);
      for (let i = 0; i < rainCount; i++) {
        const rd = rainDrops[i];
        rd.y -= rd.speed * (0.7 + smoothRain * 0.6) * dt;
        if (!rd.inside) {
          rd.x += windTilt * 3.0 * dt;
        }
        const resetY = rd.inside ? groundHeightAt(rd.x, rd.z) + 0.05 : -0.1;
        if (rd.y < resetY) {
          rd.y = rd.inside ? 2.85 + Math.random() * 0.45 : 6.2 + Math.random() * 1.8;
          if (!rd.inside && Math.abs(rd.x) > 7.5) {
            rd.x = -rd.x * 0.7;
          }
        }
        _dummy.position.set(rd.x, rd.y, rd.z);
        _dummy.rotation.set(0, 0, rd.inside ? windTilt * 0.25 : windTilt);
        const lenScale = rd.inside ? 0.55 : 0.95 + smoothRain * 0.45;
        _dummy.scale.set(1, lenScale, 1);
        _dummy.updateMatrix();
        rainInstanced.setMatrixAt(i, _dummy.matrix);
      }
      rainInstanced.instanceMatrix.needsUpdate = true;
      rainInstanced.visible = true;
    } else {
      rainInstanced.visible = false;
    }

    // 4. Update Drifting Interior Mist Wisps
    const mistOpacityBase = smoothMist * 0.24 * (0.65 + 0.35 * daylight);
    for (let i = 0; i < mistSprites.length; i++) {
      const ms = mistSprites[i];
      const swayX = Math.sin(elapsed * (0.28 + windStrength * 0.45) + ms.phase) * 0.24;
      const swayZ = Math.cos(elapsed * (0.22 + windStrength * 0.38) + ms.phase * 1.3) * 0.22;
      const swayY = Math.sin(elapsed * 0.35 + ms.phase) * 0.08;
      ms.sprite.position.set(ms.baseX + swayX, ms.baseY + swayY, ms.baseZ + swayZ);
      ms.mat.opacity = mistOpacityBase * (0.65 + 0.35 * Math.sin(elapsed * 0.5 + ms.phase));
      ms.mat.color.setHex(nightFactor > 0.55 ? 0x99d6dc : 0xdff2ef);
    }

    // Compute dynamic glass condensation target from weather & humidity slider
    const weatherHumidity =
      weather === 'mist' ? 0.85 : weather === 'storm' ? 0.92 : weather === 'rain' ? 0.76 : 0.12;
    const condensationTarget = THREE.MathUtils.clamp(
      weatherHumidity * 0.62 + humidity * 0.58 - daylight * 0.14,
      0.04,
      0.96
    );

    return {
      nightFactor,
      rainIntensity: smoothRain,
      condensationTarget,
    };
  };

  return {
    update,
    dispose: () => {
      scene.remove(root);
      for (const d of disposables) d.dispose();
    },
  };
}
