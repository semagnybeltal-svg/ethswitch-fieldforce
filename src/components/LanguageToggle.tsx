'use client';

import { Languages } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

export default function LanguageToggle() {
  const { lang, toggleLang } = useLanguage();

  return (
    <button
      type="button"
      onClick={toggleLang}
      title={lang === 'en' ? 'Switch to Amharic (አማርኛ)' : 'Switch to English'}
      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-major/25 bg-major-soft/70 px-2.5 py-1.5 text-xs font-bold text-major transition hover:bg-major hover:text-white"
    >
      <Languages className="h-3.5 w-3.5 text-minor" />
      <span>{lang === 'en' ? 'አማ' : 'EN'}</span>
    </button>
  );
}