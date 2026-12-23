'use client';

import React from 'react';
import { CopyButton } from '@/components/CopyButton';

/**
 * Safely renders AI/user messages with fenced code blocks, bold text, and inline code
 * using React nodes only (no raw HTML injection).
 */
export function SafeMessageText({ text }: { text: string }) {
  const segments = text.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2 sm:space-y-2.5 text-[12.5px] sm:text-sm leading-6 sm:leading-7 break-words">
      {segments.map((segment, i) => {
        if (segment.startsWith('```') && segment.endsWith('```')) {
          const inner = segment.slice(3, -3);
          const firstNewline = inner.indexOf('\n');
          const lang = firstNewline > 0 ? inner.slice(0, firstNewline).trim() : '';
          const code = firstNewline > 0 ? inner.slice(firstNewline + 1).trimEnd() : inner.trim();

          return (
            <div
              key={i}
              dir="ltr"
              className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-slate-950 text-slate-100 overflow-hidden"
            >
              <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-800 bg-slate-900 text-xs text-slate-400">
                <span className="font-mono">{lang || 'code'}</span>
                <CopyButton
                  text={code}
                  label="کپی"
                  variant="ghost"
                  className="text-slate-300 hover:bg-slate-800 hover:text-white min-h-[28px] py-1 px-2"
                />
              </div>
              <pre className="p-3 text-xs font-mono leading-6 overflow-x-auto whitespace-pre-wrap">
                {code}
              </pre>
            </div>
          );
        }

        const paragraphs = segment.split('\n');
        return (
          <div key={i} className="space-y-1.5">
            {paragraphs.map((line, j) => {
              if (!line.trim()) return <div key={j} className="h-1" />;
              return <p key={j}>{renderInlineFormatting(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}

function renderInlineFormatting(line: string): React.ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-slate-50">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          dir="ltr"
          className="inline-block px-1.5 py-0.5 mx-0.5 rounded bg-slate-100 dark:bg-white/[0.06] text-amber-700 dark:text-amber-400 font-mono text-[12px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}
