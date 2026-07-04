import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as wavDecoder from 'wav-decoder';

interface DecodedWav {
  sampleRate: number;
  channelData: Float32Array[];
}

const wav = wavDecoder as unknown as {
  decode: (buffer: Buffer) => Promise<DecodedWav>;
};

const HOP_MS = 16;
const KICK_FILTER_PASSES = 2;
const VOICE_FILTER_PASSES = 2;
const QUANT_LEVELS = 16;

interface HapticProfile {
  kickCutoffHz: number;
  voiceLowHz: number;
  voiceHighHz: number;
  wFull: number;
  wFullOnset: number;
  wVoice: number;
  wVoiceOnset: number;
  wBass: number;
  wBassOnset: number;
  peakPctl: number;
  knee: number;
  gamma: number;
  floor: number;
  release: number;
  holdFrames?: number;
  silenceRel: number;
  useStft?: boolean;
  fftSize?: number;
  wVocBand?: number;
  wSpecFlux?: number;
}

const PROFILES: Record<string, HapticProfile> = {
  movie: {
    kickCutoffHz: 150,
    voiceLowHz: 300,
    voiceHighHz: 3400,
    wFull: 1.0,
    wFullOnset: 1.0,
    wVoice: 0.5,
    wVoiceOnset: 0.0,
    wBass: 0.5,
    wBassOnset: 0.0,
    peakPctl: 0.99,
    knee: 0.45,
    gamma: 1.6,
    floor: 16,
    release: 0.6,
    silenceRel: 0.02,
  },
  music: {
    kickCutoffHz: 200,
    voiceLowHz: 300,
    voiceHighHz: 3400,
    wFull: 0,
    wFullOnset: 0,
    wVoice: 0.15,
    wVoiceOnset: 0.6,
    wBass: 0.0,
    wBassOnset: 1.0,
    peakPctl: 0.95,
    knee: 0.5,
    gamma: 1.2,
    floor: 28,
    release: 0.5,
    holdFrames: 2,
    silenceRel: 0.02,
  },
};
const DEFAULT_PROFILE = 'movie';

const VOICE_FILL_THRESHOLD = 25;
const STEM_PCTL = 0.95;

type Channel = { intervals: number[]; amplitudes: number[] };
type Stems = { vocals?: string; drums?: string; bass?: string; other?: string };

@Injectable()
export class HapticService {
  async generate(audioPath: string, type?: string, stems?: Stems) {
    const profile = PROFILES[type ?? ''] ?? PROFILES[DEFAULT_PROFILE];

    if (stems?.vocals && fs.existsSync(stems.vocals)) {
      return this.generateFromStems(stems);
    }

    const buffer = fs.readFileSync(audioPath);
    const decoded = await wav.decode(buffer);
    const sampleRate = decoded.sampleRate;

    const left = decoded.channelData[0];
    const right = decoded.channelData[1] || left;

    const center = new Float32Array(left.length);
    for (let i = 0; i < left.length; i++) {
      center[i] = (left[i] + right[i]) / 2;
    }

    return {
      left: this.buildChannel(left, sampleRate, profile),
      center: this.buildChannel(center, sampleRate, profile),
      right: this.buildChannel(right, sampleRate, profile),
    };
  }

  private async generateFromStems(stems: Stems) {
    const voc = await wav.decode(fs.readFileSync(stems.vocals as string));
    const vMono = this.toMono(voc);

    const acc = new Float32Array(vMono.length);
    for (const p of [stems.drums, stems.bass, stems.other]) {
      if (p && fs.existsSync(p)) {
        const m = this.toMono(await wav.decode(fs.readFileSync(p)));
        const len = Math.min(acc.length, m.length);
        for (let i = 0; i < len; i++) acc[i] += m[i];
      }
    }

    const ch = this.buildMusicFromStems(vMono, acc, voc.sampleRate);
    return { left: ch, center: ch, right: ch };
  }

  private buildMusicFromStems(
    vocals: Float32Array,
    accompaniment: Float32Array,
    sampleRate: number,
  ): Channel {
    const hop = Math.max(1, Math.round((sampleRate * HOP_MS) / 1000));
    const frameMs = (hop / sampleRate) * 1000;

    const vEnv = this.rmsEnvelope(vocals, hop);
    const aEnv = this.rmsEnvelope(accompaniment, hop);
    const vref = this.percentile(vEnv, STEM_PCTL) || 1;
    const aref = this.percentile(aEnv, STEM_PCTL) || 1;

    const n = Math.min(vEnv.length, aEnv.length);
    const amps = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      const voice = Math.min(1, vEnv[i] / vref) * 255;
      const others = Math.min(1, aEnv[i] / aref) * 255;
      amps[i] = Math.round(voice >= VOICE_FILL_THRESHOLD ? voice : others);
    }
    return this.compress(amps, frameMs);
  }

  private toMono(dec: DecodedWav): Float32Array {
    const left = dec.channelData[0];
    const right = dec.channelData[1] || left;
    const out = new Float32Array(left.length);
    for (let i = 0; i < left.length; i++) out[i] = (left[i] + right[i]) / 2;
    return out;
  }

  private buildChannel(
    samples: Float32Array,
    sampleRate: number,
    p: HapticProfile,
    beatSamples?: Float32Array,
  ): Channel {
    const hop = Math.max(1, Math.round((sampleRate * HOP_MS) / 1000));
    const frameMs = (hop / sampleRate) * 1000;

    const e = p.useStft
      ? this.energyStft(samples, sampleRate, hop, p, beatSamples)
      : this.energyBands(samples, sampleRate, hop, p, beatSamples);
    return this.mapEnergyToChannel(e, frameMs, p);
  }

  private mapEnergyToChannel(
    e: Float32Array,
    frameMs: number,
    p: HapticProfile,
  ): Channel {
    const n = e.length;
    if (n === 0) return { intervals: [], amplitudes: [] };

    const ref = this.percentile(e, p.peakPctl) || 1;
    const silenceTh = p.silenceRel * this.percentile(e, 0.999);

    const span = 255 - p.floor;
    const hold = p.holdFrames ?? 0;
    const amps = new Array<number>(n);
    let envv = 0;
    let holdLeft = 0;
    for (let i = 0; i < n; i++) {
      const x = e[i] / ref;
      if (x > envv) {
        envv = x;
        holdLeft = hold;
      } else if (holdLeft > 0) {
        holdLeft--;
      } else {
        envv = envv * p.release + x * (1 - p.release);
      }

      if (e[i] < silenceTh) {
        amps[i] = 0;
        continue;
      }
      let y = envv / p.knee;
      if (y > 1) y = 1;
      y = Math.pow(y, p.gamma);
      amps[i] = Math.min(255, Math.round(p.floor + y * span));
    }

    return this.compress(amps, frameMs);
  }

  private energyBands(
    samples: Float32Array,
    sampleRate: number,
    hop: number,
    p: HapticProfile,
    beatSamples?: Float32Array,
  ): Float32Array {
    const beat = beatSamples ?? samples;
    const voiceSamples = this.bandpass(
      samples,
      p.voiceLowHz,
      p.voiceHighHz,
      sampleRate,
      VOICE_FILTER_PASSES,
    );
    const bassSamples = this.lowpass(
      beat,
      p.kickCutoffHz,
      sampleRate,
      KICK_FILTER_PASSES,
    );
    const loud = this.rmsEnvelope(samples, hop);
    const voice = this.rmsEnvelope(voiceSamples, hop);
    const bass = this.rmsEnvelope(bassSamples, hop);
    const n = loud.length;
    const fullOnset = this.positiveDiff(loud);
    const voiceOnset = this.positiveDiff(voice);
    const bassOnset = this.positiveDiff(bass);

    const e = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      e[i] =
        p.wFull * loud[i] +
        p.wFullOnset * fullOnset[i] +
        p.wVoice * voice[i] +
        p.wVoiceOnset * voiceOnset[i] +
        p.wBass * bass[i] +
        p.wBassOnset * (bassOnset[i] || 0);
    }
    return e;
  }

  private energyStft(
    samples: Float32Array,
    sampleRate: number,
    hop: number,
    p: HapticProfile,
    beatSamples?: Float32Array,
  ): Float32Array {
    const beat = beatSamples ?? samples;
    const fftSize = p.fftSize ?? 1024;
    const { vocBand, flux } = this.stftFeatures(
      samples,
      hop,
      fftSize,
      sampleRate,
      p.voiceLowHz,
      p.voiceHighHz,
    );

    const bassSamples = this.lowpass(
      beat,
      p.kickCutoffHz,
      sampleRate,
      KICK_FILTER_PASSES,
    );
    const bassOnset = this.positiveDiff(this.rmsEnvelope(bassSamples, hop));

    this.normBy(vocBand, 0.98);
    this.normBy(flux, 0.98);
    this.normBy(bassOnset, 0.98);

    const n = vocBand.length;
    const e = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      e[i] =
        (p.wVocBand ?? 0) * vocBand[i] +
        (p.wSpecFlux ?? 0) * flux[i] +
        p.wBassOnset * (bassOnset[i] || 0);
    }
    return e;
  }

  private stftFeatures(
    samples: Float32Array,
    hop: number,
    fftSize: number,
    sampleRate: number,
    lowHz: number,
    highHz: number,
  ): { vocBand: Float32Array; flux: Float32Array } {
    const m = Math.floor(samples.length / hop);
    const vocBand = new Float32Array(m);
    const flux = new Float32Array(m);

    const lowBin = Math.max(1, Math.floor((lowHz * fftSize) / sampleRate));
    const highBin = Math.min(
      fftSize / 2,
      Math.ceil((highHz * fftSize) / sampleRate),
    );

    const win = new Float64Array(fftSize);
    for (let i = 0; i < fftSize; i++) {
      win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
    }

    const re = new Float64Array(fftSize);
    const im = new Float64Array(fftSize);
    const prevMag = new Float32Array(highBin - lowBin + 1);

    for (let f = 0; f < m; f++) {
      const start = f * hop;
      for (let i = 0; i < fftSize; i++) {
        const idx = start + i;
        re[i] = idx < samples.length ? samples[idx] * win[i] : 0;
        im[i] = 0;
      }
      this.fft(re, im);

      let band = 0;
      let fl = 0;
      for (let k = lowBin, j = 0; k <= highBin; k++, j++) {
        const mag = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
        band += mag;
        const d = mag - prevMag[j];
        if (d > 0) fl += d;
        prevMag[j] = mag;
      }
      vocBand[f] = band;
      flux[f] = fl;
    }

    return { vocBand, flux };
  }

  private fft(re: Float64Array, im: Float64Array): void {
    const nn = re.length;
    for (let i = 1, j = 0; i < nn; i++) {
      let bit = nn >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        const tr = re[i];
        re[i] = re[j];
        re[j] = tr;
        const ti = im[i];
        im[i] = im[j];
        im[j] = ti;
      }
    }
    for (let len = 2; len <= nn; len <<= 1) {
      const ang = (-2 * Math.PI) / len;
      const wlenRe = Math.cos(ang);
      const wlenIm = Math.sin(ang);
      const half = len >> 1;
      for (let i = 0; i < nn; i += len) {
        let wRe = 1;
        let wIm = 0;
        for (let k = 0; k < half; k++) {
          const a = i + k;
          const b = a + half;
          const vRe = re[b] * wRe - im[b] * wIm;
          const vIm = re[b] * wIm + im[b] * wRe;
          re[b] = re[a] - vRe;
          im[b] = im[a] - vIm;
          re[a] += vRe;
          im[a] += vIm;
          const nwRe = wRe * wlenRe - wIm * wlenIm;
          wIm = wRe * wlenIm + wIm * wlenRe;
          wRe = nwRe;
        }
      }
    }
  }

  private normBy(arr: Float32Array, p: number): void {
    const ref = this.percentile(arr, p);
    if (ref <= 0) return;
    for (let i = 0; i < arr.length; i++) arr[i] /= ref;
  }

  private rmsEnvelope(samples: Float32Array, hop: number): Float32Array {
    const m = Math.floor(samples.length / hop);
    const env = new Float32Array(m);
    for (let f = 0; f < m; f++) {
      let sum = 0;
      const start = f * hop;
      for (let i = 0; i < hop; i++) {
        const s = samples[start + i];
        sum += s * s;
      }
      env[f] = Math.sqrt(sum / hop);
    }
    return env;
  }

  private positiveDiff(env: Float32Array): Float32Array {
    const out = new Float32Array(env.length);
    for (let i = 1; i < env.length; i++) {
      const d = env[i] - env[i - 1];
      out[i] = d > 0 ? d : 0;
    }
    return out;
  }

  private percentile(arr: Float32Array, p: number): number {
    if (arr.length === 0) return 0;
    const sorted = Float32Array.from(arr).sort();
    const idx = Math.min(
      sorted.length - 1,
      Math.max(0, Math.floor(p * (sorted.length - 1))),
    );
    return sorted[idx];
  }

  private lowpass(
    samples: Float32Array,
    cutoff: number,
    sampleRate: number,
    passes: number,
  ): Float32Array {
    const w0 = (2 * Math.PI * cutoff) / sampleRate;
    const cos = Math.cos(w0);
    const alpha = Math.sin(w0) / Math.SQRT2;
    const a0 = 1 + alpha;
    return this.applyBiquad(
      samples,
      (1 - cos) / 2 / a0,
      (1 - cos) / a0,
      (1 - cos) / 2 / a0,
      (-2 * cos) / a0,
      (1 - alpha) / a0,
      passes,
    );
  }

  private highpass(
    samples: Float32Array,
    cutoff: number,
    sampleRate: number,
    passes: number,
  ): Float32Array {
    const w0 = (2 * Math.PI * cutoff) / sampleRate;
    const cos = Math.cos(w0);
    const alpha = Math.sin(w0) / Math.SQRT2;
    const a0 = 1 + alpha;
    return this.applyBiquad(
      samples,
      (1 + cos) / 2 / a0,
      -(1 + cos) / a0,
      (1 + cos) / 2 / a0,
      (-2 * cos) / a0,
      (1 - alpha) / a0,
      passes,
    );
  }

  private bandpass(
    samples: Float32Array,
    low: number,
    high: number,
    sampleRate: number,
    passes: number,
  ): Float32Array {
    const hp = this.highpass(samples, low, sampleRate, passes);
    return this.lowpass(hp, high, sampleRate, passes);
  }

  private applyBiquad(
    samples: Float32Array,
    b0: number,
    b1: number,
    b2: number,
    a1: number,
    a2: number,
    passes: number,
  ): Float32Array {
    let out = samples;
    for (let pass = 0; pass < passes; pass++) {
      const next = new Float32Array(out.length);
      let x1 = 0;
      let x2 = 0;
      let y1 = 0;
      let y2 = 0;
      for (let i = 0; i < out.length; i++) {
        const x0 = out[i];
        const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        next[i] = y0;
        x2 = x1;
        x1 = x0;
        y2 = y1;
        y1 = y0;
      }
      out = next;
    }
    return out;
  }

  private compress(amps: number[], frameMs: number): Channel {
    const intervals: number[] = [];
    const amplitudes: number[] = [];
    if (amps.length === 0) return { intervals, amplitudes };

    const step = 255 / (QUANT_LEVELS - 1);
    const quant = (a: number) => Math.round(Math.round(a / step) * step);

    let runLevel = quant(amps[0]);
    let prevMs = 0;

    const flush = (end: number, level: number) => {
      const cumMs = Math.round(end * frameMs);
      intervals.push(Math.max(1, cumMs - prevMs));
      amplitudes.push(level);
      prevMs = cumMs;
    };

    for (let i = 1; i < amps.length; i++) {
      const q = quant(amps[i]);
      if (q !== runLevel) {
        flush(i, runLevel);
        runLevel = q;
      }
    }
    flush(amps.length, runLevel);

    return { intervals, amplitudes };
  }
}
