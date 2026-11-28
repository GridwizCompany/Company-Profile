import { NextRequest, NextResponse } from 'next/server';
import { readSurveyOtpResponse, validSurveyOtpSuccess, surveyOtpUnavailableMessage } from '../../../../../lib/survey-otp-response';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (!['send', 'verify'].includes(action)) return NextResponse.json({ message: 'Tidak ditemukan.' }, { status: 404 });
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin && origin !== process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '')) return NextResponse.json({ message: 'Permintaan tidak diizinkan.' }, { status: 403 });
  if (!request.headers.get('content-type')?.includes('application/json')) return NextResponse.json({ message: 'Gunakan format JSON.' }, { status: 415 });
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).length > 2048) return NextResponse.json({ message: 'Permintaan terlalu panjang.' }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(text); } catch { return NextResponse.json({ message: 'Permintaan tidak valid.' }, { status: 400 }); }
    const base = process.env.SURVEY_API_BASE_URL?.replace(/\/$/, '');
    if (!base) throw new Error('Backend unavailable');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const forwarded = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip');
    if (forwarded) headers['X-Forwarded-For'] = forwarded;
    const response = await fetch(`${base}/surveys/emobility/otp/${action}`, { method: 'POST', headers, body: JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(25000) });
    const result = await readSurveyOtpResponse(response);
    if (response.ok && !validSurveyOtpSuccess(result, action as 'send' | 'verify')) {
      return NextResponse.json({ message: surveyOtpUnavailableMessage }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
    }
    const message = response.status < 500 ? result.message || surveyOtpUnavailableMessage : 'Layanan SMS belum tersedia. Silakan coba lagi atau hubungi admin.';
    return NextResponse.json(response.ok ? result : { message, ...(result?.code === 'SURVEY_CLOSED' ? { code: result.code } : {}) }, { status: response.status, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ message: surveyOtpUnavailableMessage }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
