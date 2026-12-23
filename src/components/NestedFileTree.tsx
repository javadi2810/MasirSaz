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

export interface NestedFileItem {
  path: string;
  name?: string;
  reviewed?: boolean;
  hasDraft?: boolean;
}

interface TreeFolderNode {
  kind: 'folder';
  name: string;
  path: string;
  children: TreeNode[];
  fileCount: number;
}

interface TreeFileNode {
  kind: 'file';
  name: string;
  path: string;
  reviewed?: boolean;
  hasDraft?: boolean;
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
    });
  }

  const finalize = (folder: MutableFolder): { nodes: TreeNode[]; count: number } => {
    const folderNodes: TreeFolderNode[] = [];
    let totalCount = folder.files.length;

    const sortedSubfolders = [...folder.folders.values()].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    );

    for (const sub of sortedSubfolders) {
      const result = finalize(sub);
      totalCount += result.count;
      folderNodes.push({
        kind: 'folder',
        name: sub.name,
        path: sub.path,
        children: result.nodes,
        fileCount: result.count,
      });
    }

    const sortedFiles = [...folder.files].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    );

    return {
      nodes: [...folderNodes, ...sortedFiles],
      count: totalCount,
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
          ? 'text-indigo-500'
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
            className="w-full flex items-center gap-1.5 pr-2 py-1.5 rounded-md text-left text-[11px] font-mono text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer group"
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
            <span className="ml-auto text-[10px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0 pl-1">
              {node.fileCount}
            </span>
          </button>

          {isOpen && node.children.length > 0 && (
            <div className="relative">
              <span
                aria-hidden="true"
                style={{ left: `${depth * 14 + 13}px` }}
                className="pointer-events-none absolute top-0 bottom-1 w-px bg-slate-200 dark:bg-slate-800"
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
    return (
      <button
        key={`file:${node.path}`}
        type="button"
        onClick={() => onSelectFile(node.path)}
        style={{ paddingLeft: `${depth * 14 + 22}px` }}
        title={node.path}
        className={`w-full flex items-center gap-1.5 pr-2 py-1.5 rounded-md text-left text-[11px] font-mono transition-colors cursor-pointer ${
          isSelected
            ? 'bg-indigo-600 text-white shadow-xs'
            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
        }`}
      >
        <FileIcon name={node.name} active={isSelected} />
        <span className="truncate flex-1">{node.name}</span>
        {showBadges && node.hasDraft && (
          <span
            title="دارای پیش‌نویس ویرایش‌شده آماده دانلود"
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              isSelected ? 'bg-amber-300' : 'bg-indigo-500'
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
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-slate-100 dark:border-slate-800/80 text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
          <span className="tabular-nums">
            {allFolderPaths.length} folders · {files.length} files
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={expandAll}
              title="باز کردن همه پوشه‌ها"
              aria-label="باز کردن همه پوشه‌ها"
              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
            >
              <ChevronsUpDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={collapseAll}
              title="بستن همه پوشه‌ها"
              aria-label="بستن همه پوشه‌ها"
              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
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
