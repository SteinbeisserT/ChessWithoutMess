import type { BotId } from '../types/chess';

interface BotAvatarProps {
  botId: BotId;
  size?: number;
  className?: string;
}

/**
 * Uniform, hand-crafted geometric SVG portraits in a calm Art-Deco salon style.
 */
export function BotAvatar({ botId, size = 56, className = '' }: BotAvatarProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="12" fill="#14192B" />
      <rect x="1" y="1" width="62" height="62" rx="11" stroke="#2C3352" strokeWidth="1.5" />

      {botId === 'lina' && (
        <g>
          {/* Sage halo & gentle arc — beginner, curious */}
          <circle cx="32" cy="30" r="21" fill="#7FB59A" fillOpacity="0.14" />
          <path d="M16 54C16 44 23 39 32 39C41 39 48 44 48 54" fill="#4C7C66" />
          <path d="M22 54C22 46 26.5 42 32 42C37.5 42 42 46 42 54" fill="#7FB59A" fillOpacity="0.35" />
          <circle cx="32" cy="27" r="10.5" fill="#E8DCC4" />
          <path d="M21 26C21 19 26 14 32 14C38 14 43 19 43 26C39 22 25 22 21 26Z" fill="#2A3352" />
          <circle cx="28" cy="28" r="1.4" fill="#1A1F33" />
          <circle cx="36" cy="28" r="1.4" fill="#1A1F33" />
          <path d="M29 32.5C30.8 34 33.2 34 35 32.5" stroke="#1A1F33" strokeWidth="1.5" strokeLinecap="round" />
          {/* Tiny pawn motif */}
          <circle cx="48" cy="17" r="3" fill="#7FB59A" />
          <line x1="48" y1="20" x2="48" y2="25" stroke="#7FB59A" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      )}

      {botId === 'tarek' && (
        <g>
          {/* Warm brass-amber semicircle motif — relaxed club player */}
          <circle cx="32" cy="28" r="20" fill="#C99A5B" fillOpacity="0.14" />
          <path d="M14 54L20 40H44L50 54H14Z" fill="#7C5D36" />
          <path d="M27 40L32 48L37 40" stroke="#E8DCC4" strokeWidth="2" fill="none" strokeLinejoin="round" />
          <rect x="22" y="17" width="20" height="21" rx="9.5" fill="#DFC9A6" />
          <path d="M22 25C22 18.5 26 15 32 15C38 15 42 18.5 42 25L38 22H26L22 25Z" fill="#242C47" />
          {/* Round glasses */}
          <circle cx="27.5" cy="27.5" r="3.2" stroke="#1A1F33" strokeWidth="1.5" />
          <circle cx="36.5" cy="27.5" r="3.2" stroke="#1A1F33" strokeWidth="1.5" />
          <line x1="30.7" y1="27.5" x2="33.3" y2="27.5" stroke="#1A1F33" strokeWidth="1.5" />
          <path d="M28.5 33.5H35.5" stroke="#242C47" strokeWidth="1.6" strokeLinecap="round" />
          <polygon points="15,18 19,14 19,22" fill="#C99A5B" fillOpacity="0.85" />
        </g>
      )}

      {botId === 'maren' && (
        <g>
          {/* Crisp geometric brass diamond — patient positional player */}
          <rect x="17" y="13" width="30" height="30" rx="4" transform="rotate(45 32 28)" stroke="#D4A857" strokeWidth="1.2" strokeOpacity="0.55" />
          <path d="M16 54C16 43.5 23 39 32 39C41 39 48 43.5 48 54" fill="#323B5C" />
          <path d="M25 40L32 50L39 40" fill="#D4A857" fillOpacity="0.85" />
          <polygon points="32,14 42,21 40,34 32,38 24,34 22,21" fill="#E8DCC4" />
          <path d="M22 21L32 13L42 21L37 22L32 18L27 22L22 21Z" fill="#1F2740" />
          <rect x="26.5" y="26.5" width="2.5" height="2.5" rx="0.6" fill="#1A1F33" />
          <rect x="35" y="26.5" width="2.5" height="2.5" rx="0.6" fill="#1A1F33" />
          <line x1="29.5" y1="32.5" x2="34.5" y2="32.5" stroke="#8F6F32" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="32" cy="10" r="2" fill="#D4A857" />
        </g>
      )}

      {botId === 'victor' && (
        <g>
          {/* Angular slate-steel chevrons — sharp tactician */}
          <polygon points="32,8 52,20 52,44 32,56 12,44 12,20" fill="#5B6B8C" fillOpacity="0.16" />
          <polygon points="15,54 22,38 42,38 49,54" fill="#2A3554" />
          <line x1="24" y1="42" x2="32" y2="52" stroke="#98A8CC" strokeWidth="1.5" />
          <line x1="40" y1="42" x2="32" y2="52" stroke="#98A8CC" strokeWidth="1.5" />
          <polygon points="22,20 32,15 42,20 40,35 32,39 24,35" fill="#E2D6C0" />
          <polygon points="20,21 32,13 44,21 41,23 32,19 23,23" fill="#182036" />
          {/* Sharp brows */}
          <line x1="25.5" y1="25.5" x2="30" y2="27" stroke="#182036" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="38.5" y1="25.5" x2="34" y2="27" stroke="#182036" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="27.8" cy="28.6" r="1.3" fill="#182036" />
          <circle cx="36.2" cy="28.6" r="1.3" fill="#182036" />
          <line x1="29" y1="33.5" x2="35" y2="32.5" stroke="#5B6B8C" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="49" y1="12" x2="44" y2="17" stroke="#D4A857" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      )}

      {botId === 'klara' && (
        <g>
          {/* Grandmaster crown halo & crimson-brass geometry */}
          <circle cx="32" cy="30" r="22" stroke="#E0605A" strokeWidth="1.2" strokeOpacity="0.45" />
          <path d="M13 54L21 39H43L51 54H13Z" fill="#1F253B" />
          <polygon points="32,39 36,49 32,53 28,49" fill="#E0605A" fillOpacity="0.85" />
          <polygon points="22,22 32,17 42,22 40,35 32,39 24,35" fill="#F2EDE3" />
          {/* Geometric crown crest */}
          <polygon points="22,21 25,12 30,17 32,10 34,17 39,12 42,21" fill="#D4A857" />
          <circle cx="32" cy="10" r="1.6" fill="#E0605A" />
          <line x1="26" y1="27" x2="30" y2="27" stroke="#1A1F33" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="34" y1="27" x2="38" y2="27" stroke="#1A1F33" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="29.5" y1="33" x2="34.5" y2="33" stroke="#1A1F33" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}
