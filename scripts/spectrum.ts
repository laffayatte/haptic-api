/* Gera um SVG com a dinâmica da música (altos e baixos) e a vibração gerada,
 * alinhadas no tempo, pra comparar visualmente.
 * Uso: npx ts-node scripts/spectrum.ts <video> [segundos] [profile] [saida.svg]
 */
import ffmpeg from 'fluent-ffmpeg';
import ffmpegPath from 'ffmpeg-static';
import * as fs from 'fs';
import * as wavDecoder from 'wav-decoder';
import { HapticService } from '../src/modules/haptic/haptic.service';
import { AudioService } from '../src/modules/audio/audio.service';

ffmpeg.setFfmpegPath(ffmpegPath as string);

interface DecodedWav {
  sampleRate: number;
  channelData: Float32Array[];
}
const wav = wavDecoder as unknown as {
  decode: (b: Buffer) => Promise<DecodedWav>;
};

const video = process.argv[2];
const seconds = Number(process.argv[3] || 90);
const profile = process.argv[4] || 'music';
const outSvg =
  process.argv[5] || '/mnt/c/Users/jhonm/Downloads/espectro_musica.svg';
const wavOut = '/tmp/spectrum.wav';

const W = 1600;
const PANEL_H = 260;
const GAP = 70;
const MARGIN = 50;
const HEIGHT = MARGIN * 2 + PANEL_H * 2 + GAP + 20;

function extract(): Promise<void> {
  return new Promise((res, rej) => {
    ffmpeg(video)
      .noVideo()
      .audioCodec('pcm_s16le')
      .duration(seconds)
      .save(wavOut)
      .on('end', () => res())
      .on('error', rej);
  });
}

async function main() {
  console.log('Extraindo áudio (%ds)...', seconds);
  await extract();
  const decoded = await wav.decode(fs.readFileSync(wavOut));
  const L = decoded.channelData[0];
  const R = decoded.channelData[1] || L;
  const sr = decoded.sampleRate;
  const len = L.length;
  const dur = len / sr;

  // por coluna: pico (forma de onda) e RMS (volume)
  const peak = new Float32Array(W);
  const rms = new Float32Array(W);
  for (let c = 0; c < W; c++) {
    const a = Math.floor((c / W) * len);
    const b = Math.floor(((c + 1) / W) * len);
    let pk = 0;
    let sum = 0;
    let cnt = 0;
    for (let i = a; i < b; i++) {
      const m = (L[i] + R[i]) / 2;
      const abs = Math.abs(m);
      if (abs > pk) pk = abs;
      sum += m * m;
      cnt++;
    }
    peak[c] = pk;
    rms[c] = cnt ? Math.sqrt(sum / cnt) : 0;
  }
  const pkMax = Math.max(...peak) || 1;
  const rmsMax = Math.max(...rms) || 1;

  // vibração gerada (canal center) expandida por frame.
  // Música: separa a voz com IA (Demucs) antes, igual ao fluxo real.
  let stems:
    | { vocals: string; drums: string; bass: string; other: string }
    | undefined;
  if (profile === 'music') {
    stems = (await new AudioService().separate(wavOut)) ?? undefined;
  }
  const ch = (await new HapticService().generate(wavOut, profile, stems))
    .center;
  const hop = Math.round(sr * 0.016);
  const frameMs = (hop / sr) * 1000;
  const perFrame: number[] = [];
  for (let i = 0; i < ch.amplitudes.length; i++) {
    const cnt = Math.max(1, Math.round(ch.intervals[i] / frameMs));
    for (let k = 0; k < cnt; k++) perFrame.push(ch.amplitudes[i]);
  }
  const ampAt = (c: number) => {
    const t = (c / W) * dur;
    const f = Math.floor((t * 1000) / frameMs);
    return perFrame[f] ?? 0;
  };

  // ---- monta o SVG ----
  const yTopA = MARGIN;
  const centerA = yTopA + PANEL_H / 2;
  const yTopB = MARGIN + PANEL_H + GAP;
  const baseB = yTopB + PANEL_H;
  const half = PANEL_H / 2 - 6;
  const parts: string[] = [];

  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W + MARGIN * 2}" height="${HEIGHT}" font-family="Arial, sans-serif">`,
  );
  parts.push(`<rect width="100%" height="100%" fill="#FCFCFC"/>`);

  // título dos painéis
  parts.push(
    `<text x="${MARGIN}" y="${yTopA - 14}" font-size="15" font-weight="bold" fill="#333">Música — forma de onda e volume (altos e baixos)</text>`,
  );
  parts.push(
    `<text x="${MARGIN}" y="${yTopB - 14}" font-size="15" font-weight="bold" fill="#333">Vibração gerada (perfil ${profile}) — amplitude 0–255</text>`,
  );

  // moldura dos painéis
  parts.push(
    `<rect x="${MARGIN}" y="${yTopA}" width="${W}" height="${PANEL_H}" fill="#fff" stroke="#e5e5e5"/>`,
  );
  parts.push(
    `<rect x="${MARGIN}" y="${yTopB}" width="${W}" height="${PANEL_H}" fill="#fff" stroke="#e5e5e5"/>`,
  );

  // linha do tempo (ticks)
  const tick = dur > 60 ? 10 : dur > 20 ? 5 : 2;
  for (let t = 0; t <= dur; t += tick) {
    const x = MARGIN + (t / dur) * W;
    parts.push(
      `<line x1="${x}" y1="${yTopA}" x2="${x}" y2="${yTopA + PANEL_H}" stroke="#f0f0f0"/>`,
    );
    parts.push(
      `<line x1="${x}" y1="${yTopB}" x2="${x}" y2="${baseB}" stroke="#f0f0f0"/>`,
    );
    parts.push(
      `<text x="${x}" y="${baseB + 16}" font-size="11" fill="#999" text-anchor="middle">${t}s</text>`,
    );
  }

  // PAINEL A: forma de onda (picos) em cinza-azulado
  const wf: string[] = [];
  for (let c = 0; c < W; c++) {
    const h = (peak[c] / pkMax) * half;
    const x = MARGIN + c;
    wf.push(`M${x} ${centerA - h}L${x} ${centerA + h}`);
  }
  parts.push(
    `<path d="${wf.join('')}" stroke="#B9B5E8" stroke-width="1"/>`,
  );
  // envelope de volume (RMS) por cima, em índigo
  let rmsPath = '';
  for (let c = 0; c < W; c++) {
    const y = centerA - (rms[c] / rmsMax) * half;
    rmsPath += `${c === 0 ? 'M' : 'L'}${MARGIN + c} ${y}`;
  }
  parts.push(
    `<path d="${rmsPath}" fill="none" stroke="#4A41C4" stroke-width="1.6"/>`,
  );

  // PAINEL B: vibração como área preenchida (laranja)
  let vib = `M${MARGIN} ${baseB}`;
  for (let c = 0; c < W; c++) {
    const y = baseB - (ampAt(c) / 255) * (PANEL_H - 6);
    vib += `L${MARGIN + c} ${y}`;
  }
  vib += `L${MARGIN + W - 1} ${baseB}Z`;
  parts.push(`<path d="${vib}" fill="#F08A24" fill-opacity="0.85"/>`);

  parts.push(`</svg>`);
  fs.writeFileSync(outSvg, parts.join('\n'));
  console.log('SVG salvo em: %s', outSvg);
  console.log('duração=%ss  sampleRate=%d  perfil=%s', Math.round(dur), sr, profile);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
