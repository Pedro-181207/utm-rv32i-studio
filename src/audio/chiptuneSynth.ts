// Sintetizador Chiptune 8-bit puro con Web Audio API (sin archivos MP3 externos).
// Apagado/mute por defecto hasta que el usuario lo active explícitamente.

export interface ChiptuneTrack {
  id: string;
  name: string;
  tempoMs: number;
  notes: ReadonlyArray<readonly [number, number]>; // [freqHz (0=silencio), durBeats]
}

const N = {
  REST: 0,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
  As4: 466.16,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
};

export const CHRISTMAS_TRACKS: readonly ChiptuneTrack[] = [
  {
    id: 'jingle',
    name: 'Jingle Bells (8-bit)',
    tempoMs: 190,
    notes: [
      [N.E5, 1], [N.E5, 1], [N.E5, 2],
      [N.E5, 1], [N.E5, 1], [N.E5, 2],
      [N.E5, 1], [N.G5, 1], [N.C5, 1.5], [N.D5, 0.5], [N.E5, 3], [N.REST, 1],
      [N.F5, 1], [N.F5, 1], [N.F5, 1.5], [N.F5, 0.5],
      [N.F5, 1], [N.E5, 1], [N.E5, 1], [N.E5, 0.5], [N.E5, 0.5],
      [N.E5, 1], [N.D5, 1], [N.D5, 1], [N.E5, 1], [N.D5, 2], [N.G5, 2],
    ],
  },
  {
    id: 'wewish',
    name: 'We Wish You (8-bit)',
    tempoMs: 210,
    notes: [
      [N.D4, 1],
      [N.G4, 1], [N.G4, 0.5], [N.A4, 0.5], [N.G4, 0.5], [N.F4, 0.5],
      [N.E4, 1], [N.E4, 1], [N.E4, 1],
      [N.A4, 1], [N.A4, 0.5], [N.B4, 0.5], [N.A4, 0.5], [N.G4, 0.5],
      [N.F4, 1], [N.D4, 1], [N.D4, 1],
      [N.B4, 1], [N.B4, 0.5], [N.C5, 0.5], [N.B4, 0.5], [N.A4, 0.5],
      [N.G4, 1], [N.E4, 1], [N.D4, 0.5], [N.D4, 0.5],
      [N.E4, 1], [N.A4, 1], [N.F4, 1], [N.G4, 2], [N.REST, 1],
    ],
  },
  {
    id: 'deck',
    name: 'Deck the Halls (8-bit)',
    tempoMs: 185,
    notes: [
      [N.G5, 1.5], [N.F5, 0.5], [N.E5, 1], [N.D5, 1],
      [N.C5, 1], [N.D5, 1], [N.E5, 1], [N.C5, 1],
      [N.D5, 0.5], [N.E5, 0.5], [N.F5, 0.5], [N.D5, 0.5], [N.E5, 1.5], [N.D5, 0.5],
      [N.C5, 1], [N.B4, 1], [N.C5, 2], [N.REST, 1],
    ],
  },
];

export class ChiptunePlayer {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private timer: number | null = null;
  private playing = false;
  private trackIndex = 0;
  private noteIndex = 0;
  private volume = 0.15;

  private ensureContext(): void {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.gainNode = this.ctx.createGain();
        this.gainNode.gain.value = this.volume;
        this.gainNode.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  setTrack(idx: number): void {
    this.trackIndex = ((idx % CHRISTMAS_TRACKS.length) + CHRISTMAS_TRACKS.length) % CHRISTMAS_TRACKS.length;
    this.noteIndex = 0;
    if (this.playing) {
      this.stopTimer();
      this.scheduleNext();
    }
  }

  start(): void {
    if (this.playing) return;
    this.ensureContext();
    this.playing = true;
    this.scheduleNext();
  }

  stop(): void {
    this.playing = false;
    this.stopTimer();
  }

  private stopTimer(): void {
    if (this.timer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private scheduleNext(): void {
    if (!this.playing) return;
    const track = CHRISTMAS_TRACKS[this.trackIndex];
    const [freq, beats] = track.notes[this.noteIndex];
    const durMs = beats * track.tempoMs;

    if (freq > 0 && this.ctx && this.gainNode) {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);

      const durSec = Math.max(0.05, (durMs / 1000) * 0.88);
      env.gain.setValueAtTime(0.001, this.ctx.currentTime);
      env.gain.exponentialRampToValueAtTime(0.4, this.ctx.currentTime + 0.015);
      env.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + durSec);

      osc.connect(env);
      env.connect(this.gainNode);
      osc.start();
      osc.stop(this.ctx.currentTime + durSec + 0.01);
    }

    this.noteIndex = (this.noteIndex + 1) % track.notes.length;
    this.timer = window.setTimeout(() => this.scheduleNext(), durMs);
  }
}
