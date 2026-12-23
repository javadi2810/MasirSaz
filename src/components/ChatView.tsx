'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw, Send, Trash2 } from 'lucide-react';
import type { AISettings, ChatAttachment, ChatMessage, ProjectData } from '@/types';
import { chatWithProjectApi } from '@/lib/api';
import { extractFilesFromClipboard, readFilesAsAttachments } from '@/lib/attachments';
import { makeId } from '@/lib/storage';
import { SafeMessageText } from '@/components/SafeMessageText';
import { SectionHelpButton } from '@/components/SectionHelpButton';
import {
  AttachmentButton,
  AttachmentPreviewStrip,
  MessageAttachments,
} from '@/components/ChatAttachmentBar';

interface ChatViewProps {
  project: ProjectData;
  settings: AISettings;
  onUpdateChatHistory: (messages: ChatMessage[]) => void;
  onGoToIdeas: () => void;
}

export function ChatView({
  project,
  settings,
  onUpdateChatHistory,
  onGoToIdeas,
}: ChatViewProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [project.chatHistory.length, loading]);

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
      id: makeId('msg'),
      role: 'user',
      content: text || 'فایل‌های پیوست‌شده را بررسی کن.',
      createdAt: new Date().toISOString(),
      attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
    };
    const nextHistory = [...project.chatHistory, userMsg];
    onUpdateChatHistory(nextHistory);
    setLoading(true);

    try {
      const res = await chatWithProjectApi({
        settings,
        projectName: project.name,
        ideas: project.ideas,
        goals: project.goals || [],
        ideaItems: project.ideaItems,
        review: project.review,
        repoMeta: project.repoMeta,
        lastSyncReport: project.lastSyncReport,
        repoId: project.repoId,
        roadmap: project.roadmap,
        history: nextHistory,
      });

      const assistantMsg: ChatMessage = {
        id: makeId('msg'),
        role: 'assistant',
        content: res.reply,
        createdAt: new Date().toISOString(),
        referencedFiles: res.referencedFiles,
      };
      onUpdateChatHistory([...nextHistory, assistantMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در دریافت پاسخ از هوش مصنوعی.');
    } finally {
      setLoading(false);
    }
  };

  const quickPrompts = [
    'بر اساس نقشه راه، مهم‌ترین کار امروز چیه؟',
    'ساختار فایل‌های ریپازیتوری را خلاصه تحلیل کن',
    'کدام بخش پروژه الان بیشترین ریسک یا باگ را دارد؟',
    'برای مرحله بعدی یک پیام کامیت مناسب پیشنهاد بده',
  ];

  return (
    <div className="flex flex-col h-[calc(100dvh-120px)] sm:h-[calc(100dvh-152px)] lg:h-[calc(100dvh-108px)] min-h-[340px] max-w-4xl">
      {/* Header: single compact row on mobile, full details on desktop */}
      <div className="flex items-center justify-between gap-2 pb-2.5 sm:pb-4 border-b border-slate-200 dark:border-[rgba(244,244,245,0.08)] shrink-0">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <h1 className="text-[15px] sm:text-xl font-bold text-slate-900 dark:text-slate-50 truncate">
              گفتگو با هوش مصنوعی
            </h1>
            <SectionHelpButton sectionId="chat" size="xs" />
          </div>
          <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 mt-1 leading-5">
            متصل به کل ایده‌ها، نقشه راه، نقد، ایرادات و آخرین کد پروژه
            {project.repoMeta
              ? ` · ریپازیتوری ${project.repoMeta.owner}/${project.repoMeta.repo}`
              : ' · برای بررسی از روی کد، ریپازیتوری را کلون کن'}
          </p>
        </div>
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onGoToIdeas}
            aria-label="به‌روزرسانی نقشه"
            title="به‌روزرسانی نقشه"
            className="inline-flex items-center justify-center gap-1.5 w-8 h-8 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">به‌روزرسانی نقشه</span>
          </button>
          <button
            type="button"
            onClick={() => onUpdateChatHistory([])}
            aria-label="پاک کردن گفتگو"
            title="پاک کردن گفتگو"
            className="inline-flex items-center justify-center gap-1.5 w-8 h-8 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 rounded-lg text-xs text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">پاک کردن گفتگو</span>
          </button>
        </div>
      </div>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto py-3 sm:py-5 space-y-3.5 sm:space-y-5">
        {project.chatHistory.length === 0 && (
          <div className="py-4 sm:py-10 space-y-3 sm:space-y-4">
            <p className="text-[12.5px] sm:text-sm text-slate-600 dark:text-slate-400 leading-6">
              هر سؤالی درباره پروژه، ایده‌های جدید، ساختار کد یا اولویت مراحل داری بپرس:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5">
              {quickPrompts.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendMessage(q)}
                  className="text-right p-3 sm:p-3.5 rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white dark:bg-[#18181b] text-[12px] sm:text-xs text-slate-700 dark:text-slate-200 hover:border-amber-500/60 transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {project.chatHistory.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === 'user' ? 'items-start' : 'items-end'}`}
          >
            <div className="text-[11px] text-slate-400 mb-1 px-1">
              {msg.role === 'user' ? 'تو' : 'دستیار پروژه'}
            </div>
            <div
              className={`max-w-[94%] sm:max-w-[85%] rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3 ${
                msg.role === 'user'
                  ? 'bg-amber-500 text-[#121214] font-semibold'
                  : 'bg-white dark:bg-[#18181b] border border-slate-200 dark:border-[rgba(244,244,245,0.08)] text-slate-800 dark:text-slate-100'
              }`}
            >
              {msg.role === 'user' ? (
                <>
                  <MessageAttachments attachments={msg.attachments} onDarkBubble />
                  <p className="text-[12.5px] sm:text-sm leading-6 sm:leading-7 whitespace-pre-wrap">{msg.content}</p>
                </>
              ) : (
                <SafeMessageText text={msg.content} />
              )}
              {msg.referencedFiles && msg.referencedFiles.length > 0 && (
                <div
                  dir="ltr"
                  className="mt-2.5 pt-2 border-t border-slate-200/70 dark:border-[rgba(244,244,245,0.08)] text-[11px] font-mono text-slate-500 dark:text-slate-400"
                >
                  Context: {msg.referencedFiles.slice(0, 6).join(', ')}
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
            <span>در حال بررسی کد و نقشه راه...</span>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="pt-2.5 sm:pt-4 border-t border-slate-200 dark:border-[rgba(244,244,245,0.08)] shrink-0"
      >
        <AttachmentPreviewStrip
          attachments={attachments}
          onRemove={(id) => setAttachments((prev) => prev.filter((a) => a.id !== id))}
        />
        <div className="flex items-end gap-1.5 sm:gap-2">
          <AttachmentButton
            existingCount={attachments.length}
            disabled={loading}
            onAdd={(next) => setAttachments((prev) => [...prev, ...next])}
            onError={(msg) => setError(msg)}
            className="sm:h-[52px] sm:w-[52px]"
          />
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPaste={(e) => void handlePaste(e)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage();
              }
            }}
            rows={1}
            placeholder="درباره پروژه، کد یا فایل بپرس..."
            className="flex-1 min-h-[44px] sm:min-h-[52px] max-h-32 resize-none rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-white dark:bg-[#18181b] px-3 sm:px-4 py-2.5 sm:py-3 text-[13px] sm:text-sm leading-5 sm:leading-6 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
          <button
            type="submit"
            disabled={loading || (!input.trim() && attachments.length === 0)}
            aria-label="ارسال پیام"
            className="h-[44px] sm:h-[52px] w-[44px] sm:w-auto px-0 sm:px-5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-[#121214] font-semibold inline-flex items-center justify-center gap-2 text-[13px] sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">ارسال</span>
          </button>
        </div>
      </form>
    </div>
  );
}
