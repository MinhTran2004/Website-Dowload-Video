'use client';

import { useTranslations } from 'next-intl';
import DownloadForm from './DownloadForm';
import Navbar from './Navbar';

export default function HomePage() {
  const t = useTranslations('home');

  return (
    <div className="min-h-screen flex flex-col bg-surface-alt">
      <Navbar />

      <main className="flex-1">
        <div className="max-w-3xl mx-auto px-4 pt-20 pb-16">
          <div className="text-center mb-12">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-primary/10 text-primary text-xs font-medium rounded-full border border-primary/20 mb-6">
              <span className="w-1.5 h-1.5 bg-primary rounded-full" />
              Free & Fast
            </div>
            <h2 className="text-4xl sm:text-5xl font-bold text-text mb-4 tracking-tight">
              {t('hero_title')}
            </h2>
            <p className="text-lg text-text-secondary max-w-xl mx-auto">
              {t('hero_desc')}
            </p>
          </div>

          <div className="bg-card rounded-2xl border border-border p-6 sm:p-8">
            <DownloadForm />
          </div>
        </div>
      </main>

      <footer className="border-t border-border py-8">
        <div className="max-w-5xl mx-auto px-4 text-center text-sm text-text-secondary">
          Video Tools &copy; {new Date().getFullYear()}
        </div>
      </footer>
    </div>
  );
}
