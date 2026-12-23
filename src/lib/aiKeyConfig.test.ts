import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyGuidePreset,
  detectKeyMismatch,
  hasSavedKeyForProvider,
  maskApiKey,
  normalizeAISettings,
  sanitizeApiKey,
  switchProviderSettings,
  updateActiveProviderFields,
  validateHeaderSafeToken,
} from './aiKeyConfig';

test('sanitizeApiKey trims whitespace, quotes, newlines, and zero-width chars', () => {
  assert.equal(sanitizeApiKey('  "AIzaSyTest123\u200c\n"  '), 'AIzaSyTest123');
  assert.equal(sanitizeApiKey(" 'sk-proj-abc' "), 'sk-proj-abc');
  assert.equal(sanitizeApiKey('\ufeffgsk_xyz\r\n'), 'gsk_xyz');
});

test('validateHeaderSafeToken catches spaces and non-ASCII characters', () => {
  assert.equal(validateHeaderSafeToken('AIzaSyValidKey123', 'کلید API'), null);
  assert.ok(validateHeaderSafeToken('AIza کلید', 'کلید API'));
  assert.ok(validateHeaderSafeToken('AIzaSyKey with space', 'کلید API'));
});

test('detectKeyMismatch identifies cross-provider keys and suggests the right provider', () => {
  const openRouterInGemini = detectKeyMismatch('gemini', 'sk-or-v1-12345');
  assert.equal(openRouterInGemini?.suggestedProvider, 'custom');
  assert.equal(openRouterInGemini?.suggestedBaseUrl, 'https://openrouter.ai/api/v1');

  const geminiInOpenAI = detectKeyMismatch('openai', 'AIzaSyTestKey');
  assert.equal(geminiInOpenAI?.suggestedProvider, 'gemini');

  const claudeInOpenAI = detectKeyMismatch('openai', 'sk-ant-api03-xyz');
  assert.equal(claudeInOpenAI?.suggestedProvider, 'anthropic');

  const githubInGemini = detectKeyMismatch('gemini', 'ghp_123456');
  assert.ok(githubInGemini?.message.includes('گیت‌هاب'));

  assert.equal(detectKeyMismatch('gemini', 'AIzaSyCorrectKey'), null);
  assert.equal(detectKeyMismatch('anthropic', 'sk-ant-api03-correct'), null);
});

test('switchProviderSettings keeps separate API keys per provider without leaking', () => {
  let settings = normalizeAISettings({ provider: 'server_gemini' });

  // Switch to Gemini and save a Gemini key
  settings = switchProviderSettings(settings, 'gemini');
  settings = updateActiveProviderFields(settings, {
    apiKey: 'AIzaGeminiKey1',
    model: 'gemini-3.5-flash-lite',
  });
  assert.equal(hasSavedKeyForProvider(settings, 'gemini'), true);
  assert.equal(hasSavedKeyForProvider(settings, 'openai'), false);

  // Switch to OpenAI — Gemini key must NOT appear in OpenAI input
  settings = switchProviderSettings(settings, 'openai');
  assert.equal(settings.apiKey, '');
  assert.equal(settings.model, '');
  settings = updateActiveProviderFields(settings, {
    apiKey: 'sk-proj-OpenAIKey2',
    model: 'gpt-4o-mini',
  });

  // Switch to server_gemini — personal keys remain saved in providerConfigs
  settings = switchProviderSettings(settings, 'server_gemini');
  assert.equal(settings.apiKey, '');
  assert.equal(hasSavedKeyForProvider(settings, 'gemini'), true);
  assert.equal(hasSavedKeyForProvider(settings, 'openai'), true);

  // Switch back to Gemini — original Gemini key and model are restored
  settings = switchProviderSettings(settings, 'gemini');
  assert.equal(settings.apiKey, 'AIzaGeminiKey1');
  assert.equal(settings.model, 'gemini-3.5-flash-lite');

  // Switch back to OpenAI — original OpenAI key and model are restored
  settings = switchProviderSettings(settings, 'openai');
  assert.equal(settings.apiKey, 'sk-proj-OpenAIKey2');
  assert.equal(settings.model, 'gpt-4o-mini');
});

test('normalizeAISettings migrates legacy flat settings into providerConfigs', () => {
  const migrated = normalizeAISettings({
    provider: 'openai',
    apiKey: 'sk-legacy-123',
    model: 'gpt-4o',
    baseUrl: '',
    githubToken: 'ghp_abc',
  });
  assert.equal(migrated.provider, 'openai');
  assert.equal(migrated.apiKey, 'sk-legacy-123');
  assert.equal(migrated.providerConfigs?.openai?.apiKey, 'sk-legacy-123');
  assert.equal(migrated.githubToken, 'ghp_abc');
});

test('applyGuidePreset fills provider, baseUrl, and model while preserving existing key', () => {
  let settings = normalizeAISettings({ provider: 'server_gemini' });
  settings = switchProviderSettings(settings, 'custom');
  settings = updateActiveProviderFields(settings, { apiKey: 'sk-or-v1-existing' });
  settings = switchProviderSettings(settings, 'gemini');

  const applied = applyGuidePreset(settings, {
    provider: 'custom',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'google/gemini-2.0-flash-exp:free',
  });
  assert.equal(applied.provider, 'custom');
  assert.equal(applied.baseUrl, 'https://openrouter.ai/api/v1');
  assert.equal(applied.model, 'google/gemini-2.0-flash-exp:free');
  assert.equal(applied.apiKey, 'sk-or-v1-existing');
});

test('maskApiKey obscures middle characters safely', () => {
  assert.equal(maskApiKey(''), '');
  assert.equal(maskApiKey('short'), '••••••');
  assert.equal(maskApiKey('AIzaSyABCDEFGHIJKLMN1234'), 'AIzaSy••••1234');
});
