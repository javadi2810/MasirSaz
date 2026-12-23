'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, MessageSquare, Send, Trash2, X } from 'lucide-react';
import type {
  AISettings,
  ChatAttachment,
  ChatMessage,
  ProjectData,
} from '@/types';
import { chatWithMonetizationApi } from '@/lib/api';
import { extractFilesFromClipboard, readFilesAsAttachments } from '@/lib/attachments';
import { makeId } from '@/lib/storage';
import { SafeMessageText } from '@/components/SafeMessageText';
import {
  AttachmentButton,
  AttachmentPreviewStrip,
  MessageAttachments,
} from '@/components/ChatAttachmentBar';

interface MonetizationChatSectionProps {
  project: ProjectData;
  settings: AISettings;
  focusTopic: string;
  draftSeed: { id: number; text: string } | null;
  onClearFocusTopic: () => void;
  onUpdateChat: (messages: ChatMessage[]) => void;
}

const QUICK_PROMPTS = [
  'کدام ایده من بیشترین ریسک را دارد و بهتر است حذف یا عوض شود؟',
  'سریع‌ترین راه برای گرفتن اولین مشتری پرداخت‌کننده از همین سایت چیست؟',
  'چه مدل قیمت‌گذاری (اشتراک، فریمیوم یا پکیج) برای این پروژه مناسب‌تر است؟',
  'چطور یک وب‌سایت عادی را با کمترین تغییر به یک محصول درآمدزا تبدیل کنم؟',
];

export function MonetizationChatSection({
  project,
  settings,
  focusTopic,
  draftSeed,
  onClearFocusTopic,
  onUpdateChat,
}: MonetizationChatSectionProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const messages = project.review?.monetizationChatHistory || [];

  useEffect(() => {
    if (!draftSeed) return;
    setInput(draftSeed.text);
    textareaRef.current?.focus();
  }, [draftSeed]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = extractFilesFromClipboard(e.clipboardData);
    if (pasted.length === 0) return;
    e.preventDefault();
    const { attachments: nextAtts, errors } = await readFilesAsAttachments(
      pasted,
      attachments.length
    );
    if (errors.length > 0) setError(errors[0]);
    if (nextAtts.length > 0) setAttachments((prev) => [...prev, ...nextAtts]);
  };

  const sendMessage = async (customText?: string) => {
    const text = (customText ?? input).trim();
    const currentAttachments = customText ? [] : attachments;
    if ((!text && currentAttachments.length === 0) || loading) return;

    setError('');
    setInput('');
    if (!customText) setAttachments([]);

    const displayContent = focusTopic
      ? `[بخش: ${focusTopic}]\n${text || 'فایل‌های پیوست‌شده را تحلیل کن.'}`
      : text || 'فایل‌های پیوست‌شده را تحلیل کن.';

    const userMsg: ChatMessage = {
      id: makeId('mmsg'),
      role: 'user',
      content: displayContent,
      createdAt: new Date().toISOString(),
      attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
    };

    const nextHistory = [...messages, userMsg];
    onUpdateChat(nextHistory);
    setLoading(true);

    try {
      const res = await chatWithMonetizationApi({
        settings,
        projectName: project.name,
        ideas: project.ideas,
        ideaItems: project.ideaItems,
        roadmap: project.roadmap,
        review: project.review,
        repoId: project.repoId,
        focusTopic,
        history: nextHistory,
      });

      const assistantMsg: ChatMessage = {
        id: makeId('mmsg'),
        role: 'assistant',
        content: res.reply,
        createdAt: new Date().toISOString(),
        referencedFiles: res.referencedFiles,
      };
      onUpdateChat([...nextHistory, assistantMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ارسال پیام.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      id="monetization-chat-section"
      className="rounded-2xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white dark:bg-[#18181b] overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-slate-200 dark:border-[rgba(244,244,245,0.08)] flex flex-wrap items-center justify-between gap-3 bg-slate-50/60 dark:bg-[#121214]/40">
        <div className="flex items-center gap-2.5 min-w-0">
          <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              گفتگوی تخصصی درباره درآمدزایی و ایده‌ها
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              درباره هر کدام از بخش‌های بالا (مدل درآمد، قیمت‌گذاری، ریسک ایده‌ها، نقشه اقدام یا ایده‌های جدید) مستقیم سؤال بپرس.
            </p>
          </div>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onUpdateChat([]);
              onClearFocusTopic();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>پاک کردن گفتگو</span>
          </button>
        )}
      </div>

      <div className="p-4 sm:p-5 space-y-4">
        {messages.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => void sendMessage(q)}
                className="text-right rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-slate-50/70 dark:bg-[#121214]/40 hover:border-emerald-400 dark:hover:border-emerald-700 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 transition-colors cursor-pointer leading-6"
              >
                {q}
              </button>
            ))}
          </div>
        ) : (
          <div className="max-h-[460px] overflow-y-auto space-y-3 pl-1">
            {messages.map((m) => {
              const isUser = m.role === 'user';
              return (
                <div
                  key={m.id}
                  className={`flex ${isUser ? 'justify-start' : 'justify-end'}`}
                >
                  <div
                    className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3 space-y-2 text-sm leading-7 ${
                      isUser
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                        : 'bg-slate-100 dark:bg-[#121214] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-[rgba(244,244,245,0.08)]'
                    }`}
                  >
                    {m.attachments && m.attachments.length > 0 && (
                      <MessageAttachments attachments={m.attachments} />
                    )}
                    <SafeMessageText text={m.content} />
                  </div>
                </div>
              );
            })}
            {loading && (
              <div className="flex justify-end">
                <div className="rounded-2xl px-4 py-3 bg-slate-100 dark:bg-[#121214] border border-slate-200 dark:border-[rgba(244,244,245,0.08)] text-xs text-slate-500 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                  <span>در حال بررسی کد، ایده‌ها و استراتژی درآمدزایی...</span>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-[rgba(244,244,245,0.08)]">
          {focusTopic && (
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-emerald-500/12 border border-emerald-500/30 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 max-w-full">
              <span className="truncate">تمرکز گفتگو: {focusTopic}</span>
              <button
                type="button"
                onClick={onClearFocusTopic}
                aria-label="حذف تمرکز گفتگو"
                className="p-0.5 hover:text-red-500 cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {attachments.length > 0 && (
            <AttachmentPreviewStrip
              attachments={attachments}
              onRemove={(id) => setAttachments((prev) => prev.filter((a) => a.id !== id))}
            />
          )}

          <div className="flex items-end gap-2">
            <AttachmentButton
              existingCount={attachments.length}
              disabled={loading}
              onAdd={(added) => setAttachments((prev) => [...prev, ...added])}
              onError={setError}
            />
            <textarea
              ref={textareaRef}
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={handlePaste}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder={
                focusTopic
                  ? `سؤالت درباره «${focusTopic}» را بنویس...`
                  : 'سؤالت درباره درآمدزایی، قیمت‌گذاری، ریسک ایده‌ها یا مشتری اولیه را بنویس...'
              }
              className="flex-1 rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none leading-6"
            />
            <button
              type="button"
              disabled={loading || (!input.trim() && attachments.length === 0)}
              onClick={() => void sendMessage()}
              className="inline-flex items-center justify-center gap-1.5 h-[46px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-medium cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">ارسال</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
