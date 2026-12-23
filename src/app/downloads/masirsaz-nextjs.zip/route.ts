import { NextResponse } from 'next/server';
import { createProjectZipBuffer } from '@/lib/server/projectZip';
import { jsonError } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const zipBuffer = await createProjectZipBuffer('masirsaz-nextjs');
    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="masirsaz-nextjs.zip"',
        'Content-Length': String(zipBuffer.length),
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return jsonError(500, err);
  }
}
