import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import * as path from 'path';
import * as fs from 'fs';

@Injectable()
export class CleanupService {
  private readonly logger = new Logger(CleanupService.name);
  private readonly uploadDir = path.resolve(process.cwd(), '..', 'uploads');

  @Cron(CronExpression.EVERY_30_MINUTES)
  cleanOldFiles() {
    const now = Date.now();
    const maxAge = 2 * 60 * 60 * 1000; // 2 hours

    if (!fs.existsSync(this.uploadDir)) return;

    const files = fs.readdirSync(this.uploadDir);
    let deleted = 0;

    for (const file of files) {
      const filePath = path.join(this.uploadDir, file);
      try {
        const stat = fs.statSync(filePath);
        if (now - stat.mtimeMs > maxAge) {
          fs.unlinkSync(filePath);
          deleted++;
        }
      } catch {
        // ignore
      }
    }

    if (deleted > 0) {
      this.logger.log(`Cleaned ${deleted} old files`);
    }
  }
}
