'use client';

import { useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Moon,
  Save,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AIProvider, AISettings, ProjectData } from '@/types';
import { testAIConnectionApi } from '@/lib/api';
import { SectionHelpButton } from '@/components/SectionHelpButton';
import { PWAInstallButton } from '@/components/PWAInstallButton';
import { ApiKeyGuideModal } from '@/components/ApiKeyGuideModal';
import { KeyPoolManager } from '@/components/settings/KeyPoolManager';
import {
  applyGuidePreset,
  CUSTOM_PROVIDER_PRESETS,
  detectCustomSlot,
  detectKeyMismatch,
  hasSavedKeyForCard,
  maskApiKey,
  resolveSettingsCardId,
  sanitizeApiKey,
  switchToSettingsCard,
  updateActiveProviderFields,
  validateHeaderSafeToken,
  type PersonalAIProvider,
  type SettingsCardId,
} from '@/lib/aiKeyConfig';
import type { GuideProviderId } from '@/lib/apiKeyGuide';

interface SettingsViewProps {
  settings: AISettings;
  onChangeSettings: (next: AISettings) => boolean | void;
  hasServerGeminiKey: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  projects: ProjectData[];
  onImportProjects: (projects: ProjectData[]) => void;
}

interface ProviderCardOption {
  id: SettingsCardId;
  provider: AIProvider;
  shortLabel: string;
  label: string;
  descPrefix: string;
  descToken?: string;
  descSuffix?: string;
  defaultModel: string;
  keyPlaceholder: string;
  baseUrl?: string;
  guideId?: GuideProviderId;
}

const PROVIDER_OPTIONS: ProviderCardOption[] = [
  {
    id: 'server_gemini',
    provider: 'server_gemini',
    shortLabel: 'Gemini سرور',
    label: 'Gemini پیش‌فرض سرور',
    descPrefix: 'بدون نیاز به کلید شخصی؛ سوییچ خودکار به ',
    descToken: 'gemini-3.5-flash-lite',
    descSuffix: ' در صورت محدودیت.',
    defaultModel: 'gemini-helium',
    keyPlaceholder: '',
    guideId: 'gemini',
  },
  {
    id: 'gemini',
    provider: 'gemini',
    shortLabel: 'Gemini شخصی',
    label: 'Gemini',
    descPrefix: 'کلید Google AI Studio خودت (شروع با ',
    descToken: 'AIza...',
    descSuffix: ').',
    defaultModel: 'gemini-3.5-flash-lite',
    keyPlaceholder: 'AIzaSy...',
    guideId: 'gemini',
  },
  {
    id: 'openrouter',
    provider: 'custom',
    shortLabel: 'OpenRouter',
    label: 'OpenRouter',
    descPrefix: 'یک کلید برای ده‌ها مدل رایگان و حرفه‌ای (شروع با ',
    descToken: 'sk-or-v1-...',
    descSuffix: ').',
    defaultModel: 'google/gemini-2.0-flash-exp:free',
    keyPlaceholder: 'sk-or-v1-...',
    baseUrl: 'https://openrouter.ai/api/v1',
    guideId: 'openrouter',
  },
  {
    id: 'openai',
    provider: 'openai',
    shortLabel: 'OpenAI',
    label: 'OpenAI',
    descPrefix: 'مدل‌های gpt-4o-mini و gpt-4o (شروع با ',
    descToken: 'sk-proj-...',
    descSuffix: ').',
    defaultModel: 'gpt-4o-mini',
    keyPlaceholder: 'sk-proj-...',
    guideId: 'openai',
  },
  {
    id: 'anthropic',
    provider: 'anthropic',
    shortLabel: 'Claude',
    label: 'Anthropic Claude',
    descPrefix: 'مدل‌های Claude (شروع با ',
    descToken: 'sk-ant-...',
    descSuffix: ').',
    defaultModel: 'claude-sonnet-5-6',
    keyPlaceholder: 'sk-ant-...',
    guideId: 'anthropic',
  },
  {
    id: 'deepseek',
    provider: 'custom',
    shortLabel: 'DeepSeek',
    label: 'DeepSeek',
    descPrefix: 'مدل‌های اقتصادی برنامه‌نویسی و تحلیل (شروع با ',
    descToken: 'sk-...',
    descSuffix: ').',
    defaultModel: 'deepseek-chat',
    keyPlaceholder: 'sk-...',
    baseUrl: 'https://api.deepseek.com/v1',
    guideId: 'deepseek',
  },
  {
    id: 'groq',
    provider: 'custom',
    shortLabel: 'Groq',
    label: 'Groq',
    descPrefix: 'مدل‌های سریع متن‌باز با سهمیه رایگان (شروع با ',
    descToken: 'gsk_...',
    descSuffix: ').',
    defaultModel: 'llama-3.3-70b-versatile',
    keyPlaceholder: 'gsk_...',
    baseUrl: 'https://api.groq.com/openai/v1',
    guideId: 'groq',
  },
  {
    id: 'custom',
    provider: 'custom',
    shortLabel: 'سرویس دلخواه',
    label: 'سرویس دلخواه',
    descPrefix: 'هر API سازگار با فرمت OpenAI و آدرس HTTPS.',
    defaultModel: 'gpt-4o-mini',
    keyPlaceholder: 'API key...',
    guideId: 'openrouter',
  },
];

function settingsToGuideId(settings: AISettings): GuideProviderId {
  const cardId = resolveSettingsCardId(settings);
  if (
    cardId === 'gemini' ||
    cardId === 'openrouter' ||
    cardId === 'openai' ||
    cardId === 'anthropic' ||
    cardId === 'deepseek' ||
    cardId === 'groq'
  ) {
    return cardId;
  }
  return 'gemini';
}

export function SettingsView({
  settings,
  onChangeSettings,
  hasServerGeminiKey,
  theme,
  onToggleTheme,
  projects,
  onImportProjects,
}: SettingsViewProps) {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showGithubToken, setShowGithubToken] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showGithubSection, setShowGithubSection] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideInitialProvider, setGuideInitialProvider] = useState<GuideProviderId>('gemini');
  const fileRef = useRef<HTMLInputElement>(null);
  const apiKeyInputRef = useRef<HTMLInputElement>(null);

  const activeCardId = resolveSettingsCardId(settings);
  const selectedProviderMeta = PROVIDER_OPTIONS.find((p) => p.id === activeCardId);
  const keyMismatch = detectKeyMismatch(settings.provider, settings.apiKey);
  const githubTokenError = validateHeaderSafeToken(settings.githubToken, 'توکن گیت‌هاب');
  const activeKeyIsSet = hasSavedKeyForCard(settings, activeCardId);

  const openGuide = (target?: GuideProviderId) => {
    setGuideInitialProvider(target || settingsToGuideId(settings));
    setGuideOpen(true);
  };

  const flashSaved = (text: string) => {
    setSavedNotice(text);
    window.setTimeout(() => setSavedNotice(null), 3500);
  };

  const persistSettingsWithFeedback = (next: AISettings, successText: string) => {
    const saved = onChangeSettings(next);
    if (saved === false) {
      setSavedNotice(null);
      setTestResult({
        ok: false,
        text: 'ذخیره در مرورگر انجام نشد (احتمالاً حالت ناشناس/Private یا محدودیت حافظه مرورگر فعال است). کلید فقط تا قبل از بستن صفحه فعال می‌ماند.',
      });
      return false;
    }
    flashSaved(successText);
    return true;
  };

  const handleSaveCurrentKey = () => {
    const cleanedKey = sanitizeApiKey(settings.apiKey);
    const cleanedModel = settings.model.trim();
    const cleanedBaseUrl = settings.baseUrl.trim().replace(/\/+$/, '');
    const cleanedGithub = sanitizeApiKey(settings.githubToken);

    if (settings.provider !== 'server_gemini') {
      const keyErr = validateHeaderSafeToken(cleanedKey, 'کلید API');
      if (keyErr) {
        setTestResult({ ok: false, text: keyErr });
        return;
      }
      if (!cleanedKey) {
        setTestResult({
          ok: false,
          text: 'ابتدا کلید API خود را در کادر بالا وارد یا Paste کنید.',
        });
        return;
      }
    }

    const ghErr = validateHeaderSafeToken(cleanedGithub, 'توکن گیت‌هاب');
    const updated = updateActiveProviderFields(
      { ...settings, githubToken: ghErr ? settings.githubToken : cleanedGithub },
      {
        apiKey: cleanedKey,
        model: cleanedModel,
        baseUrl: cleanedBaseUrl,
      }
    );
    const ok = persistSettingsWithFeedback(
      updated,
      settings.provider === 'server_gemini'
        ? 'تنظیمات در مرورگر ذخیره شد.'
        : `کلید ${selectedProviderMeta?.label || ''} با موفقیت در مرورگر ذخیره شد.`
    );
    if (ghErr) {
      setTestResult({ ok: false, text: `کلید هوش مصنوعی بررسی شد، اما ${ghErr}` });
    } else if (ok) {
      setTestResult(null);
    }
  };

  const handleClearActiveKey = () => {
    const updated = updateActiveProviderFields(settings, { apiKey: '' });
    onChangeSettings(updated);
    setTestResult(null);
    flashSaved('کلید API این سرویس پاک شد.');
  };

  const handleApplyGuidePreset = (preset: {
    provider: PersonalAIProvider;
    model?: string;
    baseUrl?: string;
  }) => {
    const next = applyGuidePreset(settings, preset);
    onChangeSettings(next);
    setTestResult(null);
    window.setTimeout(() => {
      apiKeyInputRef.current?.focus();
      apiKeyInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const cleanedSettings = updateActiveProviderFields(
        { ...settings, githubToken: sanitizeApiKey(settings.githubToken) },
        {
          apiKey: sanitizeApiKey(settings.apiKey),
          model: settings.model.trim(),
          baseUrl: settings.baseUrl.trim().replace(/\/+$/, ''),
        }
      );
      onChangeSettings(cleanedSettings);
      const res = await testAIConnectionApi(cleanedSettings);
      setTestResult({ ok: true, text: res.reply });
    } catch (err) {
      setTestResult({
        ok: false,
        text: err instanceof Error ? err.message : 'اتصال برقرار نشد.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(projects, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `masirsaz-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as ProjectData[];
      if (!Array.isArray(parsed) || parsed.length === 0) {
        throw new Error('فایل بکاپ معتبر نیست.');
      }
      onImportProjects(parsed);
      setTestResult({ ok: true, text: 'پروژه‌ها با موفقیت بازیابی شدند.' });
    } catch (err) {
      setTestResult({
        ok: false,
        text: err instanceof Error ? err.message : 'خطا در خواندن فایل بکاپ.',
      });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-5 sm:space-y-8 max-w-3xl">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <h1 className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight leading-snug">
            تنظیمات هوش مصنوعی و ظاهر
          </h1>
          <SectionHelpButton sectionId="settings" size="sm" />
        </div>
        <p className="text-[12.5px] sm:text-sm text-slate-600 dark:text-slate-400 leading-6 sm:leading-7">
          برای هر سرویس هوش مصنوعی می‌توانی کلید API جداگانه ذخیره کنی. با جابه‌جایی بین سرویس‌ها هیچ کلیدی پاک نمی‌شود و همگی فقط در مرورگر خودت نگهداری می‌شوند.
        </p>
      </div>

      {/* AI Provider config */}
      <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] p-3.5 sm:p-5 space-y-4 sm:space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 pb-3 border-b border-slate-200 dark:border-white/[0.08]">
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-emerald-600 dark:text-[#00d294] shrink-0" />
              <h2 className="text-[13px] sm:text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                سرویس هوش مصنوعی و کلیدهای API شخصی
              </h2>
              <SectionHelpButton sectionId="settings_ai" size="xs" />
            </div>
            <p className="text-[11.5px] sm:text-xs text-slate-500 dark:text-slate-400">
              کلید هر سرویس به‌صورت مستقل ذخیره می‌شود.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openGuide()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:px-3.5 rounded-lg border border-amber-500/40 bg-emerald-50/80 dark:bg-[#00d294]/10 hover:bg-emerald-100 dark:hover:bg-[#00d294]/15 text-emerald-700 dark:text-[#00d294] text-[11.5px] sm:text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span>راهنمای مرحله‌به‌مرحله دریافت و ست کردن کلید</span>
          </button>
        </div>

        <div className="space-y-2.5">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            انتخاب سرویس
          </label>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PROVIDER_OPTIONS.map((opt) => {
              const active = activeCardId === opt.id;
              const isServerReady = opt.id === 'server_gemini' && hasServerGeminiKey;
              const savedForThis = hasSavedKeyForCard(settings, opt.id);
              const isReady = isServerReady || savedForThis;

              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    const next = switchToSettingsCard(settings, opt.id, {
                      baseUrl: opt.baseUrl,
                      model: opt.provider === 'server_gemini' ? '' : opt.defaultModel,
                    });
                    onChangeSettings(next);
                    if (opt.id === 'custom') {
                      setShowAdvanced(true);
                    }
                    setSavedNotice(null);
                    setTestResult(null);
                  }}
                  className={`flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-right transition-colors cursor-pointer min-h-[54px] ${
                    active
                      ? 'border-emerald-500 dark:border-[#00d294]/40 bg-emerald-50/80 dark:bg-[#00d294]/10 ring-1 ring-[#00d294]/20'
                      : 'border-slate-200 dark:border-white/[0.08] bg-slate-50/40 dark:bg-[#09090b]/30 hover:bg-slate-100/70 dark:hover:bg-slate-900'
                  }`}
                >
                  <div className="w-full flex items-center justify-between gap-1.5">
                    <span className="text-[12px] sm:text-[12.5px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {opt.shortLabel}
                    </span>
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isReady
                          ? 'bg-emerald-500'
                          : active
                          ? 'bg-amber-500'
                          : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    />
                  </div>
                  <span
                    className={`text-[10.5px] leading-none ${
                      isReady
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {opt.id === 'server_gemini'
                      ? hasServerGeminiKey
                        ? 'آماده'
                        : 'خاموش'
                      : savedForThis
                      ? 'ذخیره شد'
                      : 'بدون کلید'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Provider Panel */}
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#09090b]/35 p-3.5 sm:p-4 space-y-3.5">
          {settings.provider === 'server_gemini' ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="text-[12.5px] sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {selectedProviderMeta?.label}
                </div>
                <p className="text-[11.5px] sm:text-xs text-slate-600 dark:text-slate-300 leading-5">
                  {selectedProviderMeta?.descPrefix}
                  {selectedProviderMeta?.descToken && (
                    <bdi dir="ltr" className="font-mono text-[11px] text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {selectedProviderMeta.descToken}
                    </bdi>
                  )}
                  {selectedProviderMeta?.descSuffix}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleApplyGuidePreset({ provider: 'gemini' })}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>استفاده از کلید شخصی</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="settings-apikey-input"
                  className="text-[12.5px] sm:text-sm font-semibold text-slate-900 dark:text-slate-100"
                >
                  کلید API {selectedProviderMeta?.label}
                </label>
                <button
                  type="button"
                  onClick={() => openGuide()}
                  className="text-[11px] font-medium text-emerald-600 dark:text-[#00d294] hover:underline cursor-pointer"
                >
                  این کلید را از کجا بگیرم؟
                </button>
              </div>

              <p className="text-[11.5px] text-slate-500 dark:text-slate-400 leading-5">
                {selectedProviderMeta?.descPrefix}
                {selectedProviderMeta?.descToken && (
                  <bdi dir="ltr" className="font-mono text-[11px] text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {selectedProviderMeta.descToken}
                  </bdi>
                )}
                {selectedProviderMeta?.descSuffix}
              </p>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    id="settings-apikey-input"
                    ref={apiKeyInputRef}
                    dir="ltr"
                    type={showApiKey ? 'text' : 'password'}
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={settings.apiKey}
                    onChange={(e) => {
                      onChangeSettings(
                        updateActiveProviderFields(settings, { apiKey: e.target.value })
                      );
                      setTestResult(null);
                      setSavedNotice(null);
                    }}
                    onBlur={(e) => {
                      const cleaned = sanitizeApiKey(e.target.value);
                      if (cleaned !== e.target.value) {
                        onChangeSettings(
                          updateActiveProviderFields(settings, { apiKey: cleaned })
                        );
                        flashSaved('کاراکترهای اضافه کلید خودکار پاک شد.');
                      }
                    }}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData('text');
                      const cleaned = sanitizeApiKey(pasted);
                      if (cleaned !== pasted) {
                        e.preventDefault();
                        onChangeSettings(
                          updateActiveProviderFields(settings, { apiKey: cleaned })
                        );
                        flashSaved('فاصله، پیشوند یا گیومه اضافه کلید خودکار پاک شد.');
                      }
                    }}
                    placeholder={selectedProviderMeta?.keyPlaceholder || 'Paste your API key here...'}
                    className="w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#09090b] pl-10 pr-3.5 py-2.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((v) => !v)}
                    aria-label={showApiKey ? 'مخفی کردن کلید API' : 'نمایش کلید API'}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {settings.apiKey && (
                  <button
                    type="button"
                    onClick={handleClearActiveKey}
                    aria-label="پاک کردن کلید API این سرویس"
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#09090b] text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:border-red-300 dark:hover:border-red-900 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {activeKeyIsSet && !keyMismatch && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    ذخیره شده:{' '}
                    <span dir="ltr" className="font-mono">
                      {maskApiKey(settings.apiKey)}
                    </span>
                  </span>
                </p>
              )}

              {keyMismatch && (
                <div className="rounded-lg border border-amber-500/40 bg-emerald-50 dark:bg-amber-950/30 p-3 space-y-2">
                  <p className="text-xs text-amber-800 dark:text-amber-300 flex items-start gap-1.5 leading-6">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{keyMismatch.message}</span>
                  </p>
                  {keyMismatch.suggestedProvider && (
                    <button
                      type="button"
                      onClick={() => {
                        const movedKey = sanitizeApiKey(settings.apiKey);
                        const targetCard: SettingsCardId =
                          keyMismatch.suggestedProvider === 'custom'
                            ? detectCustomSlot(keyMismatch.suggestedBaseUrl)
                            : keyMismatch.suggestedProvider!;
                        const clearedCurrent = updateActiveProviderFields(settings, { apiKey: '' });
                        const switched = switchToSettingsCard(clearedCurrent, targetCard, {
                          baseUrl: keyMismatch.suggestedBaseUrl,
                        });
                        const updated = updateActiveProviderFields(switched, {
                          apiKey: movedKey,
                          baseUrl: keyMismatch.suggestedBaseUrl || switched.baseUrl,
                        });
                        onChangeSettings(updated);
                        setTestResult(null);
                        flashSaved('کلید به سرویس صحیح منتقل شد.');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-emerald-600 dark:bg-[#00d294] text-white dark:text-[#09090b] text-[11px] font-medium cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>انتقال خودکار کلید به سرویس درست</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Save & Test right next to the key input */}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={handleSaveCurrentKey}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-[12.5px] sm:text-sm font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              <Save className="w-4 h-4" />
              <span>ذخیره کلید</span>
            </button>

            <button
              type="button"
              disabled={testing}
              onClick={handleTest}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 disabled:opacity-50 text-white dark:text-[#09090b] font-semibold text-[12.5px] sm:text-sm font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              {testing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>تست اتصال</span>
            </button>
          </div>

          {savedNotice && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium leading-5">
              {savedNotice}
            </p>
          )}

          {testResult && (
            <p
              className={`text-xs leading-6 ${
                testResult.ok
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {testResult.text}
            </p>
          )}
        </div>

        {/* Collapsible optional rows */}
        <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80 border-t border-slate-200/80 dark:border-white/[0.08]">
          {/* Advanced Model / Base URL */}
          <div className="pt-3 pb-3">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full flex items-center justify-between gap-2 text-right cursor-pointer py-0.5"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  تنظیمات پیشرفته (نام مدل و آدرس سرور)
                </span>
                {settings.model.trim() && (
                  <span dir="ltr" className="hidden sm:inline font-mono text-[10.5px] text-slate-400 truncate max-w-[180px]">
                    {settings.model.trim()}
                  </span>
                )}
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${
                  showAdvanced || activeCardId === 'custom' ? 'rotate-180' : ''
                }`}
              />
            </button>

            {(showAdvanced || activeCardId === 'custom') && (
              <div className="mt-3 space-y-3">
                {activeCardId === 'custom' && (
                  <div className="flex flex-wrap gap-1.5">
                    {CUSTOM_PROVIDER_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          const next = updateActiveProviderFields(settings, {
                            baseUrl: preset.baseUrl,
                            model: preset.defaultModel,
                          });
                          onChangeSettings(next);
                          setTestResult(null);
                          flashSaved(`تنظیمات ${preset.label} اعمال شد.`);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] hover:border-[#00d294]/60 text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <span>{preset.label}</span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="settings-model-input"
                      className="block text-[11.5px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      نام مدل (اختیاری)
                    </label>
                    <input
                      id="settings-model-input"
                      dir="ltr"
                      autoComplete="off"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      value={settings.model}
                      onChange={(e) =>
                        onChangeSettings(
                          updateActiveProviderFields(settings, { model: e.target.value })
                        )
                      }
                      placeholder={selectedProviderMeta?.defaultModel || 'model-name'}
                      className="w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
                    />
                    {(settings.provider === 'gemini' || settings.provider === 'server_gemini') &&
                      /gemini-(1\.5|2\.0|2\.5)/i.test(settings.model.trim()) && (
                        <p className="text-[11px] text-emerald-600 dark:text-[#00d294]">
                          این مدل ممکن است منقضی شده باشد؛ خالی بگذارید یا از{' '}
                          <bdi className="font-mono" dir="ltr">gemini-3.5-flash-lite</bdi> استفاده کنید.
                        </p>
                      )}
                  </div>

                  {settings.provider === 'custom' && (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="settings-baseurl-input"
                        className="block text-[11.5px] font-medium text-slate-600 dark:text-slate-400"
                      >
                        آدرس Base URL (فقط HTTPS)
                      </label>
                      <input
                        id="settings-baseurl-input"
                        dir="ltr"
                        type="text"
                        inputMode="url"
                        autoComplete="off"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        value={settings.baseUrl}
                        onChange={(e) =>
                          onChangeSettings(
                            updateActiveProviderFields(settings, { baseUrl: e.target.value })
                          )
                        }
                        placeholder="https://openrouter.ai/api/v1"
                        className="w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* GitHub Token (Private Repos Only) */}
          <div className="pt-3">
            <button
              type="button"
              onClick={() => setShowGithubSection((v) => !v)}
              className="w-full flex items-center justify-between gap-2 text-right cursor-pointer py-0.5"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  توکن گیت‌هاب (اختیاری — ریپوی خصوصی)
                </span>
                {settings.githubToken.trim() && (
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                )}
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${
                  showGithubSection ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showGithubSection && (
              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="settings-github-input"
                    className="text-[11.5px] text-slate-500 dark:text-slate-400"
                  >
                    برای ریپازیتوری‌های عمومی خالی بگذارید.
                  </label>
                  <button
                    type="button"
                    onClick={() => openGuide('github')}
                    className="text-[11px] font-medium text-emerald-600 dark:text-[#00d294] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                  >
                    آموزش ساخت توکن
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      id="settings-github-input"
                      dir="ltr"
                      type={showGithubToken ? 'text' : 'password'}
                      autoComplete="off"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      data-lpignore="true"
                      data-1p-ignore="true"
                      value={settings.githubToken}
                      onChange={(e) =>
                        onChangeSettings({ ...settings, githubToken: e.target.value })
                      }
                      onBlur={(e) => {
                        const cleaned = sanitizeApiKey(e.target.value);
                        if (cleaned !== e.target.value) {
                          onChangeSettings({ ...settings, githubToken: cleaned });
                          flashSaved('کاراکترهای اضافه توکن گیت‌هاب خودکار پاک شد.');
                        }
                      }}
                      onPaste={(e) => {
                        const pasted = e.clipboardData.getData('text');
                        const cleaned = sanitizeApiKey(pasted);
                        if (cleaned !== pasted) {
                          e.preventDefault();
                          onChangeSettings({ ...settings, githubToken: cleaned });
                          flashSaved('فاصله یا پیشوند اضافه توکن گیت‌هاب خودکار پاک شد.');
                        }
                      }}
                      placeholder="ghp_... یا github_pat_..."
                      className="w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] pl-10 pr-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowGithubToken((v) => !v)}
                      aria-label={showGithubToken ? 'مخفی کردن توکن گیت‌هاب' : 'نمایش توکن گیت‌هاب'}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showGithubToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {settings.githubToken && (
                    <button
                      type="button"
                      onClick={() => {
                        onChangeSettings({ ...settings, githubToken: '' });
                        flashSaved('توکن گیت‌هاب پاک شد.');
                      }}
                      aria-label="پاک کردن توکن گیت‌هاب"
                      className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] text-slate-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                {githubTokenError && (
                  <p className="text-[11px] text-emerald-700 dark:text-[#00d294]">{githubTokenError}</p>
                )}
              </div>
            )}
          </div>
        </div>

        <p className="text-[11px] text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600/80 dark:text-emerald-400/80 shrink-0" />
          <span>کلیدها فقط در مرورگر خودتان ذخیره می‌شوند.</span>
        </p>
      </section>

      <KeyPoolManager settings={settings} onChangeSettings={onChangeSettings} />

      {/* Theme & backup */}
      <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] p-3.5 sm:p-5 space-y-4 sm:space-y-5">
        <div className="flex items-center justify-between gap-3 sm:gap-4">
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-[13px] sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                ظاهر برنامه
              </h2>
              <SectionHelpButton sectionId="settings_theme" size="xs" />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              جابه‌جایی بین حالت تاریک و روشن
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer whitespace-nowrap shrink-0"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-4 h-4" />
                <span>حالت روشن</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4" />
                <span>حالت تاریک</span>
              </>
            )}
          </button>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                پشتیبان‌گیری از پروژه‌ها و تیک‌ها
              </h2>
              <SectionHelpButton sectionId="settings_backup" size="xs" />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              خروجی یا بازیابی کامل همه پروژه‌ها، ایده‌ها، گفتگوها و تیک‌ها به‌صورت JSON
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>دانلود بکاپ</span>
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>بازیابی</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={handleImportBackup}
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                دانلود سورس کامل پروژه (ZIP)
              </h2>
              <SectionHelpButton sectionId="settings_downloads" size="xs" />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              دریافت نسخه به‌روز سورس کامل پروژه Next.js (App Router) بدون فایل‌های محیطی محرمانه
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <a
              href="/downloads/masirsaz-nextjs.zip"
              download="masirsaz-nextjs.zip"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>دانلود سورس Next.js</span>
            </a>
          </div>
        </div>
        <div className="pt-4 border-t border-slate-200 dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              نصب اپلیکیشن MasirSaz (PWA)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              نصب روی گوشی اندروید، آیفون (Safari) یا دسکتاپ برای اجرای تمام‌صفحه و دسترسی سریع آفلاین
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <PWAInstallButton variant="card" />
          </div>
        </div>
      </section>

      <ApiKeyGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        initialProvider={guideInitialProvider}
        onApplyPreset={handleApplyGuidePreset}
      />
    </div>
  );
}
