'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CopyButtonProps {
  text: string;
  label: string;
  copiedLabel?: string;
  className?: string;
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md';
}

export function CopyButton({
  text,
  label,
  copiedLabel = 'کپی شد',
  className = '',
  variant = 'secondary',
  size = 'sm',
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const sizeClasses = size === 'sm' ? 'px-3 py-1.5 text-xs min-h-[34px]' : 'px-4 py-2 text-sm min-h-[40px]';

  const variantClasses = copied
    ? 'bg-emerald-600 dark:bg-[#00d294] text-white dark:text-[#09090b] border border-emerald-600 dark:border-[#00d294] font-semibold'
    : variant === 'primary'
    ? 'bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 text-white dark:text-[#09090b] border border-emerald-600 dark:border-[#00d294] font-semibold'
    : variant === 'ghost'
    ? 'bg-transparent hover:bg-zinc-100 dark:hover:bg-white/5 text-zinc-600 dark:text-[#a1a1aa] hover:dark:text-[#f4f4f5] border border-transparent'
    : 'bg-white dark:bg-[#18181b] hover:bg-zinc-50 dark:hover:bg-white/5 text-zinc-700 dark:text-[#f4f4f5] border border-zinc-200 dark:border-white/[0.08]';

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-medium transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00d294] ${sizeClasses} ${variantClasses} ${className}`}
    >
      {copied ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
      <span>{copied ? copiedLabel : label}</span>
    </button>
  );
}
