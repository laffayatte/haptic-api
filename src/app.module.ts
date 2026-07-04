import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { VideoModule } from './modules/video/video.module';
import { AudioModule } from './modules/audio/audio.module';
import { HapticModule } from './modules/haptic/haptic.module';

@Module({
  imports: [VideoModule, AudioModule, HapticModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
