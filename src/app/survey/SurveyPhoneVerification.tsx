'use client';

import { useEffect, useRef, useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { readSurveyOtpResponse, validSurveyOtpSuccess, surveyOtpUnavailableMessage } from '../../lib/survey-otp-response';

export type PhoneVerification = { phone: string; verificationId: string; verificationToken: string; expiresAt: string };

export default function SurveyPhoneVerification({ submissionKey, initialPhone, onVerified, onBack, onClosed }: {
  submissionKey: string; initialPhone: string; onVerified: (value: PhoneVerification) => void; onBack: () => void; onClosed: () => void;
}) {
  const [phone, setPhone] = useState(initialPhone);
  const [challenge, setChallenge] = useState<{ challengeId: string; phone: string; expiresAt: string } | null>(null);
  const [code, setCode] = useState('');
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const lock = useRef(false);
  const codeInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const update = () => setSeconds(Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000)));
    update(); const timer = setInterval(update, 1000); return () => clearInterval(timer);
  }, [cooldownUntil]);
  useEffect(() => { if (challenge) codeInput.current?.focus(); }, [challenge]);

  async function request(action: 'send' | 'verify') {
    if (lock.current) return;
    if (action === 'verify' && !/^\d{6}$/.test(code)) { setError('Masukkan 6 digit kode OTP dari SMS.'); return; }
    lock.current = true; setBusy(true); setError(''); setNotice('');
    // A proxy timeout can hide an already-sent SMS. Keep the resend delay even then.
    if (action === 'send') setCooldownUntil(Date.now() + 60000);
    try {
      const response = await fetch(`/api/survey/otp/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: challenge?.phone || phone, submissionKey, ...(action === 'verify' ? { challengeId: challenge?.challengeId, code } : {}) }), signal: AbortSignal.timeout(30000) });
      const result = await readSurveyOtpResponse(response);
      if (result.code === 'SURVEY_CLOSED') onClosed();
      if (!response.ok) {
        if (action === 'send') setCooldownUntil(Date.now() + 60000);
        const message = Array.isArray(result.message) ? result.message.filter(value => typeof value === 'string').join(' ') : typeof result.message === 'string' ? result.message : '';
        throw new Error(message || 'Verifikasi belum berhasil. Silakan coba lagi.');
      }
      if (!validSurveyOtpSuccess(result, action)) throw new Error(surveyOtpUnavailableMessage);
      if (action === 'send') {
        setChallenge(result as { challengeId: string; phone: string; expiresAt: string }); setCode(''); setCooldownUntil(Date.now() + 60000);
        setNotice(`Kode dikirim melalui SMS ke +${result.phone}. Berlaku 5 menit. Periksa SMS masuk.`);
      } else onVerified(result as PhoneVerification);
    } catch (err) { setError(err instanceof Error && err.name !== 'TimeoutError' ? err.message : 'Koneksi terputus. Tunggu sebentar lalu coba lagi.'); }
    finally { lock.current = false; setBusy(false); }
  }

  return <div className="survey-form-card survey-otp-card">
    <LockKeyhole size={32} aria-hidden="true" />
    <p className="survey-eyebrow">VERIFIKASI NOMOR HP</p>
    <h2 id="survey-form-title" tabIndex={-1}>Satu nomor. Satu suara.</h2>
    <p className="survey-form-intro">Nomor HP aktif wajib diverifikasi melalui OTP sebelum mengisi survei dan menjadi syarat mendapatkan hadiah. Tidak perlu login atau membuat akun pelanggan.</p>
    <form onSubmit={event => { event.preventDefault(); void request(challenge ? 'verify' : 'send'); }}>
      <div className="survey-question"><label htmlFor="survey-otp-phone">Nomor HP <span className="survey-required">*</span></label>
        <input id="survey-otp-phone" type="tel" inputMode="tel" autoComplete="tel" required maxLength={30} placeholder="0812 3456 7890" value={challenge ? `+${challenge.phone}` : phone} readOnly={!!challenge} disabled={busy} onChange={event => setPhone(event.target.value)} />
        <p className="survey-field-hint">Nomor digunakan untuk verifikasi melalui SMS dan memastikan satu kali pengisian. Nomor disimpan untuk verifikasi dan pencatatan survei.</p>
      </div>
      {challenge && <div className="survey-question"><label htmlFor="survey-otp-code">Kode OTP dari SMS</label><input ref={codeInput} id="survey-otp-code" className="survey-otp-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} placeholder="000000" onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} aria-describedby="survey-otp-status" disabled={busy} />
        <div className="survey-otp-links"><button type="button" className="survey-text-button" disabled={busy || seconds > 0} onClick={() => void request('send')}>{seconds > 0 ? `Kirim ulang dalam ${seconds} detik` : 'Kirim ulang kode'}</button><button type="button" className="survey-text-button" disabled={busy} onClick={() => { setChallenge(null); setCode(''); setError(''); setNotice(''); }}>Ubah nomor</button></div>
      </div>}
      <div id="survey-otp-status" aria-live="polite">{notice && <p className="survey-field-hint" role="status">{notice}</p>}{error && <p className="survey-error-box" role="alert">{error}</p>}</div>
      <div className="survey-form-actions"><button type="button" className="survey-secondary" onClick={onBack} disabled={busy}>Kembali</button><button type="submit" className="survey-primary" disabled={busy || (!challenge && seconds > 0)}>{busy ? 'Memproses…' : challenge ? 'Verifikasi & mulai survei' : seconds > 0 ? `Tunggu ${seconds} detik` : 'Kirim kode OTP'}</button></div>
    </form>
  </div>;
}
