import type { AIProvider, AISettings, ProviderKeyConfig } from '../types';

export type PersonalAIProvider = Exclude<AIProvider, 'server_gemini'>;

export const PERSONAL_PROVIDERS: PersonalAIProvider[] = [
  'gemini',
  'openai',
  'anthropic',
  'custom',
];

export interface CustomProviderPreset {
  id: 'openrouter' | 'deepseek' | 'groq';
  label: string;
  baseUrl: string;
  defaultModel: string;
  keyPrefix: string;
}

export const CUSTOM_PROVIDER_PRESETS: CustomProviderPreset[] = [
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.0-flash-exp:free',
    keyPrefix: 'sk-or-',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    keyPrefix: 'sk-',
  },
  {
    id: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    keyPrefix: 'gsk_',
  },
];

const ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

/**
 * Cleans whitespace, newlines, invisible bidi/zero-width chars, and matching surrounding quotes
 * that often sneak in when users copy API keys from messengers or notes.
 */
export function sanitizeApiKey(raw: string): string {
  let cleaned = String(raw || '')
    .replace(ZERO_WIDTH_RE, '')
    .replace(/\r?\n/g, '')
    .trim();

  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

/**
 * Checks whether a header value contains only printable ISO-8859-1 characters
 * allowed by the browser Fetch API so we show a friendly Persian error instead of a TypeError.
 */
export function validateHeaderSafeToken(raw: string, label: string): string | null {
  const cleaned = sanitizeApiKey(raw);
  if (!cleaned) return null;
  if (/[^\x21-\x7E]/.test(cleaned)) {
    return `${label} شامل کاراکتر غیرمجاز (مثل فاصله، حروف فارسی یا نیم‌فاصله) است. لطفاً آن را دوباره و دقیقاً به صورت انگلیسی کپی و وارد کنید.`;
  }
  return null;
}

export interface KeyMismatchHint {
  tone: 'warn';
  message: string;
  suggestedProvider?: PersonalAIProvider;
  suggestedBaseUrl?: string;
}

export function detectKeyMismatch(
  provider: AIProvider,
  rawKey: string
): KeyMismatchHint | null {
  const key = sanitizeApiKey(rawKey);
  if (!key || provider === 'server_gemini') return null;

  const nonAscii = validateHeaderSafeToken(key, 'کلید API');
  if (nonAscii) {
    return { tone: 'warn', message: nonAscii };
  }

  if (key.startsWith('ghp_') || key.startsWith('github_pat_')) {
    return {
      tone: 'warn',
      message: 'این یک توکن گیت‌هاب است، نه کلید هوش مصنوعی. آن را در کادر «توکن گیت‌هاب» پایین‌تر قرار دهید.',
    };
  }

  if (provider === 'gemini') {
    if (key.startsWith('sk-or-')) {
      return {
        tone: 'warn',
        message: 'این کلید متعلق به OpenRouter است. گزینه «سرویس دلخواه (OpenAI-Compatible)» با آدرس OpenRouter را انتخاب کنید.',
        suggestedProvider: 'custom',
        suggestedBaseUrl: 'https://openrouter.ai/api/v1',
      };
    }
    if (key.startsWith('sk-ant-')) {
      return {
        tone: 'warn',
        message: 'این کلید متعلق به Anthropic (Claude) است، نه Gemini.',
        suggestedProvider: 'anthropic',
      };
    }
    if (key.startsWith('gsk_')) {
      return {
        tone: 'warn',
        message: 'این کلید متعلق به Groq است. گزینه «سرویس دلخواه (OpenAI-Compatible)» را انتخاب کنید.',
        suggestedProvider: 'custom',
        suggestedBaseUrl: 'https://api.groq.com/openai/v1',
      };
    }
    if (key.startsWith('sk-')) {
      return {
        tone: 'warn',
        message: 'کلید Gemini باید معمولاً با AIza شروع شود. کلیدی که وارد کردید با sk- شروع می‌شود (احتمالاً OpenAI یا DeepSeek).',
        suggestedProvider: 'openai',
      };
    }
  }

  if (provider === 'openai') {
    if (key.startsWith('AIza')) {
      return {
        tone: 'warn',
        message: 'این کلید متعلق به Google Gemini است (با AIza شروع می‌شود).',
        suggestedProvider: 'gemini',
      };
    }
    if (key.startsWith('sk-ant-')) {
      return {
        tone: 'warn',
        message: 'این کلید متعلق به Anthropic (Claude) است (با sk-ant- شروع می‌شود).',
        suggestedProvider: 'anthropic',
      };
    }
    if (key.startsWith('sk-or-')) {
      return {
        tone: 'warn',
        message: 'این کلید متعلق به OpenRouter است. برای استفاده، گزینه «سرویس دلخواه» را انتخاب کنید.',
        suggestedProvider: 'custom',
        suggestedBaseUrl: 'https://openrouter.ai/api/v1',
      };
    }
    if (key.startsWith('gsk_')) {
      return {
        tone: 'warn',
        message: 'این کلید متعلق به Groq است. برای استفاده، گزینه «سرویس دلخواه» را انتخاب کنید.',
        suggestedProvider: 'custom',
        suggestedBaseUrl: 'https://api.groq.com/openai/v1',
      };
    }
  }

  if (provider === 'anthropic') {
    if (key.startsWith('AIza')) {
      return {
        tone: 'warn',
        message: 'این کلید متعلق به Google Gemini است (با AIza شروع می‌شود).',
        suggestedProvider: 'gemini',
      };
    }
    if (key.startsWith('sk-or-')) {
      return {
        tone: 'warn',
        message: 'این کلید متعلق به OpenRouter است. گزینه «سرویس دلخواه» را انتخاب کنید.',
        suggestedProvider: 'custom',
        suggestedBaseUrl: 'https://openrouter.ai/api/v1',
      };
    }
    if (key.startsWith('sk-') && !key.startsWith('sk-ant-')) {
      return {
        tone: 'warn',
        message: 'کلیدهای Anthropic (Claude) معمولاً با sk-ant- شروع می‌شوند. مطمئن شوید کلید سرویس درست را انتخاب کرده‌اید.',
      };
    }
  }

  return null;
}

export function isPersonalProvider(provider: AIProvider): provider is PersonalAIProvider {
  return provider !== 'server_gemini';
}

export function emptyProviderConfig(): ProviderKeyConfig {
  return { apiKey: '', model: '', baseUrl: '' };
}

export function ensureProviderConfigs(
  settings: Partial<AISettings>
): Partial<Record<PersonalAIProvider, ProviderKeyConfig>> {
  const existing = settings.providerConfigs && typeof settings.providerConfigs === 'object'
    ? { ...settings.providerConfigs }
    : {};

  const provider = settings.provider || 'server_gemini';
  if (isPersonalProvider(provider)) {
    const hasLegacyValues =
      Boolean(settings.apiKey) || Boolean(settings.model) || Boolean(settings.baseUrl);
    if (!existing[provider] && hasLegacyValues) {
      existing[provider] = {
        apiKey: String(settings.apiKey || ''),
        model: String(settings.model || ''),
        baseUrl: String(settings.baseUrl || ''),
      };
    }
  }
  return existing;
}

export function normalizeAISettings(raw: Partial<AISettings> | null | undefined): AISettings {
  const provider: AIProvider =
    raw?.provider === 'gemini' ||
    raw?.provider === 'openai' ||
    raw?.provider === 'anthropic' ||
    raw?.provider === 'custom' ||
    raw?.provider === 'server_gemini'
      ? raw.provider
      : 'server_gemini';

  const providerConfigs = ensureProviderConfigs({
    provider,
    model: raw?.model,
    baseUrl: raw?.baseUrl,
    apiKey: raw?.apiKey,
    providerConfigs: raw?.providerConfigs,
  });

  const activeConfig = isPersonalProvider(provider)
    ? providerConfigs[provider] || emptyProviderConfig()
    : emptyProviderConfig();

  return {
    provider,
    model: isPersonalProvider(provider)
      ? activeConfig.model || String(raw?.model || '')
      : String(raw?.model || ''),
    baseUrl: isPersonalProvider(provider)
      ? activeConfig.baseUrl || String(raw?.baseUrl || '')
      : '',
    apiKey: isPersonalProvider(provider)
      ? activeConfig.apiKey || String(raw?.apiKey || '')
      : '',
    githubToken: String(raw?.githubToken || ''),
    providerConfigs,
  };
}

/**
 * Updates the active provider's fields and mirrors them into `providerConfigs`
 * so switching providers never loses or leaks keys across services.
 */
export function updateActiveProviderFields(
  current: AISettings,
  patch: Partial<Pick<AISettings, 'apiKey' | 'model' | 'baseUrl'>>
): AISettings {
  const configs = ensureProviderConfigs(current);
  const nextModel = patch.model !== undefined ? patch.model : current.model;
  const nextBaseUrl = patch.baseUrl !== undefined ? patch.baseUrl : current.baseUrl;
  const nextApiKey = patch.apiKey !== undefined ? patch.apiKey : current.apiKey;

  if (isPersonalProvider(current.provider)) {
    configs[current.provider] = {
      apiKey: nextApiKey,
      model: nextModel,
      baseUrl: nextBaseUrl,
    };
  }

  return {
    ...current,
    model: nextModel,
    baseUrl: nextBaseUrl,
    apiKey: nextApiKey,
    providerConfigs: configs,
  };
}

/**
 * Switches the active AI provider while saving the previous provider's
 * personal key/model/baseUrl and loading the target provider's saved values.
 */
export function switchProviderSettings(
  current: AISettings,
  nextProvider: AIProvider
): AISettings {
  if (current.provider === nextProvider) return current;

  const configs = ensureProviderConfigs(current);
  if (isPersonalProvider(current.provider)) {
    configs[current.provider] = {
      apiKey: current.apiKey,
      model: current.model,
      baseUrl: current.baseUrl,
    };
  }

  if (!isPersonalProvider(nextProvider)) {
    return {
      ...current,
      provider: nextProvider,
      model: '',
      baseUrl: '',
      apiKey: '',
      providerConfigs: configs,
    };
  }

  const target = configs[nextProvider] || emptyProviderConfig();
  return {
    ...current,
    provider: nextProvider,
    model: target.model || '',
    baseUrl: target.baseUrl || '',
    apiKey: target.apiKey || '',
    providerConfigs: configs,
  };
}

export function applyGuidePreset(
  current: AISettings,
  preset: {
    provider: PersonalAIProvider;
    model?: string;
    baseUrl?: string;
  }
): AISettings {
  const switched = switchProviderSettings(current, preset.provider);
  return updateActiveProviderFields(switched, {
    model: preset.model !== undefined ? preset.model : switched.model,
    baseUrl: preset.baseUrl !== undefined ? preset.baseUrl : switched.baseUrl,
  });
}

export function hasSavedKeyForProvider(
  settings: AISettings,
  provider: AIProvider
): boolean {
  if (!isPersonalProvider(provider)) return false;
  if (settings.provider === provider) {
    return Boolean(sanitizeApiKey(settings.apiKey));
  }
  const saved = settings.providerConfigs?.[provider]?.apiKey || '';
  return Boolean(sanitizeApiKey(saved));
}

export function maskApiKey(raw: string): string {
  const clean = sanitizeApiKey(raw);
  if (!clean) return '';
  if (clean.length <= 10) return '••••••';
  return `${clean.slice(0, 6)}••••${clean.slice(-4)}`;
}
