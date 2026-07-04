import { Test, TestingModule } from '@nestjs/testing';
import { HapticService } from './haptic.service';

describe('HapticService', () => {
  let service: HapticService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [HapticService],
    }).compile();

    service = module.get<HapticService>(HapticService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
