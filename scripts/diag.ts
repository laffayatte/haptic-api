/* Diagnóstico: extrai o áudio de um vídeo, roda o pipeline e mostra estatísticas.
 * Uso: npx ts-node scripts/diag.ts <caminho-do-video> [segundos]
 */
import ffmpeg from 'fluent-ffmpeg';
import ffmpegPath from 'ffmpeg-static';
import * as fs from 'fs';
import * as wavDecoder from 'wav-decoder';
import { HapticService } from '../src/modules/haptic/haptic.service';

ffmpeg.setFfmpegPath(ffmpegPath as string);

interface DecodedWav {
  sampleRate: number;
  channelData: Float32Array[];
}
const wav = wavDecoder as unknown as {
  decode: (buffer: Buffer) => Promise<DecodedWav>;
};

const video = process.argv[2];
const seconds = Number(process.argv[3] || 180);
const profile = process.argv[4]; // 'movie' | 'music' (default no service = movie)
const out = '/tmp/diag.wav';

function extract(): Promise<void> {
  return new Promise((resolve, reject) => {
    ffmpeg(video)
      .noVideo()
      .audioCodec('pcm_s16le')
      .duration(seconds)
      .save(out)
      .on('end', () => resolve())
      .on('error', reject);
  });
}

function pct(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const i = Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)));
  return sorted[i];
}

async function main() {
  console.log('Extraindo áudio (%ds)...', seconds);
  await extract();

  const decoded = await wav.decode(fs.readFileSync(out));
  const L = decoded.channelData[0];
  const R = decoded.channelData[1] || L;
  const sr = decoded.sampleRate;
  console.log('sampleRate=%d  duração=%ds', sr, Math.round(L.length / sr));

  // --- 1) Dinâmica BRUTA do áudio (RMS full-band, sem nada do pipeline) ---
  const hop = Math.round(sr * 0.016);
  const rms: number[] = [];
  for (let i = 0; i + hop <= L.length; i += hop) {
    let s = 0;
    for (let j = 0; j < hop; j++) {
      const m = (L[i + j] + R[i + j]) / 2;
      s += m * m;
    }
    rms.push(Math.sqrt(s / hop));
  }
  const sortedRms = [...rms].sort((a, b) => a - b);
  const peak = sortedRms[sortedRms.length - 1] || 1;
  console.log('\n== Dinâmica BRUTA do áudio (RMS, normalizado pelo pico) ==');
  for (const p of [0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 0.99]) {
    console.log(
      '  p%d: %s',
      Math.round(p * 100),
      (pct(sortedRms, p) / peak).toFixed(4),
    );
  }
  const dbFloor = 20 * Math.log10((pct(sortedRms, 0.5) || 1e-9) / peak);
  console.log('  mediana vs pico: %s dB', dbFloor.toFixed(1));

  // --- 2) Saída REAL do pipeline (canal center), ponderada pelo tempo ---
  const data = await new HapticService().generate(out, profile);
  console.log('\nperfil: %s', profile || 'movie (default)');
  const ch = data.center;
  const total = ch.intervals.reduce((a, b) => a + b, 0);
  const buckets = [
    [0, 0],
    [1, 30],
    [31, 70],
    [71, 120],
    [121, 180],
    [181, 255],
  ];
  const timeIn = buckets.map(() => 0);
  let weighted = 0;
  for (let i = 0; i < ch.amplitudes.length; i++) {
    const a = ch.amplitudes[i];
    const t = ch.intervals[i];
    weighted += a * t;
    for (let b = 0; b < buckets.length; b++) {
      if (a >= buckets[b][0] && a <= buckets[b][1]) {
        timeIn[b] += t;
        break;
      }
    }
  }
  console.log('\n== Saída do pipeline (center) — %% do tempo em cada faixa ==');
  buckets.forEach((b, i) => {
    const pctTime = ((timeIn[i] / total) * 100).toFixed(1);
    const bar = '#'.repeat(Math.round(Number(pctTime) / 2));
    console.log(
      '  amp %s-%s: %s%%  %s',
      String(b[0]).padStart(3),
      String(b[1]).padStart(3),
      pctTime.padStart(5),
      bar,
    );
  });
  console.log('  amplitude média (ponderada): %s', (weighted / total).toFixed(1));
  console.log('  segmentos gerados: %d', ch.amplitudes.length);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
