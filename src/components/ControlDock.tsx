import React, { useState } from 'react';
import {
  Sun,
  CloudRain,
  CloudFog,
  CloudLightning,
  Sparkles,
  Play,
  Pause,
  RotateCcw,
  Camera,
  Video,
  Square,
  Volume2,
  VolumeX,
  ChevronDown,
  ChevronUp,
  Bug,
  Compass,
  Wind,
  Droplets,
  Aperture,
} from 'lucide-react';
import type {
  CameraMode,
  CameraPreset,
  CreatureInfo,
  TerrariumSettings,
  WeatherType,
} from '../types/terrarium';

type DockTab = 'atmosphere' | 'timelapse' | 'wildlife' | 'camera';

interface ControlDockProps {
  settings: TerrariumSettings;
  creatures: CreatureInfo[];
  isRecording: boolean;
  recordingSeconds: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onChange: (patch: Partial<TerrariumSettings>) => void;
  onPresetCamera: (preset: CameraPreset) => void;
  onFocusCreature: (id: string | null) => void;
  onCaptureSnapshot: () => void;
  onToggleRecording: () => void;
}

function formatHour(hour: number): string {
  const normalized = ((hour % 24) + 24) % 24;
  const h = Math.floor(normalized);
  const m = Math.floor((normalized - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const ControlDock: React.FC<ControlDockProps> = ({
  settings,
  creatures,
  isRecording,
  recordingSeconds,
  collapsed,
  onToggleCollapse,
  onChange,
  onPresetCamera,
  onFocusCreature,
  onCaptureSnapshot,
  onToggleRecording,
}) => {
  const [activeTab, setActiveTab] = useState<DockTab>('atmosphere');

  const weatherOptions: Array<{ id: WeatherType; label: string; icon: React.ReactNode }> = [
    { id: 'clear', label: 'Clear', icon: <Sun className="w-3.5 h-3.5" /> },
    { id: 'mist', label: 'Mist', icon: <CloudFog className="w-3.5 h-3.5" /> },
    { id: 'rain', label: 'Rain', icon: <CloudRain className="w-3.5 h-3.5" /> },
    { id: 'storm', label: 'Storm', icon: <CloudLightning className="w-3.5 h-3.5" /> },
  ];

  const timePresets: Array<{ label: string; hour: number }> = [
    { label: 'Dawn', hour: 6.5 },
    { label: 'Noon', hour: 12.5 },
    { label: 'Golden', hour: 17.6 },
    { label: 'Night', hour: 22.5 },
  ];

  const cameraModes: Array<{ id: CameraMode; label: string }> = [
    { id: 'orbit', label: 'Free Orbit' },
    { id: 'timelapse-orbit', label: 'Time-Lapse Orbit' },
    { id: 'macro-follow', label: 'Macro Follow' },
  ];

  const cameraPresets: Array<{ id: CameraPreset; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'forest-floor', label: 'Forest Floor' },
    { id: 'canopy', label: 'Canopy' },
    { id: 'profile', label: 'Side Profile' },
  ];

  return (
    <div
      className="fixed bottom-4 left-1/2 z-20 flex flex-col items-center pointer-events-none transition-transform duration-300 ease-out"
      style={{
        width: 'min(900px, 94vw)',
        transform: collapsed
          ? 'translate(-50%, calc(100% - 30px))'
          : 'translate(-50%, 0)',
      }}
    >
      {/* Attached Collapse / Zen Mode Toggle Handle */}
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-label={collapsed ? 'Show Controls' : 'Hide Controls'}
        className="pointer-events-auto flex items-center gap-1.5 px-3.5 py-1 text-xs font-medium text-[#D6DDD8] hover:text-[#F3DFAD] transition-colors rounded-t-lg border border-b-0 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#C89B3C]"
        style={{
          backgroundColor: 'rgba(13, 18, 17, 0.94)',
          borderColor: 'rgba(200, 155, 60, 0.28)',
        }}
      >
        {collapsed ? (
          <>
            <ChevronUp className="w-3.5 h-3.5 text-[#C89B3C]" />
            <span>Show Controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="w-3.5 h-3.5 text-[#C89B3C]" />
            <span>Hide Controls</span>
          </>
        )}
      </button>

      {/* Unified Horizontal Botanical Console (No backdrop-filter over WebGL) */}
      <div
        className="pointer-events-auto w-full rounded-xl border shadow-2xl overflow-hidden"
        style={{
          backgroundColor: 'rgba(12, 17, 16, 0.94)',
          borderColor: 'rgba(200, 155, 60, 0.28)',
          boxShadow: '0 18px 48px rgba(0, 0, 0, 0.65)',
        }}
      >
        {/* Top Row: Segmented Navigation Tabs + Global Audio & Snapshot Quick Actions */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b"
          style={{ borderColor: 'rgba(232, 237, 233, 0.08)' }}
        >
          {/* Functional Mode Tabs */}
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'atmosphere', label: 'Atmosphere', icon: <Sun className="w-3.5 h-3.5" /> },
                { id: 'timelapse', label: 'Growth & Time-Lapse', icon: <Sparkles className="w-3.5 h-3.5" /> },
                { id: 'wildlife', label: 'Wildlife', icon: <Bug className="w-3.5 h-3.5" /> },
                { id: 'camera', label: 'Camera & Capture', icon: <Compass className="w-3.5 h-3.5" /> },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#C89B3C] ${
                    active
                      ? 'bg-[#C89B3C]/20 text-[#F4DFA8] border border-[#C89B3C]/45'
                      : 'text-[#9BA8A1] hover:text-[#E8EDE9] hover:bg-white/5 border border-transparent'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Persistent Quick Audio & Snapshot Strip */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onChange({ audioEnabled: !settings.audioEnabled })}
              aria-label={settings.audioEnabled ? 'Mute ambient audio' : 'Enable ambient audio'}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#C89B3C] ${
                settings.audioEnabled
                  ? 'bg-[#10B981]/18 text-[#6EE7B7] border border-[#10B981]/35'
                  : 'text-[#9BA8A1] hover:text-[#E8EDE9] bg-white/5 border border-transparent'
              }`}
            >
              {settings.audioEnabled ? (
                <Volume2 className="w-3.5 h-3.5" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
              <span>{settings.audioEnabled ? 'Audio On' : 'Audio Off'}</span>
            </button>

            {settings.audioEnabled && (
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={settings.audioVolume}
                aria-label="Master audio volume"
                onChange={(e) => onChange({ audioVolume: parseFloat(e.target.value) })}
                className="wardian-slider w-16 hidden sm:block"
              />
            )}

            <button
              type="button"
              onClick={onCaptureSnapshot}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#0B0F0E] bg-[#D9B057] hover:bg-[#E8C676] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-white"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Snapshot</span>
            </button>
          </div>
        </div>

        {/* Active Tab Control Body */}
        <div className="px-4 py-3">
          {activeTab === 'atmosphere' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              {/* Day / Night Lighting Control */}
              <div className="md:col-span-5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#A8B5AE] font-medium">Day / Night Lighting</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-[#F4DFA8]">
                      {formatHour(settings.timeOfDay)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onChange({ autoDayCycle: !settings.autoDayCycle })}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                        settings.autoDayCycle
                          ? 'bg-[#C89B3C]/25 text-[#F4DFA8]'
                          : 'bg-white/6 text-[#9BA8A1] hover:text-[#E8EDE9]'
                      }`}
                    >
                      {settings.autoDayCycle ? 'Cycle On' : 'Manual'}
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={0.05}
                  value={settings.timeOfDay}
                  aria-label="Time of day"
                  onChange={(e) =>
                    onChange({ timeOfDay: parseFloat(e.target.value), autoDayCycle: false })
                  }
                  className="wardian-slider w-full"
                />
                <div className="flex items-center gap-1.5">
                  {timePresets.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => onChange({ timeOfDay: p.hour, autoDayCycle: false })}
                      className="flex-1 py-1 text-[11px] font-medium text-[#B8C4BD] hover:text-[#F4DFA8] bg-white/5 hover:bg-white/10 rounded transition-colors whitespace-nowrap shrink-0"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Weather & Microclimate */}
              <div className="md:col-span-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#A8B5AE] font-medium">Weather</span>
                  <button
                    type="button"
                    onClick={() => onChange({ lidVentOpen: !settings.lidVentOpen })}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      settings.lidVentOpen
                        ? 'bg-[#10B981]/20 text-[#6EE7B7]'
                        : 'bg-white/6 text-[#9BA8A1] hover:text-[#E8EDE9]'
                    }`}
                  >
                    {settings.lidVentOpen ? 'Roof Vent Open' : 'Roof Vent Closed'}
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {weatherOptions.map((w) => {
                    const active = settings.weather === w.id;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => onChange({ weather: w.id })}
                        className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-[#C89B3C]/22 text-[#F4DFA8] border border-[#C89B3C]/45'
                            : 'bg-white/5 text-[#9BA8A1] hover:text-[#E8EDE9] border border-transparent'
                        }`}
                      >
                        {w.icon}
                        <span>{w.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Breeze & Condensation Humidity Sliders */}
              <div className="md:col-span-3 space-y-2.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#A8B5AE]">
                    <span className="flex items-center gap-1">
                      <Wind className="w-3 h-3 text-[#C89B3C]" />
                      Breeze
                    </span>
                    <span className="font-mono-tabular text-[#D6DDD8]">
                      {Math.round(settings.windStrength * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={settings.windStrength}
                    aria-label="Wind breeze strength"
                    onChange={(e) => onChange({ windStrength: parseFloat(e.target.value) })}
                    className="wardian-slider w-full"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#A8B5AE]">
                    <span className="flex items-center gap-1">
                      <Droplets className="w-3 h-3 text-[#22D3EE]" />
                      Condensation
                    </span>
                    <span className="font-mono-tabular text-[#D6DDD8]">
                      {Math.round(settings.humidity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={settings.humidity}
                    aria-label="Glass condensation humidity"
                    onChange={(e) => onChange({ humidity: parseFloat(e.target.value) })}
                    className="wardian-slider w-full"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'timelapse' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              {/* Botanical Age Scrubber */}
              <div className="md:col-span-6 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#A8B5AE] font-medium">Botanical Growth Stage</span>
                  <span className="font-mono-tabular text-[#6EE7B7]">
                    {Math.round(settings.growth * 100)}% ·{' '}
                    {settings.growth < 0.28
                      ? 'Fiddlehead Spores'
                      : settings.growth < 0.65
                      ? 'Unfurling Fronds'
                      : 'Lush Mature Canopy'}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.005}
                  value={settings.growth}
                  aria-label="Botanical growth maturity"
                  onChange={(e) =>
                    onChange({ growth: parseFloat(e.target.value), timeLapsePlaying: false })
                  }
                  className="wardian-slider w-full"
                />
                <div className="flex items-center justify-between text-[11px] text-[#7D8C84]">
                  <span>Day 1 · Spores</span>
                  <span>Day 18 · Sprouting</span>
                  <span>Day 45 · Full Bloom</span>
                </div>
              </div>

              {/* Playback Speed & Sync Controls */}
              <div className="md:col-span-6 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!settings.timeLapsePlaying && settings.growth >= 0.98) {
                      onChange({ growth: 0.06, timeLapsePlaying: true });
                    } else {
                      onChange({ timeLapsePlaying: !settings.timeLapsePlaying });
                    }
                  }}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    settings.timeLapsePlaying
                      ? 'bg-[#10B981]/22 text-[#6EE7B7] border border-[#10B981]/45'
                      : 'bg-[#D9B057] text-[#0B0F0E] hover:bg-[#E8C676]'
                  }`}
                >
                  {settings.timeLapsePlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause Growth</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Play Time-Lapse</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onChange({ growth: 0.06, timeLapsePlaying: true })}
                  title="Restart growth from spores"
                  className="flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium text-[#B8C4BD] hover:text-[#E8EDE9] bg-white/5 hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Replay</span>
                </button>

                <div className="flex items-center gap-1 bg-white/5 p-1 rounded-lg">
                  {([1, 10, 50] as const).map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => onChange({ timeLapseSpeed: spd })}
                      className={`px-2 py-1 rounded text-[11px] font-mono-tabular font-medium transition-colors whitespace-nowrap shrink-0 ${
                        settings.timeLapseSpeed === spd
                          ? 'bg-[#C89B3C]/30 text-[#F4DFA8]'
                          : 'text-[#9BA8A1] hover:text-[#E8EDE9]'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onChange({ syncDayWithTimeLapse: !settings.syncDayWithTimeLapse })
                  }
                  className={`px-2.5 py-2 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    settings.syncDayWithTimeLapse
                      ? 'bg-[#C89B3C]/20 text-[#F4DFA8] border border-[#C89B3C]/40'
                      : 'bg-white/5 text-[#9BA8A1] hover:text-[#E8EDE9] border border-transparent'
                  }`}
                >
                  Sync Sun Arc
                </button>
              </div>
            </div>
          )}

          {activeTab === 'wildlife' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#A8B5AE]">
                  Select any creature for macro lens tracking, or click directly inside the glass.
                </span>
                {settings.focusedCreatureId && (
                  <button
                    type="button"
                    onClick={() => onFocusCreature(null)}
                    className="text-[#F4DFA8] hover:underline font-medium whitespace-nowrap shrink-0"
                  >
                    Release Camera
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                {creatures.map((c) => {
                  const active = settings.focusedCreatureId === c.id;
                  const speciesLabel =
                    c.species === 'moth'
                      ? 'Crystal Moth'
                      : c.species === 'ladybug'
                      ? 'Ladybug'
                      : 'Micro Frog';
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onFocusCreature(active ? null : c.id)}
                      className={`flex flex-col items-start px-3 py-1.5 rounded-lg text-left transition-colors shrink-0 border ${
                        active
                          ? 'bg-[#C89B3C]/22 border-[#C89B3C]/50 text-[#F4DFA8]'
                          : 'bg-white/5 border-transparent text-[#D6DDD8] hover:bg-white/10'
                      }`}
                    >
                      <span className="text-xs font-medium whitespace-nowrap">{c.name}</span>
                      <span className="text-[11px] text-[#8E9E96] whitespace-nowrap">
                        {speciesLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'camera' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              {/* Camera Mode & Presets */}
              <div className="md:col-span-5 space-y-2">
                <div className="flex items-center gap-1 bg-white/5 p-1 rounded-lg">
                  {cameraModes.map((m) => {
                    const active = settings.cameraMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          if (m.id === 'macro-follow' && !settings.focusedCreatureId && creatures[0]) {
                            onFocusCreature(creatures[0].id);
                          } else {
                            onChange({
                              cameraMode: m.id,
                              focusedCreatureId: m.id === 'macro-follow' ? settings.focusedCreatureId : null,
                            });
                          }
                        }}
                        className={`flex-1 py-1 px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-[#C89B3C]/28 text-[#F4DFA8]'
                            : 'text-[#9BA8A1] hover:text-[#E8EDE9]'
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-1.5">
                  {cameraPresets.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onPresetCamera(p.id)}
                      className="flex-1 py-1 text-[11px] font-medium text-[#B8C4BD] hover:text-[#F4DFA8] bg-white/5 hover:bg-white/10 rounded transition-colors whitespace-nowrap shrink-0"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Lens FOV & Orbit Speed */}
              <div className="md:col-span-4 space-y-2">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#A8B5AE]">
                    <span className="flex items-center gap-1">
                      <Aperture className="w-3 h-3 text-[#C89B3C]" />
                      Lens FOV
                    </span>
                    <span className="font-mono-tabular text-[#D6DDD8]">{settings.cameraFov}°</span>
                  </div>
                  <input
                    type="range"
                    min={28}
                    max={62}
                    step={1}
                    value={settings.cameraFov}
                    aria-label="Camera field of view"
                    onChange={(e) => onChange({ cameraFov: parseFloat(e.target.value) })}
                    className="wardian-slider w-full"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#A8B5AE]">
                    <span>Orbit Sweep Speed</span>
                    <span className="font-mono-tabular text-[#D6DDD8]">
                      {settings.orbitSpeed.toFixed(2)} rad/s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.05}
                    value={settings.orbitSpeed}
                    aria-label="Time-lapse orbit sweep speed"
                    onChange={(e) =>
                      onChange({
                        orbitSpeed: parseFloat(e.target.value),
                        cameraMode: 'timelapse-orbit',
                      })
                    }
                    className="wardian-slider w-full"
                  />
                </div>
              </div>

              {/* Video Time-Lapse Recorder */}
              <div className="md:col-span-3 flex flex-col items-stretch gap-1.5">
                <button
                  type="button"
                  onClick={onToggleRecording}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isRecording
                      ? 'bg-[#DC2626] text-white hover:bg-[#B91C1C]'
                      : 'bg-white/8 text-[#E8EDE9] hover:bg-white/14 border border-[#C89B3C]/35'
                  }`}
                >
                  {isRecording ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span className="font-mono-tabular">
                        Stop ({recordingSeconds.toFixed(1)}s)
                      </span>
                    </>
                  ) : (
                    <>
                      <Video className="w-3.5 h-3.5 text-[#C89B3C]" />
                      <span>Record Time-Lapse</span>
                    </>
                  )}
                </button>
                <span className="text-[10px] text-center text-[#7D8C84]">
                  Exports 60 FPS WebM clip
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
