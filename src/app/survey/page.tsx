import type { Metadata } from 'next';
import SurveyClient from './SurveyClient';
import './survey.css';
import './premium-voucher.css';

export const metadata: Metadata = {
  referrer: 'no-referrer',
  title: 'Survei E-Mobility Mataram',
  description: 'Suaramu ikut membentuk mobilitas Mataram. Bagikan pengalaman dan harapanmu tentang E-Bike, E-Motor, dan Re:Flow.',
  alternates: { canonical: '/survey' },
};

export default function SurveyPage() { return <SurveyClient />; }
