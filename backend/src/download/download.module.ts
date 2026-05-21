import { Module } from '@nestjs/common';
import { DownloadController } from './download.controller';
import { DownloadService } from './download.service';
import { DownloadGateway } from './download.gateway';

@Module({
  controllers: [DownloadController],
  providers: [DownloadService, DownloadGateway],
  exports: [DownloadService],
})
export class DownloadModule {}
