/* Ablação da IA: gera a vibração de uma música COM e SEM separação por IA,
 * para medir com qual fonte (voz x bateria) cada saída se correlaciona.
 * Uso: npx ts-node experiments/ablation.ts <mix.wav> <stemsDir> <out.json>
 */
import * as path from 'path';
import * as fs from 'fs';
import { HapticService } from '../src/modules/haptic/haptic.service';

async function main() {
  const mix = process.argv[2];
  const stemsDir = process.argv[3];
  const outJson = process.argv[4];
  const stems = {
    vocals: path.join(stemsDir, 'vocals.wav'),
    drums: path.join(stemsDir, 'drums.wav'),
    bass: path.join(stemsDir, 'bass.wav'),
    other: path.join(stemsDir, 'other.wav'),
  };
  const svc = new HapticService();
  const comIA = (await svc.generate(mix, 'music', stems)).center; // voz isolada
  const semIA = (await svc.generate(mix, 'music')).center; // mixagem completa

  fs.writeFileSync(
    outJson,
    JSON.stringify({
      comIA: { intervals: comIA.intervals, amplitudes: comIA.amplitudes },
      semIA: { intervals: semIA.intervals, amplitudes: semIA.amplitudes },
    }),
  );
  console.log(
    `comIA: ${comIA.amplitudes.length} seg | semIA: ${semIA.amplitudes.length} seg -> ${outJson}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
