/**
 * Lightweight Audio Engine powered by Tone.js
 *
 * - Salamander Grand Piano (Tone.Sampler)
 * - Configurable High-Shelf Filter, Parallel Reverb & Swelling Echo Tail
 * - Sustain pedal handling
 */

import * as Tone from 'tone';
import { PIANO_KEYS_BY_MIDI } from './pianoGeometry';

const SALAMANDER_BASE_URL = 'https://tonejs.github.io/audio/salamander/';

const SAMPLE_MAP: Record<string, string> = {
  A0: 'A0.mp3',
  C1: 'C1.mp3',
  'D#1': 'Ds1.mp3',
  'F#1': 'Fs1.mp3',
  A1: 'A1.mp3',
  C2: 'C2.mp3',
  'D#2': 'Ds2.mp3',
  'F#2': 'Fs2.mp3',
  A2: 'A2.mp3',
  C3: 'C3.mp3',
  'D#3': 'Ds3.mp3',
  'F#3': 'Fs3.mp3',
  A3: 'A3.mp3',
  C4: 'C4.mp3',
  'D#4': 'Ds4.mp3',
  'F#4': 'Fs4.mp3',
  A4: 'A4.mp3',
  C5: 'C5.mp3',
  'D#5': 'Ds5.mp3',
  'F#5': 'Fs5.mp3',
  A5: 'A5.mp3',
  C6: 'C6.mp3',
  'D#6': 'Ds6.mp3',
  'F#6': 'Fs6.mp3',
  A6: 'A6.mp3',
  C7: 'C7.mp3',
  'D#7': 'Ds7.mp3',
  'F#7': 'Fs7.mp3',
  A7: 'A7.mp3',
  C8: 'C8.mp3',
};

export type NoteSide = 'left' | 'right' | 'global';
export type AudioSide = NoteSide | 'song';

class AudioEngine {
  private sampler: Tone.Sampler | null = null;
  private masterLimiter: Tone.Limiter | null = null;
  private lowPassFilter: Tone.Filter | null = null;
  private reverb: Tone.Reverb | null = null;
  private reverbGain: Tone.Gain | null = null;
  private echo: Tone.PingPongDelay | null = null;
  private echoFilter: Tone.Filter | null = null;
  private echoReverb: Tone.Reverb | null = null;
  private echoGain: Tone.Gain | null = null;

  private isInitialized = false;
  private isSamplerLoaded = false;
  private lowPassIntensity = 0.6;
  private reverbIntensity = 0.35;
  private echoIntensity = 0.2;
  private sustainTime = 1.2;
  private sustainState: Record<AudioSide, boolean> = {
    left: false,
    right: false,
    global: false,
    song: false,
  };
  private heldNotesBySide: Record<AudioSide, Map<number, number>> = {
    left: new Map(),
    right: new Map(),
    global: new Map(),
    song: new Map(),
  };
  private sustainedNotesBySide: Record<AudioSide, Set<number>> = {
    left: new Set(),
    right: new Set(),
    global: new Set(),
    song: new Set(),
  };
  private samplerReadyCallbacks: Array<() => void> = [];

  private initNodes() {
    if (this.isInitialized || typeof window === 'undefined') return;
    this.isInitialized = true;

    this.masterLimiter = new Tone.Limiter(-1).toDestination();

    // Parallel reverb send so the dry signal never loses volume as reverb increases
    this.reverbGain = new Tone.Gain(this.reverbIntensity * 0.55).connect(this.masterLimiter);
    this.reverb = new Tone.Reverb({
      decay: 3.4,
      preDelay: 0.02,
      wet: 1,
    }).connect(this.reverbGain);

    // Parallel repeating echo whose taps are softened and smeared into smooth swell-and-fade tails
    this.echoGain = new Tone.Gain(this.echoIntensity * 0.55).connect(this.masterLimiter);
    this.echoReverb = new Tone.Reverb({
      decay: 2.0,
      preDelay: 0.04,
      wet: 0.85,
    }).connect(this.echoGain);
    this.echoFilter = new Tone.Filter({
      type: 'lowpass',
      frequency: 1800,
    }).connect(this.echoReverb);
    this.echo = new Tone.PingPongDelay({
      delayTime: 0.35,
      feedback: 0.35 + this.echoIntensity * 0.35,
      wet: 1,
    }).connect(this.echoFilter);

    this.lowPassFilter = new Tone.Filter({
      type: 'highshelf',
      frequency: 1600,
      gain: -18 * this.lowPassIntensity,
    });
    this.lowPassFilter.connect(this.masterLimiter);
    this.lowPassFilter.connect(this.reverb);
    this.lowPassFilter.connect(this.echo);

    this.sampler = new Tone.Sampler({
      urls: SAMPLE_MAP,
      baseUrl: SALAMANDER_BASE_URL,
      release: this.sustainTime,
      onload: () => {
        this.isSamplerLoaded = true;
        this.samplerReadyCallbacks.forEach((cb) => cb());
        this.samplerReadyCallbacks = [];
      },
    }).connect(this.lowPassFilter);
  }

  public preload(): void {
    if (typeof window === 'undefined') return;
    this.initNodes();
  }

  public async ensureAudioStarted(): Promise<void> {
    if (typeof window === 'undefined') return;
    this.initNodes();
    if (Tone.getContext().state !== 'running') {
      await Tone.start();
    }
  }

  public getIsSamplerLoaded(): boolean {
    return this.isSamplerLoaded;
  }

  public onSamplerReady(cb: () => void): () => void {
    if (this.isSamplerLoaded) {
      cb();
      return () => {};
    }
    this.samplerReadyCallbacks.push(cb);
    return () => {
      this.samplerReadyCallbacks = this.samplerReadyCallbacks.filter((c) => c !== cb);
    };
  }

  private getNoteName(midi: number): string {
    return PIANO_KEYS_BY_MIDI[midi]?.name ?? Tone.Frequency(midi, 'midi').toNote();
  }

  private isMidiActiveAnywhere(midi: number): boolean {
    const sides: AudioSide[] = ['left', 'right', 'global', 'song'];
    return sides.some(
      (s) => (this.heldNotesBySide[s].get(midi) ?? 0) > 0 || this.sustainedNotesBySide[s].has(midi)
    );
  }

  private getReleaseTimeForMidi(midi: number): number {
    // Scale release gently from 1.3x at A0 (MIDI 21) down to 0.55x at C8 (MIDI 108)
    const t = Math.max(0, Math.min(1, (midi - 21) / (108 - 21)));
    const scale = 1.3 - t * 0.75;
    return Math.max(0.05, this.sustainTime * scale);
  }

  private triggerReleaseAudio(midi: number) {
    const noteName = this.getNoteName(midi);
    if (this.isSamplerLoaded && this.sampler) {
      this.sampler.release = this.getReleaseTimeForMidi(midi);
      this.sampler.triggerRelease(noteName, Tone.now());
    }
  }

  public noteOn(midi: number, velocity = 0.8, side: AudioSide = 'global') {
    if (typeof window === 'undefined') return;
    this.initNodes();
    if (Tone.getContext().state !== 'running') {
      void Tone.start();
    }

    const noteName = this.getNoteName(midi);
    const vel = Math.max(0.05, Math.min(1, velocity));

    const heldCount = this.heldNotesBySide[side].get(midi) ?? 0;
    this.heldNotesBySide[side].set(midi, heldCount + 1);
    this.sustainedNotesBySide[side].delete(midi);

    if (this.isSamplerLoaded && this.sampler) {
      this.sampler.triggerAttack(noteName, Tone.now(), vel);
    }
  }

  public noteOff(midi: number, side: AudioSide = 'global') {
    if (!this.isInitialized) return;
    const heldCount = this.heldNotesBySide[side].get(midi) ?? 0;
    if (heldCount > 1) {
      this.heldNotesBySide[side].set(midi, heldCount - 1);
      return;
    }
    this.heldNotesBySide[side].delete(midi);

    const isSustained =
      side === 'song' ? this.sustainState.song : this.sustainState.global || this.sustainState[side];
    if (isSustained) {
      if (heldCount > 0) {
        this.sustainedNotesBySide[side].add(midi);
      }
      return;
    }

    if (!this.isMidiActiveAnywhere(midi)) {
      this.triggerReleaseAudio(midi);
    }
  }

  public setSustainPedal(active: boolean, side: AudioSide = 'global') {
    this.sustainState[side] = active;
    if (active) return;

    const sidesToFlush: AudioSide[] = side === 'global' ? ['left', 'right', 'global'] : [side];
    for (const targetSide of sidesToFlush) {
      if ((targetSide !== 'song' && this.sustainState.global) || this.sustainState[targetSide]) continue;
      if (this.sustainedNotesBySide[targetSide].size === 0) continue;

      const notesToRelease = Array.from(this.sustainedNotesBySide[targetSide]);
      this.sustainedNotesBySide[targetSide].clear();
      for (const midi of notesToRelease) {
        if (!this.isMidiActiveAnywhere(midi)) {
          this.triggerReleaseAudio(midi);
        }
      }
    }
  }

  public setSustainTime(seconds: number) {
    const clamped = Math.max(0.1, Math.min(10.0, seconds));
    this.sustainTime = clamped;
    if (this.sampler) {
      this.sampler.release = clamped;
    }
  }

  public getSustainTime(): number {
    return this.sustainTime;
  }

  public setLowPassIntensity(intensity: number) {
    const clamped = Math.max(0, Math.min(1, intensity));
    this.lowPassIntensity = clamped;
    if (this.lowPassFilter) {
      this.lowPassFilter.gain.value = -18 * clamped;
    }
  }

  public getLowPassIntensity(): number {
    return this.lowPassIntensity;
  }

  public setReverbIntensity(intensity: number) {
    const clamped = Math.max(0, Math.min(1, intensity));
    this.reverbIntensity = clamped;
    if (this.reverbGain) {
      this.reverbGain.gain.value = clamped * 0.55;
    }
  }

  public getReverbIntensity(): number {
    return this.reverbIntensity;
  }

  public setEchoIntensity(intensity: number) {
    const clamped = Math.max(0, Math.min(1, intensity));
    this.echoIntensity = clamped;
    if (this.echoGain) {
      this.echoGain.gain.value = clamped * 0.55;
    }
    if (this.echo) {
      this.echo.feedback.value = 0.35 + clamped * 0.35;
    }
  }

  public getEchoIntensity(): number {
    return this.echoIntensity;
  }

  public releaseAll() {
    (['left', 'right', 'global', 'song'] as AudioSide[]).forEach((s) => {
      this.heldNotesBySide[s].clear();
      this.sustainedNotesBySide[s].clear();
    });
    this.sampler?.releaseAll();
  }
}

export const audioEngine = new AudioEngine();
