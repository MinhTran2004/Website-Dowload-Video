'use client';

import { useLocale } from 'next-intl';
import { routing } from '../../i18n/routing';

export default function LanguageSwitcher() {
  const currentLocale = useLocale();

  const switchLocale = (locale: string) => {
    localStorage.setItem('locale', locale);
    document.cookie = `NEXT_LOCALE=${locale};path=/;max-age=31536000`;
    window.location.reload();
  };

  return (
    <div className="flex gap-0.5 bg-surface-alt rounded-lg p-0.5 border border-border/50">
      {routing.locales.map((locale) => {
        const active = locale === currentLocale;
        return (
          <button
            key={locale}
            onClick={() => switchLocale(locale)}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-all ${
              active
                ? 'bg-primary text-white shadow-sm'
                : 'text-text-secondary hover:text-text'
            }`}
          >
            {locale.toUpperCase()}
          </button>
        );
      })}
    </div>
  );
}
