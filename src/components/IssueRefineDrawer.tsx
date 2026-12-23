'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, Send, X } from 'lucide-react';
import type { AISettings, ChatAttachment, ChatMessage, IssueItem, PriorityLevel } from '@/types';
import { refineIssueApi } from '@/lib/api';
import { extractFilesFromClipboard, readFilesAsAttachments } from '@/lib/attachments';
import { makeId } from '@/lib/storage';
import { CopyButton } from '@/components/CopyButton';
import { SafeMessageText } from '@/components/SafeMessageText';
import {
  AttachmentButton,
  AttachmentPreviewStrip,
  MessageAttachments,
} from '@/components/ChatAttachmentBar';

interface IssueRefineDrawerProps {
  open: boolean;
  onClose: () => void;
  issue: IssueItem | null;
  repoId?: string;
  ideas: string;
  settings: AISettings;
  onApplyIssueUpdate: (
    issueId: string,
    patch: Partial<
      Pick<
        IssueItem,
        | 'title'
        | 'severity'
        | 'category'
        | 'whyProblem'
        | 'solution'
        | 'targetFiles'
        | 'prompt'
        | 'commitMessage'
      >
    >,
    nextHistory: ChatMessage[]
  ) => void;
  onSaveIssueHistory: (issueId: string, nextHistory: ChatMessage[]) => void;
}

const SEVERITY_LABELS: Record<PriorityLevel, string> = {
  critical: 'بحرانی',
  high: 'بالا',
  medium: 'متوسط',
  low: 'کم',
};

export function IssueRefineDrawer({
  open,
  onClose,
  issue,
  repoId,
  ideas,
  settings,
  onApplyIssueUpdate,
  onSaveIssueHistory,
}: IssueRefineDrawerProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pendingUpdate, setPendingUpdate] = useState<Partial<IssueItem> | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPendingUpdate(null);
    setError('');
    setInput('');
    setAttachments([]);
  }, [issue?.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [issue?.chatHistory?.length, loading, pendingUpdate]);

  if (!open || !issue) return null;

  const history = issue.chatHistory || [];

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

  const handleSend = async (customText?: string) => {
    const text = (customText ?? input).trim();
    const currentAttachments = customText ? [] : attachments;
    if ((!text && currentAttachments.length === 0) || loading) return;
    setError('');
    setInput('');
    if (!customText) setAttachments([]);

    const userMsg: ChatMessage = {
      id: makeId('imsg'),
      role: 'user',
      content: text || 'فایل‌های پیوست‌شده را برای این ایراد بررسی کن.',
      createdAt: new Date().toISOString(),
      attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
    };
    const nextHistory = [...history, userMsg];
    onSaveIssueHistory(issue.id, nextHistory);
    setLoading(true);

    try {
      const res = await refineIssueApi({
        settings,
        repoId,
        ideas,
        issue,
        history: nextHistory.map((m) => ({
          role: m.role,
          content: m.content,
          attachments: m.attachments,
        })),
      });
      const aiMsg: ChatMessage = {
        id: makeId('imsg'),
        role: 'assistant',
        content: res.reply,
        createdAt: new Date().toISOString(),
        referencedFiles: res.referencedFiles,
      };
      onSaveIssueHistory(issue.id, [...nextHistory, aiMsg]);
      if (res.shouldUpdate && res.updatedIssue) {
        setPendingUpdate(res.updatedIssue);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ارتباط با هوش مصنوعی.');
    } finally {
      setLoading(false);
    }
  };

  const quickPrompts = [
    'این ایراد را با مثال واقعی ساده توضیح بده',
    'راه‌حل کم‌ریسک‌تر و سریع‌تر پیشنهاد بده',
    'پرامپت این ایراد را دقیق‌تر و مرحله‌به‌مرحله بازنویسی کن',
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 w-full max-w-2xl h-full bg-white dark:bg-[#18181b] border-r border-slate-200 dark:border-[rgba(244,244,245,0.08)] flex flex-col">
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-[rgba(244,244,245,0.08)] shrink-0">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              گفتگو درباره ایراد · {issue.category} · اهمیت {SEVERITY_LABELS[issue.severity]}
            </div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-1 leading-snug">
              {issue.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          <div className="pb-4 border-b border-slate-200 dark:border-[rgba(244,244,245,0.08)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                خلاصه ایراد و پرامپت فعلی
              </span>
              <CopyButton text={issue.prompt} label="کپی پرامپت" />
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-6">
              {issue.whyProblem}
            </p>
          </div>

          {history.length === 0 && (
            <div className="space-y-3 py-3">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-7">
                هر سؤالی درباره این ایراد داری بپرس یا بگو چطور می‌خواهی راه‌حل، پرامپت و کامیتش تغییر کند.
              </p>
              <div className="flex flex-wrap gap-2">
                {quickPrompts.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleSend(q)}
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] text-slate-700 dark:text-slate-300 hover:border-amber-500/60 hover:text-amber-600 dark:hover:text-amber-400 transition-colors cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {history.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-start' : 'items-end'}`}
            >
              <div
                className={`max-w-[92%] rounded-xl px-4 py-3 ${
                  msg.role === 'user'
                    ? 'bg-amber-500 text-[#121214] font-semibold'
                    : 'bg-slate-50 dark:bg-[#121214] border border-slate-200 dark:border-[rgba(244,244,245,0.08)] text-slate-800 dark:text-slate-100'
                }`}
              >
                {msg.role === 'user' ? (
                  <>
                    <MessageAttachments attachments={msg.attachments} onDarkBubble />
                    <p className="text-sm leading-7 whitespace-pre-wrap">{msg.content}</p>
                  </>
                ) : (
                  <SafeMessageText text={msg.content} />
                )}
                {msg.referencedFiles && msg.referencedFiles.length > 0 && (
                  <div
                    className="mt-2 pt-2 border-t border-slate-200/70 dark:border-[rgba(244,244,245,0.08)] text-[11px] text-slate-500 dark:text-slate-400 font-mono"
                    dir="ltr"
                  >
                    Ref: {msg.referencedFiles.slice(0, 4).join(', ')}
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
              <span>در حال بررسی فایل‌های مرتبط و آماده‌سازی پاسخ...</span>
            </div>
          )}

          {pendingUpdate && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/25 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                  پیشنهاد اصلاح‌شده آماده است
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onApplyIssueUpdate(
                      issue.id,
                      {
                        title: pendingUpdate.title ?? issue.title,
                        severity: pendingUpdate.severity ?? issue.severity,
                        category: pendingUpdate.category ?? issue.category,
                        whyProblem: pendingUpdate.whyProblem ?? issue.whyProblem,
                        solution: pendingUpdate.solution ?? issue.solution,
                        targetFiles: Array.isArray(pendingUpdate.targetFiles)
                          ? pendingUpdate.targetFiles
                          : issue.targetFiles,
                        prompt: pendingUpdate.prompt ?? issue.prompt,
                        commitMessage: pendingUpdate.commitMessage ?? issue.commitMessage,
                      },
                      history
                    );
                    setPendingUpdate(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>اعمال روی این ایراد</span>
                </button>
              </div>
              <div className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
                {pendingUpdate.solution && (
                  <p className="leading-6">
                    <span className="text-slate-500 dark:text-slate-400">راه‌حل: </span>
                    {pendingUpdate.solution}
                  </p>
                )}
                {pendingUpdate.commitMessage && (
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">کامیت: </span>
                    <code dir="ltr" className="font-mono text-amber-700 dark:text-amber-400">
                      {pendingUpdate.commitMessage}
                    </code>
                  </div>
                )}
              </div>
              {pendingUpdate.prompt && (
                <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 text-[11px] leading-6 overflow-x-auto max-h-48 whitespace-pre-wrap font-sans">
                  {pendingUpdate.prompt}
                </pre>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="px-5 py-4 border-t border-slate-200 dark:border-[rgba(244,244,245,0.08)] shrink-0"
        >
          <AttachmentPreviewStrip
            attachments={attachments}
            onRemove={(id) => setAttachments((prev) => prev.filter((a) => a.id !== id))}
          />
          <div className="flex items-end gap-2">
            <AttachmentButton
              existingCount={attachments.length}
              disabled={loading}
              onAdd={(next) => setAttachments((prev) => [...prev, ...next])}
              onError={(msg) => setError(msg)}
            />
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={(e) => void handlePaste(e)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              rows={2}
              placeholder="درباره این مشکل بپرس یا اسکرین‌شات/لاگ بفرست..."
              className="flex-1 resize-none rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <button
              type="submit"
              disabled={loading || (!input.trim() && attachments.length === 0)}
              className="h-[46px] px-4 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-[#121214] font-semibold inline-flex items-center gap-1.5 text-sm font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>ارسال</span>
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
