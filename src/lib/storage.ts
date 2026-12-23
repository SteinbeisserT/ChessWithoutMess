import type { Locale, PersistedLocalGame } from '../types/chess';

const LOCAL_GAME_KEY = 'mitternachts_salon_local_game_v1';
const PREFS_KEY = 'mitternachts_salon_prefs_v1';
const ONLINE_GAME_KEY = 'mitternachts_salon_online_game_id_v1';

export interface UserPrefs {
  locale: Locale;
  muted: boolean;
}

export function loadPrefs(): UserPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) {
      const browserLang = typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('en') ? 'en' : 'de';
      return { locale: browserLang, muted: false };
    }
    const parsed = JSON.parse(raw) as Partial<UserPrefs>;
    return {
      locale: parsed.locale === 'en' ? 'en' : 'de',
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { locale: 'de', muted: false };
  }
}

export function savePrefs(prefs: UserPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadLocalGame(): PersistedLocalGame | null {
  try {
    const raw = localStorage.getItem(LOCAL_GAME_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedLocalGame;
    if (!parsed || typeof parsed.fen !== 'string' || !Array.isArray(parsed.moves)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalGame(game: PersistedLocalGame): void {
  try {
    localStorage.setItem(LOCAL_GAME_KEY, JSON.stringify(game));
  } catch {
    // Ignore storage quota issues
  }
}

export function clearLocalGame(): void {
  try {
    localStorage.removeItem(LOCAL_GAME_KEY);
  } catch {
    // Ignore storage quota issues
  }
}

export function saveLastOnlineGameId(gameId: string | null): void {
  try {
    if (gameId) {
      localStorage.setItem(ONLINE_GAME_KEY, gameId);
    } else {
      localStorage.removeItem(ONLINE_GAME_KEY);
    }
  } catch {
    // Ignore
  }
}

export function loadLastOnlineGameId(): string | null {
  try {
    return localStorage.getItem(ONLINE_GAME_KEY);
  } catch {
    return null;
  }
}
