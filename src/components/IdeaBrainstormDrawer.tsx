'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Plus,
  Send,
  X,
} from 'lucide-react';
import type {
  AISettings,
  ChatAttachment,
  ChatMessage,
  IdeaEvaluation,
  PriorityLevel,
  ProjectData,
} from '@/types';
import { brainstormIdeaApi } from '@/lib/api';
import { extractFilesFromClipboard, readFilesAsAttachments } from '@/lib/attachments';
import { makeId } from '@/lib/storage';
import { SafeMessageText } from '@/components/SafeMessageText';
import {
  AttachmentButton,
  AttachmentPreviewStrip,
  MessageAttachments,
} from '@/components/ChatAttachmentBar';

interface IdeaBrainstormDrawerProps {
  open: boolean;
  initialDraft?: string;
  onClose: () => void;
  project: ProjectData;
  settings: AISettings;
  onAddIdea: (idea: {
    title: string;
    description: string;
    priority: PriorityLevel;
    prompt?: string;
    targetFiles?: string[];
    commitMessage?: string;
  }) => void;
}

const VERDICT_STYLES: Record<
  IdeaEvaluation['verdict'],
  { text: string; box: string }
> = {
  good: {
    text: 'text-emerald-700 dark:text-emerald-400',
    box: 'border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/25',
  },
  needs_refinement: {
    text: 'text-amber-700 dark:text-amber-400',
    box: 'border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/20',
  },
  risky: {
    text: 'text-red-700 dark:text-red-400',
    box: 'border-red-500/40 bg-red-50/70 dark:bg-red-950/25',
  },
};

export function IdeaBrainstormDrawer({
  open,
  initialDraft,
  onClose,
  project,
  settings,
  onAddIdea,
}: IdeaBrainstormDrawerProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [evaluation, setEvaluation] = useState<IdeaEvaluation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Editable finalized fields before adding
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDesc, setDraftDesc] = useState('');
  const [draftPriority, setDraftPriority] = useState<PriorityLevel>('medium');
  const [draftPrompt, setDraftPrompt] = useState('');
  const [draftTargetFiles, setDraftTargetFiles] = useState<string[]>([]);
  const [draftCommitMessage, setDraftCommitMessage] = useState('');
  const [addedNotice, setAddedNotice] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && initialDraft?.trim() && messages.length === 0) {
      setInput(initialDraft.trim());
    }
  }, [open, initialDraft, messages.length]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading, evaluation]);

  if (!open) return null;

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
    setAddedNotice(false);
    setInput('');
    if (!customText) setAttachments([]);

    const userMsg: ChatMessage = {
      id: makeId('bmsg'),
      role: 'user',
      content: text || 'ایده یا طرح پیوست‌شده را بررسی کن.',
      createdAt: new Date().toISOString(),
      attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setLoading(true);

    try {
      const res = await brainstormIdeaApi({
        settings,
        projectName: project.name,
        ideas: project.ideas,
        goals: project.goals || [],
        ideaItems: project.ideaItems || [],
        roadmap: project.roadmap,
        review: project.review,
        repoMeta: project.repoMeta,
        repoId: project.repoId,
        history: nextHistory.map((m) => ({
          role: m.role,
          content: m.content,
          attachments: m.attachments,
        })),
      });

      const aiMsg: ChatMessage = {
        id: makeId('bmsg'),
        role: 'assistant',
        content: res.reply,
        createdAt: new Date().toISOString(),
        referencedFiles: res.referencedFiles,
      };
      setMessages([...nextHistory, aiMsg]);
      setEvaluation(res.evaluation);

      if (res.evaluation.suggestedIdea) {
        setDraftTitle(res.evaluation.suggestedIdea.title);
        setDraftDesc(res.evaluation.suggestedIdea.description);
        setDraftPriority(res.evaluation.suggestedIdea.priority);
        setDraftPrompt(res.evaluation.suggestedIdea.prompt || '');
        setDraftTargetFiles(res.evaluation.suggestedIdea.targetFiles || []);
        setDraftCommitMessage(res.evaluation.suggestedIdea.commitMessage || '');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در بررسی ایده.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmAdd = () => {
    const title = draftTitle.trim();
    if (!title) return;
    onAddIdea({
      title,
      description: draftDesc.trim(),
      priority: draftPriority,
      prompt: draftPrompt.trim() || undefined,
      targetFiles: draftTargetFiles.length > 0 ? draftTargetFiles : undefined,
      commitMessage: draftCommitMessage.trim() || undefined,
    });
    setAddedNotice(true);
    setEvaluation(null);
    setMessages([]);
    setDraftTitle('');
    setDraftDesc('');
    setDraftPriority('medium');
    setDraftPrompt('');
    setDraftTargetFiles([]);
    setDraftCommitMessage('');
    onClose();
  };

  const handleReset = () => {
    setMessages([]);
    setAttachments([]);
    setEvaluation(null);
    setError('');
    setDraftTitle('');
    setDraftDesc('');
    setDraftPriority('medium');
    setDraftPrompt('');
    setDraftTargetFiles([]);
    setDraftCommitMessage('');
    setAddedNotice(false);
  };

  const quickExamples = [
    'می‌خوام سیستم اشتراک ماهانه و فروش دوره اضافه کنم، به نظرت الان درسته؟',
    'اگر ورود با گوگل و حساب کاربری بزارم چقدر کار می‌بره و چه ریسکی داره؟',
    'می‌خوام یک بخش وبلاگ برای جذب کاربر از گوگل اضافه کنم',
  ];

  const verdictStyle = evaluation ? VERDICT_STYLES[evaluation.verdict] : null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 w-full max-w-2xl h-full bg-white dark:bg-[#18181b] border-r border-slate-200 dark:border-[rgba(244,244,245,0.08)] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-[rgba(244,244,245,0.08)] shrink-0">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              بررسی تخصصی قبل از ثبت ایده · {project.name}
            </div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-1">
              هم‌فکری و ارزیابی ایده جدید با هوش مصنوعی
            </h2>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleReset}
                className="px-2.5 py-1.5 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
              >
                گفتگوی جدید
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {messages.length === 0 && (
            <div className="space-y-4 py-4">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-7">
                ایده‌ات را قبل از اینکه وارد لیست ایده‌ها شود اینجا مطرح کن. هوش مصنوعی از هر لحاظ بررسی‌اش می‌کند: <strong className="font-medium text-slate-900 dark:text-slate-100">ارزش برای کاربر، سازگاری با کد واقعی ریپازیتوری، ریسک و هزینه</strong> — و فقط وقتی پخته و منطقی شد با یک کلیک به لیست ایده‌هایت اضافه می‌شود.
              </p>
              <div className="flex flex-col gap-2">
                {quickExamples.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => void handleSend(ex)}
                    className="text-right px-3.5 py-2.5 text-xs rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] text-slate-700 dark:text-slate-300 hover:border-amber-500/60 hover:text-amber-600 dark:hover:text-amber-400 transition-colors cursor-pointer leading-6"
                  >
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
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
                    className="mt-2 pt-2 border-t border-slate-200/70 dark:border-[rgba(244,244,245,0.08)] text-[11px] font-mono text-slate-500 dark:text-slate-400"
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
              <span>در حال بررسی ایده از نظر محصول، کد واقعی و ریسک‌ها...</span>
            </div>
          )}

          {/* Structured multi-angle evaluation card */}
          {evaluation && verdictStyle && (
            <div className={`rounded-xl border p-4 space-y-4 ${verdictStyle.box}`}>
              <div className="flex items-center justify-between gap-2">
                <div className={`inline-flex items-center gap-1.5 text-sm font-semibold ${verdictStyle.text}`}>
                  {evaluation.verdict === 'good' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span>نتیجه بررسی: {evaluation.verdictLabel}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 text-xs text-slate-700 dark:text-slate-200 leading-6">
                {evaluation.valueAnalysis && (
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">ارزش محصولی: </span>
                    <span>{evaluation.valueAnalysis}</span>
                  </div>
                )}
                {evaluation.technicalFit && (
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">سازگاری فنی با ریپازیتوری: </span>
                    <span>{evaluation.technicalFit}</span>
                  </div>
                )}
                {evaluation.risksAndCosts && (
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">ریسک‌ها و هزینه‌ها: </span>
                    <span>{evaluation.risksAndCosts}</span>
                  </div>
                )}
                {evaluation.recommendation && (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-[rgba(244,244,245,0.1)]/60">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">جمع‌بندی: </span>
                    <span>{evaluation.recommendation}</span>
                  </div>
                )}
              </div>

              {evaluation.suggestedIdea && (
                <div className="pt-3 border-t border-slate-200/80 dark:border-[rgba(244,244,245,0.1)]/70 space-y-2.5">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {evaluation.readyToAdd
                      ? 'این ایده تأیید شد — در صورت تمایل ویرایش کن و به لیست ایده‌ها اضافه کن:'
                      : 'اگر می‌خواهی نسخه اصلاح‌شده را همین الان ثبت کنی (یا باز هم در موردش حرف بزن):'}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      placeholder="عنوان نهایی ایده"
                      className="flex-1 rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-white dark:bg-[#121214] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <select
                      value={draftPriority}
                      onChange={(e) => setDraftPriority(e.target.value as PriorityLevel)}
                      aria-label="اولویت نهایی ایده"
                      className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-white dark:bg-[#121214] px-2.5 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    >
                      <option value="critical">بحرانی</option>
                      <option value="high">بالا</option>
                      <option value="medium">متوسط</option>
                      <option value="low">بعداً</option>
                    </select>
                  </div>
                  <input
                    value={draftDesc}
                    onChange={(e) => setDraftDesc(e.target.value)}
                    placeholder="توضیح نهایی ایده"
                    className="w-full rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-white dark:bg-[#121214] px-3 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      پرامپت آماده اجرا برای این ایده (اختیاری — قابل ویرایش بعد از ثبت):
                    </label>
                    <textarea
                      value={draftPrompt}
                      onChange={(e) => setDraftPrompt(e.target.value)}
                      rows={3}
                      dir="auto"
                      placeholder="پرامپت ساخت ایده که توسط هوش مصنوعی تنظیم شده است..."
                      className="w-full rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-white dark:bg-[#121214] px-3 py-2 text-xs leading-6 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!draftTitle.trim()}
                    onClick={handleConfirmAdd}
                    className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium text-white cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                      evaluation.verdict === 'good'
                        ? 'bg-emerald-600 hover:bg-emerald-500'
                        : 'bg-slate-900 dark:bg-slate-100 dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {evaluation.readyToAdd
                        ? 'تأیید و افزودن به لیست ایده‌ها'
                        : 'افزودن به ایده‌ها با همین مشخصات'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {addedNotice && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/25 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
              ایده به لیست اضافه شد.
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
              placeholder="ایده‌ات را توضیح بده یا تصویر/طرح/PDF بفرست تا از هر لحاظ چکش کنم..."
              className="flex-1 resize-none rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <button
              type="submit"
              disabled={loading || (!input.trim() && attachments.length === 0)}
              className="h-[46px] px-4 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-[#121214] font-semibold inline-flex items-center gap-1.5 text-sm font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>بررسی</span>
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
