/* Roda o HapticService REAL sobre um WAV e emite a saida do pipeline em JSON
 * (intervals/amplitudes do canal center, mais um timeline expandido em 16ms).
 * Uso: npx ts-node experiments/run_pipeline.ts <in.wav> <out.json> [profile]
 */
import * as fs from 'fs';
import { HapticService } from '../src/modules/haptic/haptic.service';

async function main() {
  const inWav = process.argv[2];
  const outJson = process.argv[3];
  const profile = process.argv[4] || 'movie';

  // modo 'voice': exercita o mapeamento LINEAR do caminho de musica (voz->0..255,
  // sem joelho/gamma/onset/cauda) tratando o proprio WAV como o stem de voz.
  const svc = new HapticService();
  const ch =
    profile === 'voice'
      ? (await svc.generate(inWav, 'music', { vocals: inWav })).center
      : (await svc.generate(inWav, profile)).center;

  // Reconstrucao por frame (16ms) so para conveniencia do plot; as metricas
  // usam intervals/amplitudes (passo exato com tempo cumulativo).
  const frameMs = 16;
  const perFrame: number[] = [];
  const perFrameT: number[] = [];
  let tMs = 0;
  for (let i = 0; i < ch.amplitudes.length; i++) {
    const count = Math.max(1, Math.round(ch.intervals[i] / frameMs));
    for (let k = 0; k < count; k++) {
      perFrame.push(ch.amplitudes[i]);
      perFrameT.push(tMs / 1000);
      tMs += frameMs;
    }
  }

  fs.writeFileSync(
    outJson,
    JSON.stringify({
      profile,
      frameMs,
      intervals: ch.intervals,
      amplitudes: ch.amplitudes,
      perFrame,
      perFrameT,
    }),
  );
  console.log(
    `${inWav} -> ${outJson} (${ch.amplitudes.length} segmentos, ${perFrame.length} frames)`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
