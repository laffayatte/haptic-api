import {
  Body,
  Controller,
  Get,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { VideoService } from './video.service';
import { diskStorage } from 'multer';
import os from 'os';
import { ApiConsumes, ApiBody } from '@nestjs/swagger';

@Controller('video')
export class VideoController {
  constructor(private readonly videoService: VideoService) {}

  @Post('process')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        video: {
          type: 'string',
          format: 'binary',
        },
        type: {
          type: 'string',
          enum: ['movie', 'music'],
        },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('video', {
      storage: diskStorage({
        destination: './uploads',
        filename: (_, file, cb) => {
          cb(null, Date.now() + '-' + file.originalname);
        },
      }),
    }),
  )
  async processVideo(
    @UploadedFile() file: Express.Multer.File,
    @Body('type') type?: string,
  ) {
    return this.videoService.process(file.path, type);
  }

  @Get('ip')
  getLocalIp(): { ip: string } {
    if (process.env.EXTERNAL_IP) {
      return { ip: process.env.EXTERNAL_IP };
    }

    try {
      const { execSync } =
        require('child_process') as typeof import('child_process');
      const output = execSync('/mnt/c/Windows/System32/ipconfig.exe', {
        encoding: 'utf8',
        timeout: 3000,
      });

      const privateIpRegex =
        /\b(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})\b/g;
      const matches = output.match(privateIpRegex);
      if (matches && matches.length > 0) {
        return { ip: matches[0] };
      }
    } catch {}

    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
      for (const iface of interfaces[name] ?? []) {
        if (iface.family === 'IPv4' && !iface.internal) {
          return { ip: iface.address };
        }
      }
    }

    return { ip: '127.0.0.1' };
  }
}
