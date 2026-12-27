import type { AppSettings } from '@/types/chess';

const SETTINGS_KEY = 'sigmaanalyse_settings_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  username: '',
  defaultEngineTier: 'fast',
  fastDepth: 12,
  strongDepth: 16,
  multiPv: 3,
  boardTheme: 'slate',
  showCoordinates: true,
  showEvalBar: true,
  showBestMoveArrow: true,
  includeVariantsByDefault: false,
  theme: 'light',
};

export function loadSettings(): AppSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_SETTINGS };
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      username: typeof parsed.username === 'string' ? parsed.username.trim().toLowerCase() : '',
      defaultEngineTier: parsed.defaultEngineTier === 'strong' ? 'strong' : 'fast',
      fastDepth: clampInt(parsed.fastDepth, 8, 18, DEFAULT_SETTINGS.fastDepth),
      strongDepth: clampInt(parsed.strongDepth, 10, 22, DEFAULT_SETTINGS.strongDepth),
      multiPv: clampInt(parsed.multiPv, 1, 4, DEFAULT_SETTINGS.multiPv),
      boardTheme: isValidBoardTheme(parsed.boardTheme) ? parsed.boardTheme : DEFAULT_SETTINGS.boardTheme,
      showCoordinates: typeof parsed.showCoordinates === 'boolean' ? parsed.showCoordinates : true,
      showEvalBar: typeof parsed.showEvalBar === 'boolean' ? parsed.showEvalBar : true,
      showBestMoveArrow: typeof parsed.showBestMoveArrow === 'boolean' ? parsed.showBestMoveArrow : true,
      includeVariantsByDefault:
        typeof parsed.includeVariantsByDefault === 'boolean' ? parsed.includeVariantsByDefault : false,
      theme: parsed.theme === 'dark' || parsed.theme === 'light' || parsed.theme === 'system' ? parsed.theme : 'light',
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(next: AppSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({
        ...next,
        username: next.username.trim().toLowerCase(),
      })
    );
  } catch {
    // Ignore storage quota errors silently; caller can handle if needed
  }
}

export function resetSettings(): AppSettings {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(SETTINGS_KEY);
    } catch {
      // Ignore
    }
  }
  return { ...DEFAULT_SETTINGS };
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function isValidBoardTheme(val: unknown): val is AppSettings['boardTheme'] {
  return val === 'slate' || val === 'wood' || val === 'sage' || val === 'ocean';
}
