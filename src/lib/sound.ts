// Warm, short wooden chess piece acoustics via Web Audio API

export type SoundKind = 'move' | 'capture' | 'castle' | 'check' | 'end' | 'invalid';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    audioCtx = new AudioCtor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playWoodClack(ctx: AudioContext, startTime: number, freq: number, gainPeak: number, duration: number): void {
  // Short resonant wooden knock
  const osc = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, startTime);
  osc.frequency.exponentialRampToValueAtTime(Math.max(85, freq * 0.42), startTime + duration);

  bodyGain.gain.setValueAtTime(0.0001, startTime);
  bodyGain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.004);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(bodyGain);
  bodyGain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.01);

  // Brief woody click noise transient
  const bufferLength = Math.max(1, Math.floor(ctx.sampleRate * 0.022));
  const buffer = ctx.createBuffer(1, bufferLength, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferLength; i++) {
    const env = Math.exp(-i / (bufferLength * 0.25));
    data[i] = (Math.random() * 2 - 1) * env;
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(freq * 2.4, startTime);
  filter.Q.setValueAtTime(2.6, startTime);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(gainPeak * 0.65, startTime);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.024);

  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(ctx.destination);
  noise.start(startTime);
  noise.stop(startTime + 0.028);
}

export function playChessSound(kind: SoundKind, muted: boolean): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  switch (kind) {
    case 'move':
      playWoodClack(ctx, now, 310, 0.24, 0.068);
      break;
    case 'capture':
      playWoodClack(ctx, now, 220, 0.34, 0.095);
      playWoodClack(ctx, now + 0.018, 460, 0.14, 0.05);
      break;
    case 'castle':
      playWoodClack(ctx, now, 290, 0.22, 0.062);
      playWoodClack(ctx, now + 0.095, 345, 0.2, 0.065);
      break;
    case 'check': {
      playWoodClack(ctx, now, 260, 0.26, 0.075);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now + 0.02); // warm D5
      gain.gain.setValueAtTime(0.0001, now + 0.02);
      gain.gain.linearRampToValueAtTime(0.09, now + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + 0.02);
      osc.stop(now + 0.3);
      break;
    }
    case 'end': {
      const notes = [293.66, 369.99, 440, 587.33]; // D major warm salon chord
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const t = now + idx * 0.075;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.065, t + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.58);
      });
      break;
    }
    case 'invalid':
      playWoodClack(ctx, now, 130, 0.14, 0.05);
      break;
  }
}
