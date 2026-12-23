import type { MoveClassification } from '../lib/gameReview';

interface ReviewBadgeProps {
  classification: MoveClassification;
  size?: number;
  className?: string;
}

const BADGE_BG: Record<MoveClassification, string> = {
  book: '#B8845A',
  brilliant: '#4CA6A8',
  best: '#6FA85B',
  excellent: '#7FB59A',
  good: '#8EA88E',
  inaccuracy: '#D4A857',
  mistake: '#E0864F',
  blunder: '#E0605A',
};

export function getClassificationColor(classification: MoveClassification): string {
  return BADGE_BG[classification];
}

/**
 * Crisp flat circular classification badges with #171A2B outlines (no emojis).
 */
export function ReviewBadge({ classification, size = 18, className = '' }: ReviewBadgeProps) {
  const bg = BADGE_BG[classification];

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#171A2B] font-sans font-black leading-none text-[#171A2B] shadow-[0_1px_0_#171A2B] ${className}`}
      style={{
        width: size,
        height: size,
        backgroundColor: bg,
      }}
      aria-hidden="true"
    >
      {classification === 'book' && (
        <svg viewBox="0 0 16 16" className="h-[62%] w-[62%]" fill="none">
          <path
            d="M2.5 3.5C4.5 3.5 6.5 4 8 5.2C9.5 4 11.5 3.5 13.5 3.5V12C11.5 12 9.5 12.4 8 13.5C6.5 12.4 4.5 12 2.5 12V3.5Z"
            fill="#F2EDE3"
            stroke="#171A2B"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <line x1="8" y1="5.2" x2="8" y2="13.5" stroke="#171A2B" strokeWidth="1.2" />
        </svg>
      )}
      {classification === 'best' && (
        <svg viewBox="0 0 16 16" className="h-[64%] w-[64%]" fill="none">
          <path
            d="M8 2.2L9.7 5.8L13.6 6.3L10.7 9L11.5 12.9L8 11L4.5 12.9L5.3 9L2.4 6.3L6.3 5.8L8 2.2Z"
            fill="#F2EDE3"
            stroke="#171A2B"
            strokeWidth="1"
            strokeLinejoin="round"
          />
        </svg>
      )}
      {(classification === 'excellent' || classification === 'good') && (
        <svg viewBox="0 0 16 16" className="h-[62%] w-[62%]" fill="none">
          <path
            d="M3.2 8.4L6.4 11.6L12.8 4.8"
            stroke="#F2EDE3"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
      {classification === 'brilliant' && (
        <span className="text-[9px] tracking-tighter text-[#F2EDE3]">!!</span>
      )}
      {classification === 'inaccuracy' && (
        <span className="text-[9px] tracking-tighter text-[#171A2B]">?!</span>
      )}
      {classification === 'mistake' && (
        <span className="text-[10px] text-[#F2EDE3]">?</span>
      )}
      {classification === 'blunder' && (
        <span className="text-[9px] tracking-tighter text-[#F2EDE3]">??</span>
      )}
    </span>
  );
}
