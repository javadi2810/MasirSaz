import test from 'node:test';
import assert from 'node:assert/strict';
import { extractSdkErrorDetails, formatProviderError, parseJsonFromAI } from './aiService';
import { stripReviewForMonetizationContext } from '../api';

function makeGeminiSdkError(statusCode: number, bodyObj: unknown) {
  const err = new Error('400 API error occurred: {"httpMeta":{"response":{},"request":{}}}') as Error & {
    statusCode: number;
    body: string;
  };
  err.statusCode = statusCode;
  err.body = JSON.stringify(bodyObj);
  return err;
}

test('extractSdkErrorDetails parses array-wrapped @google/genai error body', () => {
  const err = makeGeminiSdkError(400, [
    {
      error: {
        code: 400,
        message: 'User location is not supported for the API use.',
        status: 'FAILED_PRECONDITION',
      },
    },
  ]);

  const details = extractSdkErrorDetails(err);
  assert.equal(details.statusCode, 400);
  assert.equal(details.statusText, 'FAILED_PRECONDITION');
  assert.equal(details.message, 'User location is not supported for the API use.');
});

test('formatProviderError reports location block instead of blaming API key', () => {
  const err = makeGeminiSdkError(400, [
    {
      error: {
        code: 400,
        message: 'User location is not supported for the API use.',
        status: 'FAILED_PRECONDITION',
      },
    },
  ]);

  const formatted = formatProviderError('gemini', 'gemini-3.5-flash-lite', err);
  assert.match(formatted.message, /موقعیت جغرافیایی/);
  assert.match(formatted.message, /User location is not supported/);
  assert.doesNotMatch(formatted.message, /منقضی/);
});

test('formatProviderError reports API_KEY_INVALID clearly', () => {
  const err = makeGeminiSdkError(400, [
    {
      error: {
        code: 400,
        message: 'API key not valid. Please pass a valid API key.',
        status: 'INVALID_ARGUMENT',
        details: [{ reason: 'API_KEY_INVALID' }],
      },
    },
  ]);

  const formatted = formatProviderError('gemini', 'gemini-3.5-flash-lite', err);
  assert.match(formatted.message, /توسط سرویس رد شد/);
  assert.match(formatted.message, /۱ دقیقه/);
});

test('formatProviderError reports key restrictions (403) distinctly from invalid key', () => {
  const err = makeGeminiSdkError(403, {
    error: {
      code: 403,
      message: 'Requests from referer <empty> are blocked.',
      status: 'PERMISSION_DENIED',
      details: [{ reason: 'API_KEY_HTTP_REFERRER_BLOCKED' }],
    },
  });

  const formatted = formatProviderError('gemini', 'gemini-3.5-flash-lite', err);
  assert.match(formatted.message, /محدودیت‌های دسترسی/);
  assert.match(formatted.message, /Generative Language API/);
});

test('formatProviderError reports billing/credit errors distinctly', () => {
  const err = new Error('429 You exceeded your current quota, please check your plan and billing details.');
  const formatted = formatProviderError('openai', 'gpt-4o-mini', err);
  assert.match(formatted.message, /اعتبار\/Billing/);
});

test('formatProviderError surfaces unknown HTTP 400 message instead of lying about key', () => {
  const err = makeGeminiSdkError(400, [
    {
      error: {
        code: 400,
        message: 'Unsupported parameter store in request',
        status: 'INVALID_ARGUMENT',
      },
    },
  ]);

  const formatted = formatProviderError('gemini', 'gemini-3.5-flash-lite', err);
  assert.match(formatted.message, /Unsupported parameter store in request/);
  assert.doesNotMatch(formatted.message, /توسط سرویس رد شد/);
});

test('formatProviderError identifies HTML 403 edge/IP blocks instead of blaming key permissions', () => {
  const err = new Error(
    '403 Unexpected Status or Content-Type: Status 403 Content-Type "text/html; charset=UTF-8" Body: <!DOCTYPE html> <html lang=en> <meta charset=utf-8>'
  ) as Error & { statusCode: number };
  err.statusCode = 403;

  const formatted = formatProviderError('gemini', 'gemini-3.5-flash-lite', err);
  assert.match(formatted.message, /HTML 403/);
  assert.match(formatted.message, /لوکال‌هاست/);
  assert.match(formatted.message, /VPN/);
  assert.doesNotMatch(formatted.message, /Generative Language API/);
});

test('parseJsonFromAI handles BOM, fenced blocks, prose wrapping, and trailing commas', () => {
  const bomAndFence = '\uFEFFتوضیح اولیه:\n```json\n{"score": 4, "items": ["a", "b",],}\n```\nپایان.';
  const parsed = parseJsonFromAI<{ score: number; items: string[] }>(bomAndFence);
  assert.equal(parsed.score, 4);
  assert.deepEqual(parsed.items, ['a', 'b']);

  const proseWrapped = 'نتیجه تحلیل: {"verdict":"high","summary":"عالی",} موفق باشید.';
  const parsed2 = parseJsonFromAI<{ verdict: string; summary: string }>(proseWrapped);
  assert.equal(parsed2.verdict, 'high');
  assert.equal(parsed2.summary, 'عالی');
});

test('parseJsonFromAI throws clear Persian error on truncated or invalid output', () => {
  assert.throws(
    () => parseJsonFromAI('{"verdict": "high", "summary": "ناقص قطع شده'),
    /ساختار JSON معتبری نداشت یا ناقص قطع شد/
  );
});

test('stripReviewForMonetizationContext drops chat histories, attachments, and duplicate monetization', () => {
  const cleaned = stripReviewForMonetizationContext({
    critique: {
      overview: 'خلاصه',
      strengths: ['قوت'],
      weaknesses: ['ضعف'],
      architectureNotes: 'معماری',
      nextPriority: 'اولویت',
      reviewedAt: '2026-01-01',
    },
    issues: [
      {
        id: 'iss_1',
        title: 'نبود درگاه',
        severity: 'high',
        category: 'درآمدزایی',
        whyProblem: 'کاربر نمی‌تواند بپردازد',
        solution: 'اتصال درگاه',
        targetFiles: ['src/app/page.tsx'],
        prompt: 'پرامپت طولانی',
        commitMessage: 'feat: payment',
        status: 'open',
        chatHistory: [
          {
            id: 'm1',
            role: 'user',
            content: 'بزرگ',
            createdAt: '2026-01-01',
            attachments: [
              { id: 'a1', name: 'img.png', mimeType: 'image/png', kind: 'image', size: 1000, data: 'BASE64DATA' },
            ],
          },
        ],
      },
    ],
    monetization: {
      isMonetizable: true,
      verdict: 'high',
      verdictLabel: 'عالی',
      score: 4,
      summary: 'قدیمی',
      targetCustomers: [],
      revenueModels: [],
      blockers: [],
      actionPlan: [],
      practicalIdeas: [],
      analyzedAt: '2026-01-01',
      referencedFiles: [],
    },
    chatHistory: [{ id: 'c1', role: 'user', content: 'سوال', createdAt: '2026-01-01' }],
    monetizationChatHistory: [{ id: 'mc1', role: 'user', content: 'سوال ۲', createdAt: '2026-01-01' }],
  });

  assert.ok(cleaned);
  assert.equal(cleaned.critique?.overview, 'خلاصه');
  assert.equal(cleaned.issues.length, 1);
  assert.equal('chatHistory' in cleaned, false);
  assert.equal('monetizationChatHistory' in cleaned, false);
  assert.equal('monetization' in cleaned, false);
  assert.equal('chatHistory' in cleaned.issues[0], false);
  assert.equal('prompt' in cleaned.issues[0], false);
});
