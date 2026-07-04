/* Experimento 5: caracteriza a saida do pipeline para um trecho de video REAL.
 * Extrai ~N segundos do audio, roda o pipeline (movie, ou music com Demucs) e
 * grava a saida do canal center em JSON.
 * Uso: npx ts-node experiments/characterize.ts <video> <out.json> <movie|music> [segundos] [startSec]
 */
import ffmpeg from 'fluent-ffmpeg';
import ffmpegPath from 'ffmpeg-static';
import * as fs from 'fs';
import * as path from 'path';
import { HapticService } from '../src/modules/haptic/haptic.service';
import { AudioService } from '../src/modules/audio/audio.service';

ffmpeg.setFfmpegPath(ffmpegPath as string);

const video = process.argv[2];
const outJson = process.argv[3];
const profile = process.argv[4] || 'movie';
const seconds = Number(process.argv[5] || 30);
const startSec = Number(process.argv[6] || 0);
const wav = path.join('experiments', 'out', path.basename(outJson).replace(/\.json$/, '.wav'));

function extract(): Promise<void> {
  return new Promise((res, rej) => {
    ffmpeg(video)
      .noVideo()
      .audioCodec('pcm_s16le')
      .setStartTime(startSec)
      .duration(seconds)
      .save(wav)
      .on('end', () => res())
      .on('error', rej);
  });
}

async function main() {
  await extract();
  let stems:
    | { vocals: string; drums: string; bass: string; other: string }
    | undefined;
  if (profile === 'music') {
    stems = (await new AudioService().separate(wav)) ?? undefined;
  }
  const ch = (await new HapticService().generate(wav, profile, stems)).center;
  fs.writeFileSync(
    outJson,
    JSON.stringify({
      video: path.basename(video),
      profile,
      seconds,
      startSec,
      stems: !!stems,
      intervals: ch.intervals,
      amplitudes: ch.amplitudes,
    }),
  );
  console.log(
    `${path.basename(video)} [${profile}, stems=${!!stems}] -> ${outJson} (${ch.amplitudes.length} segmentos)`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
