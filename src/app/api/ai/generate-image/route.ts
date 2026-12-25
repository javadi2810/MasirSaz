import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { extractAIConfigFromRequest, formatProviderError } from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';

export const runtime = 'nodejs';

const ALLOWED_ASPECT_RATIOS = new Set([
  '1:1',
  '16:9',
  '9:16',
  '4:3',
  '3:4',
  '3:2',
  '2:3',
]);

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {
    const prompt = String(body?.prompt || '').trim().slice(0, 1500);
    if (!prompt) {
      return NextResponse.json({ error: 'لطفاً توضیح تصویر را وارد کنید.' }, { status: 400 });
    }
    const rawRatio = String(body?.aspectRatio || '16:9').trim();
    const aspectRatio = ALLOWED_ASPECT_RATIOS.has(rawRatio) ? rawRatio : '16:9';

    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);

    // Prefer a personal Gemini key from active config or keyPool, else fall back to server GEMINI_API_KEY
    let geminiKey = '';
    if (config.provider === 'gemini' && config.apiKey?.trim()) {
      geminiKey = config.apiKey.trim();
    } else if (config.keyPool?.length) {
      const found = config.keyPool.find((k) => k.provider === 'gemini' && k.apiKey.trim());
      if (found) geminiKey = found.apiKey.trim();
    }
    if (!geminiKey) {
      geminiKey = process.env.GEMINI_API_KEY?.trim() || '';
    }

    if (!geminiKey) {
      return NextResponse.json(
        {
          error:
            'برای تولید تصویر، یک کلید Gemini دارای اعتبار (Billing) در بخش تنظیمات اضافه کنید یا کلید سرور را فعال نمایید.',
        },
        { status: 400 }
      );
    }

    const ai = new GoogleGenAI({
      apiKey: geminiKey,
      httpOptions: {
        timeout: 90_000,
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-3.1-flash-lite-image',
      input: prompt,
      response_format: {
        type: 'image',
        aspect_ratio: aspectRatio as '1:1' | '16:9' | '9:16' | '4:3' | '3:4' | '3:2' | '2:3',
      },
      store: false,
    });

    const outputImage = interaction.output_image;
    if (!outputImage?.data) {
      throw new Error('تصویری از سرویس دریافت نشد. لطفاً توضیح دیگری امتحان کنید.');
    }

    const mimeType = outputImage.mime_type || 'image/png';
    return NextResponse.json({
      dataUrl: `data:${mimeType};base64,${outputImage.data}`,
      mimeType,
      aspectRatio,
      prompt,
    });
  } catch (err) {
    return jsonError(400, formatProviderError('gemini', 'gemini-3.1-flash-lite-image', err));
  }
}
