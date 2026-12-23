import type { MetadataRoute } from 'next';

type ExtendedManifest = MetadataRoute.Manifest & {
  launch_handler?: {
    client_mode: 'auto' | 'focus-existing' | 'navigate-existing' | 'navigate-new';
  };
  edge_side_panel?: {
    preferred_width: number;
  };
};

export default function manifest(): ExtendedManifest {
  return {
    id: '/',
    name: 'MasirSaz — برنامه‌ریزی هوشمند پروژه',
    short_name: 'MasirSaz',
    description:
      'میز کار فارسی برای کلون امن گیت‌هاب، نقشه راه، نقد کد، طراحی و پرامپت‌های حرفه‌ای.',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    prefer_related_applications: false,
    orientation: 'any',
    lang: 'fa',
    dir: 'rtl',
    background_color: '#0B0F17',
    theme_color: '#0B0F17',
    categories: ['developer', 'productivity', 'utilities'],
    launch_handler: {
      client_mode: 'focus-existing',
    },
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
    shortcuts: [
      {
        name: 'نقشه راه',
        short_name: 'نقشه راه',
        description: 'مشاهده فازها و مراحل پروژه',
        url: '/?tab=roadmap',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'ایده‌ها و اهداف',
        short_name: 'ایده‌ها',
        description: 'مدیریت اهداف، ایده‌ها و پرامپت‌ها',
        url: '/?tab=ideas',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'گفتگو با هوش مصنوعی',
        short_name: 'گفتگو',
        description: 'چت متصل به کل پروژه',
        url: '/?tab=chat',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'ریپازیتوری گیت‌هاب',
        short_name: 'ریپو',
        description: 'کلون، Pull و مشاهده کدها',
        url: '/?tab=repo',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
}
