import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  CameraPreset,
  CreatureInfo,
  TelemetrySnapshot,
  TerrariumSettings,
} from '../types/terrarium';
import { createProceduralTextures } from './textures';
import { createTerrainSystem } from './terrain';
import { createWardianVessel } from './vessel';
import { createFloraSystem } from './flora';
import { createFaunaSystem } from './fauna';
import { createWeatherLightingSystem } from './weatherLighting';
import { TerrariumAudioEngine } from './audio';

export interface EngineCallbacks {
  onTelemetry: (snapshot: TelemetrySnapshot) => void;
  onSettingsSync: (patch: Partial<TerrariumSettings>) => void;
  onCreatureClick: (creature: CreatureInfo) => void;
  onToast: (message: string) => void;
  onContextLost: (lost: boolean) => void;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: THREE.Vector3; target: THREE.Vector3 }> = {
  overview: {
    pos: new THREE.Vector3(5.2, 3.65, 5.5),
    target: new THREE.Vector3(0, 1.85, 0),
  },
  'forest-floor': {
    pos: new THREE.Vector3(2.35, 1.55, 2.75),
    target: new THREE.Vector3(-0.08, 1.05, 0.12),
  },
  canopy: {
    pos: new THREE.Vector3(0.45, 5.95, 3.4),
    target: new THREE.Vector3(0, 1.35, 0),
  },
  profile: {
    pos: new THREE.Vector3(6.2, 2.35, 0.25),
    target: new THREE.Vector3(0, 1.9, 0),
  },
};

// Scratch math objects at module scope (zero GC inside animation loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _ndc = new THREE.Vector2();

function detectSoftwareWebGL(): boolean {
  const probeCanvas = document.createElement('canvas');
  const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param) ?? '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export class TerrariumEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;
  private envRT: THREE.WebGLRenderTarget;

  private textures: ReturnType<typeof createProceduralTextures>;
  private terrain: ReturnType<typeof createTerrainSystem>;
  private vessel: ReturnType<typeof createWardianVessel>;
  private flora: ReturnType<typeof createFloraSystem>;
  private fauna: ReturnType<typeof createFaunaSystem>;
  private weatherLighting: ReturnType<typeof createWeatherLightingSystem>;
  private audio: TerrariumAudioEngine;

  private settings: TerrariumSettings;
  private callbacks: EngineCallbacks;

  private raycaster = new THREE.Raycaster();
  private pointerDownPos = { x: 0, y: 0 };

  // Smooth camera transition targets
  private cameraLerpActive = false;
  private desiredCamPos = new THREE.Vector3();
  private desiredTarget = new THREE.Vector3();

  // Loop & FPS tracking
  private frameId = 0;
  private disposed = false;
  private lastPerfTime = performance.now();
  private elapsed = 0;
  private fpsAccumTime = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private telemetryTimer = 0;

  // WebM Time-Lapse Recorder
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private isRecording = false;
  private recordingStartTime = 0;

  // Bound event listeners for clean removal
  private handleResizeBound: () => void;
  private handlePointerDownBound: (e: PointerEvent) => void;
  private handlePointerUpBound: (e: PointerEvent) => void;
  private handleContextLostBound: (e: Event) => void;
  private handleContextRestoredBound: () => void;

  constructor(
    container: HTMLElement,
    initialSettings: TerrariumSettings,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    // 1. Renderer setup following Three.js Studio PBR & Software-GL directives
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // 2. Scene + Mandatory RoomEnvironment PMREM for glass & brushed brass reflections
    this.scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // 3. Camera & Damped OrbitControls
    this.camera = new THREE.PerspectiveCamera(this.settings.cameraFov, width / height, 0.08, 65);
    this.camera.position.copy(CAMERA_PRESETS.overview.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(CAMERA_PRESETS.overview.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 1.55;
    this.controls.maxDistance = 13.0;
    this.controls.maxPolarAngle = Math.PI * 0.488;
    this.controls.minPolarAngle = 0.14;
    this.controls.panSpeed = 0.65;
    this.controls.rotateSpeed = 0.72;
    this.controls.update();

    // Cancel scripted camera presets immediately when the user grabs controls
    this.controls.addEventListener('start', () => {
      this.cameraLerpActive = false;
      if (this.settings.cameraMode === 'macro-follow') {
        this.settings.cameraMode = 'orbit';
        this.settings.focusedCreatureId = null;
        this.callbacks.onSettingsSync({ cameraMode: 'orbit', focusedCreatureId: null });
      }
    });

    // 4. Build All Modular 3D Ecosystem Subsystems
    this.audio = new TerrariumAudioEngine();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);

    this.weatherLighting = createWeatherLightingSystem(
      this.scene,
      this.textures,
      this.isSoftwareGl
    );

    this.vessel = createWardianVessel(this.textures, this.isSoftwareGl);
    this.scene.add(this.vessel.group);

    this.terrain = createTerrainSystem(this.textures, this.isSoftwareGl);
    this.scene.add(this.terrain.group);

    this.flora = createFloraSystem(this.textures);
    this.scene.add(this.flora.group);

    this.fauna = createFaunaSystem(
      this.textures,
      this.terrain.stonePerches,
      this.terrain.driftwoodPerches,
      this.flora.mushroomPerches,
      {
        onFrogSplash: () => this.audio.playFrogPlop(),
      }
    );
    this.scene.add(this.fauna.group);

    // Pre-warm GPU shaders once before starting continuous 60fps loop
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 5. Event Listeners
    this.handleResizeBound = this.onResize.bind(this);
    this.handlePointerDownBound = this.onPointerDown.bind(this);
    this.handlePointerUpBound = this.onPointerUp.bind(this);
    this.handleContextLostBound = (e: Event) => {
      e.preventDefault();
      this.callbacks.onContextLost(true);
    };
    this.handleContextRestoredBound = () => {
      this.callbacks.onContextLost(false);
    };

    window.addEventListener('resize', this.handleResizeBound);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDownBound);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUpBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLostBound);
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.handleContextRestoredBound
    );

    // 6. Start 60 FPS Render Loop
    this.lastPerfTime = performance.now();
    this.tick();
  }

  public getCreatures(): CreatureInfo[] {
    return this.fauna.creatures;
  }

  public updateSettings(next: TerrariumSettings) {
    const prevAudio = this.settings.audioEnabled;
    const prevVol = this.settings.audioVolume;
    this.settings = { ...next };

    if (next.audioEnabled !== prevAudio) {
      this.audio.setEnabled(next.audioEnabled, next.audioVolume);
    } else if (next.audioVolume !== prevVol) {
      this.audio.setVolume(next.audioVolume);
    }

    // If entering macro follow on a creature, disable static preset lerp
    if (next.cameraMode === 'macro-follow' && next.focusedCreatureId) {
      this.cameraLerpActive = false;
    }
  }

  public applyCameraPreset(preset: CameraPreset) {
    const def = CAMERA_PRESETS[preset];
    this.desiredCamPos.copy(def.pos);
    this.desiredTarget.copy(def.target);
    this.cameraLerpActive = true;
    this.settings.cameraMode = 'orbit';
    this.settings.focusedCreatureId = null;
    this.callbacks.onSettingsSync({ cameraMode: 'orbit', focusedCreatureId: null });
  }

  public focusCreature(creatureId: string | null) {
    if (!creatureId) {
      this.settings.focusedCreatureId = null;
      if (this.settings.cameraMode === 'macro-follow') {
        this.settings.cameraMode = 'orbit';
      }
      this.callbacks.onSettingsSync({
        focusedCreatureId: null,
        cameraMode: this.settings.cameraMode,
      });
      return;
    }
    this.cameraLerpActive = false;
    this.settings.focusedCreatureId = creatureId;
    this.settings.cameraMode = 'macro-follow';
    this.callbacks.onSettingsSync({
      focusedCreatureId: creatureId,
      cameraMode: 'macro-follow',
    });
  }

  public captureSnapshot() {
    // Render synchronously immediately prior to toDataURL since drawing buffer clears after display
    this.renderer.render(this.scene, this.camera);
    const dataUrl = this.renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    a.download = `verdant-wardian-${stamp}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    this.audio.playShutterClick();
    this.callbacks.onToast('Snapshot saved as PNG');
  }

  public toggleTimeLapseRecording(): boolean {
    if (this.isRecording && this.mediaRecorder) {
      this.mediaRecorder.stop();
      return false;
    }

    const canvas = this.renderer.domElement;
    if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      this.callbacks.onToast('Video recording is not supported in this browser — use PNG Snapshot');
      return false;
    }

    try {
      const stream = canvas.captureStream(60);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: 6_500_000,
      });
      this.recordedChunks = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) this.recordedChunks.push(ev.data);
      };
      recorder.onstop = () => {
        this.isRecording = false;
        const blob = new Blob(this.recordedChunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
        a.download = `verdant-wardian-timelapse-${stamp}.webm`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        this.callbacks.onToast('Time-lapse WebM video downloaded');
        this.emitTelemetry();
      };
      recorder.start(250);
      this.mediaRecorder = recorder;
      this.isRecording = true;
      this.recordingStartTime = performance.now();
      this.callbacks.onToast('Recording 60 FPS time-lapse clip...');
      this.emitTelemetry();
      return true;
    } catch {
      this.callbacks.onToast('Unable to start canvas video recorder');
      return false;
    }
  }

  private onResize() {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
  }

  private onPointerDown(e: PointerEvent) {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  }

  private onPointerUp(e: PointerEvent) {
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 6) return; // Ignore orbit drags

    const rect = this.renderer.domElement.getBoundingClientRect();
    _ndc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );

    // 1. Check Layer-1 Creature Proxy Hit Spheres first
    this.raycaster.layers.set(1);
    this.raycaster.setFromCamera(_ndc, this.camera);
    const creatureHits = this.raycaster.intersectObjects(this.fauna.hitProxies, false);
    if (creatureHits.length > 0) {
      const id = creatureHits[0].object.userData.creatureId as string | undefined;
      const found = this.fauna.creatures.find((c) => c.id === id);
      if (found) {
        this.focusCreature(found.id);
        this.callbacks.onCreatureClick(found);
        return;
      }
    }

    // 2. Otherwise check Wardian Glass tap -> resonant crystal chime & startle nearby wildlife!
    this.raycaster.layers.set(0);
    this.raycaster.setFromCamera(_ndc, this.camera);
    const glassHits = this.raycaster.intersectObjects(this.vessel.glassHitMeshes, false);
    if (glassHits.length > 0) {
      this.audio.playGlassTap();
      this.fauna.startleNear(glassHits[0].point);
    }
  }

  private emitTelemetry() {
    const focused =
      this.settings.focusedCreatureId
        ? this.fauna.creatures.find((c) => c.id === this.settings.focusedCreatureId) ?? null
        : null;
    this.callbacks.onTelemetry({
      fps: this.currentFps,
      timeOfDay: this.settings.timeOfDay,
      growth: this.settings.growth,
      focusedCreature: focused,
      isRecording: this.isRecording,
      recordingSeconds: this.isRecording
        ? (performance.now() - this.recordingStartTime) / 1000
        : 0,
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastPerfTime) / 1000;
    this.lastPerfTime = now;
    const dt = Math.min(rawDt, 0.05);
    this.elapsed += dt;

    // FPS meter
    this.fpsAccumTime += rawDt;
    this.fpsFrames++;
    if (this.fpsAccumTime >= 0.5) {
      this.currentFps = Math.min(120, Math.round(this.fpsFrames / this.fpsAccumTime));
      this.fpsAccumTime = 0;
      this.fpsFrames = 0;
    }

    // 1. Advance Time-Lapse Growth & Diurnal Cycle
    let stateMutated = false;
    if (this.settings.timeLapsePlaying) {
      const rate = 0.0085 * this.settings.timeLapseSpeed;
      let nextGrowth = this.settings.growth + dt * rate;
      if (nextGrowth >= 1.0) {
        nextGrowth = 0.06; // Seamless continuous time-lapse cycle
      }
      this.settings.growth = nextGrowth;
      stateMutated = true;

      if (this.settings.syncDayWithTimeLapse) {
        this.settings.timeOfDay = (this.settings.timeOfDay + dt * 0.24 * this.settings.timeLapseSpeed) % 24;
      }
    } else if (this.settings.autoDayCycle) {
      this.settings.timeOfDay = (this.settings.timeOfDay + dt * 0.35) % 24;
      stateMutated = true;
    }

    // 2. Update Weather & Lighting Rig
    const atmo = this.weatherLighting.update(
      dt,
      this.elapsed,
      this.settings.timeOfDay,
      this.settings.weather,
      this.settings.windStrength,
      this.settings.humidity,
      this.settings.growth
    );

    // 3. Update Wardian Vessel (condensation & hinged roof vent)
    this.vessel.update(dt, atmo.condensationTarget, this.settings.lidVentOpen);

    // 4. Update Terrain Water Ripples, Procedural Flora & Miniature Creatures
    this.terrain.update(this.elapsed, atmo.rainIntensity);
    this.flora.update(
      this.elapsed,
      this.settings.growth,
      this.settings.windStrength,
      atmo.nightFactor
    );
    this.fauna.update(
      dt,
      this.elapsed,
      atmo.rainIntensity,
      atmo.nightFactor,
      this.settings.growth
    );

    // 5. Update Procedural Audio Soundscape
    this.audio.update(
      this.elapsed,
      this.settings.weather,
      this.settings.windStrength,
      atmo.nightFactor
    );

    // 6. Smooth Camera Choreography (FOV, Presets, Time-Lapse Orbit, Macro Follow)
    const fovDiff = this.settings.cameraFov - this.camera.fov;
    if (Math.abs(fovDiff) > 0.05) {
      this.camera.fov += fovDiff * (1 - Math.exp(-8 * dt));
      this.camera.updateProjectionMatrix();
    }

    if (this.cameraLerpActive) {
      const k = 1 - Math.exp(-5.2 * dt);
      this.camera.position.lerp(this.desiredCamPos, k);
      this.controls.target.lerp(this.desiredTarget, k);
      if (
        this.camera.position.distanceTo(this.desiredCamPos) < 0.025 &&
        this.controls.target.distanceTo(this.desiredTarget) < 0.025
      ) {
        this.cameraLerpActive = false;
      }
    } else if (this.settings.cameraMode === 'timelapse-orbit') {
      // Silky customizable turntable orbit around terrarium center
      const offsetX = this.camera.position.x - this.controls.target.x;
      const offsetZ = this.camera.position.z - this.controls.target.z;
      const angle = this.settings.orbitSpeed * 0.42 * dt;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      this.camera.position.x = this.controls.target.x + offsetX * cosA - offsetZ * sinA;
      this.camera.position.z = this.controls.target.z + offsetX * sinA + offsetZ * cosA;
    } else if (
      this.settings.cameraMode === 'macro-follow' &&
      this.settings.focusedCreatureId &&
      this.fauna.getCreatureWorldPosition(this.settings.focusedCreatureId, _vecA)
    ) {
      // Exponentially damped close-up portrait tracking
      const kTarget = 1 - Math.exp(-5.5 * dt);
      const kCam = 1 - Math.exp(-2.8 * dt);
      this.controls.target.lerp(_vecA, kTarget);

      // Compute graceful macro standoff vector pointing outward from terrarium core
      _vecB.set(_vecA.x, 0, _vecA.z);
      if (_vecB.lengthSq() < 0.02) {
        _vecB.set(1, 0, 1);
      }
      _vecB.normalize();
      const desiredX = _vecA.x + _vecB.x * 1.45;
      const desiredY = Math.max(1.05, _vecA.y + 0.55);
      const desiredZ = _vecA.z + _vecB.z * 1.45;
      _vecB.set(desiredX, desiredY, desiredZ);
      this.camera.position.lerp(_vecB, kCam);
    }

    this.controls.update();

    // 7. Render Frame
    this.renderer.render(this.scene, this.camera);

    // 8. Throttled Telemetry & State Sync to React HUD (~5 Hz so React never drops frames)
    this.telemetryTimer += rawDt;
    if (this.telemetryTimer >= 0.18) {
      this.telemetryTimer = 0;
      this.emitTelemetry();
      if (stateMutated) {
        this.callbacks.onSettingsSync({
          growth: this.settings.growth,
          timeOfDay: this.settings.timeOfDay,
        });
      }
    }

    // 9. Schedule Next Frame (Software-GL fence-sync safe vs Native 60fps rAF)
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    if (this.isRecording && this.mediaRecorder) {
      try {
        this.mediaRecorder.stop();
      } catch {
        // ignore
      }
    }

    window.removeEventListener('resize', this.handleResizeBound);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDownBound);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUpBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLostBound);
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.handleContextRestoredBound
    );

    this.audio.dispose();
    this.fauna.dispose();
    this.flora.dispose();
    this.terrain.dispose();
    this.vessel.dispose();
    this.weatherLighting.dispose();
    this.textures.dispose();
    this.envRT.dispose();
    this.controls.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
