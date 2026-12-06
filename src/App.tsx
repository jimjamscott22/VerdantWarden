import { useCallback, useEffect, useRef, useState } from 'react';
import { TerrariumEngine } from './engine/TerrariumEngine';
import { ControlDock } from './components/ControlDock';
import type {
  CameraPreset,
  CreatureInfo,
  TelemetrySnapshot,
  TerrariumSettings,
} from './types/terrarium';

const INITIAL_SETTINGS: TerrariumSettings = {
  timeOfDay: 9.2,
  autoDayCycle: false,
  weather: 'mist',
  windStrength: 0.28,
  humidity: 0.42,
  growth: 0.84,
  timeLapsePlaying: false,
  timeLapseSpeed: 10,
  syncDayWithTimeLapse: true,
  cameraMode: 'orbit',
  orbitSpeed: 0.35,
  cameraFov: 40,
  focusedCreatureId: null,
  lidVentOpen: false,
  audioEnabled: false,
  audioVolume: 0.55,
};

function formatClock(hour: number): string {
  const n = ((hour % 24) + 24) % 24;
  const h = Math.floor(n);
  const m = Math.floor((n - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const WEATHER_LABELS: Record<TerrariumSettings['weather'], string> = {
  clear: 'Clear Sun',
  mist: 'Morning Mist',
  rain: 'Rain Shower',
  storm: 'Temperate Storm',
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TerrariumEngine | null>(null);

  const [settings, setSettings] = useState<TerrariumSettings>(INITIAL_SETTINGS);
  const [creatures, setCreatures] = useState<CreatureInfo[]>([]);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>({
    fps: 60,
    timeOfDay: INITIAL_SETTINGS.timeOfDay,
    growth: INITIAL_SETTINGS.growth,
    focusedCreature: null,
    isRecording: false,
    recordingSeconds: 0,
  });
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const toastTimerRef = useRef<number>(0);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  // Mount Three.js engine once inside stable ref container
  useEffect(() => {
    const el = canvasMountRef.current;
    if (!el) return;

    const engine = new TerrariumEngine(el, INITIAL_SETTINGS, {
      onTelemetry: (snap) => setTelemetry(snap),
      onSettingsSync: (patch) =>
        setSettings((prev) => ({
          ...prev,
          ...patch,
        })),
      onCreatureClick: (creature) => {
        showToast(`Tracking ${creature.name} (${creature.latinName})`);
      },
      onToast: showToast,
      onContextLost: (lost) => setContextLost(lost),
    });

    engineRef.current = engine;
    setCreatures(engine.getCreatures());

    return () => {
      window.clearTimeout(toastTimerRef.current);
      engine.dispose();
      engineRef.current = null;
    };
  }, [showToast]);

  // Synchronize React settings state to Three.js engine without remounting WebGL
  useEffect(() => {
    engineRef.current?.updateSettings(settings);
  }, [settings]);

  const handleSettingsChange = useCallback((patch: Partial<TerrariumSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  // Keyboard shortcuts: H = Zen Mode, Space = Play/Pause Time-Lapse, M = Mute Audio
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((c) => !c);
      } else if (e.code === 'Space') {
        e.preventDefault();
        setSettings((prev) => ({ ...prev, timeLapsePlaying: !prev.timeLapsePlaying }));
      } else if (e.key === 'm' || e.key === 'M') {
        setSettings((prev) => ({ ...prev, audioEnabled: !prev.audioEnabled }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handlePresetCamera = useCallback((preset: CameraPreset) => {
    engineRef.current?.applyCameraPreset(preset);
  }, []);

  const handleFocusCreature = useCallback((id: string | null) => {
    engineRef.current?.focusCreature(id);
  }, []);

  const handleCaptureSnapshot = useCallback(() => {
    engineRef.current?.captureSnapshot();
  }, []);

  const handleToggleRecording = useCallback(() => {
    engineRef.current?.toggleTimeLapseRecording();
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0B0F0E] select-none">
      {/* Isolated Full-Bleed WebGL Canvas Container */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
        aria-label="Interactive 3D Glass Terrarium Viewport"
      />

      {/* Minimal Top-Left Botanical Brand & Unboxed Metadata (Zero Pill Clutter) */}
      <header className="fixed top-5 left-6 z-10 pointer-events-none">
        <div className="flex items-center gap-3">
          <img
            src="/favicon.svg"
            alt=""
            className="w-8 h-8 rounded-md shadow-md"
            draggable={false}
          />
          <div>
            <h1 className="font-display text-lg sm:text-xl font-semibold tracking-wide text-[#F2EFE8] leading-tight">
              Verdant Wardian
            </h1>
            <div className="flex items-center gap-2 text-xs text-[#9BA8A1] mt-0.5">
              <span className="font-mono-tabular text-[#D9B057]">
                {formatClock(telemetry.timeOfDay)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{WEATHER_LABELS[settings.weather]}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{Math.round(telemetry.growth * 100)}% Flora</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{telemetry.fps} FPS</span>
            </div>
          </div>
        </div>

        {/* Focused Creature Macro Caption (Only rendered when actively tracking a creature) */}
        {telemetry.focusedCreature && (
          <div
            className="mt-3 px-3.5 py-2 rounded-lg border pointer-events-auto max-w-xs"
            style={{
              backgroundColor: 'rgba(12, 17, 16, 0.90)',
              borderColor: 'rgba(200, 155, 60, 0.30)',
            }}
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-xs font-semibold text-[#F4DFA8]">
                {telemetry.focusedCreature.name}
              </span>
              <button
                type="button"
                onClick={() => handleFocusCreature(null)}
                className="text-[11px] text-[#9BA8A1] hover:text-[#E8EDE9] transition-colors"
              >
                Close
              </button>
            </div>
            <div className="text-[11px] italic text-[#8FA198]">
              {telemetry.focusedCreature.latinName}
            </div>
            <div className="text-xs text-[#D6DDD8] mt-1">{telemetry.focusedCreature.behavior}</div>
          </div>
        )}
      </header>

      {/* Subtle Transient Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="fixed top-5 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-lg border text-xs font-medium text-[#F4DFA8] pointer-events-none"
          style={{
            backgroundColor: 'rgba(13, 18, 17, 0.95)',
            borderColor: 'rgba(200, 155, 60, 0.38)',
          }}
        >
          {toast}
        </div>
      )}

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0B0F0E]/95 p-6 text-center">
          <div className="max-w-sm space-y-2">
            <h2 className="font-display text-lg text-[#F4DFA8]">Graphics Context Interrupted</h2>
            <p className="text-sm text-[#9BA8A1]">
              WebGL rendering was temporarily suspended by the browser. Restoring automatically or
              reload to resume the terrarium.
            </p>
          </div>
        </div>
      )}

      {/* Unified Collapsible Bottom HUD Dock */}
      <ControlDock
        settings={settings}
        creatures={creatures}
        isRecording={telemetry.isRecording}
        recordingSeconds={telemetry.recordingSeconds}
        collapsed={dockCollapsed}
        onToggleCollapse={() => setDockCollapsed((c) => !c)}
        onChange={handleSettingsChange}
        onPresetCamera={handlePresetCamera}
        onFocusCreature={handleFocusCreature}
        onCaptureSnapshot={handleCaptureSnapshot}
        onToggleRecording={handleToggleRecording}
      />
    </main>
  );
}
