import { Clock } from 'lucide-react';
import { formatClock } from '../lib/chessUtils';
import type { BotId, PieceColor, PieceType } from '../types/chess';
import { BotAvatar } from './BotAvatar';
import { CapturedPieceIcon } from './SalonPieces';

interface PlayerBarProps {
  name: string;
  subtitle?: string;
  color: PieceColor;
  botId?: BotId;
  timeMs: number | null;
  unlimitedLabel: string;
  isActive: boolean;
  isThinking?: boolean;
  thinkingLabel?: string;
  capturedPieces: PieceType[];
  materialAdvantage: number; // positive means THIS player is ahead
  accuracy?: number | null;
  placement?: 'top' | 'bottom';
}

function getPieceAssetUrl(file: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}assets/pieces/${file}`;
}

/**
 * Flush Chess.com-style player profile strip sitting tightly above/below the board.
 */
export function PlayerBar({
  name,
  subtitle,
  color,
  botId,
  timeMs,
  unlimitedLabel,
  isActive,
  isThinking = false,
  thinkingLabel,
  capturedPieces,
  materialAdvantage,
  accuracy = null,
}: PlayerBarProps) {
  const isLowTime = timeMs !== null && timeMs < 20_000 && timeMs > 0 && isActive;
  const isFlagged = timeMs === 0;
  const capturedColor: PieceColor = color === 'w' ? 'b' : 'w';
  const kingFile = color === 'w' ? 'wK.png' : 'bK.png';

  return (
    <div className="flex h-[46px] shrink-0 items-center justify-between gap-2 px-0.5 sm:h-[50px]">
      {/* Profile Left: Framed Avatar + Name + Rating + Captured Pieces */}
      <div className="flex min-w-0 items-center gap-2.5">
        {botId ? (
          <div
            className={`relative shrink-0 overflow-hidden rounded-lg border-[3px] shadow-[0_2px_0_#171A2B] transition-colors ${
              isActive ? 'border-[#D4A857]' : 'border-[#171A2B]'
            }`}
          >
            <BotAvatar botId={botId} size={36} className="block rounded-none!" />
          </div>
        ) : (
          <div
            className={`relative flex h-[42px] w-[42px] shrink-0 items-end justify-center overflow-hidden rounded-lg border-[3px] shadow-[0_2px_0_#171A2B] transition-colors ${
              isActive
                ? 'border-[#D4A857]'
                : 'border-[#171A2B]'
            } ${color === 'w' ? 'bg-[#E8DCC4]' : 'bg-[#5B6B8C]'}`}
            aria-hidden="true"
          >
            <img
              src={getPieceAssetUrl(kingFile)}
              alt=""
              className="h-[115%] w-[115%] max-w-none translate-y-[10%] object-contain object-bottom"
              draggable={false}
            />
          </div>
        )}

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 leading-tight">
            <span className="truncate text-sm font-extrabold text-[#F2EDE3] sm:text-[15px]">
              {name}
            </span>
            {subtitle && (
              <span className="shrink-0 rounded bg-[#1A1F33] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[#D4A857] border border-[#2C3352]">
                {subtitle}
              </span>
            )}
            {accuracy !== null && (
              <span
                className={`shrink-0 rounded border-[1.5px] border-[#171A2B] px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                  color === 'w'
                    ? 'bg-[#E8DCC4] text-[#171A2B]'
                    : 'bg-[#2B3554] text-[#F2EDE3]'
                }`}
              >
                {accuracy.toFixed(1)}%
              </span>
            )}
            {isThinking && thinkingLabel && (
              <span className="hidden items-center gap-1 text-[11px] font-semibold italic text-[#D4A857] sm:inline-flex whitespace-nowrap">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#D4A857]" aria-hidden="true" />
                {thinkingLabel}
              </span>
            )}
          </div>

          <div className="mt-0.5 flex min-h-[18px] items-center gap-0.5 overflow-hidden">
            {capturedPieces.map((piece, idx) => (
              <CapturedPieceIcon
                key={`${piece}-${idx}`}
                color={capturedColor}
                type={piece}
                size={18}
              />
            ))}
            {materialAdvantage > 0 && (
              <span className="ml-1 text-xs font-extrabold tabular-nums text-[#7FB59A]">
                +{materialAdvantage}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* High-contrast Clock Pill matching reference layout */}
      <div
        className={`flex h-9 min-w-[82px] shrink-0 items-center justify-center gap-1.5 rounded-lg border-[3px] px-2.5 font-sans text-[15px] font-black tabular-nums tracking-tight shadow-[0_2px_0_#171A2B] transition-colors sm:h-10 sm:min-w-[98px] sm:px-3 sm:text-lg ${
          isFlagged
            ? 'border-[#171A2B] bg-[#E0605A] text-[#171A2B]'
            : isLowTime
            ? 'border-[#171A2B] bg-[#E0605A] text-[#F2EDE3] salon-low-time'
            : isActive
            ? 'border-[#171A2B] bg-[#E8DCC4] text-[#171A2B]'
            : 'border-[#171A2B] bg-[#1A1F33] text-[#9AA0B8]'
        }`}
        aria-live="off"
      >
        <Clock className="h-3.5 w-3.5 shrink-0 opacity-75 sm:h-4 sm:w-4" aria-hidden="true" />
        <span>{formatClock(timeMs, unlimitedLabel)}</span>
      </div>
    </div>
  );
}
