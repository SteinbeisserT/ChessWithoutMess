import type { EngineCandidate } from './botPolicy';

interface SearchRequest {
  fen: string;
  depth: number;
  moveTimeMs: number;
  skillLevel: number;
  multiPv: number;
}

export interface SearchResult {
  bestMove: string | null;
  candidates: EngineCandidate[];
  scoreCp: number | null;
  scoreMate: number | null;
}

/**
 * Single-threaded Stockfish WASM Web Worker wrapper.
 * Requires NO COOP/COEP headers, making it directly compatible with GitHub Pages.
 */
class StockfishEngine {
  private worker: Worker | null = null;
  private ready = false;
  private initPromise: Promise<boolean> | null = null;
  private lineListeners: Set<(line: string) => void> = new Set();
  private activeRequest: Promise<SearchResult> | null = null;
  private usingFallback = false;

  public isUsingFallback(): boolean {
    return this.usingFallback;
  }

  public async init(): Promise<boolean> {
    if (this.ready && this.worker) return true;
    if (this.initPromise) return this.initPromise;

    this.initPromise = this.bootWorker();
    const ok = await this.initPromise;
    if (!ok) {
      this.initPromise = null;
    }
    return ok;
  }

  private resolveWorkerUrl(file: string): string {
    const base = import.meta.env.BASE_URL || '/';
    const normalizedBase = base.endsWith('/') ? base : `${base}/`;
    return `${normalizedBase}stockfish/${file}`;
  }

  private async tryCreateWorker(file: string, timeoutMs: number): Promise<Worker | null> {
    if (typeof Worker === 'undefined') return null;

    return new Promise<Worker | null>((resolve) => {
      let settled = false;
      let worker: Worker | null = null;

      const finish = (result: Worker | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(result);
      };

      const timer = setTimeout(() => {
        if (worker) {
          worker.terminate();
          worker = null;
        }
        finish(null);
      }, timeoutMs);

      try {
        worker = new Worker(this.resolveWorkerUrl(file));
      } catch {
        finish(null);
        return;
      }

      worker.onerror = () => {
        if (worker) {
          worker.terminate();
          worker = null;
        }
        finish(null);
      };

      worker.onmessage = (evt: MessageEvent) => {
        const line = typeof evt.data === 'string' ? evt.data : String(evt.data ?? '');
        if (line.includes('uciok')) {
          if (worker) {
            worker.onmessage = (e: MessageEvent) => {
              const msg = typeof e.data === 'string' ? e.data : String(e.data ?? '');
              this.lineListeners.forEach((cb) => cb(msg));
            };
          }
          finish(worker);
        }
      };

      try {
        worker.postMessage('uci');
      } catch {
        worker.terminate();
        worker = null;
        finish(null);
      }
    });
  }

  private async bootWorker(): Promise<boolean> {
    const hasWasm = typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';

    if (hasWasm) {
      const wasmWorker = await this.tryCreateWorker('stockfish.wasm.js', 6500);
      if (wasmWorker) {
        this.worker = wasmWorker;
        this.ready = true;
        this.usingFallback = false;
        this.send('isready');
        return true;
      }
    }

    // Fallback to asm.js single-threaded Stockfish build
    const jsWorker = await this.tryCreateWorker('stockfish.js', 8500);
    if (jsWorker) {
      this.worker = jsWorker;
      this.ready = true;
      this.usingFallback = true;
      this.send('isready');
      return true;
    }

    this.ready = false;
    return false;
  }

  private send(command: string): void {
    if (this.worker) {
      this.worker.postMessage(command);
    }
  }

  public stop(): void {
    if (this.worker) {
      this.send('stop');
    }
  }

  public async search(req: SearchRequest): Promise<SearchResult> {
    // Wait briefly if another search is shutting down
    if (this.activeRequest) {
      this.stop();
      await this.activeRequest.catch(() => {});
    }

    const ok = await this.init();
    if (!ok || !this.worker) {
      throw new Error('STOCKFISH_UNAVAILABLE');
    }

    const promise = new Promise<SearchResult>((resolve) => {
      const candidatesByPv = new Map<number, EngineCandidate>();
      let bestMove: string | null = null;
      let highestScore: number | null = null;
      let bestMate: number | null = null;
      let done = false;

      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(safetyTimer);
        this.lineListeners.delete(onLine);
        const candidates = Array.from(candidatesByPv.values()).sort((a, b) => b.scoreCp - a.scoreCp);
        if (bestMove && candidates.length === 0) {
          candidates.push({ uci: bestMove, scoreCp: highestScore ?? 0 });
        }
        resolve({
          bestMove: bestMove ?? candidates[0]?.uci ?? null,
          candidates,
          scoreCp: highestScore ?? candidates[0]?.scoreCp ?? null,
          scoreMate: bestMate,
        });
      };

      const onLine = (line: string) => {
        if (line.startsWith('info ')) {
          const pvIdxMatch = line.match(/\bmultipv\s+(\d+)/);
          const pvIdx = pvIdxMatch ? parseInt(pvIdxMatch[1]!, 10) : 1;

          const cpMatch = line.match(/\bscore\s+cp\s+(-?\d+)/);
          const mateMatch = line.match(/\bscore\s+mate\s+(-?\d+)/);
          const pvMatch = line.match(/\bpv\s+([a-h][1-8][a-h][1-8][qrbn]?)/);

          if (!pvMatch) return;
          const uci = pvMatch[1]!;

          let scoreCp = 0;
          let mateVal: number | null = null;
          if (mateMatch) {
            const mateIn = parseInt(mateMatch[1]!, 10);
            mateVal = mateIn;
            scoreCp = mateIn >= 0 ? 10_000 - mateIn * 10 : -10_000 - mateIn * 10;
          } else if (cpMatch) {
            scoreCp = parseInt(cpMatch[1]!, 10);
          }

          if (pvIdx === 1) {
            highestScore = scoreCp;
            bestMate = mateVal;
          }
          candidatesByPv.set(pvIdx, { uci, scoreCp, pvLine: line });
        } else if (line.startsWith('bestmove ')) {
          const match = line.match(/^bestmove\s+([a-h][1-8][a-h][1-8][qrbn]?)/);
          if (match) {
            bestMove = match[1]!;
          }
          finish();
        }
      };

      const safetyTimer = setTimeout(() => {
        this.send('stop');
        setTimeout(finish, 300);
      }, Math.max(2500, req.moveTimeMs + 3000));

      this.lineListeners.add(onLine);

      const multiPv = Math.max(1, Math.min(10, req.multiPv));
      const skill = Math.max(0, Math.min(20, req.skillLevel));
      this.send(`setoption name Skill Level value ${skill}`);
      this.send(`setoption name MultiPV value ${multiPv}`);
      this.send(`position fen ${req.fen}`);
      this.send(`go depth ${req.depth} movetime ${req.moveTimeMs}`);
    });

    this.activeRequest = promise;
    try {
      return await promise;
    } finally {
      if (this.activeRequest === promise) {
        this.activeRequest = null;
      }
    }
  }

  public dispose(): void {
    this.stop();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.ready = false;
    this.initPromise = null;
    this.lineListeners.clear();
  }
}

export const stockfishEngine = new StockfishEngine();
