'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ListPlus,
  Loader2,
  Save,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AISettings,
  ChatAttachment,
  ChatMessage,
  IdeaItem,
  PriorityLevel,
  ProjectData,
} from '@/types';
import { refineIdeaApi } from '@/lib/api';
import { extractFilesFromClipboard, readFilesAsAttachments } from '@/lib/attachments';
import { makeId } from '@/lib/storage';
import { CopyButton } from './CopyButton';
import { SafeMessageText } from './SafeMessageText';
import {
  AttachmentButton,
  AttachmentPreviewStrip,
  MessageAttachments,
} from './ChatAttachmentBar';

interface IdeaRefineDrawerProps {
  open: boolean;
  onClose: () => void;
  idea: IdeaItem | null;
  project: ProjectData;
  settings: AISettings;
  isLinkedToRoadmap: boolean;
  onSaveIdeaHistory: (ideaId: string, nextHistory: ChatMessage[]) => void;
  onApplyIdeaUpdate: (
    ideaId: string,
    patch: Partial<
      Pick<
        IdeaItem,
        'title' | 'description' | 'priority' | 'prompt' | 'targetFiles' | 'commitMessage'
      >
    >,
    nextHistory?: ChatMessage[]
  ) => void;
  onAddIdeaToRoadmap: (idea: IdeaItem) => void;
}

const PRIORITY_LABELS: Record<PriorityLevel, string> = {
  critical: 'بحرانی',
  high: 'بالا',
  medium: 'متوسط',
  low: 'بعداً',
};

export function IdeaRefineDrawer({
  open,
  onClose,
  idea,
  project,
  settings,
  isLinkedToRoadmap,
  onSaveIdeaHistory,
  onApplyIdeaUpdate,
  onAddIdeaToRoadmap,
}: IdeaRefineDrawerProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [promptOpen, setPromptOpen] = useState(true);

  // Manual prompt/metadata editing
  const [editPrompt, setEditPrompt] = useState('');
  const [editFiles, setEditFiles] = useState('');
  const [editCommit, setEditCommit] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const [pendingUpdate, setPendingUpdate] = useState<{
    title: string;
    description: string;
    priority: PriorityLevel;
    targetFiles: string[];
    commitMessage: string;
    prompt: string;
  } | null>(null);

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPendingUpdate(null);
    setError('');
    setInput('');
    setAttachments([]);
    setSavedNotice(false);
    if (idea) {
      setEditPrompt(idea.prompt || '');
      setEditFiles((idea.targetFiles || []).join(', '));
      setEditCommit(idea.commitMessage || '');
      setPromptOpen(true);
    }
  }, [idea?.id, idea?.prompt, idea?.targetFiles?.join(','), idea?.commitMessage]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [idea?.chatHistory?.length, loading, pendingUpdate]);

  if (!open || !idea) return null;

  const history = idea.chatHistory || [];
  const hasUnsavedPrompt =
    editPrompt.trim() !== (idea.prompt || '').trim() ||
    editCommit.trim() !== (idea.commitMessage || '').trim() ||
    editFiles.trim() !== (idea.targetFiles || []).join(', ').trim();

  const handleSavePromptDetails = () => {
    const targetFiles = editFiles
      .split(/[\n,،]+/)
      .map((f) => f.trim())
      .filter(Boolean);
    onApplyIdeaUpdate(idea.id, {
      prompt: editPrompt.trim(),
      targetFiles,
      commitMessage: editCommit.trim() || undefined,
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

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
      content: text || 'فایل‌های پیوست‌شده را برای این ایده بررسی کن.',
      createdAt: new Date().toISOString(),
      attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
    };
    const nextHistory = [...history, userMsg];
    onSaveIdeaHistory(idea.id, nextHistory);
    setLoading(true);

    try {
      const res = await refineIdeaApi({
        settings,
        projectName: project.name,
        repoId: project.repoId,
        repoMeta: project.repoMeta,
        ideas: project.ideas,
        goals: project.goals || [],
        ideaItems: project.ideaItems || [],
        roadmap: project.roadmap,
        review: project.review,
        idea,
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
      onSaveIdeaHistory(idea.id, [...nextHistory, aiMsg]);
      if (res.shouldUpdate && res.updatedIdea) {
        setPendingUpdate(res.updatedIdea);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ارتباط با هوش مصنوعی.');
    } finally {
      setLoading(false);
    }
  };

  const quickSuggestions = [
    'پرامپت کامل ساخت این ایده رو بنویس',
    'بررسی کن این ایده با پروژه فعلی سازگاره؟',
    'ایده رو بهتر، دقیق‌تر و ساده‌تر کن',
    'بک‌اند و دیتابیس این ایده رو طراحی کن',
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 w-full max-w-2xl h-full bg-white dark:bg-[#18181b] border-r border-slate-200 dark:border-[rgba(244,244,245,0.08)] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-[rgba(244,244,245,0.08)] shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span>گفتگو و پرامپت ایده</span>
              {typeof idea.number === 'number' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span dir="ltr" className="font-mono font-semibold text-amber-600 dark:text-amber-500">
                    #{idea.number}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>اولویت {PRIORITY_LABELS[idea.priority]}</span>
            </div>
            <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 mt-1 leading-snug">
              {idea.title}
            </h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onAddIdeaToRoadmap(idea)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                isLinkedToRoadmap
                  ? 'border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                  : 'bg-amber-500 hover:bg-amber-400 text-[#121214] font-semibold'
              }`}
            >
              <ListPlus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {isLinkedToRoadmap ? 'مرحله جدید در نقشه' : 'افزودن به نقشه راه'}
              </span>
              <span className="sm:hidden">به نقشه</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن"
              className="p-1.5 sm:p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 sm:py-5 space-y-4 sm:space-y-5">
          {/* Prompt & metadata collapsible editor */}
          <div className="rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-slate-50/70 dark:bg-white/[0.03] overflow-hidden">
            <button
              type="button"
              onClick={() => setPromptOpen((v) => !v)}
              className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-white/[0.06]/50 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>پرامپت و مشخصات فنی این ایده</span>
                {idea.prompt?.trim() ? (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    تنظیم‌شده
                  </span>
                ) : (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                    خالی
                  </span>
                )}
              </span>
              {promptOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>

            {promptOpen && (
              <div className="px-3.5 pb-3.5 pt-1 space-y-2.5 border-t border-slate-200/70 dark:border-[rgba(244,244,245,0.08)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    می‌توانی پرامپت را دستی بنویسی یا پایین از AI بخواهی آماده کند.
                  </span>
                  {editPrompt.trim() && <CopyButton text={editPrompt} label="کپی پرامپت" />}
                </div>
                <textarea
                  value={editPrompt}
                  onChange={(e) => setEditPrompt(e.target.value)}
                  rows={4}
                  dir="auto"
                  placeholder="پرامپت دقیق اجرای این ایده (فایل‌ها، بک‌اند، فرانت‌اند، امنیت و تست)..."
                  className="w-full rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-white dark:bg-[#121214] px-3 py-2 text-xs leading-6 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    value={editFiles}
                    onChange={(e) => setEditFiles(e.target.value)}
                    dir="ltr"
                    placeholder="Target files: src/app/..., src/components/..."
                    className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-white dark:bg-[#121214] px-2.5 py-1.5 text-[11px] font-mono text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <input
                    value={editCommit}
                    onChange={(e) => setEditCommit(e.target.value)}
                    dir="ltr"
                    placeholder="Commit: feat: add ..."
                    className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-white dark:bg-[#121214] px-2.5 py-1.5 text-[11px] font-mono text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    {savedNotice ? 'ذخیره شد.' : ''}
                  </span>
                  <button
                    type="button"
                    disabled={!hasUnsavedPrompt}
                    onClick={handleSavePromptDetails}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-45 text-white dark:text-slate-900 text-[11px] font-medium cursor-pointer"
                  >
                    <Save className="w-3 h-3" />
                    <span>ذخیره پرامپت</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {history.length === 0 && (
            <div className="space-y-3 py-2">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-7">
                درباره این ایده با هوش مصنوعی صحبت کن — به <strong className="font-medium text-slate-900 dark:text-slate-100">اهداف، نقشه راه، سایر ایده‌ها، وضعیت بک‌اند{project.repoId ? ' و کد واقعی ریپازیتوری' : ' (ساخت از صفر)'}</strong> دسترسی کامل دارد و می‌تواند ایده و پرامپتش را دقیق تنظیم کند.
              </p>
              <div className="flex flex-wrap gap-2">
                {quickSuggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void handleSend(s)}
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] text-slate-700 dark:text-slate-300 hover:border-amber-500/60 hover:text-amber-600 dark:hover:text-amber-400 transition-colors cursor-pointer"
                  >
                    {s}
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
                    dir="ltr"
                    className="mt-2 pt-2 border-t border-slate-200/70 dark:border-[rgba(244,244,245,0.08)] text-[11px] text-slate-500 dark:text-slate-400 font-mono"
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
              <span>در حال بررسی کامل پروژه و تنظیم ایده و پرامپت...</span>
            </div>
          )}

          {pendingUpdate && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/25 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                  نسخه پیشنهادی جدید ایده و پرامپت آماده است
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onApplyIdeaUpdate(idea.id, pendingUpdate, history);
                    setEditPrompt(pendingUpdate.prompt || '');
                    setEditFiles((pendingUpdate.targetFiles || []).join(', '));
                    setEditCommit(pendingUpdate.commitMessage || '');
                    setPendingUpdate(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>اعمال روی این ایده</span>
                </button>
              </div>
              <div className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">عنوان: </span>
                  <span className="font-medium">{pendingUpdate.title}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">توضیح: </span>
                  <span>{pendingUpdate.description}</span>
                </div>
                {pendingUpdate.commitMessage && (
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">پیام کامیت: </span>
                    <code dir="ltr" className="font-mono text-amber-700 dark:text-amber-400">
                      {pendingUpdate.commitMessage}
                    </code>
                  </div>
                )}
              </div>
              {pendingUpdate.prompt && (
                <pre
                  dir="auto"
                  className="p-3 rounded-lg bg-slate-950 text-slate-100 text-[11px] font-mono leading-5 overflow-x-auto max-h-48 whitespace-pre-wrap"
                >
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

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="px-4 sm:px-5 py-3.5 sm:py-4 border-t border-slate-200 dark:border-[rgba(244,244,245,0.08)] shrink-0"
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
              placeholder="درباره این ایده یا پرامپتش بنویس..."
              className="flex-1 resize-none rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] px-3 sm:px-3.5 py-2 sm:py-2.5 text-[13px] sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <button
              type="submit"
              disabled={loading || (!input.trim() && attachments.length === 0)}
              className="h-[46px] px-4 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-[#121214] font-semibold inline-flex items-center gap-1.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
