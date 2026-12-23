import type { PersonalAIProvider } from './aiKeyConfig';

export type GuideProviderId =
  | 'gemini'
  | 'openrouter'
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'groq'
  | 'github';

export interface GuideStep {
  title: string;
  detail: string;
  hint?: string;
}

export interface ApiKeyGuideEntry {
  id: GuideProviderId;
  name: string;
  shortLabel: string;
  badge: string;
  badgeTone: 'emerald' | 'indigo' | 'amber' | 'slate';
  summary: string;
  portalUrl: string;
  portalLabel: string;
  keyPrefix: string;
  targetProvider?: PersonalAIProvider;
  recommendedModel?: string;
  baseUrl?: string;
  steps: GuideStep[];
  tips: string[];
}

export const API_KEY_GUIDES: ApiKeyGuideEntry[] = [
  {
    id: 'gemini',
    name: 'Google Gemini (AI Studio)',
    shortLabel: 'Gemini',
    badge: 'پیشنهادی · دارای پلن رایگان',
    badgeTone: 'emerald',
    summary:
      'سریع‌ترین و ساده‌ترین گزینه برای شروع؛ با یک حساب گوگل می‌توانید کلید رایگان بگیرید و مستقیماً در MasirSaz استفاده کنید.',
    portalUrl: 'https://aistudio.google.com/apikey',
    portalLabel: 'ورود به Google AI Studio',
    keyPrefix: 'AIza...',
    targetProvider: 'gemini',
    recommendedModel: 'gemini-3.5-flash-lite',
    steps: [
      {
        title: 'وارد Google AI Studio شوید',
        detail:
          'روی لینک رسمی بالا کلیک کنید و با اکانت گوگل (Gmail) خود وارد شوید. در صورت نیاز از VPN با لوکیشن مجاز استفاده کنید.',
      },
      {
        title: 'دکمه ساخت کلید جدید را بزنید',
        detail:
          'در صفحه API Keys روی دکمه «Create API key» کلیک کنید. اگر پروژه‌ای وجود ندارد، گزینه ساخت کلید در پروژه جدید را بزنید.',
      },
      {
        title: 'کلید ساخته شده را کپی کنید',
        detail:
          'کلید ساخته‌شده با حروف AIza شروع می‌شود. با آیکون Copy کلید را بدون فاصله اضافی کپی کنید.',
        hint: 'این کلید را در جای عمومی یا ریپازیتوری گیت‌هاب قرار ندهید.',
      },
      {
        title: 'در MasirSaz ست و تست کنید',
        detail:
          'دکمه «اعمال تنظیمات Gemini در صفحه» همین پایین را بزنید، کلید را در کادر «کلید API شخصی» Paste کنید، روی «ذخیره کلید» بزنید و سپس «تست اتصال هوش مصنوعی» را بزنید.',
      },
    ],
    tips: [
      'اگر کادر نام مدل را خالی بگذارید، MasirSaz خودکار از مدل پایدار و سریع استفاده می‌کند.',
      'در صورت دریافت خطای 429 (محدودیت مصرف)، چند دقیقه صبر کنید یا از OpenRouter به عنوان جایگزین استفاده کنید.',
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (چندمدلی و رایگان/اقتصادی)',
    shortLabel: 'OpenRouter',
    badge: 'چندمدلی · دارای مدل رایگان',
    badgeTone: 'indigo',
    summary:
      'با یک کلید واحد به ده‌ها مدل رایگان و حرفه‌ای (Gemini، DeepSeek، Llama، Claude و GPT) دسترسی دارید و با کارت‌های بین‌المللی یا مدل‌های :free کار می‌کند.',
    portalUrl: 'https://openrouter.ai/keys',
    portalLabel: 'ورود به OpenRouter Keys',
    keyPrefix: 'sk-or-v1-...',
    targetProvider: 'custom',
    baseUrl: 'https://openrouter.ai/api/v1',
    recommendedModel: 'google/gemini-2.0-flash-exp:free',
    steps: [
      {
        title: 'در OpenRouter ثبت‌نام یا ورود کنید',
        detail:
          'روی لینک بالا کلیک کنید و با اکانت گوگل یا گیت‌هاب وارد صفحه Keys شوید.',
      },
      {
        title: 'کلید API جدید بسازید',
        detail:
          'روی دکمه «Create Key» بزنید، یک نام دلخواه (مثلاً Masirsaz) بگذارید و کلید را بسازید.',
      },
      {
        title: 'کلید را فوراً کپی کنید',
        detail:
          'کلید با sk-or-v1- شروع می‌شود و فقط یک بار کامل نمایش داده می‌شود. آن را کپی کنید.',
      },
      {
        title: 'اعمال خودکار Base URL و مدل',
        detail:
          'کارت «OpenRouter (چندمدلی و رایگان)» را در تنظیمات انتخاب کنید (یا دکمه «اعمال تنظیمات OpenRouter در صفحه» پایین را بزنید)؛ سپس کلید را Paste کرده و «ذخیره کلید» و «تست اتصال هوش مصنوعی» را بزنید.',
      },
    ],
    tips: [
      'آدرس Base URL باید دقیقاً https://openrouter.ai/api/v1 باشد.',
      'می‌توانید نام مدل را در تنظیمات به هر مدل دیگری از سایت openrouter.ai/models تغییر دهید.',
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI (ChatGPT API)',
    shortLabel: 'OpenAI',
    badge: 'پولی · نیاز به شارژ اعتبار',
    badgeTone: 'amber',
    summary:
      'مناسب برای دسترسی مستقیم به مدل‌های رسمی OpenAI مثل gpt-4o-mini و gpt-4o. دقت کنید اشتراک ChatGPT Plus با اعتبار API جداست.',
    portalUrl: 'https://platform.openai.com/api-keys',
    portalLabel: 'ورود به OpenAI Platform',
    keyPrefix: 'sk-proj-...',
    targetProvider: 'openai',
    recommendedModel: 'gpt-4o-mini',
    steps: [
      {
        title: 'وارد پنل توسعه‌دهندگان OpenAI شوید',
        detail:
          'از لینک بالا وارد platform.openai.com شوید (متفاوت از chatgpt.com).',
      },
      {
        title: 'از بخش Billing اعتبار اضافه کنید',
        detail:
          'در Settings ← Billing مطمئن شوید حداقل مقدار اعتبار فعال (مثلاً ۵ دلار) روی اکانت دارید؛ بدون شارژ، کلید خطای Quota می‌دهد.',
      },
      {
        title: 'کلید جدید بسازید و کپی کنید',
        detail:
          'در بخش API Keys روی «Create new secret key» کلیک کنید. کلید با sk-proj- یا sk- شروع می‌شود و فقط یک‌بار نمایش داده می‌شود.',
      },
      {
        title: 'در MasirSaz ذخیره و تست کنید',
        detail:
          'روی دکمه «اعمال تنظیمات OpenAI در صفحه» بزنید، کلید را در کادر Paste کنید، «ذخیره کلید» و بعد «تست اتصال هوش مصنوعی» را بزنید.',
      },
    ],
    tips: [
      'مدل gpt-4o-mini بسیار اقتصادی و سریع است و برای تحلیل پروژه و نقشه راه عالی عمل می‌کند.',
      'اگر کلید شما خطای 429 Insufficient Quota داد، اعتبار Billing تمام شده یا فعال نشده است.',
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic (Claude API)',
    shortLabel: 'Claude',
    badge: 'پولی · کیفیت تحلیل بالا',
    badgeTone: 'amber',
    summary:
      'مناسب برای نقد عمیق کد، معماری نرم‌افزار و پرامپت‌نویسی حرفه‌ای با مدل‌های Claude.',
    portalUrl: 'https://console.anthropic.com/settings/keys',
    portalLabel: 'ورود به Anthropic Console',
    keyPrefix: 'sk-ant-...',
    targetProvider: 'anthropic',
    recommendedModel: 'claude-sonnet-5-6',
    steps: [
      {
        title: 'وارد کنسول Anthropic شوید',
        detail:
          'از لینک بالا وارد console.anthropic.com شوید و حساب خود را تأیید کنید.',
      },
      {
        title: 'اعتبار API را فعال کنید',
        detail:
          'در بخش Plans & Billing حداقل اعتبار مورد نیاز API را خریداری کنید (اشتراک claude.ai با API جداست).',
      },
      {
        title: 'کلید API بسازید',
        detail:
          'در بخش API Keys روی «Create Key» بزنید و کلیدی که با sk-ant- شروع می‌شود را کپی کنید.',
      },
      {
        title: 'در MasirSaz ست و تست کنید',
        detail:
          'دکمه «اعمال تنظیمات Claude در صفحه» را بزنید، کلید را وارد کنید، ذخیره بزنید و اتصال را تست کنید.',
      },
    ],
    tips: [
      'اگر کلید با sk- شروع شود ولی sk-ant- نباشد، احتمالاً کلید OpenAI است نه Anthropic.',
    ],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek API',
    shortLabel: 'DeepSeek',
    badge: 'بسیار اقتصادی',
    badgeTone: 'indigo',
    summary:
      'یکی از به‌صرفه‌ترین APIهای برنامه‌نویسی و استدلال با سازگاری کامل با فرمت OpenAI.',
    portalUrl: 'https://platform.deepseek.com/api_keys',
    portalLabel: 'ورود به DeepSeek Platform',
    keyPrefix: 'sk-...',
    targetProvider: 'custom',
    baseUrl: 'https://api.deepseek.com/v1',
    recommendedModel: 'deepseek-chat',
    steps: [
      {
        title: 'وارد پنل DeepSeek شوید',
        detail: 'روی لینک بالا کلیک کنید و وارد حساب کاربری خود شوید.',
      },
      {
        title: 'موجودی را بررسی کنید و کلید بسازید',
        detail:
          'از بخش API keys روی «Create new API key» بزنید و کلید را همان لحظه کپی کنید.',
      },
      {
        title: 'در MasirSaz اعمال و ذخیره کنید',
        detail:
          'کارت «DeepSeek» را در تنظیمات انتخاب کنید (یا دکمه «اعمال تنظیمات DeepSeek در صفحه» را بزنید) تا Base URL و مدل خودکار پر شوند؛ سپس کلید را Paste کرده و «ذخیره کلید» و «تست اتصال هوش مصنوعی» را بزنید.',
      },
    ],
    tips: [
      'آدرس Base URL باید https://api.deepseek.com/v1 باشد.',
    ],
  },
  {
    id: 'groq',
    name: 'Groq (بسیار سریع)',
    shortLabel: 'Groq',
    badge: 'سرعت فوق‌العاده · سهمیه رایگان',
    badgeTone: 'emerald',
    summary:
      'اجرای فوق‌سریع مدل‌های متن‌باز مثل Llama 3.3 با سهمیه رایگان مناسب برای تست و چت سریع.',
    portalUrl: 'https://console.groq.com/keys',
    portalLabel: 'ورود به Groq Console',
    keyPrefix: 'gsk_...',
    targetProvider: 'custom',
    baseUrl: 'https://api.groq.com/openai/v1',
    recommendedModel: 'llama-3.3-70b-versatile',
    steps: [
      {
        title: 'وارد Groq Console شوید',
        detail: 'از لینک بالا با ایمیل یا حساب گوگل/گیت‌هاب وارد شوید.',
      },
      {
        title: 'کلید جدید بسازید',
        detail: 'روی «Create API Key» کلیک کنید، نامی انتخاب کنید و کلیدی که با gsk_ شروع می‌شود را کپی کنید.',
      },
      {
        title: 'در MasirSaz ست و تست کنید',
        detail:
          'کارت «Groq (سریع و رایگان)» را در تنظیمات انتخاب کنید (یا دکمه «اعمال تنظیمات Groq در صفحه» پایین را بزنید)، کلید را Paste کرده و «ذخیره کلید» و «تست اتصال هوش مصنوعی» را بزنید.',
      },
    ],
    tips: [
      'آدرس Base URL باید دقیقاً https://api.groq.com/openai/v1 باشد.',
    ],
  },
  {
    id: 'github',
    name: 'توکن گیت‌هاب (فقط ریپوهای خصوصی)',
    shortLabel: 'توکن GitHub',
    badge: 'اختیاری · فقط خواندنی',
    badgeTone: 'slate',
    summary:
      'برای کلون ریپازیتوری‌های عمومی اصلاً نیازی به توکن نیست. اگر ریپازیتوری خصوصی (Private) دارید، یک توکن فقط‌خواندنی بسازید.',
    portalUrl: 'https://github.com/settings/tokens?type=beta',
    portalLabel: 'ساخت توکن در GitHub',
    keyPrefix: 'github_pat_... یا ghp_...',
    steps: [
      {
        title: 'وارد تنظیمات توکن گیت‌هاب شوید',
        detail: 'روی لینک بالا بزنید (صفحه Fine-grained personal access tokens).',
      },
      {
        title: 'روی Generate new token کلیک کنید',
        detail:
          'یک نام مثل masirsaz-readonly بگذارید، تاریخ انقضا تعیین کنید و فقط ریپازیتوری مورد نظرتان را در Repository access انتخاب کنید.',
      },
      {
        title: 'فقط دسترسی خواندن کد را فعال کنید',
        detail:
          'در بخش Permissions ← Repository permissions، گزینه Contents را روی «Read-only» بگذارید. هیچ دسترسی نوشتن لازم نیست.',
      },
      {
        title: 'توکن را کپی و در MasirSaz وارد کنید',
        detail:
          'روی Generate token بزنید، توکن را کپی کنید و در کادر «توکن گیت‌هاب» صفحه تنظیمات Paste کرده و روی ذخیره بزنید.',
      },
    ],
    tips: [
      'MasirSaz فقط Clone و Pull انجام می‌دهد؛ بنابراین دسترسی Read-only کاملاً کافی و امن‌تر است.',
    ],
  },
];

export const COMMON_TROUBLESHOOTING: Array<{ title: string; solution: string }> = [
  {
    title: 'کلید یک سرویس را می‌گذارم ولی با سوییچ به سرویس دیگر پاک یا جابه‌جا می‌شد',
    solution:
      'این مشکل برطرف شده است: الان کلید، مدل و Base URL هر سرویس جداگانه در مرورگر ذخیره می‌شوند و با جابه‌جایی بین Gemini، OpenAI، Claude و سرویس دلخواه هیچ کلیدی پاک نمی‌شود.',
  },
  {
    title: 'خطای نامعتبر بودن کلید (401 / Invalid API Key)',
    solution:
      'مطمئن شوید سرویس انتخابی با پیشوند کلیدتان یکی است (AIza برای Gemini، sk-ant- برای Claude، sk-or- برای OpenRouter، gsk_ برای Groq) و هیچ فاصله، گیومه یا نیم‌فاصله اضافی همراه کلید کپی نشده است.',
  },
  {
    title: 'خطای سهمیه یا محدودیت مصرف (429 / Quota)',
    solution:
      'در OpenAI و Anthropic باید بخش Billing شارژ باشد. در Gemini یا Groq رایگان اگر سهمیه لحظه‌ای پر شد، چند دقیقه صبر کنید یا از سرویس دیگری مثل OpenRouter استفاده کنید.',
  },
  {
    title: 'خطای HTML 403 یا مسدود بودن موقعیت جغرافیایی روی لوکال‌هاست',
    solution:
      'اگر روی سیستم شخصی با Node.js تست می‌کنید، حتی با روشن بودن VPN روی مرورگر، ترمینال ممکن است بدون VPN وصل شود. حالت TUN Mode را در VPN فعال کنید یا روی سرور خارج از ایران اجرا کنید.',
  },
  {
    title: 'کلید ذخیره شده کجا نگهداری می‌شود؟',
    solution:
      'کلیدهای شخصی فقط در حافظه مرورگر خودتان (localStorage) نگه‌داری می‌شوند و روی سرور یا دیتابیس ذخیره نمی‌شوند. پس از تغییر مرورگر یا پاک کردن Cache باید دوباره واردشان کنید.',
  },
];
