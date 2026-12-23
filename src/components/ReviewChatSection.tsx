'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import type {
  AISettings,
  ChatAttachment,
  ChatMessage,
  ProjectData,
} from '@/types';
import { chatWithReviewApi, type SuggestedReviewIssue } from '@/lib/api';
import { extractFilesFromClipboard, readFilesAsAttachments } from '@/lib/attachments';
import { makeId } from '@/lib/storage';
import { SafeMessageText } from '@/components/SafeMessageText';
import { CopyButton } from '@/components/CopyButton';
import {
  AttachmentButton,
  AttachmentPreviewStrip,
  MessageAttachments,
} from '@/components/ChatAttachmentBar';

interface ReviewChatSectionProps {
  project: ProjectData;
  settings: AISettings;
  onUpdateReviewChat: (messages: ChatMessage[]) => void;
  onAddIssue: (issue: SuggestedReviewIssue) => void;
}

const REVIEW_QUICK_PROMPTS = [
  'امنیت کل پروژه و مسیرهای API را سخت‌گیرانه نقد کن',
  'مهم‌ترین باگ‌های پنهان و خطاهای احتمالی پروژه چیست؟',
  'کیفیت تجربه کاربری (UX)، واکنش‌گرایی موبایل و دسترسی‌پذیری را بررسی کن',
  'کدام فایل‌ها یا بخش‌ها از نظر پرفورمنس و نگهداری نیاز به اصلاح دارند؟',
];

export function ReviewChatSection({
  project,
  settings,
  onUpdateReviewChat,
  onAddIssue,
}: ReviewChatSectionProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pendingIssues, setPendingIssues] = useState<Record<string, SuggestedReviewIssue>>({});
  const [addedIssueMsgIds, setAddedIssueMsgIds] = useState<Record<string, boolean>>({});
  const endRef = useRef<HTMLDivElement>(null);

  const messages = project.review?.chatHistory || [];
  const existingIssueTitles = new Set(
    (project.review?.issues || []).map((i) => i.title.trim().toLowerCase())
  );

  useEffect(() => {
    if (messages.length > 0 || loading) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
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

    const userMsg: ChatMessage = {
      id: makeId('rmsg'),
      role: 'user',
      content: text || 'فایل‌های پیوست‌شده را نقد و بررسی کن.',
      createdAt: new Date().toISOString(),
      attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
    };

    const nextHistory = [...messages, userMsg];
    onUpdateReviewChat(nextHistory);
    setLoading(true);

    try {
      const res = await chatWithReviewApi({
        settings,
        projectName: project.name,
        ideas: project.ideas,
        ideaItems: project.ideaItems,
        review: project.review,
        lastSyncReport: project.lastSyncReport,
        repoId: project.repoId,
        roadmap: project.roadmap,
        history: nextHistory,
      });

      const assistantMsg: ChatMessage = {
        id: makeId('rmsg'),
        role: 'assistant',
        content: res.reply,
        createdAt: new Date().toISOString(),
        referencedFiles: res.referencedFiles,
      };
      onUpdateReviewChat([...nextHistory, assistantMsg]);

      if (res.suggestedIssue) {
        setPendingIssues((prev) => ({ ...prev, [assistantMsg.id]: res.suggestedIssue! }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در دریافت پاسخ از هوش مصنوعی.');
    } finally {
      setLoading(false);
    }
  };

  const handleAddSuggestedIssue = (msgId: string, issue: SuggestedReviewIssue) => {
    onAddIssue(issue);
    setAddedIssueMsgIds((prev) => ({ ...prev, [msgId]: true }));
  };

  return (
    <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-[#00d294] shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              گفتگوی آزاد نقد و بررسی با هوش مصنوعی
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            هر فایل، قابلیت، امنیت، UX یا بخش دلخواه دیگری را بگو تا دقیق از روی آخرین نسخه پروژه نقد و بررسی شود.
            {project.repoMeta ? ` (${project.repoMeta.owner}/${project.repoMeta.repo})` : ''}
          </p>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onUpdateReviewChat([]);
              setPendingIssues({});
              setAddedIssueMsgIds({});
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>پاک کردن گفتگو</span>
          </button>
        )}
      </div>

      {/* Messages area */}
      <div className="px-5 py-4 max-h-[520px] min-h-[200px] overflow-y-auto space-y-4">
        {messages.length === 0 && (
          <div className="space-y-3 py-2">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              می‌توانی مستقیماً اسم یک فایل، بخش یا موضوع دلخواه را بنویسی، اسکرین‌شات بفرستی یا یکی از بررسی‌های آماده را انتخاب کنی:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {REVIEW_QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={loading}
                  onClick={() => void sendMessage(prompt)}
                  className="text-right p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] text-xs text-slate-700 dark:text-slate-200 hover:border-[#00d294]/60 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          const suggested = !isUser ? pendingIssues[msg.id] : undefined;
          const alreadyAdded =
            Boolean(suggested) &&
            (addedIssueMsgIds[msg.id] ||
              existingIssueTitles.has(suggested!.title.trim().toLowerCase()));

          return (
            <div key={msg.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-7 space-y-2.5 ${
                  isUser
                    ? 'bg-emerald-600 dark:bg-[#00d294] text-white dark:text-[#09090b] font-semibold rounded-br-sm'
                    : 'bg-slate-50 dark:bg-[#09090b]/80 border border-slate-200 dark:border-white/[0.08] text-slate-800 dark:text-slate-200 rounded-bl-sm'
                }`}
              >
                {msg.attachments && msg.attachments.length > 0 && (
                  <MessageAttachments attachments={msg.attachments} onDarkBubble={isUser} />
                )}

                {isUser ? (
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                ) : (
                  <SafeMessageText text={msg.content} />
                )}

                {!isUser && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {msg.referencedFiles && msg.referencedFiles.length > 0
                        ? `بررسی‌شده روی ${msg.referencedFiles.length} فایل واقعی پروژه`
                        : 'پاسخ بر اساس اطلاعات فعلی پروژه'}
                    </span>
                    <CopyButton text={msg.content} label="کپی پاسخ" />
                  </div>
                )}

                {!isUser && suggested && (
                  <div className="rounded-xl border border-amber-500/30 bg-emerald-50/70 dark:bg-[#00d294]/[0.08] p-3 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-[11px] font-medium text-emerald-700 dark:text-[#00d294]">
                          ایراد پیشنهادی برای ثبت در لیست ({suggested.category})
                        </div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {suggested.title}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={alreadyAdded}
                        onClick={() => handleAddSuggestedIssue(msg.id, suggested)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 disabled:bg-emerald-600 disabled:opacity-90 text-white dark:text-[#09090b] font-semibold text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {alreadyAdded ? (
                          <>
                            <Check className="w-3 h-3" />
                            <span>ثبت شد</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3 h-3" />
                            <span>افزودن به ایرادات</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {loading && (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm bg-slate-50 dark:bg-[#09090b]/80 border border-slate-200 dark:border-white/[0.08] px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />
              <span>در حال بررسی آخرین کد پروژه و تحلیل پاسخ...</span>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <div className="px-3.5 sm:px-5 py-3 sm:py-3.5 border-t border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#09090b]/40 space-y-2">
        {error && (
          <div className="text-xs text-red-600 dark:text-red-400">{error}</div>
        )}

        <AttachmentPreviewStrip
          attachments={attachments}
          onRemove={(id) => setAttachments((prev) => prev.filter((a) => a.id !== id))}
        />

        <div className="flex items-end gap-1.5 sm:gap-2">
          <AttachmentButton
            existingCount={attachments.length}
            disabled={loading}
            onAdd={(next) => setAttachments((prev) => [...prev, ...next])}
            onError={setError}
          />
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage();
              }
            }}
            rows={1}
            placeholder="فایل یا بخش موردنظر برای نقد را بنویس..."
            className="flex-1 min-h-[44px] max-h-32 resize-none rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#09090b] px-3 sm:px-3.5 py-2.5 text-[13px] sm:text-sm leading-5 sm:leading-6 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
          />
          <button
            type="button"
            disabled={loading || (!input.trim() && attachments.length === 0)}
            onClick={() => void sendMessage()}
            aria-label="ارسال درخواست نقد"
            className="inline-flex items-center justify-center gap-1.5 h-[44px] w-[44px] sm:w-auto px-0 sm:px-4 rounded-xl bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 disabled:opacity-50 text-white dark:text-[#09090b] font-semibold text-[13px] sm:text-sm font-medium cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">بررسی</span>
          </button>
        </div>
      </div>
    </section>
  );
}
