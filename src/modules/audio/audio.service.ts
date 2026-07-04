import { Injectable, Logger } from '@nestjs/common';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegPath from 'ffmpeg-static';
import * as path from 'path';
import * as fs from 'fs';
import { spawn } from 'child_process';

ffmpeg.setFfmpegPath(ffmpegPath as string);

@Injectable()
export class AudioService {
  private readonly logger = new Logger(AudioService.name);

  extractAudio(videoPath: string): Promise<string> {
    const outputPath = path.join('output', Date.now() + '.wav');

    return new Promise((resolve, reject) => {
      ffmpeg(videoPath)
        .noVideo()
        .audioCodec('pcm_s16le')
        .save(outputPath)
        .on('end', () => resolve(outputPath))
        .on('error', reject);
    });
  }

  // Separa o áudio em faixas (vocals/drums/...) com Demucs (IA), pra focar na voz.
  // Retorna os caminhos dos stems, ou null se a separação falhar.
  async separate(wavPath: string): Promise<{
    vocals: string;
    drums: string;
    bass: string;
    other: string;
  } | null> {
    const name = path.basename(wavPath, path.extname(wavPath));
    const base = path.join(path.resolve('separated'), name);
    const script = path.resolve('scripts', 'separate.py');
    const vocals = path.join(base, 'vocals.wav');
    const drums = path.join(base, 'drums.wav');
    const bass = path.join(base, 'bass.wav');
    const other = path.join(base, 'other.wav');

    this.logger.log(`Separando vozes (Demucs): ${name}`);
    const start = Date.now();

    try {
      await new Promise<void>((resolve, reject) => {
        const proc = spawn('python3', [script, wavPath, base], {
          stdio: ['ignore', 'ignore', 'pipe'],
        });
        let err = '';
        proc.stderr?.on('data', (d: Buffer) => (err += d.toString()));
        proc.on('error', reject);
        proc.on('close', (code) =>
          code === 0
            ? resolve()
            : reject(
                new Error(`demucs saiu com código ${code}: ${err.slice(-400)}`),
              ),
        );
      });
    } catch (e) {
      this.logger.error(`Falha no Demucs: ${(e as Error).message}`);
      return null;
    }

    if (!fs.existsSync(vocals)) {
      this.logger.error('Demucs terminou mas não gerou vocals.wav');
      return null;
    }

    this.logger.log(
      `Separação concluída em ${((Date.now() - start) / 1000).toFixed(1)}s`,
    );
    return { vocals, drums, bass, other };
  }
}
