'use client';

import { useEffect, useRef, useState } from 'react';
import { FileCode2, FileText, Paperclip, X } from 'lucide-react';
import type { ChatAttachment } from '@/types';
import {
  FILE_INPUT_ACCEPT,
  formatBytes,
  MAX_ATTACHMENTS_PER_MESSAGE,
  readFilesAsAttachments,
} from '@/lib/attachments';

interface AttachmentButtonProps {
  existingCount: number;
  disabled?: boolean;
  onAdd: (attachments: ChatAttachment[]) => void;
  onError: (message: string) => void;
  className?: string;
}

export function AttachmentButton({
  existingCount,
  disabled,
  onAdd,
  onError,
  className = '',
}: AttachmentButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (!fileList.length) return;
    const { attachments, errors } = await readFilesAsAttachments(fileList, existingCount);
    if (errors.length > 0) onError(errors[0]);
    if (attachments.length > 0) onAdd(attachments);
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={FILE_INPUT_ACCEPT}
        className="hidden"
        onChange={(e) => void handleChange(e)}
      />
      <button
        type="button"
        disabled={disabled || existingCount >= MAX_ATTACHMENTS_PER_MESSAGE}
        onClick={() => inputRef.current?.click()}
        title="پیوست تصویر، PDF یا فایل متنی/کد (یا Paste با Ctrl+V)"
        aria-label="پیوست تصویر یا فایل"
        className={`h-[44px] w-[44px] rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-45 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${className}`}
      >
        <Paperclip className="w-4 h-4" />
      </button>
    </>
  );
}

interface AttachmentPreviewStripProps {
  attachments: ChatAttachment[];
  onRemove: (id: string) => void;
}

export function AttachmentPreviewStrip({
  attachments,
  onRemove,
}: AttachmentPreviewStripProps) {
  if (attachments.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2 pb-2.5">
      {attachments.map((att) => (
        <div
          key={att.id}
          className="group relative flex items-center gap-2 rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] pr-2 pl-1.5 py-1.5 max-w-[220px]"
        >
          {att.kind === 'image' && att.data ? (
            <img
              src={`data:${att.mimeType};base64,${att.data}`}
              alt={att.name}
              className="w-9 h-9 rounded-md object-cover border border-slate-200 dark:border-[rgba(244,244,245,0.1)] shrink-0"
            />
          ) : att.kind === 'pdf' ? (
            <div className="w-9 h-9 rounded-md bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
          ) : (
            <div className="w-9 h-9 rounded-md bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-500 flex items-center justify-center shrink-0">
              <FileCode2 className="w-4 h-4" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div
              dir="ltr"
              className="text-[11px] font-medium text-slate-800 dark:text-slate-200 truncate text-right"
              title={att.name}
            >
              {att.name}
            </div>
            <div dir="ltr" className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums text-right">
              {formatBytes(att.size)}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onRemove(att.id)}
            aria-label={`حذف ${att.name}`}
            className="p-1 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-200/70 dark:hover:bg-white/[0.06] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

interface MessageAttachmentsProps {
  attachments?: ChatAttachment[];
  onDarkBubble?: boolean;
}

export function MessageAttachments({
  attachments,
  onDarkBubble = false,
}: MessageAttachmentsProps) {
  const [lightboxSrc, setLightboxSrc] = useState<{ src: string; name: string } | null>(null);

  useEffect(() => {
    if (!lightboxSrc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxSrc(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxSrc]);

  if (!attachments || attachments.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2 mb-2">
      {attachments.map((att) => {
        if (att.kind === 'image' && att.data) {
          const src = `data:${att.mimeType};base64,${att.data}`;
          return (
            <button
              key={att.id}
              type="button"
              onClick={() => setLightboxSrc({ src, name: att.name })}
              className="block rounded-lg overflow-hidden border border-white/25 cursor-zoom-in"
              title={att.name}
            >
              <img
                src={src}
                alt={att.name}
                className="max-h-44 max-w-[240px] object-cover block"
              />
            </button>
          );
        }

        return (
          <div
            key={att.id}
            className={`inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] max-w-[240px] ${
              onDarkBubble
                ? 'bg-white/15 text-white border border-white/20'
                : 'bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[rgba(244,244,245,0.1)]'
            }`}
          >
            {att.kind === 'pdf' ? (
              <FileText className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <FileCode2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span dir="ltr" className="truncate font-mono" title={att.name}>
              {att.name}
            </span>
            <span dir="ltr" className="opacity-75 shrink-0 tabular-nums">
              {formatBytes(att.size)}
            </span>
          </div>
        );
      })}

      {lightboxSrc && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setLightboxSrc(null)}
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            onClick={() => setLightboxSrc(null)}
            aria-label="بستن تصویر"
            className="absolute top-4 left-4 p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxSrc.src}
            alt={lightboxSrc.name}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] rounded-lg shadow-2xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
