/* Valida o pipeline de música a partir de uma pasta de stems do Demucs.
 * Uso: npx ts-node scripts/diag-stems.ts <pasta_stems> [start] [end]
 *   (a pasta deve conter vocals.wav, drums.wav, bass.wav, other.wav)
 */
import * as path from 'path';
import { HapticService } from '../src/modules/haptic/haptic.service';

const dir = process.argv[2];
const startSec = Number(process.argv[3] ?? 40);
const endSec = Number(process.argv[4] ?? 45);

const stems = {
  vocals: path.join(dir, 'vocals.wav'),
  drums: path.join(dir, 'drums.wav'),
  bass: path.join(dir, 'bass.wav'),
  other: path.join(dir, 'other.wav'),
};

function bar(v: number, max: number, w = 20) {
  return '#'.repeat(Math.round((v / max) * w));
}

async function main() {
  const ch = (await new HapticService().generate(stems.vocals, 'music', stems))
    .center;

  const total = ch.intervals.reduce((a, b) => a + b, 0);
  const buckets = [
    [0, 0],
    [1, 30],
    [31, 70],
    [71, 120],
    [121, 180],
    [181, 255],
  ];
  const t = buckets.map(() => 0);
  let wsum = 0;
  for (let i = 0; i < ch.amplitudes.length; i++) {
    wsum += ch.amplitudes[i] * ch.intervals[i];
    for (let b = 0; b < buckets.length; b++) {
      if (
        ch.amplitudes[i] >= buckets[b][0] &&
        ch.amplitudes[i] <= buckets[b][1]
      ) {
        t[b] += ch.intervals[i];
        break;
      }
    }
  }
  console.log('== Música por stems (voz 0..255 + fill dos outros) ==');
  console.log('  duração total do padrão: %ss', (total / 1000).toFixed(1));
  buckets.forEach((b, i) => {
    const pc = ((t[i] / total) * 100).toFixed(1);
    console.log(
      '  amp %s-%s: %s%%  %s',
      String(b[0]).padStart(3),
      String(b[1]).padStart(3),
      pc.padStart(5),
      '#'.repeat(Math.round(Number(pc) / 2)),
    );
  });
  console.log(
    '  média ponderada: %s | segmentos: %d',
    (wsum / total).toFixed(1),
    ch.amplitudes.length,
  );

  const frameMs = 16;
  const perFrame: number[] = [];
  for (let i = 0; i < ch.amplitudes.length; i++) {
    const c = Math.max(1, Math.round(ch.intervals[i] / frameMs));
    for (let k = 0; k < c; k++) perFrame.push(ch.amplitudes[i]);
  }
  console.log('\n== timeline %ss–%ss ==', startSec, endSec);
  for (
    let f = Math.floor((startSec * 1000) / frameMs);
    f < (endSec * 1000) / frameMs && f < perFrame.length;
    f += 3
  ) {
    const tt = ((f * frameMs) / 1000).toFixed(2);
    const a = perFrame[f] ?? 0;
    console.log('%s | %s %s', tt.padStart(5), String(a).padStart(3), bar(a, 255));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
