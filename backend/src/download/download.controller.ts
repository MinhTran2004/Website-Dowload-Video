import { Controller, Post, Body, Get, Param, Res, HttpException, HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import * as path from 'path';
import * as fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { DownloadService } from './download.service';

@Controller('download')
export class DownloadController {
  private readonly uploadDir = path.resolve(process.cwd(), '..', 'uploads');

  constructor(private readonly downloadService: DownloadService) {}

  @Post('info')
  async getInfo(@Body('url') url: string) {
    if (!url) throw new HttpException('URL is required', HttpStatus.BAD_REQUEST);
    return this.downloadService.getVideoInfo(url);
  }

  @Post('start')
  async startDownload(
    @Body('url') url: string,
    @Body('formatId') formatId: string,
    @Body('type') type: 'video' | 'audio',
  ) {
    if (!url || !formatId) {
      throw new HttpException('url and formatId are required', HttpStatus.BAD_REQUEST);
    }
    const downloadId = uuidv4();
    const filePath = await this.downloadService.startDownload(url, formatId, downloadId, type);
    const fileName = path.basename(filePath);
    return { downloadId, fileName, filePath };
  }

  @Get('file/:fileName')
  async getFile(@Param('fileName') fileName: string, @Res() res: Response) {
    const filePath = path.join(this.uploadDir, fileName);
    if (!fs.existsSync(filePath)) {
      throw new HttpException('File not found', HttpStatus.NOT_FOUND);
    }
    res.download(filePath);
  }
}
