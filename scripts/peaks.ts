/* Linha do tempo: compara a energia BRUTA do áudio com a amplitude de SAÍDA do
 * pipeline numa janela de tempo, pra ver se um evento (explosão) vira pico.
 * Uso: npx ts-node scripts/peaks.ts <video> <startSec> <endSec>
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
  decode: (b: Buffer) => Promise<DecodedWav>;
};

const video = process.argv[2];
const startSec = Number(process.argv[3] || 0);
const endSec = Number(process.argv[4] || 25);
const profile = process.argv[5]; // 'movie' | 'music'
const out = '/tmp/peaks.wav';

function extract(): Promise<void> {
  return new Promise((res, rej) => {
    ffmpeg(video)
      .noVideo()
      .audioCodec('pcm_s16le')
      .duration(endSec + 2)
      .save(out)
      .on('end', () => res())
      .on('error', rej);
  });
}

function bar(v: number, max: number, width = 40): string {
  return '#'.repeat(Math.round((v / max) * width));
}

async function main() {
  await extract();
  const decoded = await wav.decode(fs.readFileSync(out));
  const L = decoded.channelData[0];
  const R = decoded.channelData[1] || L;
  const sr = decoded.sampleRate;
  const hop = Math.round(sr * 0.016);
  const frameMs = (hop / sr) * 1000;

  // energia bruta full-band por frame
  const rms: number[] = [];
  for (let i = 0; i + hop <= L.length; i += hop) {
    let s = 0;
    for (let j = 0; j < hop; j++) {
      const m = (L[i + j] + R[i + j]) / 2;
      s += m * m;
    }
    rms.push(Math.sqrt(s / hop));
  }
  const rmsPeak = Math.max(...rms);

  // saída do pipeline, expandida pra um valor por frame
  const ch = (await new HapticService().generate(out, profile)).center;
  const amp: number[] = [];
  for (let i = 0; i < ch.amplitudes.length; i++) {
    const count = Math.max(1, Math.round(ch.intervals[i] / frameMs));
    for (let k = 0; k < count; k++) amp.push(ch.amplitudes[i]);
  }

  console.log('t(s)  | RMS bruto (rel. ao pico do trecho)      | amp saída');
  const step = 3; // ~48ms por linha
  for (let f = Math.floor((startSec * 1000) / frameMs); f < (endSec * 1000) / frameMs && f < rms.length; f += step) {
    const t = ((f * frameMs) / 1000).toFixed(2);
    const r = rms[f] / rmsPeak;
    const a = amp[f] ?? 0;
    console.log(
      '%s | %s %s | %s %s',
      t.padStart(5),
      r.toFixed(2),
      bar(r, 1, 30).padEnd(30),
      String(a).padStart(3),
      bar(a, 255, 20),
    );
  }

  // resumo do evento
  let evtMaxR = 0;
  let evtMaxA = 0;
  for (let f = Math.floor((startSec * 1000) / frameMs); f < (endSec * 1000) / frameMs && f < rms.length; f++) {
    evtMaxR = Math.max(evtMaxR, rms[f] / rmsPeak);
    evtMaxA = Math.max(evtMaxA, amp[f] ?? 0);
  }
  console.log(
    '\nNa janela [%ds,%ds]: pico de RMS bruto = %s do pico global | amp máx de saída = %d/255',
    startSec,
    endSec,
    evtMaxR.toFixed(2),
    evtMaxA,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
