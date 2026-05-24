import { Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { DownloadModule } from './download/download.module';
import { CleanupModule } from './cleanup/cleanup.module';

@Module({
  imports: [
    EventEmitterModule.forRoot(),
    DownloadModule,
    CleanupModule,
  ],
})
export class AppModule {}
