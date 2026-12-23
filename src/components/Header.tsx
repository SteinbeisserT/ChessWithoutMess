import { Volume2, VolumeX } from 'lucide-react';
import { t } from '../lib/i18n';
import { useChessStore } from '../store/useChessStore';

export function Header() {
  const view = useChessStore((s) => s.view);
  const locale = useChessStore((s) => s.locale);
  const muted = useChessStore((s) => s.muted);
  const goToLobby = useChessStore((s) => s.goToLobby);
  const setLocale = useChessStore((s) => s.setLocale);
  const toggleMute = useChessStore((s) => s.toggleMute);

  // Keep the menu and active board canvas unobstructed; game controls live in the side panel
  if (view === 'lobby' || view === 'game') {
    return null;
  }

  return (
    <header className="w-full shrink-0 border-b-[4px] border-[#171A2B] bg-[#0F1220]">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-3 sm:px-5">
        <button
          type="button"
          onClick={goToLobby}
          className="font-display text-lg sm:text-xl font-black tracking-tight text-[#E8DCC4] hover:text-[#D4A857] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {t(locale, 'appName')}
        </button>

        <nav className="flex items-center gap-5 text-sm font-bold">
          <button
            type="button"
            onClick={goToLobby}
            className="whitespace-nowrap shrink-0 text-[#9AA0B8] hover:text-[#E8DCC4] transition-colors cursor-pointer"
          >
            {t(locale, 'navSalon')}
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={t(locale, muted ? 'unmuteSound' : 'muteSound')}
            title={t(locale, muted ? 'unmuteSound' : 'muteSound')}
            className="cartoon-btn cartoon-btn-dark flex h-10 w-10 items-center justify-center rounded-xl! border-[3px]! shadow-[0_3px_0_#171A2B]!"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setLocale(locale === 'de' ? 'en' : 'de')}
            aria-label={t(locale, 'switchLangLabel')}
            title={t(locale, 'switchLangLabel')}
            className="cartoon-btn cartoon-btn-dark flex h-10 items-center justify-center rounded-xl! border-[3px]! px-3 text-xs tracking-wider shadow-[0_3px_0_#171A2B]! whitespace-nowrap shrink-0"
          >
            {locale === 'de' ? 'EN' : 'DE'}
          </button>
        </div>
      </div>
    </header>
  );
}
