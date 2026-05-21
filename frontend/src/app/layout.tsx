import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Video Download Pro',
  description: 'Download videos from multiple platforms',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const messages = await getMessages();

  return (
    <html className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                var locale = localStorage.getItem('locale');
                if (locale && document.cookie.indexOf('NEXT_LOCALE=') === -1) {
                  document.cookie = 'NEXT_LOCALE=' + locale + ';path=/;max-age=31536000';
                  window.location.reload();
                }
              })();
            `,
          }}
        />
        <NextIntlClientProvider messages={messages}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
