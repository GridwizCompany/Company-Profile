import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

function backendUrl(path: string) {
  const base = process.env.SURVEY_API_BASE_URL?.replace(/\/$/, '');
  if (!base) throw new Error('SURVEY_API_BASE_URL is not configured');
  return `${base}/surveys/emobility/${path}`;
}

export async function GET() {
  try {
    const response = await fetch(backendUrl('definition'), { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!response.ok) return NextResponse.json({ message: 'Survei sedang tidak tersedia. Silakan coba lagi.' }, { status: 503 });
    return NextResponse.json(await response.json(), { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ message: 'Survei sedang tidak tersedia. Silakan coba lagi.' }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  // Keep this proxy limited to the company profile's own form.
  if (origin && origin !== request.nextUrl.origin && origin !== process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '')) {
    return NextResponse.json({ message: 'Permintaan tidak diizinkan.' }, { status: 403 });
  }
  if (!request.headers.get('content-type')?.includes('application/json')) {
    return NextResponse.json({ message: 'Format pengiriman tidak valid.' }, { status: 415 });
  }
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).length > 32 * 1024) return NextResponse.json({ message: 'Jawaban terlalu panjang.' }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(text); } catch { return NextResponse.json({ message: 'Jawaban tidak valid.' }, { status: 400 }); }
    // Older forms can have this hidden field filled by browser autofill.
    // Strip it so an already-open survey also works against an older backend.
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      delete (body as Record<string, unknown>).website;
    }
    const response = await fetch(backendUrl('responses'), {
      method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(20000),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      const message = response.status < 500 ? result?.message : 'Jawaban belum berhasil dikirim. Silakan coba kembali.';
      return NextResponse.json({ message, ...(['SURVEY_CLOSED', 'SURVEY_OTP_REQUIRED', 'SURVEY_RESET', 'SURVEY_VERSION_CHANGED'].includes(result?.code) ? { code: result.code } : {}) }, { status: response.status, headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json(result, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ message: 'Koneksi terputus. Coba kirim kembali; jawaban yang sudah tersimpan tidak akan digandakan.' }, { status: 503 });
  }
}
