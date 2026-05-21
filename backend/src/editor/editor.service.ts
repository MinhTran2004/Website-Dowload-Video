import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as path from 'path';
import * as fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { spawn } from 'child_process';

@Injectable()
export class EditorService {
  private readonly logger = new Logger(EditorService.name);
  private readonly uploadDir = path.resolve(process.cwd(), '..', 'uploads');

  constructor(private eventEmitter: EventEmitter2) {
    if (!fs.existsSync(this.uploadDir)) {
      fs.mkdirSync(this.uploadDir, { recursive: true });
    }
  }

  getFilePath(fileName: string): string {
    return path.join(this.uploadDir, fileName);
  }

  async autoInpaint(inputPath: string, jobId: string): Promise<{ outputPath: string }> {
    const outputId = uuidv4();
    const outputDir = path.join(this.uploadDir, `wm_${jobId}`);
    const outputPath = path.join(this.uploadDir, `${outputId}.mp4`);
    const scriptPath = path.resolve(__dirname, '..', '..', '..', 'WatermarkRemover-AI', 'remwm.py');
    const py = process.env.PYTHON || 'C:\\Users\\ADMIN\\AppData\\Local\\Programs\\Python312\\python.exe';

    try {
      if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

      await new Promise<void>((resolve, reject) => {
        const child = spawn(py, [scriptPath, inputPath, outputDir, '--detection-skip=3'], {
          cwd: path.dirname(scriptPath),
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        let stderr = '';
        child.stderr.on('data', (d) => { stderr += d.toString(); });
        child.on('close', (code) => {
          if (code === 0) resolve();
          else reject(new Error(`Process exited with code ${code}: ${stderr}`));
        });
        child.on('error', reject);
      });

      const videoName = path.basename(inputPath, path.extname(inputPath));
      const tempOutput = path.join(outputDir, `${videoName}.mp4`);
      if (fs.existsSync(tempOutput)) {
        fs.copyFileSync(tempOutput, outputPath);
      } else {
        throw new Error('Output video not found');
      }

      this.eventEmitter.emit('editor.progress', {
        jobId,
        percent: 100,
        status: 'completed',
      });

      return { outputPath };
    } catch (err) {
      this.logger.error(`WatermarkRemover-AI inpaint failed: ${err.message}`);
      this.eventEmitter.emit('editor.progress', {
        jobId,
        percent: 0,
        status: 'error',
      });
      throw err;
    } finally {
      try { fs.rmSync(outputDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }
}
