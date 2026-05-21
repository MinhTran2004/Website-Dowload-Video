import { Injectable, Logger } from '@nestjs/common';
import { exec, execSync } from 'child_process';
import { promisify } from 'util';
import * as path from 'path';
import * as fs from 'fs';
import { EventEmitter2 } from '@nestjs/event-emitter';

const execAsync = promisify(exec);

export interface VideoInfo {
  title: string;
  duration: number;
  formats: VideoFormat[];
  thumbnail?: string;
}

export interface VideoFormat {
  itag: string;
  quality: string;
  hasAudio: boolean;
  hasVideo: boolean;
  ext: string;
  size?: number;
}

export interface DownloadProgress {
  downloadId: string;
  percent: number;
  speed: string;
  eta: string;
  status: 'processing' | 'downloading' | 'converting' | 'completed' | 'error';
  error?: string;
}

@Injectable()
export class DownloadService {
  private readonly logger = new Logger(DownloadService.name);
  private readonly uploadDir = path.resolve(process.cwd(), '..', 'uploads');
  private ytDlpCmd = 'yt-dlp';

  constructor(private eventEmitter: EventEmitter2) {
    if (!fs.existsSync(this.uploadDir)) {
      fs.mkdirSync(this.uploadDir, { recursive: true });
    }
    this.findYtDlp();
  }

  private findYtDlp() {
    try {
      execSync('yt-dlp --version', { stdio: 'ignore' });
    } catch {
      const pythonScripts = path.join(
        process.env.LOCALAPPDATA || '',
        'Python',
        'pythoncore-3.14-64',
        'Scripts',
        'yt-dlp.exe',
      );
      if (fs.existsSync(pythonScripts)) {
        this.ytDlpCmd = pythonScripts;
        this.logger.log(`yt-dlp found at ${pythonScripts}`);
      } else {
        this.logger.warn('yt-dlp not found. Install: pip install yt-dlp');
      }
    }
  }

  async getVideoInfo(url: string): Promise<VideoInfo> {
    const { stdout } = await execAsync(`${this.ytDlpCmd} -J --no-download "${url}"`, {
      maxBuffer: 10 * 1024 * 1024,
    });
    const data = JSON.parse(stdout);
    const formats: VideoFormat[] = data.formats
      .filter((f: any) => f.height || f.abr)
      .map((f: any) => ({
        itag: String(f.format_id),
        quality: f.height ? `${f.height}p` : `${f.abr}kbps`,
        hasAudio: !!f.abr || !!f.asr,
        hasVideo: !!f.height,
        ext: f.ext,
        size: f.filesize || f.filesize_approx || undefined,
      }));

    return {
      title: data.title,
      duration: data.duration,
      thumbnail: data.thumbnail,
      formats,
    };
  }

  async startDownload(
    url: string,
    formatId: string,
    downloadId: string,
    type: 'video' | 'audio' = 'video',
  ): Promise<string> {
    const outputTemplate = path.join(this.uploadDir, `${downloadId}.%(ext)s`);

    const cmd =
      type === 'audio'
        ? `${this.ytDlpCmd} -f bestaudio -x --audio-format mp3 -o "${outputTemplate}" "${url}"`
        : `${this.ytDlpCmd} -f ${formatId} -o "${outputTemplate}" "${url}"`;

    const proc = exec(cmd, { maxBuffer: 50 * 1024 * 1024 });

    proc.stderr?.on('data', (data: string) => {
      const match = data.toString().match(/(\d+\.?\d*)%/);
      if (match) {
        this.eventEmitter.emit('download.progress', {
          downloadId,
          percent: parseFloat(match[1]),
          speed: '',
          eta: '',
          status: 'downloading',
        } as DownloadProgress);
      }
    });

    await new Promise<void>((resolve, reject) => {
      proc.on('exit', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`yt-dlp exited with code ${code}`));
      });
      proc.on('error', reject);
    });

    const files = fs.readdirSync(this.uploadDir).filter((f) => f.startsWith(downloadId));
    return files.length > 0 ? path.join(this.uploadDir, files[0]) : '';
  }
}
