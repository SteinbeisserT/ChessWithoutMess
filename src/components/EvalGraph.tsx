import { evalToBarPercent, type AnalyzedMove } from '../lib/gameReview';
import { getClassificationColor } from './ReviewBadge';

interface EvalGraphProps {
  startEvalWhiteCp: number;
  moves: AnalyzedMove[];
  activePly: number; // -1 for start position, 0..n-1 for move index
  onSelectPly: (ply: number) => void;
}

/**
 * Interactive SVG evaluation graph modeled on Chess.com Game Review:
 * cream area above midline = White advantage, dark ink blue below = Black advantage.
 */
export function EvalGraph({ startEvalWhiteCp, moves, activePly, onSelectPly }: EvalGraphProps) {
  const width = 320;
  const height = 64;
  const midY = height / 2;

  const points: Array<{ x: number; y: number; ply: number; move?: AnalyzedMove }> = [];
  const totalSteps = Math.max(1, moves.length);

  const toY = (cp: number, mate: number | null) => {
    const pct = evalToBarPercent(cp, mate); // 0 (Black) .. 100 (White)
    return height - (pct / 100) * (height - 6) - 3;
  };

  points.push({ x: 0, y: toY(startEvalWhiteCp, null), ply: -1 });
  moves.forEach((m, idx) => {
    points.push({
      x: ((idx + 1) / totalSteps) * width,
      y: toY(m.evalWhiteCp, m.mateWhite),
      ply: idx,
      move: m,
    });
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${width},${midY} L0,${midY} Z`;

  const clampedActive = Math.max(-1, Math.min(moves.length - 1, activePly));
  const activePoint = points[clampedActive + 1] ?? points[0]!;

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const idx = Math.round(ratio * moves.length) - 1;
    onSelectPly(Math.max(-1, Math.min(moves.length - 1, idx)));
  };

  return (
    <div className="shrink-0 overflow-hidden rounded-lg border-[2px] border-[#171A2B] bg-[#141828]">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="block h-14 w-full cursor-pointer sm:h-16"
        onClick={handleClick}
        role="img"
        aria-label="Evaluation graph"
      >
        {/* Top White region background / Bottom Black region */}
        <rect x="0" y="0" width={width} height={midY} fill="#1E243B" />
        <rect x="0" y={midY} width={width} height={midY} fill="#0F1220" />

        {/* Clip white advantage fill above midline */}
        <defs>
          <clipPath id="salon-eval-above">
            <rect x="0" y="0" width={width} height={midY} />
          </clipPath>
          <clipPath id="salon-eval-below">
            <rect x="0" y={midY} width={width} height={midY} />
          </clipPath>
        </defs>

        <path d={areaPath} fill="#E8DCC4" fillOpacity="0.92" clipPath="url(#salon-eval-above)" />
        <path d={areaPath} fill="#5B6B8C" fillOpacity="0.55" clipPath="url(#salon-eval-below)" />

        {/* Zero midline */}
        <line
          x1="0"
          y1={midY}
          x2={width}
          y2={midY}
          stroke="#D4A857"
          strokeOpacity="0.45"
          strokeWidth="1"
          strokeDasharray="3 3"
        />

        {/* Crisp evaluation line */}
        <path d={linePath} fill="none" stroke="#D4A857" strokeWidth="1.4" />

        {/* Key move markers (inaccuracy, mistake, blunder, brilliant) */}
        {points.map((pt) => {
          if (!pt.move) return null;
          const c = pt.move.classification;
          if (c !== 'blunder' && c !== 'mistake' && c !== 'inaccuracy' && c !== 'brilliant') {
            return null;
          }
          return (
            <circle
              key={pt.ply}
              cx={pt.x}
              cy={pt.y}
              r="2.8"
              fill={getClassificationColor(c)}
              stroke="#171A2B"
              strokeWidth="0.9"
            />
          );
        })}

        {/* Active ply indicator line + dot */}
        <line
          x1={activePoint.x}
          y1="0"
          x2={activePoint.x}
          y2={height}
          stroke="#E8DCC4"
          strokeOpacity="0.85"
          strokeWidth="1.4"
        />
        <circle
          cx={activePoint.x}
          cy={activePoint.y}
          r="3.6"
          fill="#D4A857"
          stroke="#171A2B"
          strokeWidth="1.2"
        />
      </svg>
    </div>
  );
}
