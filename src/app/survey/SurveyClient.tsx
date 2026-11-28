'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Bike, Check, CheckCircle2, Clock3, Gift, Heart, LockKeyhole, Mail, Pause, Play, Wallet, Zap } from 'lucide-react';
import { answerError, surveyRewards, type SurveyDefinition, type SurveyQuestion, type SurveyReceipt, type SurveyVoucher } from '../../lib/survey';
import PremiumVoucher from './PremiumVoucher';
import SurveyCount from './SurveyCount';
import SurveyPhoneVerification, { type PhoneVerification } from './SurveyPhoneVerification';

const sectionNames = ['Persetujuan', 'Tentang kamu', 'Perjalananmu', 'Cerita E-Bike', 'Cerita E-Motor', 'Aplikasi Re:Flow', 'Pandanganmu', 'Ide untuk Mataram'];

export default function SurveyClient() {
  const [definition, setDefinition] = useState<SurveyDefinition | null>(null);
  const [surveyOpen, setSurveyOpen] = useState<boolean | null>(null);
  const [definitionError, setDefinitionError] = useState('');
  const [definitionLoading, setDefinitionLoading] = useState(true);
  const [reward, setReward] = useState('');
  const [email, setEmail] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [step, setStep] = useState(-1);
  const [verification, setVerification] = useState<PhoneVerification | null>(null);
  const [verifyingPhone, setVerifyingPhone] = useState(false);
  const resumeStep = useRef(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [receipt, setReceipt] = useState<SurveyReceipt | null>(null);
  const [restoringVoucher, setRestoringVoucher] = useState(false);
  const [voucherLoadError, setVoucherLoadError] = useState('');
  const [declined, setDeclined] = useState(false);
  const [website, setWebsite] = useState('');
  const [paused, setPaused] = useState(true);
  const submissionKey = useRef('');
  const busy = useRef(false);
  const formTop = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  const loadDefinition = useCallback(async () => {
    setDefinitionLoading(true);
    setDefinitionError('');
    try {
      const response = await fetch('/api/survey', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      if (!Array.isArray(result.sections) || !Array.isArray(result.rewards)) throw new Error('Survei belum tersedia.');
      if (result.rewardDelivery !== 'AUTOMATIC_V1') throw new Error('Survei sedang diperbarui. Silakan kembali sebentar lagi.');
      const phoneQuestion = result.sections.flatMap((item: { questions: SurveyQuestion[] }) => item.questions).find((question: SurveyQuestion) => question.id === 'q4');
      if (result.phoneVerification !== 'SMS_OTP_V1' || phoneQuestion?.required !== true) throw new Error('Verifikasi survei sedang diperbarui. Silakan kembali sebentar lagi.');
      setDefinition(result);
      setSurveyOpen(result.isOpen !== false);
    } catch (error) {
      setDefinitionError(error instanceof Error ? error.message : 'Survei belum tersedia.');
    } finally { setDefinitionLoading(false); }
  }, []);

  useEffect(() => { void loadDefinition(); }, [loadDefinition]);
  useEffect(() => {
    const controller = new AbortController();
    const checkStatus = async () => {
      try {
        const response = await fetch('/api/survey/status', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) return;
        const status = await response.json();
        if (!controller.signal.aborted && typeof status.isOpen === 'boolean') setSurveyOpen(status.isOpen);
      } catch { /* Submission is also enforced by the backend if polling is unavailable. */ }
    };
    void checkStatus();
    const timer = setInterval(() => { if (!document.hidden) void checkStatus(); }, 30000);
    window.addEventListener('focus', checkStatus);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener('focus', checkStatus); };
  }, []);
  const fetchVoucher = useCallback(async (token: string) => {
    const response = await fetch(`/api/survey/voucher/${encodeURIComponent(token)}`, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
    const voucher = await response.json();
    if (!response.ok) throw new Error(voucher.message || 'Voucher belum bisa dimuat.');
    return voucher as SurveyVoucher;
  }, []);
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('voucher');
    if (!token) return;
    setRestoringVoucher(true);
    void fetchVoucher(token).then(voucher => setReceipt({ id: '', reward: voucher.reward, voucher }))
      .catch(error => setVoucherLoadError(error instanceof Error ? error.message : 'Voucher belum bisa dimuat.'))
      .finally(() => setRestoringVoucher(false));
  }, [fetchVoucher]);
  const refreshVoucher = useCallback(async () => {
    if (!receipt?.voucher) return;
    const voucher = await fetchVoucher(receipt.voucher.token);
    setReceipt(previous => previous ? { ...previous, voucher } : previous);
  }, [receipt?.voucher?.token, fetchVoucher]);
  useEffect(() => {
    if (!receipt?.voucher || receipt.voucher.emailStatus === 'SENT') return;
    let checks = 0;
    const timer = setInterval(() => { if (++checks > 12) { clearInterval(timer); return; } void refreshVoucher().catch(() => {}); }, 5000);
    return () => clearInterval(timer);
  }, [receipt?.voucher?.token, receipt?.voucher?.emailStatus, refreshVoucher]);
  useEffect(() => {
    if (step < 0 && !receipt && !declined && !verifyingPhone) return;
    formTop.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
    heading.current?.focus({ preventScroll: true });
  }, [step, receipt, declined, verifyingPhone]);

  const setAnswer = (id: string, value: string) => {
    setAnswers(previous => ({ ...previous, [id]: value }));
    setErrors(previous => ({ ...previous, [id]: '' }));
    setSubmitError('');
  };

  const start = () => {
    if (surveyOpen === false) return;
    if (!reward) { setErrors({ reward: 'Pilih salah satu pilihan di atas untuk melanjutkan.' }); return; }
    if (!definition) return;
    if (definition.rewards.find(option => option.value === reward)?.available === false) { setErrors({ reward: 'Pilihan ini belum tersedia. Silakan pilih apresiasi lain.' }); return; }
    submissionKey.current ||= crypto.randomUUID();
    setErrors({});
    if (!verification || Date.parse(verification.expiresAt) <= Date.now()) { resumeStep.current = 0; setVerifyingPhone(true); }
    else setStep(0);
  };

  const validateSection = (index: number) => {
    if (!definition) return false;
    const nextErrors: Record<string, string> = {};
    for (const question of definition.sections[index].questions) {
      const error = answerError(question, answers[question.id]);
      if (error) nextErrors[question.id] = error;
    }
    if (index === 1 && (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.trim().length > 254)) {
      nextErrors.email = 'Masukkan alamat email yang valid.';
    }
    setErrors(nextErrors);
    const first = Object.keys(nextErrors)[0];
    if (first) requestAnimationFrame(() => {
      const field = document.getElementById(`survey-${first}`);
      field?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const input = field?.matches('input,textarea') ? field : field?.querySelector('input,textarea');
      (input as HTMLElement | null)?.focus({ preventScroll: true });
    });
    return !first;
  };

  const next = () => {
    if (!definition || !validateSection(step)) return;
    if (step === 0 && answers.q1 !== definition.sections[0].questions[0].options[0]) {
      setDeclined(true);
      setAnswers({}); setEmail('');
      return;
    }
    setStep(previous => previous + 1);
  };

  const submit = async () => {
    if (!definition || busy.current || surveyOpen === false) return;
    for (let index = 0; index < definition.sections.length; index++) {
      if (!validateSection(index)) { setStep(index); return; }
    }
    if (!verification || Date.parse(verification.expiresAt) <= Date.now()) { resumeStep.current = step; setVerifyingPhone(true); return; }
    busy.current = true;
    setSubmitting(true); setSubmitError('');
    try {
      const response = await fetch('/api/survey', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: definition.version, email: email.trim(), reward, answers, submissionKey: submissionKey.current, verificationId: verification.verificationId, verificationToken: verification.verificationToken, website }),
        signal: AbortSignal.timeout(25000),
      });
      const result = await response.json();
      if (result.code === 'SURVEY_CLOSED') setSurveyOpen(false);
      if (result.code === 'SURVEY_VERSION_CHANGED') { setVerification(null); submissionKey.current = ''; setAnswers({}); setStep(-1); void loadDefinition(); }
      if (result.code === 'SURVEY_RESET') { setVerification(null); submissionKey.current = ''; setAnswers({}); setStep(-1); }
      if (result.code === 'SURVEY_OTP_REQUIRED') { setVerification(null); resumeStep.current = step; setVerifyingPhone(true); }
      if (!response.ok) throw new Error(Array.isArray(result.message) ? result.message.join(' ') : result.message || 'Pengiriman belum berhasil. Silakan coba lagi.');
      setReceipt(result);
      if (result.voucher?.token) {
        const url = new URL(window.location.href); url.searchParams.set('voucher', result.voucher.token);
        window.history.replaceState(null, '', url);
      }
      setAnswers({}); setEmail('');
    } catch (error) {
      setSubmitError(error instanceof Error && error.name !== 'TimeoutError' ? error.message : 'Koneksi terputus. Coba kirim kembali dengan tombol di bawah.');
    } finally { busy.current = false; setSubmitting(false); }
  };

  const toggleVideo = async () => {
    if (!video.current) return;
    if (!video.current.paused) { video.current.pause(); setPaused(true); }
    else { try { await video.current.play(); setPaused(false); } catch { setPaused(true); } }
  };

  const selectedReward = surveyRewards.find(option => option.value === reward);
  const isReview = !!definition && step === definition.sections.length;
  const section = definition?.sections[step];
  const questionCount = definition?.sections.reduce((n, section) => n + section.questions.length, 0) ?? 0;
  const stepCount = (definition?.sections.length ?? sectionNames.length) + 1;
  const completed = definition ? definition.sections.flatMap(item => item.questions).filter(question => answers[question.id]?.trim()).length : 0;

  return (
    <main className="mobility-survey">
      <section className="survey-hero" aria-labelledby="survey-hero-title">
        <div className="survey-hero-inner">
          <div className="survey-hero-copy">
            <p className="survey-eyebrow"><span /> RE:FLOW COMMUNITY RESEARCH</p>
            <h1 id="survey-hero-title">Mataram bergerak.<br /><em>Suaramu menentukan.</em></h1>
            <p>Perjalanan ke kampus, ke kantor, atau sekadar menikmati kota. Bantu kami membuat mobilitas listrik yang lebih dekat dengan kebutuhanmu.</p>
            <div className="survey-hero-facts"><span><Clock3 size={17} /> 8–12 menit</span><span><LockKeyhole size={17} /> Identitas tidak dipublikasikan</span></div>
            <a className="survey-primary survey-hero-cta" href="#isi-survei">{step >= 0 ? 'Lanjutkan survei' : 'Ikut bentuk perjalanan berikutnya'}</a>
            <p className="survey-collab">Penelitian kolaboratif<br /><strong>GRIDWIZ Energy & Mobility <span>·</span> Universitas Mataram <span>·</span> Archie Impact Ecosystem</strong></p>
          </div>
          <div className="survey-hero-media">
            <video ref={video} src="/video/home/companyprofile.mp4" poster="/images/events/gobarSunset.png" muted loop playsInline preload="none" aria-label="Mengenal mobilitas listrik Gridwiz dan Re:Flow" onPause={() => setPaused(true)} onPlay={() => setPaused(false)} />
            <div className="survey-media-shade" />
            <div className="survey-media-caption"><span>MOBILITAS KECIL. DAMPAK BESAR.</span><p>Kota yang lebih baik<br />dimulai dari kita.</p></div>
            <button type="button" className="survey-video-control" onClick={toggleVideo} aria-label={paused ? 'Putar video Gridwiz' : 'Jeda video Gridwiz'}>{paused ? <Play size={18} /> : <Pause size={18} />}</button>
          </div>
        </div>
      </section>

      <section id="isi-survei" ref={formTop} className="survey-workspace" aria-labelledby="survey-form-title">
        {voucherLoadError && <p className="survey-error-box" role="alert">{voucherLoadError}</p>}
        {restoringVoucher ? <p className="survey-restoring" role="status">Menyiapkan voucher kamu…</p> : receipt ? (
          <div className="survey-result">
            <CheckCircle2 size={60} strokeWidth={1.5} />
            <p className="survey-eyebrow">SUARAMU SUDAH TERSIMPAN</p>
            <h2 id="survey-form-title" tabIndex={-1} ref={heading}>Terima kasih sudah ikut bergerak.</h2>
            <p>Jawabanmu membantu kami memahami perjalanan hari ini dan merancang mobilitas Mataram yang lebih baik.</p>
            {receipt.voucher ? <PremiumVoucher voucher={receipt.voucher} refresh={refreshVoucher} /> : <div className="survey-receipt"><span>Pilihanmu</span><strong>{surveyRewards.find(option => option.value === receipt.reward)?.label}</strong><p>{receipt.reward === 'NONE' ? 'Terima kasih telah berkontribusi tanpa memilih hadiah.' : 'Pilihan hadiah tercatat. Voucher untuk jawaban ini belum diterbitkan.'}</p><small>Referensi jawaban: {receipt.id}</small></div>}
            <Link href="/products/e-bike" className="survey-primary">Kenali Re:Flow lebih dekat</Link>
          </div>
        ) : surveyOpen === false ? (
          <div className="survey-result" role="status">
            <LockKeyhole size={48} />
            <h2 id="survey-form-title" tabIndex={-1} ref={heading}>Pengisian survei sudah ditutup</h2>
            <p>Terima kasih atas antusiasme dan partisipasimu. Saat ini kami tidak menerima jawaban baru.</p>
            <p>Voucher yang sudah diterbitkan tetap bisa dibuka melalui tautan di email.</p>
            <Link href="/" className="survey-primary">Kembali ke beranda</Link>
          </div>
        ) : declined ? (
          <div className="survey-result"><Heart size={50} /><h2 id="survey-form-title" ref={heading} tabIndex={-1}>Terima kasih sudah mampir.</h2><p>Partisipasi sepenuhnya pilihanmu. Survei selesai dan jawabanmu tidak dikirim atau disimpan.</p><Link href="/" className="survey-primary">Kembali ke beranda</Link></div>
        ) : verifyingPhone ? (
          <SurveyPhoneVerification submissionKey={submissionKey.current} initialPhone={answers.q4 || ''} onBack={() => setVerifyingPhone(false)} onClosed={() => setSurveyOpen(false)} onVerified={value => { setVerification(value); setAnswer('q4', value.phone); setVerifyingPhone(false); setStep(resumeStep.current); }} />
        ) : step < 0 ? (
          <>
            <div className="survey-section-heading"><div><p className="survey-eyebrow">SEBELUM MULAI</p><h2 id="survey-form-title" ref={heading} tabIndex={-1}>Satu survei. Pilihanmu sendiri.</h2><p>Pilih apresiasi yang paling cocok untukmu. Kamu juga bisa ikut tanpa memilih hadiah.</p></div><span className="survey-small-badge"><Gift size={17} /> PILIH SALAH SATU</span></div>
            <fieldset className="survey-rewards" aria-describedby={errors.reward ? 'reward-error' : undefined} aria-invalid={!!errors.reward}>
              <legend className="survey-sr-only">Pilihan apresiasi survei</legend>
              {surveyRewards.map((option, index) => (
                <label key={option.value} className={`survey-reward ${reward === option.value ? 'is-selected' : ''} ${definition?.rewards.find(item => item.value === option.value)?.available === false ? 'is-unavailable' : ''}`}>
                  <input type="radio" name="reward" value={option.value} disabled={definition?.rewards.find(item => item.value === option.value)?.available === false} checked={reward === option.value} onChange={() => { setReward(option.value); setErrors({}); }} />
                  <span className="survey-reward-check">{reward === option.value && <Check size={14} />}</span>
                  <div className={`survey-reward-visual survey-reward-visual-${index}`}>
                    {option.image ? <Image src={option.image} width={260} height={170} alt={index === 0 ? 'E-Bike Re:Flow' : 'E-Motor E2 Re:Flow'} /> : index === 2 ? <><Wallet size={45} strokeWidth={1.4} /><strong>20<span>k</span></strong></> : <Heart size={58} strokeWidth={1.2} />}
                  </div>
                  <div className="survey-reward-copy"><span>{option.eyebrow}</span><h3>{option.label}</h3><p>{definition?.rewards.find(item => item.value === option.value)?.available === false ? 'Pilihan ini belum tersedia. Kamu bisa memilih apresiasi lainnya.' : option.description}</p></div>
                </label>
              ))}
            </fieldset>
            {errors.reward && <p id="reward-error" className="survey-error" role="alert">{errors.reward}</p>}
            <div className="survey-start-row"><p><LockKeyhole size={18} /> Tanpa login untuk mengisi. Voucher, QR, dan PDF langsung tersedia setelah survei dikirim, dengan salinan otomatis ke email. Satu email dan nomor HP, satu kali pengisian.</p><button type="button" className="survey-primary" onClick={start} disabled={!definition || definitionLoading}>{definitionLoading ? 'Menyiapkan survei…' : 'Mulai survei'}</button></div>
            {definitionError && <div className="survey-error-box" role="alert">{definitionError} <button type="button" onClick={() => void loadDefinition()}>Coba lagi</button></div>}
            <div className="survey-expect"><div><Bike size={22} /><h3>Semua pengalaman berarti</h3><p>Sudah pernah mencoba atau baru penasaran? Kami ingin mendengar keduanya.</p></div><div><Mail size={22} /><h3>Jawabanmu punya tempat</h3><p>Email digunakan untuk pencatatan responden dan komunikasi terkait survei serta hadiah.</p></div><div><Zap size={22} /><h3>Lebih baik, bersama</h3><p>Masukanmu menjadi bahan penelitian dan pengembangan layanan di Mataram.</p></div></div>
          </>
        ) : definition ? (
          <div className="survey-form-layout">
            <aside className="survey-progress-panel">
              <p className="survey-eyebrow">PERJALANAN SURVEIMU</p><h2>Setiap pendapat<br />membawa perubahan.</h2>
              <div className="survey-progress-track" role="progressbar" aria-label="Progres bagian survei" aria-valuemin={0} aria-valuemax={stepCount} aria-valuenow={step}><span style={{ width: `${step / stepCount * 100}%` }} /></div>
              <p className="survey-progress-caption">{completed} dari {questionCount} pertanyaan terisi</p>
              <ol>{[...sectionNames, 'Periksa & kirim'].map((name, index) => <li key={name} className={index === step ? 'is-current' : index < step ? 'is-complete' : ''}><span>{index < step ? <Check size={13} /> : index + 1}</span>{name}</li>)}</ol>
              <div className="survey-selected-mini"><Gift size={19} /><div><span>Pilihan apresiasi</span><strong>{selectedReward?.label}</strong><button type="button" onClick={() => setStep(-1)}>Ubah pilihan</button></div></div>
              <p className="survey-session-note">Jawaban tetap ada selama halaman ini terbuka. Nomor HP diverifikasi melalui SMS. Email dan jawaban baru dikirim setelah kamu menekan Kirim.</p>
            </aside>
            <div className="survey-form-card">
              <div className="survey-form-mobile-progress">Bagian {step + 1} dari {stepCount} <span>{isReview ? 'Periksa & kirim' : sectionNames[step]}</span></div>
              <h2 id="survey-form-title" ref={heading} tabIndex={-1}>{isReview ? 'Sudah siap dibagikan?' : sectionNames[step]}</h2>
              <p className="survey-form-intro">{isReview ? 'Periksa kembali email, pilihan apresiasi, dan jawabanmu sebelum mengirim.' : section?.description}</p>
              {step === 0 && <div className="survey-consent-info"><p>{definition.introduction}</p><p><strong>Tentang data pribadi:</strong> email wajib disimpan sebagai identitas responden dan untuk komunikasi survei/hadiah. Nomor HP wajib untuk memastikan satu kali pengisian per email dan nomor. Data survei terpisah dari akun pelanggan. Identitas tidak dipublikasikan; hasil penelitian dianalisis secara agregat.</p></div>}
              <form onSubmit={event => { event.preventDefault(); if (isReview) void submit(); else next(); }} noValidate>
                <div className="survey-honeypot" aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" value={website} onChange={event => setWebsite(event.target.value)} /></label></div>
                {step === 1 && <div className="survey-question"><label htmlFor="survey-email">Alamat email <span className="survey-required">*</span></label><p className="survey-field-hint">Satu email dan nomor HP hanya boleh mengisi satu kali. Pastikan keduanya aktif dan benar.</p><input id="survey-email" type="email" inputMode="email" autoComplete="email" maxLength={254} value={email} onChange={event => { setEmail(event.target.value); setErrors(previous => ({ ...previous, email: '' })); }} aria-invalid={!!errors.email} aria-describedby={errors.email ? 'survey-email-error' : undefined} placeholder="nama@email.com" />{errors.email && <p className="survey-error" id="survey-email-error" role="alert">{errors.email}</p>}</div>}
                {section?.questions.map(question => question.id === 'q4' ? <div key={question.id} className="survey-question"><label htmlFor="survey-q4">{question.number}. Nomor HP aktif <span className="survey-required">* Wajib</span> <CheckCircle2 size={16} /></label><input id="survey-q4" type="tel" required aria-required="true" value={`+${answers.q4 || ''}`} readOnly /><p className="survey-field-hint">Nomor HP wajib diverifikasi melalui OTP sebagai syarat mendapatkan hadiah. Nomor ini sudah terverifikasi melalui SMS.</p><button type="button" className="survey-text-button" onClick={() => { resumeStep.current = step; setVerifyingPhone(true); }}>Ubah nomor / verifikasi ulang</button></div> : <QuestionField key={question.id} question={question} value={answers[question.id] ?? ''} error={errors[question.id]} onChange={value => setAnswer(question.id, value)} />)}
                {isReview && <>
                  <div className="survey-review-contact"><div><span>Email responden</span><strong>{email}</strong><button type="button" onClick={() => setStep(1)}>Ubah email</button></div><div><span>Pilihan apresiasi</span><strong>{selectedReward?.label}</strong><button type="button" onClick={() => setStep(-1)}>Ubah pilihan</button></div></div>
                  {definition.sections.map((item, index) => <details className="survey-review-section" key={item.id}><summary>{sectionNames[index]} <span>{item.questions.length} pertanyaan</span></summary><dl>{item.questions.map(question => <div key={question.id}><dt>{question.number}. {question.label}</dt><dd>{answers[question.id] || 'Tidak diisi (opsional)'}</dd></div>)}</dl><button type="button" className="survey-text-button" onClick={() => setStep(index)}>Edit bagian ini</button></details>)}
                  <p className="survey-field-hint survey-submit-note">Dengan mengirim, kamu menyetujui penyimpanan email dan jawaban untuk penelitian serta pengiriman voucher apresiasi. Pastikan email benar: voucher diterbitkan otomatis dan hanya dapat ditukar satu kali. Hadiah masuk ke akun Re:Flow saat kode ditukar.</p>
                </>}
                {submitError && <p className="survey-error-box" role="alert">{submitError}</p>}
                <div className="survey-form-actions"><button type="button" className="survey-secondary" disabled={submitting} onClick={() => { setErrors({}); setSubmitError(''); setStep(previous => previous - 1); }}>Kembali</button><span>{isReview ? 'Terima kasih atas waktumu' : '* Wajib diisi'}</span><button type="submit" className="survey-primary" disabled={submitting}>{submitting ? 'Mengirim jawaban…' : isReview ? 'Kirim jawaban survei' : 'Lanjutkan'}</button></div>
              </form>
            </div>
          </div>
        ) : null}
      </section>
      <SurveyCount refreshKey={receipt?.id} />
      <footer className="survey-footer"><Link href="/">GRIDWIZ <span>Energy & Mobility</span></Link><p>Perjalanan lebih bersih. Kota lebih hidup.</p><Link href="/products/e-motor">Jelajahi E-Motor Re:Flow</Link></footer>
    </main>
  );
}

function QuestionField({ question, value, error, onChange }: { question: SurveyQuestion; value: string; error?: string; onChange: (value: string) => void }) {
  const errorId = `survey-${question.id}-error`;
  const title = <>{question.number}. {question.label} {question.required ? <span className="survey-required">*</span> : <small>(opsional)</small>}</>;
  if (question.type === 'tel' || question.type === 'textarea') return <div className="survey-question">
    <label htmlFor={`survey-${question.id}`}>{title}</label>
    {question.type === 'tel' ? <input id={`survey-${question.id}`} type="tel" autoComplete="tel" placeholder="Contoh: 0812 3456 7890" maxLength={30} value={value} onChange={event => onChange(event.target.value)} aria-invalid={!!error} aria-describedby={error ? errorId : undefined} /> : <><textarea id={`survey-${question.id}`} rows={5} maxLength={5000} placeholder="Apa yang ingin kamu lihat berbeda? Ceritakan di sini…" value={value} onChange={event => onChange(event.target.value)} aria-invalid={!!error} aria-describedby={error ? errorId : undefined} /><p className="survey-character-count">{value.length}/5000</p></>}
    {error && <p className="survey-error" role="alert" id={errorId}>{error}</p>}
  </div>;
  return <fieldset id={`survey-${question.id}`} className="survey-question" aria-invalid={!!error} aria-describedby={error ? errorId : undefined}>
    <legend>{title}</legend>
    <div className={question.type === 'scale' ? 'survey-scale' : 'survey-options'}>
      {question.options.map(option => <label key={option} className={`survey-option ${value === option ? 'is-selected' : ''}`}><input type="radio" name={question.id} value={option} checked={value === option} onChange={() => onChange(option)} /><span>{option}</span>{value === option && <Check size={16} />}</label>)}
    </div>
    {question.type === 'scale' && <div className="survey-scale-labels"><span>{question.scaleLabels?.min || 'Sangat tidak setuju'}</span><span>{question.scaleLabels?.max || 'Sangat setuju'}</span></div>}
    {error && <p className="survey-error" role="alert" id={errorId}>{error}</p>}
  </fieldset>;
}
