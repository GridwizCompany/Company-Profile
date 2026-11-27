import { NextRequest, NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';
export async function GET(_request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return NextResponse.json({ message: 'Voucher tidak ditemukan.' }, { status: 404 });
  try {
    const base = process.env.SURVEY_API_BASE_URL?.replace(/\/$/, '');
    if (!base) throw new Error('Missing API configuration');
    const response = await fetch(`${base}/surveys/emobility/vouchers/${encodeURIComponent(token)}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!response.ok) return NextResponse.json({ message: response.status === 404 ? 'Voucher tidak ditemukan.' : 'Voucher belum bisa dimuat. Silakan coba lagi.' }, { status: response.status === 404 ? 404 : 503 });
    return NextResponse.json(await response.json(), { headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  } catch { return NextResponse.json({ message: 'Koneksi terputus. Muat ulang halaman untuk membuka voucher.' }, { status: 503 }); }
}
