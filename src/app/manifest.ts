import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'MasirSaz — برنامه‌ریزی هوشمند پروژه',
    short_name: 'MasirSaz',
    description:
      'میز کار فارسی برای کلون امن گیت‌هاب، نقشه راه، نقد کد، طراحی و پرامپت‌های حرفه‌ای.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    lang: 'fa',
    dir: 'rtl',
    background_color: '#0B0F17',
    theme_color: '#0B0F17',
    categories: ['developer', 'productivity', 'utilities'],
    icons: [
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
