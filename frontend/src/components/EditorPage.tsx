'use client';

import { useState, useRef } from 'react';
import { useTranslations } from 'next-intl';
import Navbar from './Navbar';

export default function EditorPage() {
  const t = useTranslations('editor');
  const [video, setVideo] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideo(f);
    setVideoUrl(URL.createObjectURL(f));
  };

  const reset = () => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideo(null);
    setVideoUrl('');
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface-alt">
      <Navbar />
      <main className="flex-1 max-w-4xl mx-auto px-4 pt-12 pb-16 w-full">
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-primary/10 text-primary text-xs font-medium rounded-full border border-primary/20 mb-4">
            <span className="w-1.5 h-1.5 bg-primary rounded-full" /> AI Powered
          </div>
          <h2 className="text-3xl font-bold text-text mb-2">{t('title')}</h2>
          <p className="text-text-secondary">{t('subtitle')}</p>
        </div>

        {!video ? (
          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-border rounded-2xl py-20 px-8 text-center cursor-pointer hover:border-primary/40 hover:bg-primary/5 transition-all group"
          >
            <div className="w-16 h-16 bg-card rounded-2xl flex items-center justify-center mx-auto mb-4 group-hover:bg-primary/10 transition-colors">
              <span className="text-2xl">🎬</span>
            </div>
            <p className="text-lg font-medium text-text mb-1">{t('drop_title')}</p>
            <p className="text-sm text-text-secondary">{t('drop_desc')}</p>
            <input ref={fileInputRef} type="file" accept="video/*" onChange={handleFile} hidden />
          </div>
        ) : (
          <div className="space-y-6">
            <video src={videoUrl} controls className="w-full rounded-xl bg-black max-h-96" />

            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2 text-sm text-text-secondary">
                <span className="w-8 h-8 bg-card rounded-lg flex items-center justify-center text-xs">📹</span>
                <span className="truncate max-w-60">{video.name}</span>
                <span>({(video.size / 1024 / 1024).toFixed(1)} MB)</span>
              </div>
              <button onClick={reset} className="text-xs text-red-400 hover:text-red-300 font-medium">
                {t('delete')}
              </button>
            </div>

            <div className="bg-card border border-border rounded-2xl p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-text flex items-center gap-2">
                  <span>✨</span>
                  <span>{t('inpaint')}</span>
                </h3>
              </div>
              <p className="text-xs text-text-secondary">{t('inpaint_desc')}</p>
              <button
                disabled
                className="w-full h-11 bg-primary/40 text-white/60 rounded-xl font-medium text-sm cursor-not-allowed"
              >
                {t('inpaint')}
              </button>
            </div>
          </div>
        )}
      </main>
      <footer className="border-t border-border py-8">
        <div className="max-w-5xl mx-auto px-4 text-center text-sm text-text-secondary">
          Video Tools &copy; {new Date().getFullYear()}
        </div>
      </footer>
    </div>
  );
}
