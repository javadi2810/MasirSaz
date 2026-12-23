'use client';

import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  CheckCircle2,
  FolderGit2,
  HelpCircle,
  Lightbulb,
  ListChecks,
  MessageSquare,
  Palette,
  RefreshCw,
  ScanSearch,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { ActiveTab } from '@/types';

interface SiteGuideModalProps {
  open: boolean;
  onClose: () => void;
  onNavigateTab: (tab: ActiveTab) => void;
}

type GuideSectionId = 'overview' | 'sections' | 'workflow' | 'ai' | 'security';

const GUIDE_TABS: Array<{ id: GuideSectionId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'معرفی و هدف', icon: Sparkles },
  { id: 'sections', label: 'همه بخش‌ها', icon: ListChecks },
  { id: 'workflow', label: 'آموزش گام‌به‌گام', icon: CheckCircle2 },
  { id: 'ai', label: 'هوش مصنوعی', icon: Bot },
  { id: 'security', label: 'امنیت و نکات', icon: ShieldCheck },
];

const APP_SECTIONS: Array<{
  id: ActiveTab;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  summary: string;
  capabilities: string[];
}> = [
  {
    id: 'repo',
    title: 'ریپازیتوری (اتصال امن به گیت‌هاب)',
    icon: FolderGit2,
    summary:
      'لینک ریپازیتوری عمومی یا خصوصی گیت‌هاب را فقط با دسترسی خواندنی (Clone و Pull) متصل می‌کند تا همه بخش‌های هوش مصنوعی از روی کد واقعی پروژه تحلیل انجام دهند.',
    capabilities: [
      'کلون اولیه و Pull سریع آخرین تغییرات (بررسی خودکار کامیت‌ها)',
      'مشاهده درخت فایل‌ها و خواندن امن محتوای فایل‌های متنی',
      'نمایش آخرین کامیت‌ها و زمان همگام‌سازی',
      'کاملاً فقط‌خواندنی: هیچ فایلی را ادیت، کامیت یا Push نمی‌کند',
    ],
  },
  {
    id: 'ideas',
    title: 'ایده‌ها (طراحی و ارزیابی قبل از اجرا)',
    icon: Lightbulb,
    summary:
      'ایده‌های پروژه را به‌صورت شماره‌گذاری‌شده ثبت و اولویت‌بندی کنید و قبل از اضافه کردن هر ایده جدید، با هوش مصنوعی ارزیابی کنید که آیا به درد پروژه می‌خورد یا نه.',
    capabilities: [
      'گفتگو و ایده‌پردازی تخصصی قبل از ثبت (ارزش، ریسک، تناسب فنی)',
      'شماره‌گذاری خودکار و وضعیت‌دهی (ایده، در نقشه راه، انجام‌شده)',
      'تولید یا به‌روزرسانی کامل نقشه راه از روی ایده‌ها و کد واقعی',
      'اتصال خودکار ایده‌ها به مراحل موجود در نقشه راه',
    ],
  },
  {
    id: 'roadmap',
    title: 'نقشه راه (چک‌لیست و پرامپت‌های اجرایی)',
    icon: ListChecks,
    summary:
      'پروژه را به فازها و مراحل عملیاتی دقیق می‌شکند و برای هر مرحله، دلیل اهمیت، فایل‌های مرتبط، معیار تکمیل، پرامپت حرفه‌ای آماده کپی و پیام کامیت می‌سازد.',
    capabilities: [
      'چک‌لیست تیک‌زدنی با محاسبه درصد پیشرفت واقعی',
      'پرامپت آماده کپی برای ابزارهای کدنویسی + پیام کامیت استاندارد',
      'چت اختصاصی روی هر مرحله برای اصلاح یا ساده‌تر کردن آن',
      'افزودن/ویرایش دستی مراحل، فیلتر بر اساس ایده و خروجی Markdown',
    ],
  },
  {
    id: 'review',
    title: 'نقد و بررسی (کد، ممیزی نهایی و چت آزاد)',
    icon: ScanSearch,
    summary:
      'کل کد پروژه را از نگاه یک بازبین ارشد نقد می‌کند، ایرادات واقعی را با راه‌حل و پرامپت رفع لیست می‌کند، ممیزی نهایی آمادگی انتشار می‌دهد و یک چت اختصاصی برای نقد هر موضوع دلخواه دارد.',
    capabilities: [
      'نقد کامل کد (نقاط قوت، ضعف، معماری و اولویت بعدی)',
      'لیست ایرادات با شدت بحرانی/بالا/متوسط/کم، پرامپت رفع و چت روی هر ایراد',
      'ممیزی نهایی «آیا پروژه‌ام تکمیل شده؟» با امتیازدهی ستاره‌ای و موارد جامانده',
      'گفتگوی آزاد نقد و بررسی (با پیوست عکس/فایل) و دکمه یک‌کلیکه «افزودن به ایرادات»',
    ],
  },
  {
    id: 'design',
    title: 'طراحی و استایل (نقد و بازطراحی کامپوننت‌ها)',
    icon: Palette,
    summary:
      'هر صفحه، بخش، کامپوننت یا فایل CSS ریپازیتوری را جداگانه انتخاب کنید تا هوش مصنوعی استایل آن را نقد کند، پرامپت مدرن‌سازی آماده کپی بسازد و در صورت تمایل پیش‌نویس کد جدید (فقط محلی، بدون Push به گیت‌هاب) ارائه دهد.',
    capabilities: [
      'مرور، جستجو و فیلتر فایل‌ها (همه، صفحات، کامپوننت، استایل) + مشاهده کد اصلی',
      'نقد دقیق استایل و UI/UX هر فایل با امتیاز و لیست مشکلات',
      'تولید پرامپت آماده کپی و پیام کامیت برای استایل‌دهی یا بازطراحی دلخواه',
      'پیش‌نویس کد جدید، مقایسه کنار هم و دانلود محلی (بدون هیچ تغییری روی گیت‌هاب)',
    ],
  },
  {
    id: 'chat',
    title: 'گفتگو با AI (هم‌فکر کامل پروژه)',
    icon: MessageSquare,
    summary:
      'یک دستیار معماری و محصول که به آخرین نسخه کد، همه ایده‌ها، نقشه راه کامل، نقد و ایرادات و گزارش‌های Pull متصل است و درباره کل پروژه پاسخ دقیق و مستند می‌دهد.',
    capabilities: [
      'دسترسی به کل ساختار و فایل‌های اصلی/مرتبط آخرین نسخه ریپازیتوری',
      'آگاهی از توضیحات کامل ایده‌ها، مراحل نقشه راه، ایرادات و ممیزی نهایی',
      'پشتیبانی از ارسال یا چسباندن (Ctrl+V) اسکرین‌شات، PDF و فایل متنی/کد',
      'پیشنهاد گام بعدی، پیام کامیت و ارجاع به فایل‌های واقعی بررسی‌شده',
    ],
  },
  {
    id: 'settings',
    title: 'تنظیمات (مدل‌ها، ظاهر، بکاپ و دانلود سورس)',
    icon: Settings,
    summary:
      'مدیریت سرویس هوش مصنوعی، کلیدهای API شخصی، توکن گیت‌هاب، حالت تاریک/روشن، پشتیبان‌گیری JSON از پروژه‌ها و دانلود فایل ZIP سورس کامل پروژه.',
    capabilities: [
      'پشتیبانی از Gemini سرور، کلید شخصی Gemini، OpenAI، Claude و سرویس‌های Custom',
      'دکمه تست زنده اتصال هوش مصنوعی با پیام خطای شفاف فارسی',
      'خروجی و بازیابی کامل همه پروژه‌ها، چت‌ها و تیک‌ها به‌صورت JSON',
      'دانلود مستقیم ZIP تمیز از آخرین کدهای پروژه (بدون فایل‌های محرمانه)',
    ],
  },
];

const WORKFLOW_STEPS = [
  {
    title: '۱. پروژه بسازید و ریپازیتوری را کلون کنید',
    desc: 'در تب «ریپازیتوری» لینک گیت‌هاب خود را وارد و کلون کنید. اگر ریپازیتوری خصوصی است، توکن گیت‌هاب فقط‌خواندنی را در تنظیمات قرار دهید.',
  },
  {
    title: '۲. ایده‌هایتان را ثبت یا با AI پخته کنید',
    desc: 'در تب «ایده‌ها» اول هدف و ایده‌های جدید را بنویسید یا از بخش ایده‌پردازی بخواهید ارزش، ریسک و تناسب آن‌ها با کد واقعی را بسنجد.',
  },
  {
    title: '۳. نقشه راه کامل بسازید',
    desc: 'با یک کلیک، نقشه راه فازبندی‌شده تولید می‌شود. هر مرحله توضیح دقیق، فایل‌های مرتبط، پرامپت آماده کپی و پیام کامیت دارد.',
  },
  {
    title: '۴. کد را در ابزار خودتان بزنید و Push کنید',
    desc: 'پرامپت مرحله یا رفع ایراد را کپی کنید و در ادیتور/ابزار کدنویسی اجرا کنید. چون MasirSaz فقط‌خواندنی است، کنترل کامل تغییرات با خودتان است.',
  },
  {
    title: '۵. Pull بزنید تا پیشرفت خودکار چک شود',
    desc: 'دکمه «Pull از گیت‌هاب» در نوار بالا را بزنید؛ آخرین کد دریافت می‌شود و می‌توانید با بررسی خودکار ببینید کدام مراحل و ایرادات واقعاً حل شده‌اند.',
  },
  {
    title: '۶. نقد عمیق، گفتگوی آزاد و ممیزی نهایی',
    desc: 'در تب «نقد و بررسی»، کل کد را نقد کنید، در چت پایین صفحه هر موضوع خاص (امنیت، پرفورمنس، UX یا یک فایل مشخص) را بپرسید و با ممیزی نهایی از آمادگی پروژه مطمئن شوید.',
  },
];

const FAQ_ITEMS = [
  {
    q: 'آیا MasirSaz کدهای گیت‌هاب مرا تغییر می‌دهد یا Push می‌کند؟',
    a: 'خیر. دسترسی برنامه کاملاً فقط‌خواندنی است (فقط Clone، Pull و خواندن فایل). تمام تغییرات را خودتان با پرامپت‌های آماده اعمال می‌کنید.',
  },
  {
    q: 'کلیدهای API و توکن گیت‌هاب کجا ذخیره می‌شوند؟',
    a: 'فقط در حافظه محلی مرورگر شما (localStorage) نگه‌داری می‌شوند و در هیچ دیتابیس یا لاگ سروری ذخیره نمی‌شوند.',
  },
  {
    q: 'اگر از چند پروژه هم‌زمان استفاده کنم چه می‌شود؟',
    a: 'از منوی بالا سمت راست سایدبار می‌توانید بین پروژه‌ها جابه‌جا شوید یا پروژه جدید بسازید؛ نقشه راه، ایده‌ها، نقد و تاریخچه چت هر پروژه جداگانه ذخیره می‌شود.',
  },
  {
    q: 'اگر ریست سرور اتفاق بیفتد اطلاعاتم از بین می‌رود؟',
    a: 'داده‌های پروژه‌ها، ایده‌ها، تیک‌ها و چت‌ها در مرورگر شما می‌مانند (و می‌توانید از تنظیمات بکاپ JSON بگیرید). اما فایل‌های ریپازیتوری کلون‌شده روی فضای موقت سرور هستند و پس از ریست کانتینر کافی است یک‌بار دیگر کلون کنید.',
  },
];

export function SiteGuideModal({
  open,
  onClose,
  onNavigateTab,
}: SiteGuideModalProps) {
  const [section, setSection] = useState<GuideSectionId>('overview');

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const jumpToTab = (tab: ActiveTab) => {
    onNavigateTab(tab);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="site-guide-title"
    >
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white dark:bg-[#18181b] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[rgba(244,244,245,0.08)] flex items-center justify-between gap-4 shrink-0 bg-slate-50/70 dark:bg-white/[0.03]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-[#121214] font-semibold flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="site-guide-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-50 truncate"
              >
                راهنمای کامل «MasirSaz»
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                معرفی هدف، همه بخش‌ها، طرز کار گام‌به‌گام، نحوه اتصال هوش مصنوعی و نکات امنیتی
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="بستن راهنما"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-white/[0.06] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-slate-200 dark:border-[rgba(244,244,245,0.08)] flex items-center gap-1.5 overflow-x-auto shrink-0">
          {GUIDE_TABS.map((t) => {
            const Icon = t.icon;
            const active = section === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSection(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6 text-sm leading-7 text-slate-700 dark:text-slate-300">
          {section === 'overview' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/[0.06] p-5 space-y-2.5">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
                  MasirSaz دقیقاً چیکار می‌کند؟
                </h3>
                <p>
                  <strong>MasirSaz</strong> یک میز کار فارسی و هوشمند برای برنامه‌ریزی، نقد و مدیریت اجرای پروژه‌های نرم‌افزاری است. به‌جای اینکه ایده‌ها، مشکلات کد و پرامپت‌ها در چت‌های پراکنده گم شوند، همه چیز را به یک جریان منظم و متصل به کد واقعی گیت‌هاب تبدیل می‌کند.
                </p>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  هدف اصلی سایت چیست؟
                </h3>
                <ul className="space-y-2 list-disc pr-5">
                  <li>
                    <strong>شفاف کردن مسیر توسعه:</strong> ایده‌های کلی را به فازها، مراحل عملیاتی و معیارهای قابل بررسی تبدیل می‌کند.
                  </li>
                  <li>
                    <strong>کدنویسی دقیق‌تر با پرامپت‌های واقعی:</strong> به‌جای پرامپت‌های عمومی، با خواندن فایل‌های واقعی ریپازیتوری پرامپت آماده کپی و پیام کامیت استاندارد می‌سازد.
                  </li>
                  <li>
                    <strong>نقد صادقانه و جلوگیری از جا افتادن باگ‌ها:</strong> مشکلات امنیتی، معماری، پرفورمنس و UX را قبل از انتشار شناسایی می‌کند.
                  </li>
                  <li>
                    <strong>پیگیری واقعی پیشرفت بعد از Pull:</strong> با هر بار دریافت آخرین تغییرات از گیت‌هاب، بررسی می‌کند کدام مراحل، ایده‌ها و ایرادات واقعاً انجام شده‌اند.
                  </li>
                </ul>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  چرخه کامل کار در یک نگاه
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {[
                    { step: '۱', label: 'کلون ریپازیتوری', sub: 'اتصال امن فقط‌خواندنی' },
                    { step: '۲', label: 'ایده‌پردازی و نقشه راه', sub: 'فازبندی و پرامپت‌سازی' },
                    { step: '۳', label: 'اجرا و Push / Pull', sub: 'کدنویسی با کنترل خودتان' },
                    { step: '۴', label: 'نقد و ممیزی نهایی', sub: 'بررسی کامل تا آماده انتشار' },
                  ].map((item) => (
                    <div
                      key={item.step}
                      className="rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-slate-50/70 dark:bg-white/[0.03] p-3.5 space-y-1"
                    >
                      <div className="text-xs font-mono font-bold text-amber-600 dark:text-amber-500">
                        گام {item.step}
                      </div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.sub}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {section === 'sections' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {APP_SECTIONS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-slate-50/60 dark:bg-[#121214]/40 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </h3>
                      </div>
                      <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">
                        {item.summary}
                      </p>
                      <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400 list-disc pr-4 leading-6">
                        {item.capabilities.map((cap) => (
                          <li key={cap}>{cap}</li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      onClick={() => jumpToTab(item.id)}
                      className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-white dark:bg-[#121214] hover:border-amber-500/60 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer transition-colors"
                    >
                      <span>رفتن به این بخش</span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {section === 'workflow' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                اگر برای اولین‌بار وارد MasirSaz شده‌اید، این ترتیب کوتاه‌ترین راه برای گرفتن بهترین نتیجه است:
              </p>
              <div className="space-y-3">
                {WORKFLOW_STEPS.map((st) => (
                  <div
                    key={st.title}
                    className="rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-slate-50/60 dark:bg-[#121214]/40 p-4 space-y-1"
                  >
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {st.title}
                    </h3>
                    <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">
                      {st.desc}
                    </p>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] p-4 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                <RefreshCw className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <span>
                  نکته حرفه‌ای: هر زمان خواستید توضیح کوتاهِ هر بخش خاص را ببینید، کنار عنوان همان بخش آیکون <strong>«؟»</strong> قرار دارد.
                </span>
              </div>
            </div>
          )}

          {section === 'ai' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  هوش مصنوعی دقیقاً به چه اطلاعاتی دسترسی دارد؟
                </h3>
                <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">
                  در تمام بخش‌ها (گفتگو، نقد کامل، چت نقد، ممیزی نهایی، نقشه راه، ایده‌پردازی و اصلاح مرحله/ایراد)، هوش مصنوعی از روی <strong>آخرین نسخه همگام‌شده پروژه</strong> پاسخ می‌دهد:
                </p>
                <ul className="text-xs leading-6 space-y-1.5 list-disc pr-5 text-slate-600 dark:text-slate-300">
                  <li>درخت کامل فایل‌های ریپازیتوری (تا ۲٬۰۰۰ فایل) و لیست آخرین کامیت‌ها</li>
                  <li>محتوای واقعی فایل‌های کلیدی، جدیداً تغییر‌کرده و فایل‌هایی که در پیامتان نام می‌برید (متناسب با ظرفیت هر مدل؛ تا ۲۴۰٬۰۰۰ کاراکتر در Gemini و Claude)</li>
                  <li>جزئیات کامل ایده‌های شماره‌گذاری‌شده، توضیحات و معیارهای نقشه راه، نقد قبلی، ایرادات باز/حل‌شده، ممیزی نهایی و آخرین گزارش Pull</li>
                  <li>بررسی خودکار تازگی کد از گیت‌هاب در صورت گذشت بیش از ۹۰ ثانیه از آخرین همگام‌سازی</li>
                </ul>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  سرویس‌های هوش مصنوعی پشتیبانی‌شده
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {[
                    { name: 'Gemini سرور (پیش‌فرض)', note: 'بدون نیاز به کلید شخصی؛ با سوییچ خودکار به gemini-3.5-flash-lite در صورت محدودیت مصرف' },
                    { name: 'Gemini (کلید شخصی)', note: 'کلید Google AI Studio شما (پیش‌فرض: gemini-3.5-flash-lite)' },
                    { name: 'OpenAI (ChatGPT)', note: 'پشتیبانی از مدل‌هایی مثل gpt-4o-mini و gpt-4o' },
                    { name: 'Anthropic (Claude)', note: 'پشتیبانی از مدل‌هایی مثل claude-sonnet-5-6' },
                    { name: 'سرویس دلخواه (Custom HTTPS)', note: 'سازگار با OpenRouter، DeepSeek، Groq و سایر APIهای OpenAI-Compatible' },
                  ].map((p) => (
                    <div
                      key={p.name}
                      className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-slate-50/60 dark:bg-[#121214]/40 p-3 space-y-0.5"
                    >
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{p.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-5">{p.note}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  امکانات پیشرفته گفتگوها
                </h3>
                <ul className="text-xs leading-6 space-y-1 list-disc pr-5 text-slate-600 dark:text-slate-300">
                  <li>در هر دو چت (عمومی و نقد و بررسی) می‌توانید اسکرین‌شات را با <strong>Ctrl+V</strong> بچسبانید یا فایل PDF/کد پیوست کنید.</li>
                  <li>در <strong>گفتگوی آزاد نقد و بررسی</strong>، اگر هوش مصنوعی مشکل واقعی جدیدی پیدا کند، دکمه <strong>«افزودن به ایرادات»</strong> کنار پیام ظاهر می‌شود تا مستقیم به لیست باگ‌ها برود.</li>
                </ul>
              </div>
            </div>
          )}

          {section === 'security' && (
            <div className="space-y-5">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-950/20 p-4 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs leading-6">
                  <div className="font-bold text-emerald-800 dark:text-emerald-300">
                    امنیت و حریم خصوصی در اولویت
                  </div>
                  <p className="text-slate-700 dark:text-slate-300">
                    MasirSaz فقط دسترسی خواندنی به ریپازیتوری دارد (Clone و Pull). کلیدهای API و توکن گیت‌هاب شما صرفاً در مرورگر خودتان ذخیره می‌شوند و فایل ZIP خروجی سورس هم هیچ‌کدام از فایل‌های محرمانه محیطی (`.env`) یا پوشه `data` را شامل نمی‌شود.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <HelpCircle className="w-4 h-4 text-amber-500" />
                  <span>سؤالات پرتکرار</span>
                </div>
                {FAQ_ITEMS.map((item) => (
                  <div
                    key={item.q}
                    className="rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-slate-50/60 dark:bg-[#121214]/40 p-4 space-y-1"
                  >
                    <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {item.q}
                    </h4>
                    <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">
                      {item.a}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-3 border-t border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-slate-50/70 dark:bg-white/[0.03] flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            برای بستن راهنما می‌توانید کلید Esc را فشار دهید.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-medium cursor-pointer"
          >
            متوجه شدم
          </button>
        </div>
      </div>
    </div>
  );
}
