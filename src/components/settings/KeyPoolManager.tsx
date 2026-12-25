'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Layers,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { AIKeyEntry, AISettings, MultiModelMode } from '@/types';
import { maskApiKey, sanitizeApiKey, validateHeaderSafeToken } from '@/lib/aiKeyConfig';
import { makeId } from '@/lib/storage';

interface KeyPoolManagerProps {
  settings: AISettings;
  onChangeSettings: (next: AISettings) => boolean | void;
}

const POOL_PROVIDERS: Array<{
  id: AIKeyEntry['provider'];
  label: string;
  defaultModel: string;
  defaultBaseUrl: string;
  placeholder: string;
}> = [
  {
    id: 'gemini',
    label: 'Gemini',
    defaultModel: 'gemini-3.5-flash-lite',
    defaultBaseUrl: '',
    placeholder: 'AIzaSy...',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    defaultBaseUrl: '',
    placeholder: 'sk-proj-...',
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    defaultModel: 'claude-sonnet-5-6',
    defaultBaseUrl: '',
    placeholder: 'sk-ant-...',
  },
  {
    id: 'custom',
    label: 'OpenRouter / DeepSeek / Groq / دلخواه',
    defaultModel: 'deepseek-chat',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    placeholder: 'sk-or-v1-... / gsk_...',
  },
];

export function KeyPoolManager({ settings, onChangeSettings }: KeyPoolManagerProps) {
  const pool = settings.keyPool || [];
  const mode: MultiModelMode = settings.multiModelMode === 'synthesize' ? 'synthesize' : 'failover';

  const [label, setLabel] = useState('');
  const [provider, setProvider] = useState<AIKeyEntry['provider']>('gemini');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [showNewKey, setShowNewKey] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [error, setError] = useState('');

  const selectedMeta = POOL_PROVIDERS.find((p) => p.id === provider) || POOL_PROVIDERS[0];

  const handleModeChange = (nextMode: MultiModelMode) => {
    onChangeSettings({ ...settings, multiModelMode: nextMode });
  };

  const handleAddKey = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanedKey = sanitizeApiKey(apiKey);
    if (!cleanedKey) {
      setError('کلید API را وارد کن.');
      return;
    }
    const keyErr = validateHeaderSafeToken(cleanedKey, 'کلید API');
    if (keyErr) {
      setError(keyErr);
      return;
    }
    const cleanedBase = baseUrl.trim().replace(/\/+$/, '');
    if (provider === 'custom' && cleanedBase && !/^https:\/\//i.test(cleanedBase)) {
      setError('آدرس Base URL باید با https:// شروع شود.');
      return;
    }
    if (pool.length >= 12) {
      setError('حداکثر ۱۲ کلید همزمان قابل ذخیره است.');
      return;
    }

    const entry: AIKeyEntry = {
      id: makeId('key'),
      label: label.trim() || `${selectedMeta.label} #${pool.length + 1}`,
      provider,
      apiKey: cleanedKey,
      model: model.trim() || selectedMeta.defaultModel,
      baseUrl: provider === 'custom' ? cleanedBase || selectedMeta.defaultBaseUrl : '',
      enabled: true,
    };

    onChangeSettings({
      ...settings,
      keyPool: [...pool, entry],
    });
    setLabel('');
    setApiKey('');
    setModel('');
    setBaseUrl('');
  };

  const handleToggleEnabled = (id: string) => {
    onChangeSettings({
      ...settings,
      keyPool: pool.map((k) => (k.id === id ? { ...k, enabled: !k.enabled } : k)),
    });
  };

  const handleDelete = (id: string) => {
    onChangeSettings({
      ...settings,
      keyPool: pool.filter((k) => k.id !== id),
    });
  };

  const activeCount = pool.filter((k) => k.enabled !== false && sanitizeApiKey(k.apiKey)).length;

  return (
    <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] p-3.5 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-white/[0.08]">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-600 dark:text-[#00d294] shrink-0" />
            <h2 className="text-[13px] sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
              استخر چندکلیدی و اجرای همزمان چند هوش مصنوعی
            </h2>
          </div>
          <p className="text-[11.5px] sm:text-xs text-slate-500 dark:text-slate-400 leading-5">
            چند کلید API اضافه کن تا کل سایت (نقشه راه، ایده‌ها، مشاور هدف و چت) بدون خطا و با کیفیت بالاتر کار کند.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-[#00d294]/10 border border-emerald-500/25 text-[11px] font-semibold text-emerald-700 dark:text-[#00d294] tabular-nums self-start sm:self-center shrink-0">
          {activeCount} کلید فعال
        </span>
      </div>

      {/* Execution mode toggle */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => handleModeChange('failover')}
          className={`rounded-xl border p-3 text-right transition-colors cursor-pointer space-y-1 ${
            mode === 'failover'
              ? 'border-emerald-500 dark:border-[#00d294]/50 bg-emerald-50/70 dark:bg-[#00d294]/10'
              : 'border-slate-200 dark:border-white/[0.08] bg-slate-50/40 dark:bg-[#09090b]/40 hover:bg-slate-100/70 dark:hover:bg-white/[0.04]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              پشتیبان خودکار (Failover)
            </span>
            {mode === 'failover' && (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-[#00d294] shrink-0" />
            )}
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-5">
            کم‌مصرف در توکن؛ اگر یک کلید خطا داد یا محدود شد، خودکار به کلید بعدی می‌رود.
          </p>
        </button>

        <button
          type="button"
          onClick={() => handleModeChange('synthesize')}
          className={`rounded-xl border p-3 text-right transition-colors cursor-pointer space-y-1 ${
            mode === 'synthesize'
              ? 'border-emerald-500 dark:border-[#00d294]/50 bg-emerald-50/70 dark:bg-[#00d294]/10'
              : 'border-slate-200 dark:border-white/[0.08] bg-slate-50/40 dark:bg-[#09090b]/40 hover:bg-slate-100/70 dark:hover:bg-white/[0.04]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00d294]" />
              <span>مشاوره ترکیبی همزمان (چند مدل)</span>
            </span>
            {mode === 'synthesize' && (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-[#00d294] shrink-0" />
            )}
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-5">
            در ساخت نقشه راه، هدف و ایده‌ها، همزمان از ۲–۳ کلید نظر می‌گیرد و بهترین خروجی ترکیبی را می‌سازد.
          </p>
        </button>
      </div>

      {/* Existing pool list */}
      {pool.length > 0 && (
        <div className="space-y-2">
          {pool.map((entry) => {
            const revealed = Boolean(revealedIds[entry.id]);
            return (
              <div
                key={entry.id}
                className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2.5 transition-colors ${
                  entry.enabled !== false
                    ? 'border-slate-200 dark:border-white/[0.1] bg-slate-50/60 dark:bg-[#09090b]/60'
                    : 'border-dashed border-slate-200 dark:border-white/[0.08] opacity-60'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {entry.label}
                    </span>
                    <span className="text-[10.5px] font-mono text-emerald-700 dark:text-[#00d294]">
                      {entry.provider}
                    </span>
                    {entry.model && (
                      <span dir="ltr" className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                        {entry.model}
                      </span>
                    )}
                  </div>
                  <div dir="ltr" className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 truncate text-right">
                    {revealed ? entry.apiKey : maskApiKey(entry.apiKey)}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedIds((prev) => ({ ...prev, [entry.id]: !prev[entry.id] }))
                    }
                    aria-label={revealed ? 'مخفی کردن کلید' : 'نمایش کلید'}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleEnabled(entry.id)}
                    className={`px-2 py-1 rounded-md text-[10.5px] font-medium cursor-pointer border transition-colors ${
                      entry.enabled !== false
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-[#00d294]'
                        : 'border-slate-200 dark:border-white/[0.1] text-slate-500'
                    }`}
                  >
                    {entry.enabled !== false ? 'فعال' : 'خاموش'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(entry.id)}
                    aria-label={`حذف ${entry.label}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add new key form */}
      <form
        onSubmit={handleAddKey}
        className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#09090b]/45 p-3 space-y-2.5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="نام نمایشی (مثلاً: Gemini حساب دوم)"
            className="rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#09090b] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
          />
          <select
            value={provider}
            onChange={(e) => {
              const nextP = e.target.value as AIKeyEntry['provider'];
              setProvider(nextP);
              const meta = POOL_PROVIDERS.find((p) => p.id === nextP);
              if (meta) {
                setModel('');
                setBaseUrl(nextP === 'custom' ? meta.defaultBaseUrl : '');
              }
            }}
            aria-label="انتخاب سرویس"
            className="rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#09090b] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
          >
            {POOL_PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1.3fr_0.9fr] gap-2">
          <div className="relative">
            <input
              dir="ltr"
              type={showNewKey ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              value={apiKey}
              onChange={(e) => {
                setApiKey(e.target.value);
                setError('');
              }}
              placeholder={selectedMeta.placeholder}
              className="w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#09090b] pl-9 pr-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
            />
            <button
              type="button"
              onClick={() => setShowNewKey((v) => !v)}
              aria-label={showNewKey ? 'مخفی کردن' : 'نمایش'}
              className="absolute left-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              {showNewKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
          <input
            dir="ltr"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder={`مدل (پیش‌فرض: ${selectedMeta.defaultModel})`}
            className="rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#09090b] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
          />
        </div>

        {provider === 'custom' && (
          <input
            dir="ltr"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://openrouter.ai/api/v1"
            className="w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#09090b] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
          />
        )}

        {error && <p className="text-[11px] text-red-600 dark:text-red-400">{error}</p>}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00d294] shrink-0" />
            <span>فقط در مرورگر خودت ذخیره می‌شوند و روی سرور ثبت نمی‌شوند.</span>
          </span>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 text-white dark:text-[#09090b] text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>افزودن به استخر</span>
          </button>
        </div>
      </form>
    </section>
  );
}
