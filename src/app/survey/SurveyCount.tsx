'use client';

import { useEffect, useState } from 'react';

export default function SurveyCount({ refreshKey }: { refreshKey?: string }) {
  const [total, setTotal] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/survey/count', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Count unavailable');
        const data = await response.json();
        if (Number.isSafeInteger(data.total) && data.total >= 0 && !controller.signal.aborted) setTotal(data.total);
      })
      .catch(() => { if (!controller.signal.aborted) setTotal(null); });
    return () => controller.abort();
  }, [refreshKey]);

  if (total === null) return null;
  return <p className="survey-response-count" aria-live="polite">Sudah diisi <strong>{total.toLocaleString('id-ID')}</strong> responden</p>;
}
