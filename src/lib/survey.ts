export type SurveyQuestion = {
  id: string;
  number: number;
  label: string;
  type: 'single' | 'scale' | 'tel' | 'textarea';
  required: boolean;
  options: string[];
};

export type SurveyDefinition = {
  key: string;
  version: number;
  title: string;
  introduction: string;
  sections: { id: number; title: string; description: string; questions: SurveyQuestion[] }[];
  rewards: { value: string; label: string; description: string; available?: boolean }[];
};

export const surveyRewards = [
  { value: 'EBIKE_DAY', label: 'Membership E-Bike 1 hari', eyebrow: 'VOUCHER MEMBERSHIP', description: 'Gratis 24 jam. Kode dan QR langsung dikirim ke email.', image: '/images/products/ebike.png' },
  { value: 'EMOTOR_DAY', label: 'E2 Free Rent Trial 1 hari', eyebrow: 'TRIAL SEWA GRATIS', description: 'Coba sewa E-Motor E2 gratis selama 24 jam. Voucher dikirim ke email.', image: '/images/products/emotor.png' },
  { value: 'BALANCE_20000', label: 'Saldo Rp20.000', eyebrow: 'SALDO RE:FLOW', description: 'Tukar kode sekali, saldo masuk ke akun Re:Flow.', image: null },
  { value: 'NONE', label: 'Isi survei saja', eyebrow: 'BERBAGI PENDAPAT', description: 'Saya ingin berkontribusi tanpa memilih hadiah.', image: null },
];

export type SurveyVoucher = {
  code: string; title: string; reward: string; token: string; amount: number | null;
  durationMinutes: number | null; allowedModelName: string | null;
  createdAt: string; status: 'UNUSED' | 'REDEEMED' | 'CANCELLED'; redeemedAt: string | null;
  qrDataUrl: string; terms: string[];
  emailStatus: 'PENDING' | 'SENDING' | 'SENT' | 'FAILED'; emailSentAt: string | null;
  emailRetrying: boolean;
};

export type SurveyReceipt = { id: string; reward: string; voucher: SurveyVoucher | null };

export function answerError(question: SurveyQuestion, value: string | undefined): string | null {
  const answer = value?.trim() ?? '';
  if (question.required && !answer) return 'Pilih satu jawaban untuk melanjutkan.';
  if (answer && question.options.length && !question.options.includes(answer)) return 'Pilih salah satu opsi yang tersedia.';
  if (question.type === 'tel' && answer && !/^[+\d\s().-]{7,30}$/.test(answer)) return 'Periksa kembali nomor HP Anda.';
  if (answer.length > (question.type === 'textarea' ? 5000 : 300)) return 'Jawaban terlalu panjang.';
  return null;
}
