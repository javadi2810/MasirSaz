import type { ChatAttachment } from '@/types';
import { makeId } from './storage';

export const MAX_ATTACHMENTS_PER_MESSAGE = 5;
const MAX_IMAGE_INPUT_BYTES = 8 * 1024 * 1024; // 8 MB before resize
const MAX_PDF_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_TEXT_BYTES = 512 * 1024; // 512 KB raw file
const MAX_TEXT_CHARS = 50000;
const MAX_IMAGE_DIM = 1600;

const IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.json',
  '.csv',
  '.tsv',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.css',
  '.scss',
  '.html',
  '.htm',
  '.xml',
  '.svg',
  '.sql',
  '.yml',
  '.yaml',
  '.toml',
  '.ini',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.kt',
  '.swift',
  '.php',
  '.rb',
  '.sh',
  '.log',
  '.env.example',
  '.gitignore',
]);

export const FILE_INPUT_ACCEPT =
  'image/png,image/jpeg,image/webp,image/gif,application/pdf,.txt,.md,.json,.csv,.js,.jsx,.ts,.tsx,.css,.html,.xml,.svg,.sql,.yml,.yaml,.py,.log';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileExtension(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.env.example')) return '.env.example';
  if (lower.endsWith('.gitignore')) return '.gitignore';
  const idx = lower.lastIndexOf('.');
  return idx >= 0 ? lower.slice(idx) : '';
}

function fileToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('خواندن فایل با خطا مواجه شد.'));
    reader.readAsDataURL(blob);
  });
}

async function compressImageIfNeeded(
  file: File
): Promise<{ data: string; mimeType: string; size: number }> {
  // Keep small images and animated GIFs untouched
  if (file.type === 'image/gif' || file.size <= 350 * 1024) {
    const data = await fileToBase64(file);
    return { data, mimeType: file.type, size: file.size };
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        void fileToBase64(file).then((data) =>
          resolve({ data, mimeType: file.type, size: file.size })
        );
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        async (blob) => {
          if (!blob || blob.size >= file.size) {
            const data = await fileToBase64(file);
            resolve({ data, mimeType: file.type, size: file.size });
            return;
          }
          const data = await fileToBase64(blob);
          resolve({ data, mimeType: 'image/jpeg', size: blob.size });
        },
        'image/jpeg',
        0.84
      );
    };
    img.onerror = async () => {
      URL.revokeObjectURL(objectUrl);
      const data = await fileToBase64(file);
      resolve({ data, mimeType: file.type, size: file.size });
    };
    img.src = objectUrl;
  });
}

export async function readFilesAsAttachments(
  files: File[],
  existingCount: number
): Promise<{ attachments: ChatAttachment[]; errors: string[] }> {
  const attachments: ChatAttachment[] = [];
  const errors: string[] = [];

  const remaining = MAX_ATTACHMENTS_PER_MESSAGE - existingCount;
  if (remaining <= 0) {
    return {
      attachments: [],
      errors: [`حداکثر ${MAX_ATTACHMENTS_PER_MESSAGE} فایل در هر پیام می‌توانی ارسال کنی.`],
    };
  }

  for (const file of files.slice(0, remaining)) {
    const ext = getFileExtension(file.name);
    const mime = file.type || '';

    if (IMAGE_MIME_TYPES.has(mime)) {
      if (file.size > MAX_IMAGE_INPUT_BYTES) {
        errors.push(`حجم تصویر «${file.name}» بیش از ۸ مگابایت است.`);
        continue;
      }
      const processed = await compressImageIfNeeded(file);
      attachments.push({
        id: makeId('att'),
        name: file.name || 'image.png',
        mimeType: processed.mimeType,
        size: processed.size,
        kind: 'image',
        data: processed.data,
      });
      continue;
    }

    if (mime === 'application/pdf' || ext === '.pdf') {
      if (file.size > MAX_PDF_BYTES) {
        errors.push(`حجم فایل PDF «${file.name}» بیش از ۴ مگابایت است.`);
        continue;
      }
      const data = await fileToBase64(file);
      attachments.push({
        id: makeId('att'),
        name: file.name,
        mimeType: 'application/pdf',
        size: file.size,
        kind: 'pdf',
        data,
      });
      continue;
    }

    if (mime.startsWith('text/') || TEXT_EXTENSIONS.has(ext)) {
      if (file.size > MAX_TEXT_BYTES) {
        errors.push(`حجم فایل متنی «${file.name}» بیش از ۵۱۲ کیلوبایت است.`);
        continue;
      }
      const rawText = await file.text();
      attachments.push({
        id: makeId('att'),
        name: file.name,
        mimeType: mime || 'text/plain',
        size: file.size,
        kind: 'text',
        textContent: rawText.slice(0, MAX_TEXT_CHARS),
      });
      continue;
    }

    errors.push(
      `فرمت «${file.name}» پشتیبانی نمی‌شود. (تصویر، PDF یا فایل متنی/کد انتخاب کن)`
    );
  }

  if (files.length > remaining) {
    errors.push(`فقط ${remaining} فایل دیگر در این پیام اضافه شد (حداکثر ${MAX_ATTACHMENTS_PER_MESSAGE} فایل).`);
  }

  return { attachments, errors };
}

export function extractFilesFromClipboard(clipboardData: DataTransfer | null): File[] {
  if (!clipboardData) return [];
  const out: File[] = [];
  for (const item of Array.from(clipboardData.items || [])) {
    if (item.kind === 'file') {
      const f = item.getAsFile();
      if (f) out.push(f);
    }
  }
  return out;
}
