'use client';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import LanguageSwitcher from './LanguageSwitcher';

const tools = [
  { href: '/', labelKey: 'download' },
  { href: '/editor', labelKey: 'editor' },
  { href: '#', labelKey: 'convert', disabled: true },
  { href: '#', labelKey: 'compress', disabled: true },
];

export default function Navbar() {
  const pathname = usePathname();
  const t = useTranslations('nav');

  return (
    <header className="bg-surface border-b border-border sticky top-0 z-50">
      <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-6">
        <Link href="/" className="flex items-center gap-2.5 shrink-0">
          <div className="w-9 h-9 bg-primary rounded-xl flex items-center justify-center text-white text-base font-bold shadow-sm">
            V
          </div>
          <span className="font-bold text-white text-base hidden sm:inline">Video Tools</span>
        </Link>

        <nav className="flex gap-1 overflow-x-auto scrollbar-none flex-1 justify-center">
          {tools.map((tool) => {
            const isActive = pathname === tool.href;
            return tool.disabled ? (
              <div
                key={tool.labelKey}
                className="relative px-4 py-2 rounded-lg text-base font-semibold text-text-secondary/40 cursor-not-allowed whitespace-nowrap select-none"
              >
                {t(tool.labelKey)}
                <span className="ml-2 text-[10px] px-1.5 py-0.5 bg-surface-alt rounded text-text-secondary/30">Soon</span>
              </div>
            )                 : (
              <Link
                key={tool.href}
                href={tool.href}
                className={`relative px-4 py-2 rounded-lg text-base font-semibold transition-all whitespace-nowrap ${
                  isActive
                    ? 'text-white'
                    : 'text-text-secondary hover:text-white'
                }`}
              >
                {t(tool.labelKey)}
                {isActive && (
                  <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-6 h-0.5 bg-primary rounded-full" />
                )}
              </Link>
            );
          })}
        </nav>

        <LanguageSwitcher />
      </div>
    </header>
  );
}
