import * as THREE from 'three';

export interface ProceduralTextureSet {
  walnutAlbedo: THREE.CanvasTexture;
  walnutBump: THREE.CanvasTexture;
  brassBump: THREE.CanvasTexture;
  soilAlbedo: THREE.CanvasTexture;
  soilBump: THREE.CanvasTexture;
  barkAlbedo: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  stoneAlbedo: THREE.CanvasTexture;
  condensationRoughness: THREE.CanvasTexture;
  condensationBump: THREE.CanvasTexture;
  mushroomCapAlbedo: THREE.CanvasTexture;
  mothWingAlbedo: THREE.CanvasTexture;
  ladybugShellAlbedo: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  mistPuff: THREE.CanvasTexture;
  sporeGlow: THREE.CanvasTexture;
  tableSlateAlbedo: THREE.CanvasTexture;
  dispose: () => void;
}

// Deterministic pseudo-random helper so procedural textures look consistent and refined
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

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  clamp = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (!clamp) {
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.min(Math.max(maxAnisotropy, 1), 8);
  const allTextures: THREE.CanvasTexture[] = [];
  const register = (tex: THREE.CanvasTexture) => {
    allTextures.push(tex);
    return tex;
  };

  // 1. Aged Walnut Wood (Albedo + Bump)
  const [walnutC, walnutCtx] = makeCanvas(512, 512);
  const [walnutBC, walnutBCtx] = makeCanvas(512, 512);
  {
    const rand = mulberry32(101);
    walnutCtx.fillStyle = '#332218';
    walnutCtx.fillRect(0, 0, 512, 512);
    walnutBCtx.fillStyle = '#808080';
    walnutBCtx.fillRect(0, 0, 512, 512);

    for (let y = 0; y < 512; y += 2) {
      const wave = Math.sin(y * 0.045) * 14 + Math.sin(y * 0.13) * 4;
      const tone = Math.floor(38 + (Math.sin(y * 0.09 + wave * 0.1) * 0.5 + 0.5) * 26);
      walnutCtx.fillStyle = `rgb(${tone + 18}, ${Math.floor(tone * 0.72)}, ${Math.floor(tone * 0.45)})`;
      walnutCtx.fillRect(0, y, 512, 2);

      const bVal = Math.floor(110 + (Math.sin(y * 0.12 + wave * 0.1) * 0.5 + 0.5) * 35);
      walnutBCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      walnutBCtx.fillRect(0, y, 512, 2);
    }
    // Fine dark wood pores
    for (let i = 0; i < 650; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const w = 18 + rand() * 65;
      walnutCtx.fillStyle = `rgba(18, 10, 6, ${0.14 + rand() * 0.22})`;
      walnutCtx.fillRect(x, y, w, 1.5);
      walnutBCtx.fillStyle = `rgba(60, 60, 60, 0.28)`;
      walnutBCtx.fillRect(x, y, w, 1.5);
    }
  }
  const walnutAlbedo = register(finalizeTexture(walnutC, true, aniso, 2, 1));
  const walnutBump = register(finalizeTexture(walnutBC, false, aniso, 2, 1));

  // 2. Brushed Antique Brass (Bump/Roughness variation)
  const [brassBC, brassBCtx] = makeCanvas(256, 256);
  {
    const rand = mulberry32(202);
    brassBCtx.fillStyle = '#909090';
    brassBCtx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      const y = rand() * 256;
      const lum = Math.floor(105 + rand() * 55);
      brassBCtx.fillStyle = `rgba(${lum},${lum},${lum},0.25)`;
      brassBCtx.fillRect(0, y, 256, 1);
    }
    // Subtle patina mottling
    for (let i = 0; i < 45; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const r = 10 + rand() * 28;
      const grad = brassBCtx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, 'rgba(65,65,65,0.22)');
      grad.addColorStop(1, 'rgba(128,128,128,0)');
      brassBCtx.fillStyle = grad;
      brassBCtx.beginPath();
      brassBCtx.arc(x, y, r, 0, Math.PI * 2);
      brassBCtx.fill();
    }
  }
  const brassBump = register(finalizeTexture(brassBC, false, aniso, 2, 2));

  // 3. Fertile Temperate Soil & Moss Bed (Albedo + Bump)
  const [soilC, soilCtx] = makeCanvas(512, 512);
  const [soilBC, soilBCtx] = makeCanvas(512, 512);
  {
    const rand = mulberry32(303);
    soilCtx.fillStyle = '#231b14';
    soilCtx.fillRect(0, 0, 512, 512);
    soilBCtx.fillStyle = '#707070';
    soilBCtx.fillRect(0, 0, 512, 512);

    // Organic patches of deep peat and moss undertones
    for (let i = 0; i < 240; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 12 + rand() * 44;
      const isMossy = rand() > 0.42;
      const grad = soilCtx.createRadialGradient(x, y, 0, x, y, r);
      if (isMossy) {
        const g = Math.floor(55 + rand() * 42);
        grad.addColorStop(0, `rgba(${Math.floor(g * 0.48)}, ${g}, ${Math.floor(g * 0.36)}, 0.55)`);
        grad.addColorStop(1, 'rgba(30, 55, 28, 0)');
      } else {
        const b = Math.floor(28 + rand() * 24);
        grad.addColorStop(0, `rgba(${b + 12}, ${b + 4}, ${b - 4}, 0.5)`);
        grad.addColorStop(1, 'rgba(35, 25, 18, 0)');
      }
      soilCtx.fillStyle = grad;
      soilCtx.beginPath();
      soilCtx.arc(x, y, r, 0, Math.PI * 2);
      soilCtx.fill();
    }
    // Granular soil pebbles and humus flecks
    for (let i = 0; i < 2800; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const s = 1 + rand() * 2.8;
      const v = Math.floor(20 + rand() * 48);
      soilCtx.fillStyle = `rgba(${v + 12}, ${v + 8}, ${v}, 0.55)`;
      soilCtx.fillRect(x, y, s, s);
      const bv = Math.floor(60 + rand() * 145);
      soilBCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      soilBCtx.fillRect(x, y, s, s);
    }
  }
  const soilAlbedo = register(finalizeTexture(soilC, true, aniso, 2, 2));
  const soilBump = register(finalizeTexture(soilBC, false, aniso, 2, 2));

  // 4. Mossy Driftwood Bark (Albedo + Bump)
  const [barkC, barkCtx] = makeCanvas(256, 256);
  const [barkBC, barkBCtx] = makeCanvas(256, 256);
  {
    const rand = mulberry32(404);
    barkCtx.fillStyle = '#3d3024';
    barkCtx.fillRect(0, 0, 256, 256);
    barkBCtx.fillStyle = '#808080';
    barkBCtx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 320; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const w = 2 + rand() * 4;
      const h = 30 + rand() * 90;
      const shade = Math.floor(34 + rand() * 42);
      barkCtx.fillStyle = `rgba(${shade + 16}, ${shade + 7}, ${shade - 4}, 0.45)`;
      barkCtx.fillRect(x, y, w, h);
      const bVal = Math.floor(55 + rand() * 140);
      barkBCtx.fillStyle = `rgba(${bVal},${bVal},${bVal},0.55)`;
      barkBCtx.fillRect(x, y, w, h);
    }
    // Lichen & moss streaks on bark
    for (let i = 0; i < 35; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const r = 6 + rand() * 18;
      const g = barkCtx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(62, 102, 54, 0.48)');
      g.addColorStop(1, 'rgba(62, 102, 54, 0)');
      barkCtx.fillStyle = g;
      barkCtx.beginPath();
      barkCtx.arc(x, y, r, 0, Math.PI * 2);
      barkCtx.fill();
    }
  }
  const barkAlbedo = register(finalizeTexture(barkC, true, aniso, 3, 1));
  const barkBump = register(finalizeTexture(barkBC, false, aniso, 3, 1));

  // 5. Smooth River Stone Albedo
  const [stoneC, stoneCtx] = makeCanvas(256, 256);
  {
    const rand = mulberry32(505);
    stoneCtx.fillStyle = '#535856';
    stoneCtx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 600; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const r = 2 + rand() * 14;
      const v = Math.floor(58 + rand() * 52);
      stoneCtx.fillStyle = `rgba(${v}, ${v + 4}, ${v + 2}, 0.16)`;
      stoneCtx.beginPath();
      stoneCtx.arc(x, y, r, 0, Math.PI * 2);
      stoneCtx.fill();
    }
  }
  const stoneAlbedo = register(finalizeTexture(stoneC, true, aniso, 1, 1));

  // 6. Glass Condensation Roughness & Droplet Bump
  const [condRC, condRCtx] = makeCanvas(512, 512);
  const [condBC, condBCtx] = makeCanvas(512, 512);
  {
    const rand = mulberry32(606);
    // Base clear glass in center/top, subtle misty vignette near bottom corners
    const grad = condRCtx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#101010');
    grad.addColorStop(0.55, '#262626');
    grad.addColorStop(0.85, '#787878');
    grad.addColorStop(1, '#b8b8b8');
    condRCtx.fillStyle = grad;
    condRCtx.fillRect(0, 0, 512, 512);

    condBCtx.fillStyle = '#808080';
    condBCtx.fillRect(0, 0, 512, 512);

    // Soft mist clouds on lower/mid panes
    for (let i = 0; i < 60; i++) {
      const x = rand() * 512;
      const y = 140 + rand() * 370;
      const r = 24 + rand() * 68;
      const g = condRCtx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(195,195,195,0.22)');
      g.addColorStop(1, 'rgba(195,195,195,0)');
      condRCtx.fillStyle = g;
      condRCtx.beginPath();
      condRCtx.arc(x, y, r, 0, Math.PI * 2);
      condRCtx.fill();
    }
    // Fine condensation micro-droplets & downward trails
    for (let i = 0; i < 420; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 1.1 + rand() * 3.4;
      // Droplet bump highlight
      const bg = condBCtx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
      bg.addColorStop(0, 'rgba(240,240,240,0.85)');
      bg.addColorStop(0.7, 'rgba(175,175,175,0.5)');
      bg.addColorStop(1, 'rgba(128,128,128,0)');
      condBCtx.fillStyle = bg;
      condBCtx.beginPath();
      condBCtx.arc(x, y, r, 0, Math.PI * 2);
      condBCtx.fill();

      // Droplets themselves are glossy (low roughness) cutting through mist
      condRCtx.fillStyle = 'rgba(16,16,16,0.65)';
      condRCtx.beginPath();
      condRCtx.arc(x, y, r * 0.85, 0, Math.PI * 2);
      condRCtx.fill();

      // Occasional trickle streak
      if (rand() > 0.88) {
        const len = 25 + rand() * 75;
        condRCtx.strokeStyle = 'rgba(18,18,18,0.45)';
        condRCtx.lineWidth = r * 0.8;
        condRCtx.beginPath();
        condRCtx.moveTo(x, y);
        condRCtx.lineTo(x + (rand() - 0.5) * 4, y - len);
        condRCtx.stroke();
      }
    }
  }
  const condensationRoughness = register(finalizeTexture(condRC, false, aniso, 1, 1, true));
  const condensationBump = register(finalizeTexture(condBC, false, aniso, 1, 1, true));

  // 7. Bioluminescent Mushroom Cap Texture
  const [mushC, mushCtx] = makeCanvas(256, 256);
  {
    const rand = mulberry32(707);
    const grad = mushCtx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#c8f6ee');
    grad.addColorStop(0.45, '#59b5ad');
    grad.addColorStop(0.85, '#2b6a6e');
    grad.addColorStop(1, '#1d474d');
    mushCtx.fillStyle = grad;
    mushCtx.fillRect(0, 0, 256, 256);

    // Subtle radial striations
    for (let x = 0; x < 256; x += 4) {
      mushCtx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      mushCtx.fillRect(x, 0, 1.5, 256);
    }
    // Translucent luminous cap flecks
    for (let i = 0; i < 36; i++) {
      const x = rand() * 256;
      const y = 30 + rand() * 170;
      const r = 3 + rand() * 6;
      mushCtx.fillStyle = 'rgba(225, 255, 250, 0.65)';
      mushCtx.beginPath();
      mushCtx.arc(x, y, r, 0, Math.PI * 2);
      mushCtx.fill();
    }
  }
  const mushroomCapAlbedo = register(finalizeTexture(mushC, true, aniso, 1, 1, true));

  // 8. Iridescent Crystal Moth Wing Texture
  const [mothC, mothCtx] = makeCanvas(256, 256);
  {
    const grad = mothCtx.createLinearGradient(0, 0, 256, 256);
    grad.addColorStop(0, '#d8f3ff');
    grad.addColorStop(0.35, '#8ee8e6');
    grad.addColorStop(0.68, '#b5b8ff');
    grad.addColorStop(1, '#f4d58d');
    mothCtx.fillStyle = grad;
    mothCtx.fillRect(0, 0, 256, 256);

    // Delicate wing veins
    mothCtx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    mothCtx.lineWidth = 2.5;
    for (let i = 0; i < 7; i++) {
      mothCtx.beginPath();
      mothCtx.moveTo(0, 128);
      mothCtx.quadraticCurveTo(110, 30 + i * 32, 250, 20 + i * 36);
      mothCtx.stroke();
    }
    // Eye-spot accent
    const eye = mothCtx.createRadialGradient(175, 110, 4, 175, 110, 28);
    eye.addColorStop(0, '#1e293b');
    eye.addColorStop(0.45, '#38bdf8');
    eye.addColorStop(0.8, '#fde68a');
    eye.addColorStop(1, 'rgba(253,230,138,0)');
    mothCtx.fillStyle = eye;
    mothCtx.beginPath();
    mothCtx.arc(175, 110, 28, 0, Math.PI * 2);
    mothCtx.fill();
  }
  const mothWingAlbedo = register(finalizeTexture(mothC, true, aniso, 1, 1, true));

  // 9. Spotted Ladybug Elytra Shell
  const [bugC, bugCtx] = makeCanvas(256, 256);
  {
    const grad = bugCtx.createRadialGradient(128, 90, 10, 128, 128, 150);
    grad.addColorStop(0, '#ef4444');
    grad.addColorStop(0.7, '#dc2626');
    grad.addColorStop(1, '#991b1b');
    bugCtx.fillStyle = grad;
    bugCtx.fillRect(0, 0, 256, 256);

    // Center elytra seam
    bugCtx.fillStyle = '#111111';
    bugCtx.fillRect(125, 0, 6, 256);

    // Classic symmetric 7-spot pattern
    const spots: [number, number, number][] = [
      [128, 56, 16],
      [76, 98, 15],
      [180, 98, 15],
      [58, 165, 14],
      [198, 165, 14],
      [96, 198, 13],
      [160, 198, 13],
    ];
    for (const [sx, sy, sr] of spots) {
      bugCtx.beginPath();
      bugCtx.arc(sx, sy, sr, 0, Math.PI * 2);
      bugCtx.fill();
    }
  }
  const ladybugShellAlbedo = register(finalizeTexture(bugC, true, aniso, 1, 1, true));

  // 10. Soft Radial Contact Shadow
  const [shadC, shadCtx] = makeCanvas(256, 256);
  {
    const g = shadCtx.createRadialGradient(128, 128, 22, 128, 128, 126);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
    g.addColorStop(0.55, 'rgba(0, 0, 0, 0.42)');
    g.addColorStop(0.82, 'rgba(0, 0, 0, 0.12)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    shadCtx.fillStyle = g;
    shadCtx.fillRect(0, 0, 256, 256);
  }
  const contactShadow = register(finalizeTexture(shadC, true, aniso, 1, 1, true));

  // 11. Volumetric Mist Puff Sprite
  const [mistC, mistCtx] = makeCanvas(128, 128);
  {
    const g = mistCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
    g.addColorStop(0, 'rgba(226, 240, 238, 0.52)');
    g.addColorStop(0.45, 'rgba(210, 230, 228, 0.22)');
    g.addColorStop(1, 'rgba(210, 230, 228, 0)');
    mistCtx.fillStyle = g;
    mistCtx.fillRect(0, 0, 128, 128);
  }
  const mistPuff = register(finalizeTexture(mistC, true, aniso, 1, 1, true));

  // 12. Bioluminescent Spore Point Sprite
  const [sporeC, sporeCtx] = makeCanvas(64, 64);
  {
    const g = sporeCtx.createRadialGradient(32, 32, 1, 32, 32, 30);
    g.addColorStop(0, 'rgba(255, 255, 255, 1)');
    g.addColorStop(0.35, 'rgba(110, 245, 235, 0.85)');
    g.addColorStop(0.7, 'rgba(34, 211, 238, 0.25)');
    g.addColorStop(1, 'rgba(34, 211, 238, 0)');
    sporeCtx.fillStyle = g;
    sporeCtx.fillRect(0, 0, 64, 64);
  }
  const sporeGlow = register(finalizeTexture(sporeC, true, aniso, 1, 1, true));

  // 13. Dark Naturalist Slate Table Surface
  const [slateC, slateCtx] = makeCanvas(512, 512);
  {
    const rand = mulberry32(808);
    slateCtx.fillStyle = '#141918';
    slateCtx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 480; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 10 + rand() * 48;
      const v = Math.floor(17 + rand() * 14);
      slateCtx.fillStyle = `rgba(${v}, ${v + 4}, ${v + 3}, 0.16)`;
      slateCtx.beginPath();
      slateCtx.arc(x, y, r, 0, Math.PI * 2);
      slateCtx.fill();
    }
  }
  const tableSlateAlbedo = register(finalizeTexture(slateC, true, aniso, 4, 4));

  return {
    walnutAlbedo,
    walnutBump,
    brassBump,
    soilAlbedo,
    soilBump,
    barkAlbedo,
    barkBump,
    stoneAlbedo,
    condensationRoughness,
    condensationBump,
    mushroomCapAlbedo,
    mothWingAlbedo,
    ladybugShellAlbedo,
    contactShadow,
    mistPuff,
    sporeGlow,
    tableSlateAlbedo,
    dispose: () => {
      for (const tex of allTextures) {
        tex.dispose();
      }
    },
  };
}
