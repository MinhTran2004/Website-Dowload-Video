'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { io } from 'socket.io-client';

interface Format { itag: string; quality: string; hasAudio: boolean; hasVideo: boolean; ext: string; size?: number; }
interface VideoInfo { title: string; duration: number; formats: Format[]; thumbnail?: string; }

const platformMeta: Record<string, { icon: string; color: string }> = {
  youtube: { icon: '▶', color: '#FF0000' },
  tiktok: { icon: '♬', color: '#000000' },
  facebook: { icon: 'f', color: '#1877F2' },
  vimeo: { icon: 'V', color: '#1AB7EA' },
  twitter: { icon: '𝕏', color: '#000000' },
  instagram: { icon: '◻', color: '#E4405F' },
};

function detectPlatform(url: string): string {
  if (url.includes('youtube.com') || url.includes('youtu.be')) return 'youtube';
  if (url.includes('tiktok.com')) return 'tiktok';
  if (url.includes('facebook.com') || url.includes('fb.watch')) return 'facebook';
  if (url.includes('vimeo.com')) return 'vimeo';
  if (url.includes('twitter.com') || url.includes('x.com')) return 'twitter';
  if (url.includes('instagram.com')) return 'instagram';
  return '';
}

export default function DownloadForm() {
  const t = useTranslations('home');
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [videoInfo, setVideoInfo] = useState<VideoInfo | null>(null);
  const [selectedFormat, setSelectedFormat] = useState('');
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<'idle' | 'fetching' | 'ready' | 'downloading' | 'completed' | 'error'>('idle');
  const [downloadUrl, setDownloadUrl] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const platform = detectPlatform(url);
  const meta = platformMeta[platform];

  const handleGetInfo = async () => {
    if (!url.trim()) return;
    setStatus('fetching'); setLoading(true);
    setVideoInfo(null); setDownloadUrl(''); setProgress(0); setErrorMsg('');
    try {
      const res = await fetch('http://localhost:4000/api/download/info', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Invalid URL'); }
      const data = await res.json();
      setVideoInfo(data); setStatus('ready');
    } catch (err: any) { setErrorMsg(err.message || t('error')); setStatus('error'); }
    finally { setLoading(false); }
  };

  const startDownload = async (formatId: string, type: 'video' | 'audio') => {
    setStatus('downloading'); setProgress(0); setErrorMsg('');
    const socket = io('http://localhost:4000/progress');
    const downloadId = crypto.randomUUID();
    socket.emit('subscribe', downloadId);
    socket.on('progress', (data: { percent: number }) => setProgress(data.percent));
    try {
      const res = await fetch('http://localhost:4000/api/download/start', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, formatId, type }),
      });
      if (!res.ok) throw new Error('Download failed');
      const data = await res.json();
      setDownloadUrl(`http://localhost:4000/api/download/file/${data.fileName}`);
      setStatus('completed'); setProgress(100);
    } catch { setErrorMsg(t('error')); setStatus('error'); }
    finally { socket.close(); }
  };

  const supportedPlatforms = ['YouTube', 'TikTok', 'Facebook', 'Vimeo', 'Twitter', 'Instagram'];

  return (
    <div className="space-y-6">
      <div className="flex gap-3">
        <div className="flex-1 relative">
          {platform && meta && (
            <div className="absolute left-3 top-1/2 -translate-y-1/2 w-7 h-7 rounded flex items-center justify-center text-white text-xs font-bold" style={{ backgroundColor: meta.color }}>
              {meta.icon}
            </div>
          )}
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={t('input_placeholder')}
            className={`w-full h-12 px-4 bg-surface border border-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all text-text placeholder:text-text-secondary/60 ${platform ? 'pl-12' : ''}`}
            onKeyDown={(e) => e.key === 'Enter' && handleGetInfo()}
          />
        </div>
        <button
          onClick={handleGetInfo}
          disabled={loading || !url.trim()}
          className="h-12 px-6 bg-primary text-white rounded-xl font-medium text-sm hover:bg-primary-dark transition-all disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
        >
          {loading ? (
            <span className="flex items-center gap-2">
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              {t('processing')}
            </span>
          ) : t('get_info')}
        </button>
      </div>

      {status === 'idle' && !platform && (
        <div className="flex items-center gap-2 justify-center text-xs text-text-secondary flex-wrap">
          <span className="text-text-secondary/60">{t('supported')}:</span>
          {supportedPlatforms.map((p) => (
            <span key={p} className="px-2 py-0.5 bg-surface rounded-md border border-border/50">{p}</span>
          ))}
        </div>
      )}

      {status === 'fetching' && (
        <div className="animate-pulse space-y-3">
          <div className="h-3 bg-card-hover rounded w-3/4" />
          <div className="h-10 bg-card-hover rounded-xl w-full" />
          <div className="h-10 bg-card-hover rounded-xl w-full" />
        </div>
      )}

      {videoInfo && (
        <div className="space-y-5">
          <div className="flex items-start gap-4 p-4 bg-surface rounded-xl border border-border/50">
            {videoInfo.thumbnail && (
              <img src={videoInfo.thumbnail} alt="" className="w-28 rounded-lg object-cover aspect-video" />
            )}
            <div className="flex-1 min-w-0">
              <h3 className="font-semibold text-text truncate">{videoInfo.title}</h3>
              <p className="text-xs text-text-secondary mt-1">
                {Math.floor(videoInfo.duration / 60)}:{(videoInfo.duration % 60).toString().padStart(2, '0')}
              </p>
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-text-secondary mb-1.5 block">{t('select_quality')}</label>
            <select
              value={selectedFormat}
              onChange={(e) => setSelectedFormat(e.target.value)}
              className="w-full h-10 px-3 bg-surface border border-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary text-text"
            >
              <option value="">-- {t('select_quality')} --</option>
              {videoInfo.formats.filter(f => f.hasVideo).map((f) => (
                <option key={f.itag} value={f.itag}>
                  {f.quality} &middot; {f.ext.toUpperCase()} {f.size ? `(${(f.size / 1024 / 1024).toFixed(1)}MB)` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => selectedFormat && startDownload(selectedFormat, 'video')}
              disabled={!selectedFormat || status === 'downloading'}
              className="flex-1 h-11 bg-primary text-white rounded-xl font-medium text-sm hover:bg-primary-dark transition-all disabled:opacity-50"
            >
              {status === 'downloading' ? `${t('downloading')} ${progress.toFixed(0)}%` : t('download')}
            </button>
            <button
              onClick={() => { const f = videoInfo.formats.find(f => !f.hasVideo && f.hasAudio); if (f) startDownload(f.itag, 'audio'); }}
              disabled={status === 'downloading'}
              className="h-11 px-6 bg-surface text-text border border-border rounded-xl font-medium text-sm hover:bg-card-hover transition-all disabled:opacity-50"
            >
              {t('download_audio')}
            </button>
          </div>

          {status === 'downloading' && (
            <div className="w-full bg-border rounded-full h-2 overflow-hidden">
              <div className="h-full bg-primary rounded-full transition-all duration-300" style={{ width: `${progress}%` }} />
            </div>
          )}

          {downloadUrl && (
            <a href={downloadUrl} className="flex items-center justify-center gap-2 h-11 bg-green-600 text-white rounded-xl font-medium text-sm hover:bg-green-700 transition-all">
              <span>✓</span>
              <span>{t('completed')}</span>
            </a>
          )}
        </div>
      )}

      {status === 'error' && (
        <div className="text-center py-6">
          <div className="w-12 h-12 bg-red-500/10 rounded-full flex items-center justify-center mx-auto mb-3">
            <span className="text-red-400 text-xl">!</span>
          </div>
          <p className="text-sm text-red-400 mb-3">{errorMsg || t('error')}</p>
          <button onClick={() => { setStatus('idle'); setErrorMsg(''); }} className="text-sm text-primary hover:underline font-medium">
            {t('try_again')}
          </button>
        </div>
      )}
    </div>
  );
}
