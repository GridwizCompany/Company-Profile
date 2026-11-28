const unavailable = 'Layanan verifikasi sedang tidak tersedia. Tunggu sebentar lalu coba lagi. Jika masih gagal, hubungi tim Re:Flow.';

/** Never expose a proxy's HTML error page or JSON parser exception to respondents. */
export async function readSurveyOtpResponse(response: Response): Promise<Record<string, unknown>> {
  const result: unknown = await response.json().catch(() => null);
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error(unavailable);
  return result as Record<string, unknown>;
}

export function validSurveyOtpSuccess(result: Record<string, unknown>, action: 'send' | 'verify') {
  const common = typeof result.phone === 'string' && /^[1-9]\d{7,14}$/.test(result.phone)
    && typeof result.expiresAt === 'string' && Number.isFinite(Date.parse(result.expiresAt));
  if (!common) return false;
  return action === 'send'
    ? typeof result.challengeId === 'string' && result.challengeId.length > 0
    : typeof result.verificationId === 'string' && result.verificationId.length > 0
      && typeof result.verificationToken === 'string' && /^[a-f0-9]{64}$/.test(result.verificationToken);
}

export const surveyOtpUnavailableMessage = unavailable;
