import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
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
  private ffmpegLocation = '';

  constructor(private eventEmitter: EventEmitter2) {
    if (!fs.existsSync(this.uploadDir)) {
      fs.mkdirSync(this.uploadDir, { recursive: true });
    }
    this.findYtDlp();
    this.findFfmpeg();
  }

  private findYtDlp() {
    try {
      execSync('yt-dlp --version', { stdio: 'ignore' });
      this.logger.log('yt-dlp found on PATH');
      return;
    } catch {
      // not on PATH
    }
    const candidates = [
      'C:\\Users\\ADMIN\\AppData\\Local\\Programs\\Python312\\Scripts\\yt-dlp.exe',
      path.join(process.env.LOCALAPPDATA || '', 'Python', 'pythoncore-3.14-64', 'Scripts', 'yt-dlp.exe'),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) {
        this.ytDlpCmd = c;
        this.logger.log(`yt-dlp found at ${c}`);
        return;
      }
    }
    this.logger.warn('yt-dlp not found. Install: pip install yt-dlp');
  }

  private findFfmpeg() {
    try {
      execSync('ffmpeg -version', { stdio: 'ignore' });
      this.logger.log('ffmpeg found on PATH');
      return;
    } catch {
      // not on PATH
    }
    const candidates = [
      path.resolve(process.cwd(), 'ffmpeg.exe'),
      path.resolve(process.cwd(), '..', 'backend', 'ffmpeg.exe'),
      'C:\\ffmpeg\\bin\\ffmpeg.exe',
      'C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe',
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) {
        this.ffmpegLocation = c;
        this.logger.log(`ffmpeg found at ${c}`);
        return;
      }
    }
    this.logger.warn('ffmpeg not found. Install ffmpeg for HD video downloads');
  }

  async getVideoInfo(url: string): Promise<VideoInfo> {
    const normalizedUrl = url.replace(/threads\.com\//, 'threads.net/').replace(/\/media\/?$/, '');
    const ffmpegFlag = this.ffmpegLocation ? ` --ffmpeg-location "${this.ffmpegLocation}"` : '';
    let stdout: string;
    try {
      const result = await execAsync(`${this.ytDlpCmd}${ffmpegFlag} -q --no-warnings -J --no-download --no-playlist "${normalizedUrl}"`, {
        maxBuffer: 50 * 1024 * 1024,
      });
      stdout = result.stdout;
    } catch (err: any) {
      if (/instagram/i.test(normalizedUrl)) {
        throw new HttpException('Instagram requires login. Open Instagram in your browser first, then try again.', HttpStatus.BAD_REQUEST);
      }
      const msg = err.stderr?.split('\n').filter((l: string) => l.includes('ERROR')).join('; ') || err.message;
      throw new HttpException(msg, HttpStatus.INTERNAL_SERVER_ERROR);
    }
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

    let thumbnail = data.thumbnail || '';
    // For Instagram/CDN thumbnails that may block hotlinking, try to download and embed as base64
    if (thumbnail && !thumbnail.startsWith('data:') && /instagram\.fbcdn|instagram\.fhan/i.test(thumbnail)) {
      try {
        const thumbDir = path.resolve(this.uploadDir, '..', 'uploads');
        const thumbPath = path.join(thumbDir, `thumb_${Date.now()}`);
        await execAsync(`${this.ytDlpCmd} --skip-download --write-thumbnail --convert-thumbnails jpg -o "${thumbPath}" "${normalizedUrl}"`, {
          maxBuffer: 10 * 1024 * 1024, timeout: 15000,
        });
        const files = fs.readdirSync(thumbDir).filter((f: string) => f.startsWith(path.basename(thumbPath)));
        if (files.length > 0) {
          const imgPath = path.join(thumbDir, files[0]);
          const imgData = fs.readFileSync(imgPath);
          thumbnail = 'data:image/jpeg;base64,' + imgData.toString('base64');
          files.forEach((f: string) => { try { fs.unlinkSync(path.join(thumbDir, f)); } catch {} });
        }
      } catch {}
    }

    return {
      title: data.title,
      duration: data.duration,
      thumbnail,
      formats,
    };
  }

  async startDownload(
    url: string,
    formatId: string,
    downloadId: string,
    type: 'video' | 'audio' = 'video',
  ): Promise<string> {
    const normalizedUrl = url.replace(/threads\.com\//, 'threads.net/').replace(/\/media\/?$/, '');
    const outputTemplate = path.join(this.uploadDir, `${downloadId}.%(ext)s`);
    const ffmpegFlag = this.ffmpegLocation ? ` --ffmpeg-location "${this.ffmpegLocation}"` : '';

    const cmd =
      type === 'audio'
        ? `${this.ytDlpCmd}${ffmpegFlag} -f bestaudio -x --audio-format mp3 --no-playlist --limit-rate 10M -o "${outputTemplate}" "${normalizedUrl}"`
        : `${this.ytDlpCmd}${ffmpegFlag} -f ${formatId}+bestaudio --no-playlist --limit-rate 10M -o "${outputTemplate}" "${normalizedUrl}"`;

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
