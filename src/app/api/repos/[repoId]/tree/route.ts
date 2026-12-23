import { NextRequest, NextResponse } from 'next/server';
import {
  getLatestCommitChanges,
  getRepoTree,
  type CommitChangedFile,
  type CommitFileChangeStatus,
} from '@/lib/server/gitService';
import { jsonError } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ repoId: string }> }
) {
  const params = await context.params;

  try {
    const repoId = String(params.repoId);
    const [tree, latest] = await Promise.all([
      getRepoTree(repoId, 5000),
      getLatestCommitChanges(repoId).catch(
        (): { commitHash?: string; files: CommitChangedFile[] } => ({
          commitHash: undefined,
          files: [],
        })
      ),
    ]);

    const statusMap = new Map<string, CommitFileChangeStatus>(
      latest.files.map((f) => [f.path, f.status])
    );
    const annotatedTree = tree.map((entry) => {
      if (entry.type !== 'file') return entry;
      const changeStatus = statusMap.get(entry.path);
      return changeStatus ? { ...entry, changeStatus } : entry;
    });

    return NextResponse.json({
      tree: annotatedTree,
      latestCommitChanges: latest.files,
      latestCommitHash: latest.commitHash,
    });
  } catch (err) {
    return jsonError(400, err);
  }
}
