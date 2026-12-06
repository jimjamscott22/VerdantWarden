export type WeatherType = 'clear' | 'mist' | 'rain' | 'storm';

export type CameraMode = 'orbit' | 'timelapse-orbit' | 'macro-follow';

export type CameraPreset = 'overview' | 'forest-floor' | 'canopy' | 'profile';

export type CreatureSpecies = 'moth' | 'ladybug' | 'frog';

export interface CreatureInfo {
  id: string;
  name: string;
  species: CreatureSpecies;
  latinName: string;
  behavior: string;
}

export interface TerrariumSettings {
  /** Hour of day from 0.0 to 24.0 */
  timeOfDay: number;
  /** Whether diurnal cycle advances automatically */
  autoDayCycle: boolean;
  /** Active atmospheric weather condition */
  weather: WeatherType;
  /** Wind breeze strength (0 to 1) */
  windStrength: number;
  /** Inner glass condensation intensity override/multiplier (0 to 1) */
  humidity: number;
  /** Procedural botanical growth maturity (0.05 to 1.0) */
  growth: number;
  /** Whether time-lapse botanical growth is currently advancing */
  timeLapsePlaying: boolean;
  /** Time-lapse speed multiplier (1, 10, 50) */
  timeLapseSpeed: 1 | 10 | 50;
  /** Sync rapid sun/moon cycle with time-lapse playback */
  syncDayWithTimeLapse: boolean;
  /** Active camera behavior mode */
  cameraMode: CameraMode;
  /** Orbit speed during timelapse-orbit mode (-1 to 1) */
  orbitSpeed: number;
  /** Camera field of view in degrees (28 to 62) */
  cameraFov: number;
  /** ID of currently inspected creature when in macro-follow mode */
  focusedCreatureId: string | null;
  /** Whether the upper glass ventilation roof panel is slightly tilted open */
  lidVentOpen: boolean;
  /** Master Web Audio enabled state */
  audioEnabled: boolean;
  /** Master volume (0 to 1) */
  audioVolume: number;
}

export interface TelemetrySnapshot {
  fps: number;
  timeOfDay: number;
  growth: number;
  focusedCreature: CreatureInfo | null;
  isRecording: boolean;
  recordingSeconds: number;
}
