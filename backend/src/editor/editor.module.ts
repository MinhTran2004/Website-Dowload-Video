import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { EditorController } from './editor.controller';
import { EditorService } from './editor.service';
import { EditorGateway } from './editor.gateway';

@Module({
  imports: [
    MulterModule.register({
      dest: '../uploads',
    }),
  ],
  controllers: [EditorController],
  providers: [EditorService, EditorGateway],
})
export class EditorModule {}
