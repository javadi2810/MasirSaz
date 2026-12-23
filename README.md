# MasirSaz (Next.js App Router)

میز کار فارسی و هوشمند برای کلون و پول امن ریپازیتوری‌های گیت‌هاب، ایده‌پردازی ساختاریافته، ساخت و به‌روزرسانی نقشه راه، بررسی خودکار کد، چک‌لیست تعاملی، تولید پرامپت حرفه‌ای و گفتگوی آگاه از کد.

## ساختار فنی
- **Framework**: Next.js (App Router) + React 19 + TypeScript
- **Styling**: Tailwind CSS v4 (`@tailwindcss/postcss`) + `next/font/google` (`Vazirmatn`, `JetBrains Mono`)
- **API Routes**: `src/app/api/**` (`runtime = 'nodejs'`)
- **AI**: `@google/genai` (سمت سرور) با پشتیبانی از چندین ارائه‌دهنده هوش مصنوعی

## اجرا
```bash
npm install
npm run dev
```

برنامه روی `http://localhost:3000` در دسترس خواهد بود.

## بیلد و اجرای نهایی
```bash
npm run build
npm run start
```
