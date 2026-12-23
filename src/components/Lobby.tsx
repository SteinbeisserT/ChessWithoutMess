import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, AlertCircle, Volume2, VolumeX } from 'lucide-react';
import { BOTS } from '../lib/bots';
import { t, type TranslationKey } from '../lib/i18n';
import { useChessStore } from '../store/useChessStore';
import { TIME_CONTROL_LIST, type ColorChoice } from '../types/chess';
import { BotAvatar } from './BotAvatar';

type MenuScreen = 'home' | 'bots' | 'local' | 'figures' | 'settings' | 'online';

interface FigureEntry {
  key: string;
  color: 'w' | 'b';
  labelKey: TranslationKey;
}

const ALL_FIGURES: FigureEntry[] = [
  { key: 'wK', color: 'w', labelKey: 'pieceKing' },
  { key: 'wQ', color: 'w', labelKey: 'pieceQueen' },
  { key: 'wR', color: 'w', labelKey: 'pieceRook' },
  { key: 'wB', color: 'w', labelKey: 'pieceBishop' },
  { key: 'wN', color: 'w', labelKey: 'pieceKnight' },
  { key: 'wP', color: 'w', labelKey: 'piecePawn' },
  { key: 'bK', color: 'b', labelKey: 'pieceKing' },
  { key: 'bQ', color: 'b', labelKey: 'pieceQueen' },
  { key: 'bR', color: 'b', labelKey: 'pieceRook' },
  { key: 'bB', color: 'b', labelKey: 'pieceBishop' },
  { key: 'bN', color: 'b', labelKey: 'pieceKnight' },
  { key: 'bP', color: 'b', labelKey: 'piecePawn' },
];

function getPieceSrc(pieceKey: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}assets/pieces/${pieceKey}.png`;
}

function pickRandomFigureKey(exclude?: string): string {
  const pool = exclude ? ALL_FIGURES.filter((f) => f.key !== exclude) : ALL_FIGURES;
  return pool[Math.floor(Math.random() * pool.length)]?.key ?? 'wK';
}

function ArchShowcase({ figureKey }: { figureKey: string }) {
  // 2 rows x 6 cols flat checkerboard strip at the bottom of the arch
  const rows = [0, 1];
  const cols = [0, 1, 2, 3, 4, 5];

  return (
    <div className="mx-auto w-full max-w-[300px] sm:max-w-[340px] lg:max-w-[390px]">
      <div className="cartoon-arch-frame relative flex aspect-[3/3.65] w-full flex-col justify-end">
        {/* Flat checkerboard floor strip (no gradients) */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 grid h-[27%] grid-cols-6 grid-rows-2">
          {rows.map((r) =>
            cols.map((c) => {
              const isDark = (r + c) % 2 === 0;
              return (
                <div
                  key={`${r}-${c}`}
                  className={isDark ? 'bg-[#1D2744]' : 'bg-[#E8DCC4]'}
                />
              );
            })
          )}
        </div>

        {/* Illustrated figure standing cleanly inside the arch */}
        <div className="relative z-10 flex h-[88%] w-full items-end justify-center px-3 pb-[5%]">
          <AnimatePresence mode="wait">
            <motion.img
              key={figureKey}
              src={getPieceSrc(figureKey)}
              alt=""
              draggable={false}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="h-full w-full object-contain object-bottom select-none"
            />
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

export function Lobby() {
  const locale = useChessStore((s) => s.locale);
  const muted = useChessStore((s) => s.muted);
  const selectedBotId = useChessStore((s) => s.selectedBotId);
  const selectedColorChoice = useChessStore((s) => s.selectedColorChoice);
  const selectedTimeControl = useChessStore((s) => s.selectedTimeControl);
  const autoFlipLocal = useChessStore((s) => s.autoFlipLocal);
  const onlineConfigured = useChessStore((s) => s.onlineConfigured);
  const onlineBusy = useChessStore((s) => s.onlineBusy);
  const onlineError = useChessStore((s) => s.onlineError);
  const hasResumableLocal = useChessStore((s) => s.hasResumableLocal);

  const setLocale = useChessStore((s) => s.setLocale);
  const toggleMute = useChessStore((s) => s.toggleMute);
  const setSelectedBotId = useChessStore((s) => s.setSelectedBotId);
  const setSelectedColorChoice = useChessStore((s) => s.setSelectedColorChoice);
  const setSelectedTimeControl = useChessStore((s) => s.setSelectedTimeControl);
  const setAutoFlipLocal = useChessStore((s) => s.setAutoFlipLocal);
  const startBotGame = useChessStore((s) => s.startBotGame);
  const startLocalGame = useChessStore((s) => s.startLocalGame);
  const createFriendRoom = useChessStore((s) => s.createFriendRoom);
  const joinFriendRoom = useChessStore((s) => s.joinFriendRoom);
  const startQuickMatch = useChessStore((s) => s.startQuickMatch);
  const resumeSavedLocal = useChessStore((s) => s.resumeSavedLocal);

  const [screen, setScreen] = useState<MenuScreen>('home');
  const [joinCode, setJoinCode] = useState('');
  const [onlineTab, setOnlineTab] = useState<'friend' | 'quick'>('friend');
  // Randomize featured piece every time the menu opens
  const [featuredFigure, setFeaturedFigure] = useState<string>(() => pickRandomFigureKey());

  const titleLines = useMemo(() => {
    const raw = t(locale, 'appName');
    if (raw.includes('-')) {
      const [first, ...rest] = raw.split('-');
      return [`${first}-`, rest.join('-')];
    }
    const parts = raw.split(' ');
    if (parts.length >= 2) {
      return [parts[0]!, parts.slice(1).join(' ')];
    }
    return [raw];
  }, [locale]);

  const colorChoices: Array<{ id: ColorChoice; label: string }> = [
    { id: 'w', label: t(locale, 'colorWhite') },
    { id: 'random', label: t(locale, 'colorRandom') },
    { id: 'b', label: t(locale, 'colorBlack') },
  ];

  const handleReturnHome = () => {
    setScreen('home');
    setFeaturedFigure((prev) => pickRandomFigureKey(prev));
  };

  return (
    <main className="mx-auto flex min-h-[calc(100svh-60px)] w-full max-w-5xl items-center px-5 py-8 sm:px-8 lg:py-12">
      <div className="grid w-full grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-14">
        {/* Arch Window Showcase: ON TOP on mobile, ON RIGHT on desktop */}
        <section
          aria-label={t(locale, 'figuresTitle')}
          className="order-1 flex justify-center lg:order-2 lg:col-span-6 lg:justify-end"
        >
          <ArchShowcase figureKey={featuredFigure} />
        </section>

        {/* Left Column: Title & Flat Cartoon Menu Buttons */}
        <section className="order-2 w-full lg:order-1 lg:col-span-6">
          <AnimatePresence mode="wait">
            {/* HOME MENU */}
            {screen === 'home' && (
              <motion.div
                key="home"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.16 }}
                className="mx-auto flex w-full max-w-[420px] flex-col lg:mx-0"
              >
                <h1 className="font-display text-[2.75rem] leading-[1.0] font-black tracking-tight text-[#E8DCC4] sm:text-[3.5rem] lg:text-[4rem]">
                  {titleLines.map((line, i) => (
                    <span key={i} className="block">
                      {line}
                    </span>
                  ))}
                </h1>

                <div className="mt-8 flex flex-col gap-4">
                  <button
                    type="button"
                    onClick={() => setScreen('bots')}
                    className="cartoon-btn cartoon-btn-brass w-full px-6 py-4 text-left text-base sm:text-lg"
                  >
                    {t(locale, 'menuVsBots')}
                  </button>

                  <button
                    type="button"
                    onClick={() => setScreen('local')}
                    className="cartoon-btn cartoon-btn-cream w-full px-6 py-4 text-left text-base sm:text-lg"
                  >
                    {t(locale, 'menuLocal')}
                  </button>

                  <button
                    type="button"
                    onClick={() => setScreen('figures')}
                    className="cartoon-btn cartoon-btn-blue w-full px-6 py-4 text-left text-base sm:text-lg"
                  >
                    {t(locale, 'menuFigures')}
                  </button>

                  <div className="grid grid-cols-2 gap-3.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setScreen('settings')}
                      className="cartoon-btn cartoon-btn-dark px-4 py-3 text-center text-sm"
                    >
                      {t(locale, 'menuSettings')}
                    </button>

                    <button
                      type="button"
                      onClick={() => setScreen('online')}
                      className={
                        onlineConfigured
                          ? 'cartoon-btn cartoon-btn-blue px-4 py-3 text-center text-sm'
                          : 'cartoon-btn-dashed px-4 py-3 text-center text-sm'
                      }
                    >
                      {onlineConfigured ? t(locale, 'menuOnline') : t(locale, 'menuOnlineSoon')}
                    </button>
                  </div>

                  {hasResumableLocal && (
                    <button
                      type="button"
                      onClick={resumeSavedLocal}
                      className="cartoon-btn mt-1 border-[4px] border-[#171A2B] bg-[#7FB59A] px-6 py-3 text-center text-sm text-[#171A2B] shadow-[0_5px_0_#4F7E67] active:translate-y-[4px] active:shadow-[0_1px_0_#4F7E67]"
                    >
                      {t(locale, 'navResume')}
                    </button>
                  )}
                </div>
              </motion.div>
            )}

            {/* BOT SETUP */}
            {screen === 'bots' && (
              <motion.div
                key="bots"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.16 }}
                className="cartoon-card mx-auto w-full max-w-[480px] p-5 sm:p-6 lg:mx-0"
              >
                <button
                  type="button"
                  onClick={handleReturnHome}
                  className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-[#9AA0B8] hover:text-[#E8DCC4] cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>{t(locale, 'backToMenu')}</span>
                </button>

                <h2 className="font-display text-2xl font-black text-[#E8DCC4]">
                  {t(locale, 'chooseOpponent')}
                </h2>

                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {BOTS.map((bot) => {
                    const active = selectedBotId === bot.id;
                    return (
                      <button
                        key={bot.id}
                        type="button"
                        onClick={() => setSelectedBotId(bot.id)}
                        aria-pressed={active}
                        className={`flex items-center gap-3 rounded-2xl border-[3px] p-2.5 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#D4A857] bg-[#262E4D]'
                            : 'border-[#171A2B] bg-[#141828] hover:bg-[#202640]'
                        }`}
                      >
                        <BotAvatar botId={bot.id} size={44} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-1">
                            <span className="font-display text-sm font-black text-[#F2EDE3] truncate">
                              {bot.name}
                            </span>
                            <span className="text-xs font-bold tabular-nums text-[#9AA0B8]">
                              {bot.rating}
                            </span>
                          </div>
                          <p className="text-[11px] font-semibold text-[#D4A857] truncate">
                            {bot.title[locale]}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <span className="block text-xs font-bold text-[#9AA0B8]">
                      {t(locale, 'chooseColor')}
                    </span>
                    <div className="mt-2 grid grid-cols-3 gap-1.5">
                      {colorChoices.map((c) => {
                        const active = selectedColorChoice === c.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setSelectedColorChoice(c.id)}
                            aria-pressed={active}
                            className={`rounded-xl border-[3px] py-2 text-xs font-bold cursor-pointer ${
                              active
                                ? 'border-[#171A2B] bg-[#E8DCC4] text-[#171A2B]'
                                : 'border-[#171A2B] bg-[#141828] text-[#9AA0B8] hover:text-[#F2EDE3]'
                            }`}
                          >
                            {c.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-bold text-[#9AA0B8]">
                      {t(locale, 'timeControl')}
                    </span>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {TIME_CONTROL_LIST.map((tc) => {
                        const active = selectedTimeControl === tc.id;
                        return (
                          <button
                            key={tc.id}
                            type="button"
                            onClick={() => setSelectedTimeControl(tc.id)}
                            aria-pressed={active}
                            className={`rounded-xl border-[3px] px-2.5 py-2 text-xs font-bold tabular-nums cursor-pointer ${
                              active
                                ? 'border-[#171A2B] bg-[#E8DCC4] text-[#171A2B]'
                                : 'border-[#171A2B] bg-[#141828] text-[#9AA0B8] hover:text-[#F2EDE3]'
                            }`}
                          >
                            {tc.id === 'unlimited' ? t(locale, 'unlimitedShort') : tc.id}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={startBotGame}
                  className="cartoon-btn cartoon-btn-brass mt-6 w-full px-6 py-3.5 text-base"
                >
                  {t(locale, 'startGame')}
                </button>
              </motion.div>
            )}

            {/* LOCAL 2P SETUP */}
            {screen === 'local' && (
              <motion.div
                key="local"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.16 }}
                className="cartoon-card mx-auto w-full max-w-[460px] p-5 sm:p-6 lg:mx-0"
              >
                <button
                  type="button"
                  onClick={handleReturnHome}
                  className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-[#9AA0B8] hover:text-[#E8DCC4] cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>{t(locale, 'backToMenu')}</span>
                </button>

                <h2 className="font-display text-2xl font-black text-[#E8DCC4]">
                  {t(locale, 'localSetupTitle')}
                </h2>
                <p className="mt-1.5 text-sm text-[#9AA0B8]">{t(locale, 'localSetupSub')}</p>

                <div className="mt-5">
                  <span className="block text-xs font-bold text-[#9AA0B8]">
                    {t(locale, 'timeControl')}
                  </span>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {TIME_CONTROL_LIST.map((tc) => {
                      const active = selectedTimeControl === tc.id;
                      return (
                        <button
                          key={tc.id}
                          type="button"
                          onClick={() => setSelectedTimeControl(tc.id)}
                          aria-pressed={active}
                          className={`rounded-xl border-[3px] px-3.5 py-2 text-xs font-bold tabular-nums cursor-pointer ${
                            active
                              ? 'border-[#171A2B] bg-[#E8DCC4] text-[#171A2B]'
                              : 'border-[#171A2B] bg-[#141828] text-[#9AA0B8] hover:text-[#F2EDE3]'
                          }`}
                        >
                          {tc.id === 'unlimited' ? t(locale, 'tcUnlimited') : tc.id}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="mt-5 flex items-center gap-3 text-sm font-bold text-[#F2EDE3] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoFlipLocal}
                    onChange={(e) => setAutoFlipLocal(e.target.checked)}
                    className="h-5 w-5 rounded border-[3px] border-[#171A2B] accent-[#D4A857]"
                  />
                  <span>{t(locale, 'autoFlipLabel')}</span>
                </label>

                <button
                  type="button"
                  onClick={startLocalGame}
                  className="cartoon-btn cartoon-btn-brass mt-6 w-full px-6 py-3.5 text-base"
                >
                  {t(locale, 'startGame')}
                </button>
              </motion.div>
            )}

            {/* FIGURES GALLERY */}
            {screen === 'figures' && (
              <motion.div
                key="figures"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.16 }}
                className="cartoon-card mx-auto w-full max-w-[480px] p-5 sm:p-6 lg:mx-0"
              >
                <button
                  type="button"
                  onClick={handleReturnHome}
                  className="mb-3 inline-flex items-center gap-2 text-sm font-bold text-[#9AA0B8] hover:text-[#E8DCC4] cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>{t(locale, 'backToMenu')}</span>
                </button>

                <h2 className="font-display text-2xl font-black text-[#E8DCC4]">
                  {t(locale, 'figuresTitle')}
                </h2>
                <p className="mt-1 text-xs text-[#9AA0B8]">{t(locale, 'figuresSubtitle')}</p>

                <div className="mt-4 grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                  {ALL_FIGURES.map((fig) => {
                    const active = featuredFigure === fig.key;
                    const bgClass = fig.color === 'w' ? 'bg-[#5B6B8C]' : 'bg-[#E8DCC4]';
                    return (
                      <button
                        key={fig.key}
                        type="button"
                        onClick={() => setFeaturedFigure(fig.key)}
                        aria-pressed={active}
                        className={`flex flex-col items-center gap-1 rounded-2xl border-[3px] p-1.5 transition-transform active:translate-y-0.5 cursor-pointer ${
                          active
                            ? 'border-[#D4A857] bg-[#262E4D]'
                            : 'border-[#171A2B] bg-[#141828] hover:border-[#5B6B8C]'
                        }`}
                      >
                        <div className={`flex aspect-square w-full items-end justify-center overflow-hidden rounded-xl border-[2px] border-[#171A2B] ${bgClass}`}>
                          <img
                            src={getPieceSrc(fig.key)}
                            alt={t(locale, fig.labelKey)}
                            draggable={false}
                            className="h-[92%] w-[92%] object-contain object-bottom"
                          />
                        </div>
                        <span className="text-[10px] font-bold text-[#F2EDE3] truncate max-w-full">
                          {t(locale, fig.labelKey)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* SETTINGS */}
            {screen === 'settings' && (
              <motion.div
                key="settings"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.16 }}
                className="cartoon-card mx-auto w-full max-w-[460px] p-5 sm:p-6 lg:mx-0"
              >
                <button
                  type="button"
                  onClick={handleReturnHome}
                  className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-[#9AA0B8] hover:text-[#E8DCC4] cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>{t(locale, 'backToMenu')}</span>
                </button>

                <h2 className="font-display text-2xl font-black text-[#E8DCC4]">
                  {t(locale, 'settingsTitle')}
                </h2>

                <div className="mt-5 space-y-4">
                  {/* Sound Toggle */}
                  <div className="flex items-center justify-between gap-4 rounded-2xl border-[3px] border-[#171A2B] bg-[#141828] px-4 py-3">
                    <span className="text-sm font-bold text-[#F2EDE3]">
                      {t(locale, 'soundLabel')}
                    </span>
                    <button
                      type="button"
                      onClick={toggleMute}
                      className={`inline-flex items-center gap-2 rounded-xl border-[3px] border-[#171A2B] px-3.5 py-1.5 text-xs font-bold cursor-pointer ${
                        muted ? 'bg-[#2B3554] text-[#9AA0B8]' : 'bg-[#D4A857] text-[#171A2B]'
                      }`}
                    >
                      {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                      <span>{t(locale, muted ? 'soundOff' : 'soundOn')}</span>
                    </button>
                  </div>

                  {/* Language Switch */}
                  <div className="flex items-center justify-between gap-4 rounded-2xl border-[3px] border-[#171A2B] bg-[#141828] px-4 py-3">
                    <span className="text-sm font-bold text-[#F2EDE3]">
                      {t(locale, 'languageLabel')}
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setLocale('de')}
                        className={`rounded-xl border-[3px] border-[#171A2B] px-3 py-1.5 text-xs font-bold cursor-pointer ${
                          locale === 'de' ? 'bg-[#E8DCC4] text-[#171A2B]' : 'bg-[#2B3554] text-[#9AA0B8]'
                        }`}
                      >
                        Deutsch
                      </button>
                      <button
                        type="button"
                        onClick={() => setLocale('en')}
                        className={`rounded-xl border-[3px] border-[#171A2B] px-3 py-1.5 text-xs font-bold cursor-pointer ${
                          locale === 'en' ? 'bg-[#E8DCC4] text-[#171A2B]' : 'bg-[#2B3554] text-[#9AA0B8]'
                        }`}
                      >
                        English
                      </button>
                    </div>
                  </div>

                  {/* Keyboard Shortcuts */}
                  <div className="rounded-2xl border-[3px] border-[#171A2B] bg-[#141828] px-4 py-3.5">
                    <h3 className="text-xs font-bold text-[#D4A857]">
                      {t(locale, 'shortcutsTitle')}
                    </h3>
                    <ul className="mt-2 space-y-1 text-xs text-[#9AA0B8]">
                      <li>{t(locale, 'shortcutArrows')}</li>
                      <li>{t(locale, 'shortcutUndo')}</li>
                      <li>{t(locale, 'shortcutFlip')}</li>
                      <li>{t(locale, 'shortcutHint')}</li>
                      <li>{t(locale, 'shortcutMute')}</li>
                    </ul>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ONLINE PANEL */}
            {screen === 'online' && (
              <motion.div
                key="online"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.16 }}
                className="cartoon-card mx-auto w-full max-w-[460px] p-5 sm:p-6 lg:mx-0"
              >
                <button
                  type="button"
                  onClick={handleReturnHome}
                  className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-[#9AA0B8] hover:text-[#E8DCC4] cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>{t(locale, 'backToMenu')}</span>
                </button>

                <h2 className="font-display text-2xl font-black text-[#E8DCC4]">
                  {t(locale, 'menuOnline')}
                </h2>

                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setOnlineTab('friend')}
                    className={`rounded-xl border-[3px] border-[#171A2B] py-2 text-xs font-bold cursor-pointer ${
                      onlineTab === 'friend'
                        ? 'bg-[#E8DCC4] text-[#171A2B]'
                        : 'bg-[#141828] text-[#9AA0B8]'
                    }`}
                  >
                    {t(locale, 'modeFriend')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlineTab('quick')}
                    className={`rounded-xl border-[3px] border-[#171A2B] py-2 text-xs font-bold cursor-pointer ${
                      onlineTab === 'quick'
                        ? 'bg-[#E8DCC4] text-[#171A2B]'
                        : 'bg-[#141828] text-[#9AA0B8]'
                    }`}
                  >
                    {t(locale, 'modeQuick')}
                  </button>
                </div>

                {!onlineConfigured && (
                  <div className="mt-4 flex items-start gap-2.5 rounded-2xl border-[3px] border-[#D4A857] bg-[#141828] p-3.5 text-xs">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D4A857]" aria-hidden="true" />
                    <div>
                      <p className="font-bold text-[#D4A857]">
                        {t(locale, 'supabaseNotConfiguredTitle')}
                      </p>
                      <p className="mt-1 text-[#9AA0B8] leading-relaxed">
                        {t(locale, 'supabaseNotConfiguredBody')}
                      </p>
                    </div>
                  </div>
                )}

                <div className="mt-4">
                  <span className="block text-xs font-bold text-[#9AA0B8]">
                    {t(locale, 'timeControl')}
                  </span>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {TIME_CONTROL_LIST.map((tc) => {
                      const active = selectedTimeControl === tc.id;
                      return (
                        <button
                          key={tc.id}
                          type="button"
                          onClick={() => setSelectedTimeControl(tc.id)}
                          aria-pressed={active}
                          className={`rounded-xl border-[3px] px-3 py-1.5 text-xs font-bold tabular-nums cursor-pointer ${
                            active
                              ? 'border-[#171A2B] bg-[#E8DCC4] text-[#171A2B]'
                              : 'border-[#171A2B] bg-[#141828] text-[#9AA0B8]'
                          }`}
                        >
                          {tc.id === 'unlimited' ? t(locale, 'unlimitedShort') : tc.id}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {onlineTab === 'friend' ? (
                  <div className="mt-5 space-y-4">
                    <button
                      type="button"
                      disabled={onlineBusy || !onlineConfigured}
                      onClick={() => void createFriendRoom()}
                      className="cartoon-btn cartoon-btn-brass w-full px-5 py-3 text-sm"
                    >
                      {onlineBusy ? t(locale, 'connecting') : t(locale, 'createRoom')}
                    </button>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 10))}
                        placeholder={t(locale, 'roomCodePlaceholder')}
                        className="min-w-0 flex-1 rounded-2xl border-[3px] border-[#171A2B] bg-[#141828] px-3.5 py-2.5 text-sm font-bold uppercase tracking-widest text-[#F2EDE3] placeholder:text-[#9AA0B8]/55 focus:border-[#D4A857] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={onlineBusy || !onlineConfigured}
                        onClick={() => void joinFriendRoom(joinCode)}
                        className="cartoon-btn cartoon-btn-blue px-4 py-2.5 text-sm shrink-0"
                      >
                        {t(locale, 'joinRoom')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={onlineBusy || !onlineConfigured}
                    onClick={() => void startQuickMatch()}
                    className="cartoon-btn cartoon-btn-brass mt-5 w-full px-5 py-3 text-sm"
                  >
                    {onlineBusy ? t(locale, 'connecting') : t(locale, 'findOpponent')}
                  </button>
                )}

                {onlineError && (
                  <p className="mt-3 text-xs font-bold text-[#E0605A]" role="alert">
                    {onlineError}
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </div>
    </main>
  );
}
