'use client';

import { createContext, useContext, useEffect, useState } from 'react';

export type AppLanguage = 'en' | 'am';

const STORAGE_KEY = 'ethswitch-fieldforce-lang-v1';

const DICTIONARY = {
  en: {
    navOverview: 'Overview & Graphs',
    navOverviewShort: 'Overview',
    navRepActivity: 'Rep Activity Monitor',
    navRepActivityShort: 'Activity',
    navMyReports: 'My Field Reports',
    navMyReportsShort: 'Reports',
    navCalls: 'Video Support',
    navCallsShort: 'Calls',
    navIssues: 'Field Issues',
    navIssuesShort: 'Issues',
    navTeamBdm: 'Team Control & Emails',
    navTeamSup: 'Attendance & Team',
    navTeamShort: 'Team',

    welcomeBack: 'Welcome back',
    heroBdmSub: 'Nationwide EthSwitch Field Operations · Addis Ababa & Regional Hubs',
    heroSupSub: 'Team Attendance Control (3:00 LT / 11:30 LT) & Daily Performance',
    heroRepFallback: 'Ready for today’s merchant outreach',
    assignedTerritory: 'Assigned Territory',
    exportsPdf: 'Exports & PDF',
    manageTeam: 'Manage Team',
    logMerchantVisit: '+ Log Merchant Visit',

    kpiActiveReps: 'Active Reps',
    kpiMyVisits: 'My Visits',
    kpiTeamVisits: 'Team Visits',
    kpiConvinced: 'Convinced',
    kpiMonthGoal: 'Month Goal',
    kpiOpenIssues: 'Open Issues',
    agreedToday: 'Agreed today',
    monthlyTargetSub: 'Monthly visit target',
    allClearToday: 'All clear today',
    needsFollowUp: 'Needs follow-up',

    attentionTitle: 'Supervisor Attention Required Today',
    reviewAttendanceTeam: 'Review Attendance & Team',

    cardActivityMgrTitle: 'Rep Activity Monitor',
    cardActivityMgrDesc: 'Live OpenStreetMap coverage, check-in approvals, photo proof, and daily plans.',
    cardActivityRepTitle: 'Log Merchant Visits & Plan',
    cardActivityRepDesc: 'Submit merchant reports, snap storefront proof photos, and save tomorrow’s plan.',
    cardIssuesTitle: 'Field Issues & Escalations',
    cardIssuesDesc: 'Report urgent field blockers with photo proof or resolve open escalations.',
    cardExportsTitle: 'CSV Exports & PDF Brief',
    cardExportsDesc: 'Download Excel-ready attendance, visit, and video call reports or print a PDF summary.',

    followUpTitle: 'Today’s & Overdue Merchant Follow-Ups',
    followUpSub: 'Follow up with interested merchants to close onboarding.',
    followUpOverdue: 'Overdue',
    followUpDueToday: 'Due Today',
    followUpCall: 'Call',
    followUpMarkConvinced: 'Mark Convinced',
    followUpSaving: 'Saving...',
    followUpOpenAll: 'View Full Queue',

    broadcastTitle: 'Management Broadcasts & Instructions',
    broadcastSubMgr: 'Post instructions to your team and track who has acknowledged them.',
    broadcastSubRep: 'Read instructions from your Supervisor or BD Manager and tap Acknowledge.',
    broadcastNewBtn: 'New Broadcast',
    broadcastCancelBtn: 'Cancel',
    broadcastPostBtn: 'Send Broadcast Now',
    broadcastSending: 'Sending...',
    broadcastAck: 'Acknowledge',
    broadcastAcked: 'Acknowledged',
    broadcastArchive: 'Hide',
    broadcastUrgent: 'Urgent',
    broadcastNormal: 'Normal',
    broadcastEmpty: 'No active broadcasts right now.',
    broadcastReceipts: 'Read Receipts',
    broadcastPending: 'Not Yet Confirmed',
  },
  am: {
    navOverview: 'ዋና ገጽ እና ግራፎች',
    navOverviewShort: 'ዋና ገጽ',
    navRepActivity: 'የሽያጭ እንቅስቃሴ ክትትል',
    navRepActivityShort: 'እንቅስቃሴ',
    navMyReports: 'የመስክ ሪፖርቶቼ',
    navMyReportsShort: 'ሪፖርት',
    navCalls: 'የቪዲዮ ድጋፍ',
    navCallsShort: 'ቪዲዮ',
    navIssues: 'የመስክ ችግሮች',
    navIssuesShort: 'ችግሮች',
    navTeamBdm: 'የቡድን ቁጥጥር እና ኢሜይል',
    navTeamSup: 'የሰዓት ቁጥጥር እና ቡድን',
    navTeamShort: 'ቡድን',

    welcomeBack: 'እንኳን በደህና ተመለሱ',
    heroBdmSub: 'የኢትስዊች ሀገር አቀፍ የመስክ ሽያጭ ክትትል · አዲስ አበባ እና ክልሎች',
    heroSupSub: 'የቡድን የሥራ ሰዓት ቁጥጥር (3:00 / 11:30 ኢት) እና የዕለት አፈጻጸም',
    heroRepFallback: 'ለዛሬው የነጋዴዎች ጉብኝት ዝግጁ ነዎት',
    assignedTerritory: 'የተመደበ ዞን',
    exportsPdf: 'ኤክሴል እና PDF',
    manageTeam: 'ቡድን አስተዳድር',
    logMerchantVisit: '+ የነጋዴ ጉብኝት መዝግብ',

    kpiActiveReps: 'ንቁ ሠራተኞች',
    kpiMyVisits: 'የዛሬ ጉብኝቶቼ',
    kpiTeamVisits: 'የቡድን ጉብኝቶች',
    kpiConvinced: 'የተስማሙ',
    kpiMonthGoal: 'የወሩ ግብ',
    kpiOpenIssues: 'ያልተፈቱ ችግሮች',
    agreedToday: 'ዛሬ የተስማሙ',
    monthlyTargetSub: 'የወር ጉብኝት ግብ',
    allClearToday: 'ሁሉም ሰላም ነው',
    needsFollowUp: 'ክትትል ያስፈልጋል',

    attentionTitle: 'ዛሬ ትኩረት የሚፈልጉ ጉዳዮች',
    reviewAttendanceTeam: 'የሰዓት እና የቡድን ዝርዝር እይ',

    cardActivityMgrTitle: 'የሽያጭ እንቅስቃሴ እና ካርታ',
    cardActivityMgrDesc: 'የመስክ ካርታ፣ የሰዓት ማረጋገጫ፣ የፎቶ ማስረጃ እና የቀጣይ ቀን ዕቅድ እይ።',
    cardActivityRepTitle: 'የነጋዴ ጉብኝት እና ዕቅድ መዝግብ',
    cardActivityRepDesc: 'የነጋዴ ሪፖርት አስገባ፣ የሱቅ ፎቶ አያይዝ እና የነገውን ዕቅድ አስቀምጥ።',
    cardIssuesTitle: 'የመስክ ችግሮች እና ድጋፍ',
    cardIssuesDesc: 'አስቸኳይ የመስክ ችግሮችን ከፎቶ ጋር ሪፖርት አድርግ ወይም መልስ ስጥ።',
    cardExportsTitle: 'የኤክሴል (CSV) እና PDF ሪፖርት',
    cardExportsDesc: 'የሰዓት፣ የጉብኝት እና የቪዲዮ ጥሪ ሪፖርቶችን በቀላሉ አውርድ።',

    followUpTitle: 'ዛሬ እና ያለፈባቸው የነጋዴ ቀጠሮዎች',
    followUpSub: 'ፍላጎት ያሳዩ ነጋዴዎችን ደውለው በመከታተል ስምምነቱን ያጠናቅቁ።',
    followUpOverdue: 'ቀኑ ያለፈበት',
    followUpDueToday: 'ለዛሬ የተቀጠረ',
    followUpCall: 'ደውል',
    followUpMarkConvinced: 'ተስማምቷል',
    followUpSaving: 'በማስቀመጥ ላይ...',
    followUpOpenAll: 'ሁሉንም ቀጠሮዎች እይ',

    broadcastTitle: 'የሥራ መመሪያዎች እና ማስታወቂያዎች',
    broadcastSubMgr: 'ለቡድንዎ አዲስ መመሪያ ያስተላልፉ እና ማን እንዳነበበው በቀጥታ ይከታተሉ።',
    broadcastSubRep: 'ከሱፐርቫይዘር ወይም ከማናጀር የተላኩ መመሪያዎችን አንብበው ያረጋግጡ።',
    broadcastNewBtn: 'አዲስ ማስታወቂያ',
    broadcastCancelBtn: 'ሰርዝ',
    broadcastPostBtn: 'ማስታወቂያውን ላክ',
    broadcastSending: 'በመላክ ላይ...',
    broadcastAck: 'ተረድቻለሁ (አረጋግጥ)',
    broadcastAcked: 'ተረጋግጧል',
    broadcastArchive: 'ደብቅ',
    broadcastUrgent: 'አስቸኳይ',
    broadcastNormal: 'መደበኛ',
    broadcastEmpty: 'በአሁኑ ጊዜ የተላለፈ ማስታወቂያ የለም።',
    broadcastReceipts: 'ያረጋገጡ ሠራተኞች',
    broadcastPending: 'ገና ያላረጋገጡ',
  },
} as const;

export type TranslationKey = keyof typeof DICTIONARY.en;

interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (next: AppLanguage) => void;
  toggleLang: () => void;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  setLang: () => {},
  toggleLang: () => {},
  t: (key) => DICTIONARY.en[key],
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>('en');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'am') {
        setLangState(saved);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  function setLang(next: AppLanguage) {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }

  function toggleLang() {
    setLang(lang === 'en' ? 'am' : 'en');
  }

  function t(key: TranslationKey): string {
    return DICTIONARY[lang][key];
  }

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggleLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}