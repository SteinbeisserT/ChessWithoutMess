import { motion, AnimatePresence } from 'motion/react';
import { t } from '../lib/i18n';
import { useChessStore } from '../store/useChessStore';
import type { PromotionPiece } from '../types/chess';
import { CapturedPieceIcon } from './SalonPieces';

const PROMO_OPTIONS: Array<{ piece: PromotionPiece; labelKey: 'pieceQueen' | 'pieceRook' | 'pieceBishop' | 'pieceKnight' }> = [
  { piece: 'q', labelKey: 'pieceQueen' },
  { piece: 'r', labelKey: 'pieceRook' },
  { piece: 'b', labelKey: 'pieceBishop' },
  { piece: 'n', labelKey: 'pieceKnight' },
];

export function PromotionDialog() {
  const pendingPromotion = useChessStore((s) => s.pendingPromotion);
  const locale = useChessStore((s) => s.locale);
  const choosePromotion = useChessStore((s) => s.choosePromotion);
  const cancelPromotion = useChessStore((s) => s.cancelPromotion);

  return (
    <AnimatePresence>
      {pendingPromotion && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1220]/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'choosePromotion')}
          onClick={cancelPromotion}
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.94, opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-xs rounded-2xl border border-[#D4A857]/50 bg-[#1A1F33] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display text-lg font-semibold text-[#F2EDE3] text-center">
              {t(locale, 'choosePromotion')}
            </h2>

            <div className="mt-4 grid grid-cols-4 gap-2">
              {PROMO_OPTIONS.map(({ piece, labelKey }) => (
                <button
                  key={piece}
                  type="button"
                  onClick={() => choosePromotion(piece)}
                  aria-label={t(locale, labelKey)}
                  className="flex flex-col items-center gap-1.5 rounded-xl border border-[#2C3352] bg-[#141828] p-2.5 hover:border-[#D4A857] hover:bg-[#222841] transition-colors cursor-pointer"
                >
                  <CapturedPieceIcon color={pendingPromotion.color} type={piece} size={42} />
                  <span className="text-[11px] text-[#9AA0B8]">{t(locale, labelKey)}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={cancelPromotion}
              className="mt-4 w-full rounded-lg border border-[#2C3352] py-2 text-xs font-medium text-[#9AA0B8] hover:text-[#F2EDE3] transition-colors cursor-pointer"
            >
              {t(locale, 'cancel')}
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
