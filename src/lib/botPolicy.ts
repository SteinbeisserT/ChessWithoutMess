import type { BotProfile } from '../types/chess';

export interface EngineCandidate {
  uci: string;
  scoreCp: number; // relative to side to move; mate scores converted to +/- 10000
  pvLine?: string;
}

/**
 * Selects a human-like move from Stockfish MultiPV candidates.
 * Weaker bots prefer plausible moves within a centipawn band and occasionally
 * make believable inaccuracies rather than playing pure random chaos.
 */
export function selectBotMove(
  candidates: EngineCandidate[],
  bot: BotProfile,
  rng: () => number = Math.random
): EngineCandidate | null {
  if (candidates.length === 0) return null;

  // Sort best first (highest score from side-to-move perspective)
  const sorted = [...candidates].sort((a, b) => b.scoreCp - a.scoreCp);
  const best = sorted[0]!;

  // Strongest bot or single PV always takes the top move
  if (sorted.length === 1 || bot.temperature <= 0) {
    return best;
  }

  // Always play forced mate-in-1 if clearly found
  if (best.scoreCp >= 9900 && bot.blunderChance < 0.3) {
    return best;
  }

  // Believable inaccuracy / blunder roll: pick from 2nd..kth plausible candidate
  if (rng() < bot.blunderChance && sorted.length > 1) {
    const withinBand = sorted.slice(1).filter((c) => best.scoreCp - c.scoreCp <= bot.maxCpLoss);
    const pool = withinBand.length > 0 ? withinBand : sorted.slice(1, Math.min(4, sorted.length));
    const idx = Math.floor(rng() * pool.length);
    return pool[idx] ?? best;
  }

  // Otherwise sample via softmax over candidates within a tighter band
  const tightCap = Math.max(40, bot.maxCpLoss * 0.55);
  const eligible = sorted.filter((c) => best.scoreCp - c.scoreCp <= tightCap);
  if (eligible.length <= 1) return best;

  const temp = Math.max(15, bot.temperature);
  const weights = eligible.map((c) => Math.exp((c.scoreCp - best.scoreCp) / temp));
  const total = weights.reduce((acc, w) => acc + w, 0);
  if (!Number.isFinite(total) || total <= 0) return best;

  let roll = rng() * total;
  for (let i = 0; i < eligible.length; i++) {
    roll -= weights[i]!;
    if (roll <= 0) return eligible[i]!;
  }
  return eligible[eligible.length - 1] ?? best;
}

/**
 * Evaluates whether a bot should accept a draw offer based on centipawn score
 * from the bot's own perspective.
 */
export function shouldBotAcceptDraw(scoreCpFromBotView: number, bot: BotProfile): boolean {
  // Bots happily accept if clearly worse, and weaker bots accept near-equal positions too
  if (scoreCpFromBotView <= -80) return true;
  if (bot.rating < 1000 && scoreCpFromBotView <= 40) return true;
  if (bot.rating < 1500 && scoreCpFromBotView <= 15) return true;
  return scoreCpFromBotView <= -20;
}
