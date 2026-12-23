'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FileCode2,
  FileJson,
  FileText,
  Folder,
  FolderOpen,
  Palette,
} from 'lucide-react';

import type { CommitFileChangeStatus } from '@/types';

export interface NestedFileItem {
  path: string;
  name?: string;
  reviewed?: boolean;
  hasDraft?: boolean;
  changeStatus?: CommitFileChangeStatus;
}

interface TreeFolderNode {
  kind: 'folder';
  name: string;
  path: string;
  children: TreeNode[];
  fileCount: number;
  changedCount: number;
}

interface TreeFileNode {
  kind: 'file';
  name: string;
  path: string;
  reviewed?: boolean;
  hasDraft?: boolean;
  changeStatus?: CommitFileChangeStatus;
}

type TreeNode = TreeFolderNode | TreeFileNode;

interface NestedFileTreeProps {
  files: NestedFileItem[];
  emptyDirs?: string[];
  selectedPath?: string;
  onSelectFile: (path: string) => void;
  forceExpandAll?: boolean;
  maxHeightClass?: string;
  darkSurface?: boolean;
  showBadges?: boolean;
  emptyLabel?: string;
  /** Optional subtle hint shown above tree actions, e.g. root folder count */
  showToolbar?: boolean;
}

function buildTree(files: NestedFileItem[], emptyDirs: string[] = []): {
  roots: TreeNode[];
  allFolderPaths: string[];
} {
  type MutableFolder = {
    name: string;
    path: string;
    folders: Map<string, MutableFolder>;
    files: TreeFileNode[];
  };

  const root: MutableFolder = {
    name: '',
    path: '',
    folders: new Map(),
    files: [],
  };

  const allFolderPathsSet = new Set<string>();

  const ensureFolder = (segments: string[]): MutableFolder => {
    let curr = root;
    let running = '';
    for (const seg of segments) {
      running = running ? `${running}/${seg}` : seg;
      let next = curr.folders.get(seg);
      if (!next) {
        next = {
          name: seg,
          path: running,
          folders: new Map(),
          files: [],
        };
        curr.folders.set(seg, next);
        allFolderPathsSet.add(running);
      }
      curr = next;
    }
    return curr;
  };

  for (const dirPath of emptyDirs) {
    const clean = dirPath.replace(/^\/+|\/+$/g, '');
    if (!clean) continue;
    ensureFolder(clean.split('/'));
  }

  for (const item of files) {
    const clean = item.path.replace(/^\/+|\/+$/g, '');
    if (!clean) continue;
    const parts = clean.split('/');
    const fileName = item.name || parts[parts.length - 1];
    const dirSegments = parts.slice(0, -1);
    const parent = dirSegments.length > 0 ? ensureFolder(dirSegments) : root;
    parent.files.push({
      kind: 'file',
      name: fileName,
      path: clean,
      reviewed: item.reviewed,
      hasDraft: item.hasDraft,
      changeStatus: item.changeStatus,
    });
  }

  const finalize = (
    folder: MutableFolder
  ): { nodes: TreeNode[]; count: number; changedCount: number } => {
    const folderNodes: TreeFolderNode[] = [];
    let totalCount = folder.files.length;
    let totalChanged = folder.files.filter((f) => Boolean(f.changeStatus)).length;

    const sortedSubfolders = [...folder.folders.values()].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    );

    for (const sub of sortedSubfolders) {
      const result = finalize(sub);
      totalCount += result.count;
      totalChanged += result.changedCount;
      folderNodes.push({
        kind: 'folder',
        name: sub.name,
        path: sub.path,
        children: result.nodes,
        fileCount: result.count,
        changedCount: result.changedCount,
      });
    }

    const sortedFiles = [...folder.files].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    );

    return {
      nodes: [...folderNodes, ...sortedFiles],
      count: totalCount,
      changedCount: totalChanged,
    };
  };

  return {
    roots: finalize(root).nodes,
    allFolderPaths: [...allFolderPathsSet],
  };
}

function getAncestorFolders(filePath?: string): string[] {
  if (!filePath) return [];
  const parts = filePath.replace(/^\/+|\/+$/g, '').split('/').slice(0, -1);
  const out: string[] = [];
  let running = '';
  for (const seg of parts) {
    running = running ? `${running}/${seg}` : seg;
    out.push(running);
  }
  return out;
}

function FileIcon({ name, active }: { name: string; active: boolean }) {
  const lower = name.toLowerCase();
  const baseClass = active
    ? 'w-3.5 h-3.5 shrink-0 text-white'
    : 'w-3.5 h-3.5 shrink-0 opacity-80';

  if (lower.endsWith('.json') || lower.endsWith('.toml') || lower.endsWith('.yml') || lower.endsWith('.yaml')) {
    return <FileJson className={`${baseClass} ${active ? '' : 'text-amber-500'}`} />;
  }
  if (lower.endsWith('.css') || lower.endsWith('.scss') || lower.endsWith('.sass') || lower.endsWith('.less')) {
    return <Palette className={`${baseClass} ${active ? '' : 'text-pink-500'}`} />;
  }
  if (lower.endsWith('.md') || lower.endsWith('.mdx') || lower.endsWith('.txt')) {
    return <FileText className={`${baseClass} ${active ? '' : 'text-slate-400'}`} />;
  }
  return (
    <FileCode2
      className={`${baseClass} ${
        active
          ? ''
          : lower.endsWith('.tsx') || lower.endsWith('.jsx')
          ? 'text-sky-500'
          : lower.endsWith('.ts') || lower.endsWith('.js')
          ? 'text-amber-500'
          : 'text-slate-400'
      }`}
    />
  );
}

export function NestedFileTree({
  files,
  emptyDirs,
  selectedPath,
  onSelectFile,
  forceExpandAll = false,
  maxHeightClass = 'max-h-[560px]',
  showBadges = false,
  emptyLabel = 'فایلی یافت نشد.',
  showToolbar = true,
}: NestedFileTreeProps) {
  const { roots, allFolderPaths } = useMemo(
    () => buildTree(files, emptyDirs),
    [files, emptyDirs]
  );

  // Start with top-level folders expanded so the user immediately sees what is inside each folder
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [initializedFor, setInitializedFor] = useState<string>('');

  const topSignature = useMemo(
    () =>
      roots
        .filter((n) => n.kind === 'folder')
        .map((n) => n.path)
        .join('|'),
    [roots]
  );

  useEffect(() => {
    if (!topSignature || initializedFor === topSignature) return;
    const next: Record<string, boolean> = {};
    for (const n of roots) {
      if (n.kind === 'folder') {
        next[n.path] = true;
      }
    }
    // Also expand ancestors of selectedPath
    for (const anc of getAncestorFolders(selectedPath)) {
      next[anc] = true;
    }
    setExpanded((prev) => ({ ...next, ...prev }));
    setInitializedFor(topSignature);
  }, [topSignature, initializedFor, roots, selectedPath]);

  // Keep ancestors of the active file expanded whenever selection changes
  useEffect(() => {
    const ancestors = getAncestorFolders(selectedPath);
    if (ancestors.length === 0) return;
    setExpanded((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const anc of ancestors) {
        if (!next[anc]) {
          next[anc] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [selectedPath]);

  const toggleFolder = (folderPath: string) => {
    setExpanded((prev) => ({ ...prev, [folderPath]: !prev[folderPath] }));
  };

  const expandAll = () => {
    const next: Record<string, boolean> = {};
    for (const p of allFolderPaths) next[p] = true;
    setExpanded(next);
  };

  const collapseAll = () => {
    setExpanded({});
  };

  const renderNode = (node: TreeNode, depth: number): React.ReactNode => {
    if (node.kind === 'folder') {
      const isOpen = forceExpandAll || Boolean(expanded[node.path]);
      return (
        <div key={`dir:${node.path}`}>
          <button
            type="button"
            onClick={() => toggleFolder(node.path)}
            style={{ paddingLeft: `${depth * 14 + 6}px` }}
            title={node.path}
            className="w-full flex items-center gap-1.5 pr-2 py-1.5 rounded-md text-left text-[11px] font-mono text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]/80 transition-colors cursor-pointer group"
          >
            <span className="text-slate-400 shrink-0">
              {isOpen ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </span>
            {isOpen ? (
              <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            ) : (
              <Folder className="w-3.5 h-3.5 text-amber-500/85 shrink-0" />
            )}
            <span className="font-semibold truncate">{node.name}</span>
            {node.changedCount > 0 && (
              <span
                title={`${node.changedCount} فایل تغییریافته در آخرین کامیت`}
                className="inline-flex items-center gap-1 rounded px-1 py-px text-[9px] font-bold bg-amber-500/15 text-emerald-700 dark:text-[#00d294] tabular-nums shrink-0"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                {node.changedCount}
              </span>
            )}
            <span className="ml-auto text-[10px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0 pl-1">
              {node.fileCount}
            </span>
          </button>

          {isOpen && node.children.length > 0 && (
            <div className="relative">
              <span
                aria-hidden="true"
                style={{ left: `${depth * 14 + 13}px` }}
                className="pointer-events-none absolute top-0 bottom-1 w-px bg-slate-200 dark:bg-white/[0.06]"
              />
              <div className="space-y-0.5">
                {node.children.map((child) => renderNode(child, depth + 1))}
              </div>
            </div>
          )}
        </div>
      );
    }

    const isSelected = selectedPath === node.path;
    const status = node.changeStatus;

    const statusRowClass =
      status === 'modified'
        ? 'bg-emerald-50/90 dark:bg-amber-950/35 text-amber-900 dark:text-amber-200 border-l-2 border-l-amber-500 hover:bg-emerald-100/80 dark:hover:bg-amber-950/55 font-medium'
        : status === 'added'
        ? 'bg-emerald-50/90 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200 border-l-2 border-l-emerald-500 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/55 font-medium'
        : status === 'renamed'
        ? 'bg-sky-50/90 dark:bg-sky-950/35 text-sky-900 dark:text-sky-200 border-l-2 border-l-sky-500 hover:bg-sky-100/80 dark:hover:bg-sky-950/55 font-medium'
        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]';

    const statusBadge =
      status === 'modified'
        ? { label: 'M', title: 'ویرایش‌شده در آخرین کامیت', cls: isSelected ? 'bg-amber-400/25 text-amber-100' : 'bg-amber-500/20 text-emerald-700 dark:text-[#00d294]' }
        : status === 'added'
        ? { label: 'A', title: 'اضافه‌شده در آخرین کامیت', cls: isSelected ? 'bg-emerald-400/25 text-emerald-100' : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300' }
        : status === 'renamed'
        ? { label: 'R', title: 'تغییر نام‌یافته در آخرین کامیت', cls: isSelected ? 'bg-sky-400/25 text-sky-100' : 'bg-sky-500/20 text-sky-700 dark:text-sky-300' }
        : null;

    return (
      <button
        key={`file:${node.path}`}
        type="button"
        onClick={() => onSelectFile(node.path)}
        style={{ paddingLeft: `${depth * 14 + 22}px` }}
        title={statusBadge ? `${node.path} — ${statusBadge.title}` : node.path}
        className={`w-full flex items-center gap-1.5 pr-2 py-1.5 rounded-md text-left text-[11px] font-mono transition-colors cursor-pointer ${
          isSelected ? 'bg-emerald-600 dark:bg-[#00d294] text-white dark:text-[#09090b] font-semibold shadow-xs' : statusRowClass
        }`}
      >
        <FileIcon name={node.name} active={isSelected} />
        <span className="truncate flex-1">{node.name}</span>
        {statusBadge && (
          <span
            title={statusBadge.title}
            className={`inline-flex items-center justify-center rounded px-1 py-px text-[9px] font-bold leading-none shrink-0 ${statusBadge.cls}`}
          >
            {statusBadge.label}
          </span>
        )}
        {showBadges && node.hasDraft && (
          <span
            title="دارای پیش‌نویس ویرایش‌شده آماده دانلود"
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              isSelected ? 'bg-amber-300' : 'bg-amber-500'
            }`}
          />
        )}
        {showBadges && node.reviewed && !node.hasDraft && (
          <span
            title="بررسی‌شده"
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              isSelected ? 'bg-emerald-300' : 'bg-emerald-500'
            }`}
          />
        )}
      </button>
    );
  };

  if (roots.length === 0) {
    return (
      <div className="py-10 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-0" dir="ltr">
      {showToolbar && allFolderPaths.length > 0 && (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-slate-100 dark:border-white/[0.08] text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
          <span className="tabular-nums">
            {allFolderPaths.length} folders · {files.length} files
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={expandAll}
              title="باز کردن همه پوشه‌ها"
              aria-label="باز کردن همه پوشه‌ها"
              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
            >
              <ChevronsUpDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={collapseAll}
              title="بستن همه پوشه‌ها"
              aria-label="بستن همه پوشه‌ها"
              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
            >
              <ChevronsDownUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className={`overflow-y-auto p-1.5 space-y-0.5 ${maxHeightClass}`}>
        {roots.map((node) => renderNode(node, 0))}
      </div>
    </div>
  );
}
