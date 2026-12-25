import type { AIProvider, AISettings, CustomPresetSlot, ProviderKeyConfig } from '../types';

export type PersonalAIProvider = Exclude<AIProvider, 'server_gemini'>;
export type SettingsCardId =
  | 'server_gemini'
  | 'gemini'
  | 'openrouter'
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'groq'
  | 'custom';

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
    (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
    (cleaned.startsWith('`') && cleaned.endsWith('`'))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  // Strip common pasted prefixes like "Authorization: Bearer ..." or "Bearer ..."
  cleaned = cleaned.replace(/^authorization\s*:\s*/i, '').trim();
  cleaned = cleaned.replace(/^bearer\s+/i, '').trim();

  // Strip accidental KEY=value copy-paste from .env files
  const envMatch = /^[A-Z][A-Z0-9_]{2,40}\s*=\s*(.+)$/.exec(cleaned);
  if (envMatch && envMatch[1]?.trim()) {
    cleaned = envMatch[1].trim();
    if (
      (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'"))
    ) {
      cleaned = cleaned.slice(1, -1).trim();
    }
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

export function detectCustomSlot(baseUrl?: string): CustomPresetSlot {
  const base = String(baseUrl || '').trim().toLowerCase();
  if (base.includes('openrouter.ai')) return 'openrouter';
  if (base.includes('api.deepseek.com')) return 'deepseek';
  if (base.includes('api.groq.com')) return 'groq';
  return 'custom';
}

export function resolveSettingsCardId(settings: Pick<AISettings, 'provider' | 'baseUrl'>): SettingsCardId {
  if (settings.provider !== 'custom') return settings.provider;
  return detectCustomSlot(settings.baseUrl);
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

export function ensureCustomPresetConfigs(
  settings: Partial<AISettings>,
  providerConfigs?: Partial<Record<PersonalAIProvider, ProviderKeyConfig>>
): Partial<Record<CustomPresetSlot, ProviderKeyConfig>> {
  const existing: Partial<Record<CustomPresetSlot, ProviderKeyConfig>> =
    settings.customPresetConfigs && typeof settings.customPresetConfigs === 'object'
      ? { ...settings.customPresetConfigs }
      : {};

  // Migrate legacy single `providerConfigs.custom` entry into its matching preset slot
  const legacyCustom = providerConfigs?.custom || (settings.provider === 'custom'
    ? {
        apiKey: String(settings.apiKey || ''),
        model: String(settings.model || ''),
        baseUrl: String(settings.baseUrl || ''),
      }
    : undefined);

  if (legacyCustom && (legacyCustom.apiKey || legacyCustom.model || legacyCustom.baseUrl)) {
    const slot = detectCustomSlot(legacyCustom.baseUrl);
    if (!existing[slot]) {
      existing[slot] = {
        apiKey: String(legacyCustom.apiKey || ''),
        model: String(legacyCustom.model || ''),
        baseUrl: String(legacyCustom.baseUrl || ''),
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

  const customPresetConfigs = ensureCustomPresetConfigs(
    {
      provider,
      model: raw?.model,
      baseUrl: raw?.baseUrl,
      apiKey: raw?.apiKey,
      customPresetConfigs: raw?.customPresetConfigs,
    },
    providerConfigs
  );

  let activeConfig = emptyProviderConfig();
  if (provider === 'custom') {
    const activeSlot = detectCustomSlot(raw?.baseUrl || providerConfigs.custom?.baseUrl);
    activeConfig = customPresetConfigs[activeSlot] || providerConfigs.custom || emptyProviderConfig();
  } else if (isPersonalProvider(provider)) {
    activeConfig = providerConfigs[provider] || emptyProviderConfig();
  }

  const keyPool = Array.isArray(raw?.keyPool)
    ? raw.keyPool
        .filter((e): e is NonNullable<AISettings['keyPool']>[number] => Boolean(e && typeof e === 'object'))
        .slice(0, 12)
        .map((e, idx) => ({
          id: String(e.id || `key_${idx + 1}`),
          label: String(e.label || `کلید ${idx + 1}`).slice(0, 60),
          provider: (e.provider === 'gemini' ||
          e.provider === 'openai' ||
          e.provider === 'anthropic' ||
          e.provider === 'custom'
            ? e.provider
            : 'gemini') as Exclude<AIProvider, 'server_gemini'>,
          apiKey: String(e.apiKey || ''),
          model: String(e.model || '').slice(0, 100),
          baseUrl: String(e.baseUrl || '').slice(0, 200),
          enabled: e.enabled !== false,
        }))
    : [];

  const multiModelMode = raw?.multiModelMode === 'synthesize' ? 'synthesize' : 'failover';

  return {
    provider,
    model: isPersonalProvider(provider)
      ? activeConfig.model !== undefined && activeConfig.model !== ''
        ? activeConfig.model
        : String(raw?.model || '')
      : String(raw?.model || ''),
    baseUrl:
      provider === 'custom'
        ? activeConfig.baseUrl !== undefined && activeConfig.baseUrl !== ''
          ? activeConfig.baseUrl
          : String(raw?.baseUrl || '')
        : '',
    apiKey: isPersonalProvider(provider)
      ? activeConfig.apiKey !== undefined && activeConfig.apiKey !== ''
        ? activeConfig.apiKey
        : String(raw?.apiKey || '')
      : '',
    githubToken: String(raw?.githubToken || ''),
    providerConfigs,
    customPresetConfigs,
    keyPool,
    multiModelMode,
  };
}

/**
 * Updates the active provider's fields and mirrors them into `providerConfigs`
 * (and `customPresetConfigs` for OpenRouter/DeepSeek/Groq/Custom)
 * so switching providers never loses or leaks keys across services.
 */
export function updateActiveProviderFields(
  current: AISettings,
  patch: Partial<Pick<AISettings, 'apiKey' | 'model' | 'baseUrl'>>
): AISettings {
  const configs = ensureProviderConfigs(current);
  const customConfigs = ensureCustomPresetConfigs(current, configs);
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

  if (current.provider === 'custom') {
    const slot = detectCustomSlot(nextBaseUrl);
    customConfigs[slot] = {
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
    customPresetConfigs: customConfigs,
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
  const customConfigs = ensureCustomPresetConfigs(current, configs);
  if (isPersonalProvider(current.provider)) {
    configs[current.provider] = {
      apiKey: current.apiKey,
      model: current.model,
      baseUrl: current.baseUrl,
    };
  }
  if (current.provider === 'custom') {
    const slot = detectCustomSlot(current.baseUrl);
    customConfigs[slot] = {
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
      customPresetConfigs: customConfigs,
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
    customPresetConfigs: customConfigs,
  };
}

/**
 * Switches cleanly between all 8 Settings cards (including independent slots
 * for OpenRouter, DeepSeek, Groq, and Custom) without wiping or leaking any key.
 */
export function switchToSettingsCard(
  current: AISettings,
  targetCard: SettingsCardId,
  defaults?: { baseUrl?: string; model?: string }
): AISettings {
  const configs = ensureProviderConfigs(current);
  const customConfigs = ensureCustomPresetConfigs(current, configs);

  // Save current active card into its own slot first
  if (current.provider === 'custom') {
    const currentSlot = detectCustomSlot(current.baseUrl);
    customConfigs[currentSlot] = {
      apiKey: current.apiKey,
      model: current.model,
      baseUrl: current.baseUrl,
    };
    configs.custom = customConfigs[currentSlot];
  } else if (isPersonalProvider(current.provider)) {
    configs[current.provider] = {
      apiKey: current.apiKey,
      model: current.model,
      baseUrl: current.baseUrl,
    };
  }

  if (targetCard === 'server_gemini') {
    return {
      ...current,
      provider: 'server_gemini',
      model: '',
      baseUrl: '',
      apiKey: '',
      providerConfigs: configs,
      customPresetConfigs: customConfigs,
    };
  }

  if (
    targetCard === 'openrouter' ||
    targetCard === 'deepseek' ||
    targetCard === 'groq' ||
    targetCard === 'custom'
  ) {
    const saved = customConfigs[targetCard] || emptyProviderConfig();
    const resolvedBaseUrl = saved.baseUrl || defaults?.baseUrl || '';
    const resolvedModel = saved.model || defaults?.model || '';
    const nextSlotConfig: ProviderKeyConfig = {
      apiKey: saved.apiKey || '',
      model: resolvedModel,
      baseUrl: resolvedBaseUrl,
    };
    customConfigs[targetCard] = nextSlotConfig;
    configs.custom = nextSlotConfig;
    return {
      ...current,
      provider: 'custom',
      apiKey: nextSlotConfig.apiKey,
      model: nextSlotConfig.model,
      baseUrl: nextSlotConfig.baseUrl,
      providerConfigs: configs,
      customPresetConfigs: customConfigs,
    };
  }

  const target = configs[targetCard] || emptyProviderConfig();
  return {
    ...current,
    provider: targetCard,
    apiKey: target.apiKey || '',
    model: target.model || '',
    baseUrl: '',
    providerConfigs: configs,
    customPresetConfigs: customConfigs,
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
  const targetCard: SettingsCardId =
    preset.provider === 'custom'
      ? detectCustomSlot(preset.baseUrl)
      : preset.provider;

  const switched = switchToSettingsCard(current, targetCard, {
    baseUrl: preset.baseUrl,
    model: preset.model,
  });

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

export function hasSavedKeyForCard(
  settings: AISettings,
  cardId: SettingsCardId
): boolean {
  if (cardId === 'server_gemini') return false;
  const activeCard = resolveSettingsCardId(settings);
  if (activeCard === cardId) {
    return Boolean(sanitizeApiKey(settings.apiKey));
  }
  if (
    cardId === 'openrouter' ||
    cardId === 'deepseek' ||
    cardId === 'groq' ||
    cardId === 'custom'
  ) {
    const saved = settings.customPresetConfigs?.[cardId]?.apiKey || '';
    if (saved) return Boolean(sanitizeApiKey(saved));
    // Fallback for legacy single `providerConfigs.custom`
    const legacy = settings.providerConfigs?.custom;
    if (legacy?.apiKey && detectCustomSlot(legacy.baseUrl) === cardId) {
      return Boolean(sanitizeApiKey(legacy.apiKey));
    }
    return false;
  }
  const saved = settings.providerConfigs?.[cardId]?.apiKey || '';
  return Boolean(sanitizeApiKey(saved));
}

export function maskApiKey(raw: string): string {
  const clean = sanitizeApiKey(raw);
  if (!clean) return '';
  if (clean.length <= 10) return '••••••';
  return `${clean.slice(0, 6)}••••${clean.slice(-4)}`;
}
