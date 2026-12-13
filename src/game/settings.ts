export type Quality = 'performance' | 'balanced' | 'high';
export interface Settings {
  quality: Quality;
  muted: boolean;
  sensitivity: number;
  shake: boolean;
  music: boolean;
  musicVolume: number;
}
const defaults: Settings = {
  quality: 'balanced',
  muted: false,
  sensitivity: 1,
  shake: true,
  music: true,
  musicVolume: 0.65,
};

export function readSettings(): Settings {
  try {
    const value = JSON.parse(
      localStorage.getItem('ironfront_settings') || '{}'
    );
    return {
      quality: ['performance', 'balanced', 'high'].includes(value.quality)
        ? value.quality
        : 'balanced',
      muted: value.muted === true,
      sensitivity: Number.isFinite(value.sensitivity)
        ? Math.max(0.4, Math.min(1.8, value.sensitivity))
        : 1,
      shake: value.shake !== false,
      music: value.music !== false,
      musicVolume:
        typeof value.musicVolume === 'number' &&
        Number.isFinite(value.musicVolume)
          ? Math.max(0, Math.min(1, value.musicVolume))
          : defaults.musicVolume,
    };
  } catch {
    return { ...defaults };
  }
}

export function writeSettings(value: Settings) {
  try {
    localStorage.setItem('ironfront_settings', JSON.stringify(value));
  } catch {
    /* Private browsing. */
  }
}
