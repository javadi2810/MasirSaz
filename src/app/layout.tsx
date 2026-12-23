import type { Metadata, Viewport } from 'next';
import { JetBrains_Mono, Vazirmatn } from 'next/font/google';
import { PWARegister } from '@/components/PWARegister';
import { OfflineIndicator } from '@/components/OfflineIndicator';
import './globals.css';

const vazirmatn = Vazirmatn({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-vazirmatn',
  display: 'swap',
});
const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F8FAFC' },
    { media: '(prefers-color-scheme: dark)', color: '#0B0F17' },
  ],
};

export const metadata: Metadata = {
  title: 'MasirSaz — برنامه‌ریزی هوشمند پروژه و نقشه راه',
  description:
    'میز کار فارسی و هوشمند برای کلون و پول امن گیت‌هاب، ایده‌های ساختاریافته، نقشه راه حرفه‌ای، نقد کامل کد، پرامپت‌های آماده کپی و بررسی خودکار بعد از Pull.',
  applicationName: 'MasirSaz',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'MasirSaz',
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    title: 'MasirSaz — برنامه‌ریزی هوشمند پروژه و نقشه راه',
    description:
      'میز کار فارسی برای کلون و پول امن گیت‌هاب، نقشه راه، نقد کامل کد و پرامپت‌های حرفه‌ای.',
    type: 'website',
    locale: 'fa_IR',
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="fa"
      dir="rtl"
      className={`dark ${vazirmatn.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body className="bg-slate-50 text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100 antialiased selection:bg-indigo-500/20 selection:text-indigo-700 dark:selection:text-indigo-300">
        {children}
        <PWARegister />
        <OfflineIndicator />
      </body>
    </html>
  );
}
