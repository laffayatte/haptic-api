import { Module } from '@nestjs/common';
import { AudioModule } from '../audio/audio.module';
import { HapticModule } from '../haptic/haptic.module';
import { VideoController } from './video.controller';
import { VideoService } from './video.service';
import { SyncGateway } from './sync.gateway';

@Module({
  imports: [AudioModule, HapticModule],
  controllers: [VideoController],
  providers: [VideoService, SyncGateway],
  exports: [VideoService],
})
export class VideoModule {}
