import type { ReactNode } from 'react';
import type { PieceRenderObject } from 'react-chessboard';
import type { PieceColor, PieceType } from '../types/chess';

export const PIECE_KEYS = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK'] as const;

export function getPieceSrc(pieceKey: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}assets/pieces/${pieceKey}.png`;
}

// Keep strong references to preloaded Image instances so browsers never evict decoded bitmaps
const preloadedImages: HTMLImageElement[] = [];
let hasPreloadedPieces = false;

/**
 * Eagerly fetch and decode all 12 custom piece PNGs into memory before entering a match.
 */
export function preloadSalonPieces(): void {
  if (hasPreloadedPieces || typeof window === 'undefined') return;
  hasPreloadedPieces = true;

  for (const key of PIECE_KEYS) {
    const img = new Image(256, 256);
    img.decoding = 'sync';
    img.src = getPieceSrc(key);
    if (typeof img.decode === 'function') {
      void img.decode().catch(() => {});
    }
    preloadedImages.push(img);
  }
}

/**
 * Custom illustrated chess pieces provided by the user, extracted cleanly
 * with transparent backgrounds and aligned on a uniform 256x256 baseline.
 */
export function createSalonPieces(): PieceRenderObject {
  const result: PieceRenderObject = {};
  for (const key of PIECE_KEYS) {
    const isWhite = key.startsWith('w');
    const src = getPieceSrc(key);
    result[key] = (props) => (
      <div
        className={`w-full h-full flex items-end justify-center select-none pointer-events-none ${
          isWhite ? 'salon-custom-white' : 'salon-custom-black'
        }`}
        style={props?.svgStyle}
      >
        <img
          src={src}
          alt=""
          width={256}
          height={256}
          loading="eager"
          decoding="sync"
          draggable={false}
          className="block h-full w-full object-contain object-bottom select-none pointer-events-none"
        />
      </div>
    );
  }
  return result;
}

export const SALON_PIECES: PieceRenderObject = createSalonPieces();

export function CapturedPieceIcon({
  color,
  type,
  size = 22,
}: {
  color: PieceColor;
  type: PieceType;
  size?: number;
}): ReactNode {
  const key = `${color}${type.toUpperCase()}`;
  const isWhite = color === 'w';
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${
        isWhite ? 'salon-custom-white' : 'salon-custom-black'
      }`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <img
        src={getPieceSrc(key)}
        alt=""
        width={256}
        height={256}
        loading="eager"
        decoding="sync"
        draggable={false}
        className="block h-full w-full object-contain object-bottom select-none"
      />
    </span>
  );
}
