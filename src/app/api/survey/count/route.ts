import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const base = process.env.SURVEY_API_BASE_URL?.replace(/\/$/, '');
    if (!base) throw new Error('Survey API unavailable');
    const response = await fetch(`${base}/surveys/emobility/count`, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('Survey count unavailable');
    const data = await response.json();
    if (!Number.isSafeInteger(data.total) || data.total < 0) throw new Error('Invalid survey count');
    return NextResponse.json({ total: data.total }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ message: 'Jumlah responden belum tersedia.' }, { status: 503 });
  }
}
