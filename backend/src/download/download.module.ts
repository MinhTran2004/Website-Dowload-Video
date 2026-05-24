import { Module } from '@nestjs/common';
import { DownloadController } from './download.controller';
import { DownloadService } from './download.service';
import { DownloadGateway } from './download.gateway';
import { DouyinTikTokService } from './douyin-tiktok.service';
import { ThreadsService } from './threads.service';

@Module({
  controllers: [DownloadController],
  providers: [DownloadService, DownloadGateway, DouyinTikTokService, ThreadsService],
  exports: [DownloadService],
})
export class DownloadModule {}
