import { Module } from '@nestjs/common';
import { HapticService } from './haptic.service';

@Module({
  providers: [HapticService],
  exports: [HapticService],
})
export class HapticModule {}
