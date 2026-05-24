import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as path from 'path';
import * as fs from 'fs';
import { spawn } from 'child_process';
import { playwrightMutex } from './playwright-mutex';

export interface VideoInfo {
  title: string;
  duration: number;
  formats: VideoFormat[];
  thumbnail?: string;
  author?: string;
}

export interface VideoFormat {
  itag: string;
  quality: string;
  hasAudio: boolean;
  hasVideo: boolean;
  ext: string;
  size?: number;
}

@Injectable()
export class DouyinTikTokService {
  private readonly logger = new Logger(DouyinTikTokService.name);
  private readonly uploadDir = path.resolve(process.cwd(), '..', 'uploads');
  private readonly scriptPath = path.resolve(process.cwd(), 'douyin_playwright.py');
  private readonly pythonExe = 'C:\\Users\\ADMIN\\AppData\\Local\\Programs\\Python312\\python.exe';

  constructor(private eventEmitter: EventEmitter2) {
    if (!fs.existsSync(this.uploadDir)) {
      fs.mkdirSync(this.uploadDir, { recursive: true });
    }
  }

  detectPlatform(url: string): 'douyin' | 'tiktok' | null {
    if (/douyin\.com|iesdouyin\.com/i.test(url)) return 'douyin';
    if (/tiktok\.com/i.test(url)) return 'tiktok';
    return null;
  }

  async getVideoInfo(url: string): Promise<VideoInfo> {
    const platform = this.detectPlatform(url);
    if (!platform) throw new HttpException('Unsupported platform', HttpStatus.BAD_REQUEST);

    return playwrightMutex.run(async () => {
      try {
        const result = await this.runPythonScript('info', url);
        if (result.error) throw new Error(result.error);
        return {
          title: result.title || '',
          duration: result.duration || 0,
          thumbnail: result.thumbnail || '',
          author: result.author || '',
          formats: (result.formats || []).map((f: any) => ({
            itag: f.itag,
            quality: f.quality,
            hasAudio: f.hasAudio,
            hasVideo: f.hasVideo,
            ext: f.ext,
            size: f.size,
          })),
        };
      } catch (err) {
        this.logger.warn(`Playwright script failed: ${err.message}`);
        throw new HttpException(`Could not fetch ${platform} video info`, HttpStatus.INTERNAL_SERVER_ERROR);
      }
    });
  }

  async downloadVideo(
    url: string,
    downloadId: string,
    type: 'video' | 'audio',
  ): Promise<string> {
    const platform = this.detectPlatform(url);
    if (!platform) throw new HttpException('Unsupported platform', HttpStatus.BAD_REQUEST);

    const ext = type === 'audio' ? 'mp3' : 'mp4';
    const outputPath = path.join(this.uploadDir, `${downloadId}.${ext}`);

    return playwrightMutex.run(async () => {
      try {
        await this.runPythonScriptDownload(url, outputPath, downloadId);
        return outputPath;
      } catch (err) {
        this.logger.warn(`Playwright download failed: ${err.message}`);
        throw new HttpException('Download failed', HttpStatus.INTERNAL_SERVER_ERROR);
      }
    });
  }

  private runPythonScript(command: string, url: string): Promise<any> {
    return new Promise((resolve, reject) => {
      const env = { ...process.env, PYTHONIOENCODING: 'utf-8' };
      const proc = spawn(this.pythonExe, [this.scriptPath, command, url], {
        env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let stdout = '';
      let stderr = '';
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; proc.kill(); }, 120000);

      proc.stdout.on('data', (data: Buffer) => { stdout += data.toString('utf-8'); });
      proc.stderr.on('data', (data: Buffer) => { stderr += data.toString('utf-8'); });

      proc.on('close', (code) => {
        clearTimeout(timer);
        if (timedOut) { reject(new Error('Python script timed out')); return; }
        if (code !== 0) {
          reject(new Error(stderr.trim() || `Python script exited with code ${code}`));
          return;
        }
        try {
          const result = JSON.parse(stdout.trim());
          resolve(result);
        } catch {
          reject(new Error(`stdout: ${stdout.trim().substring(0, 300)}\nstderr: ${stderr.trim().substring(0, 300)}`));
        }
      });

      proc.on('error', (err) => { clearTimeout(timer); reject(err); });
    });
  }

  private runPythonScriptDownload(url: string, outputPath: string, downloadId: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const env = { ...process.env, PYTHONIOENCODING: 'utf-8' };
      const proc = spawn(this.pythonExe, [this.scriptPath, 'download', url, outputPath], {
        env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let stderr = '';
      let lastProgress = 0;
      let resolved = false;

      proc.stdout.on('data', (data: Buffer) => {
        const lines = data.toString('utf-8').trim().split('\n');
        for (const line of lines) {
          try {
            const parsed = JSON.parse(line.trim());
            if (parsed.progress !== undefined) {
              const pct = Math.round(parsed.progress);
              if (pct !== lastProgress) {
                lastProgress = pct;
                this.eventEmitter.emit('download.progress', {
                  downloadId,
                  percent: pct,
                  speed: '',
                  eta: '',
                  status: 'downloading',
                });
              }
            }
            if (parsed.success) {
              this.eventEmitter.emit('download.progress', {
                downloadId,
                percent: 100,
                speed: '',
                eta: '',
                status: 'completed',
              });
              resolved = true;
              resolve();
            }
            if (parsed.error) {
              resolved = true;
              reject(new Error(parsed.error));
            }
          } catch {
            // Skip non-JSON lines
          }
        }
      });

      proc.stderr.on('data', (data: Buffer) => { stderr += data.toString('utf-8'); });

      proc.on('close', (code) => {
        if (resolved) return;
        if (code === 0) {
          resolved = true;
          resolve();
        } else {
          resolved = true;
          reject(new Error(stderr.trim() || `Download script exited with code ${code}`));
        }
      });

      proc.on('error', (err) => { resolved = true; reject(err); });
    });
  }
}
