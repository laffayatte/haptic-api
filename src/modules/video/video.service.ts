import { Injectable } from '@nestjs/common';
import { AudioService } from '../audio/audio.service';
import { HapticService } from '../haptic/haptic.service';
import { SyncGateway } from './sync.gateway';

@Injectable()
export class VideoService {
  constructor(
    private audioService: AudioService,
    private hapticService: HapticService,
    private syncGateway: SyncGateway,
  ) {}

  async process(videoPath: string, type?: string) {
    const audioPath = await this.audioService.extractAudio(videoPath);

    // Música: isola a voz com IA (Demucs) antes de gerar a vibração
    let stems:
      | { vocals: string; drums: string; bass: string; other: string }
      | undefined;
    if (type === 'music') {
      stems = (await this.audioService.separate(audioPath)) ?? undefined;
    }

    const hapticData = await this.hapticService.generate(
      audioPath,
      type,
      stems,
    );
    const { v4: uuidv4 } = await import('uuid');
    const sessionId = uuidv4();

    this.syncGateway.createSession(sessionId, hapticData);

    return {
      sessionId,
      message: 'Processado com sucesso',
    };
  }
}
