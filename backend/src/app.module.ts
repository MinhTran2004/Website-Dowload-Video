import { Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { DownloadModule } from './download/download.module';
import { EditorModule } from './editor/editor.module';
import { CleanupModule } from './cleanup/cleanup.module';

@Module({
  imports: [
    EventEmitterModule.forRoot(),
    DownloadModule,
    EditorModule,
    CleanupModule,
  ],
})
export class AppModule {}
