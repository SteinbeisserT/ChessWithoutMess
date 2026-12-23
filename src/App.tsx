import { useEffect } from 'react';
import { MotionConfig, AnimatePresence, motion } from 'motion/react';
import { GameView } from './components/GameView';
import { Header } from './components/Header';
import { Lobby } from './components/Lobby';
import { t } from './lib/i18n';
import { parseHashRoute } from './lib/router';
import { preloadSalonPieces } from './components/SalonPieces';
import { useChessStore } from './store/useChessStore';

export default function App() {
  const view = useChessStore((s) => s.view);
  const locale = useChessStore((s) => s.locale);
  const toast = useChessStore((s) => s.toast);
  const bootstrap = useChessStore((s) => s.bootstrap);
  const joinFriendRoom = useChessStore((s) => s.joinFriendRoom);
  const openOnlineGame = useChessStore((s) => s.openOnlineGame);
  const resumeSavedLocal = useChessStore((s) => s.resumeSavedLocal);

  useEffect(() => {
    preloadSalonPieces();
    bootstrap();

    const applyHash = () => {
      const route = parseHashRoute(window.location.hash);
      if (route.view === 'join') {
        void joinFriendRoom(route.code);
      } else if (route.view === 'online') {
        void openOnlineGame(route.gameId);
      } else if (route.view === 'play' && useChessStore.getState().view === 'lobby') {
        resumeSavedLocal();
      }
    };

    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, [bootstrap, joinFriendRoom, openOnlineGame, resumeSavedLocal]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    const isGame = view === 'game';
    document.documentElement.classList.toggle('salon-viewport-lock', isGame);
    document.body.classList.toggle('salon-viewport-lock', isGame);
    return () => {
      document.documentElement.classList.remove('salon-viewport-lock');
      document.body.classList.remove('salon-viewport-lock');
    };
  }, [view]);

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={
          view === 'game'
            ? 'flex h-dvh flex-col overflow-hidden overscroll-none bg-[#0F1220] text-[#F2EDE3]'
            : 'flex min-h-svh flex-col bg-[#0F1220] text-[#F2EDE3]'
        }
      >
        <Header />

        <div
          className={
            view === 'game'
              ? 'flex min-h-0 flex-1 flex-col overflow-hidden'
              : 'flex-1'
          }
        >
          {view === 'lobby' ? <Lobby /> : <GameView />}
        </div>

        {/* Minimal toast notification */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.18 }}
              role="status"
              aria-live="polite"
              className="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2"
            >
              <div
                className={`rounded-xl border px-4 py-2.5 text-sm font-medium shadow-xl ${
                  toast.tone === 'warn'
                    ? 'border-[#E0605A]/60 bg-[#1A1F33] text-[#E0605A]'
                    : toast.tone === 'sage'
                    ? 'border-[#7FB59A]/60 bg-[#1A1F33] text-[#7FB59A]'
                    : 'border-[#D4A857]/50 bg-[#1A1F33] text-[#F2EDE3]'
                }`}
              >
                {toast.text}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {view === 'lobby' && (
          <footer className="sr-only">
            <span>{t(locale, 'appName')}</span>
            <span>{t(locale, 'footerRights')}</span>
          </footer>
        )}
      </div>
    </MotionConfig>
  );
}
