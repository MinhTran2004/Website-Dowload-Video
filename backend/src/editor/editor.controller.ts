import {
  Controller,
  Post,
  Get,
  Param,
  Res,
  UploadedFile,
  Body,
  UseInterceptors,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { diskStorage } from 'multer';
import * as path from 'path';
import * as fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { EditorService } from './editor.service';

const uploadDir = path.resolve(process.cwd(), '..', 'uploads');

@Controller('editor')
export class EditorController {
  constructor(private readonly editorService: EditorService) {}

  @Post('upload')
  @UseInterceptors(
    FileInterceptor('video', {
      storage: diskStorage({
        destination: uploadDir,
        filename: (_req, file, cb) => {
          const ext = path.extname(file.originalname);
          cb(null, `${uuidv4()}${ext}`);
        },
      }),
      limits: { fileSize: 500 * 1024 * 1024 },
    }),
  )
  uploadVideo(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new HttpException('No file uploaded', HttpStatus.BAD_REQUEST);
    return { fileName: file.filename, originalName: file.originalname, size: file.size };
  }

  @Post('auto-inpaint')
  async autoInpaint(@Body() body: { fileName: string }) {
    const inputPath = this.editorService.getFilePath(body.fileName);
    if (!fs.existsSync(inputPath)) throw new HttpException('File not found', HttpStatus.NOT_FOUND);
    const jobId = uuidv4();
    const result = await this.editorService.autoInpaint(inputPath, jobId);
    return { jobId, fileName: path.basename(result.outputPath) };
  }

  @Get('file/:fileName')
  getFile(@Param('fileName') fileName: string, @Res() res: Response) {
    const filePath = this.editorService.getFilePath(fileName);
    if (!fs.existsSync(filePath)) throw new HttpException('File not found', HttpStatus.NOT_FOUND);
    res.download(filePath);
  }
}
