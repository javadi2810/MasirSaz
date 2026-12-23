export interface DiffLine {
  type: 'context' | 'add' | 'remove';
  content: string;
  oldLine?: number;
  newLine?: number;
}

export interface LineDiffResult {
  lines: DiffLine[];
  stats: { added: number; removed: number };
  isExact: boolean;
}

function splitLines(text: string): string[] {
  return String(text || '').replace(/\r\n/g, '\n').split('\n');
}

/**
 * Computes a line-by-line diff between original and updated source code.
 * Uses LCS for typical files and falls back to a fast trimmed-window diff for very large files.
 */
export function computeLineDiff(original: string, updated: string): LineDiffResult {
  const a = splitLines(original);
  const b = splitLines(updated);

  if (a.length === b.length && a.every((line, i) => line === b[i])) {
    return {
      lines: a.map((content, i) => ({
        type: 'context',
        content,
        oldLine: i + 1,
        newLine: i + 1,
      })),
      stats: { added: 0, removed: 0 },
      isExact: true,
    };
  }

  // Strip common prefix and suffix first to keep DP matrix tiny
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    start += 1;
  }

  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA -= 1;
    endB -= 1;
  }

  const prefix: DiffLine[] = [];
  for (let i = 0; i < start; i += 1) {
    prefix.push({ type: 'context', content: a[i], oldLine: i + 1, newLine: i + 1 });
  }

  const midA = a.slice(start, endA + 1);
  const midB = b.slice(start, endB + 1);

  const suffix: DiffLine[] = [];
  const suffixCount = a.length - 1 - endA;
  for (let i = 0; i < suffixCount; i += 1) {
    const oldIdx = endA + 1 + i;
    const newIdx = endB + 1 + i;
    suffix.push({
      type: 'context',
      content: a[oldIdx],
      oldLine: oldIdx + 1,
      newLine: newIdx + 1,
    });
  }

  const midLines: DiffLine[] = [];
  let added = 0;
  let removed = 0;
  let isExact = true;

  // Guard memory/CPU for massive diffs (> 90k cells)
  if (midA.length * midB.length <= 90_000) {
    const m = midA.length;
    const n = midB.length;
    const dp = new Uint32Array((m + 1) * (n + 1));
    const cols = n + 1;

    for (let i = m - 1; i >= 0; i -= 1) {
      for (let j = n - 1; j >= 0; j -= 1) {
        if (midA[i] === midB[j]) {
          dp[i * cols + j] = dp[(i + 1) * cols + (j + 1)] + 1;
        } else {
          const down = dp[(i + 1) * cols + j];
          const right = dp[i * cols + (j + 1)];
          dp[i * cols + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        midLines.push({
          type: 'context',
          content: midA[i],
          oldLine: start + i + 1,
          newLine: start + j + 1,
        });
        i += 1;
        j += 1;
      } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
        midLines.push({
          type: 'remove',
          content: midA[i],
          oldLine: start + i + 1,
        });
        removed += 1;
        i += 1;
      } else {
        midLines.push({
          type: 'add',
          content: midB[j],
          newLine: start + j + 1,
        });
        added += 1;
        j += 1;
      }
    }

    while (i < m) {
      midLines.push({ type: 'remove', content: midA[i], oldLine: start + i + 1 });
      removed += 1;
      i += 1;
    }
    while (j < n) {
      midLines.push({ type: 'add', content: midB[j], newLine: start + j + 1 });
      added += 1;
      j += 1;
    }
  } else {
    isExact = false;
    for (let i = 0; i < midA.length; i += 1) {
      midLines.push({ type: 'remove', content: midA[i], oldLine: start + i + 1 });
      removed += 1;
    }
    for (let j = 0; j < midB.length; j += 1) {
      midLines.push({ type: 'add', content: midB[j], newLine: start + j + 1 });
      added += 1;
    }
  }

  return {
    lines: [...prefix, ...midLines, ...suffix],
    stats: { added, removed },
    isExact,
  };
}

/**
 * Returns only changed lines with `contextLines` of surrounding unchanged lines
 * so the UI stays crisp and easy to scan.
 */
export function compactDiffLines(lines: DiffLine[], contextLines = 3): Array<DiffLine | { type: 'gap'; skipped: number }> {
  const changedIndices = new Set<number>();
  lines.forEach((line, idx) => {
    if (line.type !== 'context') {
      for (
        let k = Math.max(0, idx - contextLines);
        k <= Math.min(lines.length - 1, idx + contextLines);
        k += 1
      ) {
        changedIndices.add(k);
      }
    }
  });

  if (changedIndices.size === 0) return [];

  const result: Array<DiffLine | { type: 'gap'; skipped: number }> = [];
  let skipping = 0;

  for (let i = 0; i < lines.length; i += 1) {
    if (changedIndices.has(i)) {
      if (skipping > 0) {
        result.push({ type: 'gap', skipped: skipping });
        skipping = 0;
      }
      result.push(lines[i]);
    } else {
      skipping += 1;
    }
  }

  if (skipping > 0) {
    result.push({ type: 'gap', skipped: skipping });
  }

  return result;
}
