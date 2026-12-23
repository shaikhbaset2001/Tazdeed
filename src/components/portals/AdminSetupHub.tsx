import { useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  CheckSquare,
  Copy,
  Database,
  Download,
  FileCode2,
  Palette,
  Square,
  XCircle,
} from 'lucide-react';
import supabaseSchemaSql from '../../../supabase/schema.sql?raw';
import appsScriptCode from '../../../automation/tazdeed-apps-script.gs?raw';
import banglaSetupGuide from '../../../docs/SETUP_GUIDE_BN.md?raw';
import { OFFICIAL_LOGO_URL, TazdeedLogo } from '../TazdeedLogo';

interface AdminSetupHubProps {
  dataSource: 'google-sheet-primary' | 'supabase-cache' | 'local-preview';
  hasGoogleBackendConfig?: boolean;
  hasSupabaseConfig?: boolean;
}

type SetupSubTab = 'guide' | 'supabase' | 'appscript' | 'brandkit';

interface ChecklistStep {
  id: string;
  title: string;
  detail: string;
}

const SETUP_CHECKLIST: ChecklistStep[] = [
  {
    id: 'gas_deploy',
    title: '১. Google Sheet Apps Script পেস্ট ও Web App ডিপ্লয়',
    detail: 'Apps Script কোড পেস্ট → 1. Setup Backend Secret & Supabase → 2. Setup All 14 Tabs & Drive Folders → Deploy as Web App (Anyone)।',
  },
  {
    id: 'sql',
    title: '২. Supabase Slim Public Cache SQL রান',
    detail: 'Supabase SQL Editor-এ /supabase/schema.sql রান করা হয়েছে (মাত্র ৪টি পাবলিক টেবিল + tazdeed-media CDN বাকেট)।',
  },
  {
    id: 'vercel',
    title: '৩. Vercel-এ ৭টি সার্ভার ভ্যারিয়েবল সেট',
    detail: 'APPS_SCRIPT_WEBAPP_URL, APPS_SCRIPT_SECRET, SUPABASE_URL, SUPABASE_SECRET_KEY, TAZDEED_ADMIN_EMAIL, TAZDEED_ADMIN_PASSWORD, STRIPE_SECRET_KEY।',
  },
  {
    id: 'auto_publish',
    title: '৪. Sheet এডিটে অটো-পাবলিশ ট্রিগার চালু',
    detail: 'Tazdeed Sync → Auto-Sync Triggers → Enable Auto-Publish on Public Sheet Edit চালু করা হয়েছে।',
  },
  {
    id: 'daily_backup',
    title: '৫. ডেইলি Drive ব্যাকআপ ও ট্রায়াল অ্যালার্ট চালু',
    detail: 'Enable Daily Drive Backup + Trial Alerts (2 AM) চালু করা হয়েছে (Tazdeed Academy/Backups ফোল্ডারে অটো ব্যাকআপ)।',
  },
];

const BRAND_COLORS = [
  {
    name: 'Persian Indigo',
    hex: '#1E1B4B',
    role: 'Primary Brand Color — লোগো, প্রধান হেডিং, বাটন, অ্যাক্টিভ ট্যাব ও Sheet হেডার',
    lightText: true,
  },
  {
    name: 'Warm Alabaster',
    hex: '#FAF9F6',
    role: 'Primary Background — ওয়েবসাইট, ড্যাশবোর্ড ও ডকুমেন্টের পরিচ্ছন্ন লাইট ব্যাকগ্রাউন্ড',
    lightText: false,
  },
  {
    name: 'Electric Saffron',
    hex: '#F59E0B',
    role: 'Accent / Highlight — গুরুত্বপূর্ণ হাইলাইট, আইকন ডিটেইল ও প্রগ্রেস অ্যাকসেন্ট',
    lightText: false,
  },
  {
    name: 'Walnut Wood',
    hex: '#5C4033',
    role: 'Secondary Warm Tone — সাবটাইটেল, কিকার ও উষ্ণ একাডেমিক ভারসাম্য',
    lightText: true,
  },
  {
    name: 'Deep Slate',
    hex: '#1E293B',
    role: 'Body Typography — মূল পাঠ্য ও দীর্ঘ অনুচ্ছেদের আরামদায়ক পঠনযোগ্যতা',
    lightText: true,
  },
];

const FONT_GROUPS = [
  {
    language: 'ইংরেজি (English · en)',
    heading: 'Outfit',
    body: 'DM Sans',
    sampleHeading: 'Rooted Quranic Mastery',
    sampleBody: 'International 1-on-1 academy combining authenticity with modern clarity.',
  },
  {
    language: 'বাংলা (Bangla · bn)',
    heading: 'Noto Serif Bengali',
    body: 'Noto Sans Bengali',
    sampleHeading: 'শুদ্ধ কুরআন ও আধুনিক শিক্ষা',
    sampleBody: 'আন্তরিক ও আন্তর্জাতিক একাডেমিক মানের ১-অন-১ অনলাইন পাঠশালা।',
  },
  {
    language: 'আরবি ও RTL (ar · ur · fa · ps · prs)',
    heading: 'Scheherazade New',
    body: 'Noto Sans Arabic',
    sampleHeading: 'إتقان القرآن الكريم',
    sampleBody: 'دروس فردية مرنة في القرآن والتجويد والتربية الإسلامية المعاصرة.',
  },
  {
    language: 'অন্যান্য সব ভাষা (Global Fallback)',
    heading: 'Noto Serif',
    body: 'Noto Sans',
    sampleHeading: 'Global Multilingual LMS',
    sampleBody: 'Consistent serif headings paired with crisp sans-serif readability.',
  },
];

function loadSavedChecklist(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem('tazdeed_setup_checklist_v1');
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Safely renders the repo's Markdown Bangla guide as structured React nodes
 * without using dangerouslySetInnerHTML.
 */
function SafeMarkdownViewer({ markdown }: { markdown: string }) {
  const lines = markdown.split('\n');
  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-[#1E293B]">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) return <div key={idx} className="h-1" />;
        if (line === '---') {
          return <hr key={idx} className="border-[#E6E2D8] my-3" />;
        }
        if (line.startsWith('# ')) {
          return (
            <h3 key={idx} className="font-display text-xl font-bold text-[#1E1B4B] pt-1">
              {line.slice(2)}
            </h3>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h4 key={idx} className="font-display text-base font-bold text-[#1E1B4B] pt-3">
              {line.slice(3)}
            </h4>
          );
        }
        if (line.startsWith('> ')) {
          return (
            <p
              key={idx}
              className="text-xs text-[#475569] bg-[#FAF9F6] border border-[#E6E2D8] rounded-md px-3.5 py-2.5"
            >
              {renderInlineCodeAndBold(line.slice(2))}
            </p>
          );
        }
        if (/^\d+\.\s+/.test(line)) {
          return (
            <p key={idx} className="text-[13px] text-[#1E293B] ps-3">
              {renderInlineCodeAndBold(line)}
            </p>
          );
        }
        if (line.startsWith('- ') || line.startsWith('   - ')) {
          const indent = line.startsWith('   - ') ? 'ps-7' : 'ps-3';
          const text = line.replace(/^\s*-\s+/, '');
          return (
            <p key={idx} className={`text-[13px] text-[#1E293B] ${indent}`}>
              <span className="text-[#F59E0B] me-2">·</span>
              {renderInlineCodeAndBold(text)}
            </p>
          );
        }
        return (
          <p key={idx} className="text-[13px] text-[#475569]">
            {renderInlineCodeAndBold(line)}
          </p>
        );
      })}
    </div>
  );
}

function renderInlineCodeAndBold(text: string) {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="font-mono text-[12px] px-1.5 py-0.5 bg-[#FAF9F6] border border-[#E6E2D8] rounded text-[#1E1B4B]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-[#1E1B4B]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function AdminSetupHub({
  dataSource,
  hasGoogleBackendConfig,
  hasSupabaseConfig,
}: AdminSetupHubProps) {
  const [subTab, setSubTab] = useState<SetupSubTab>('guide');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [checklist, setChecklist] = useState<Record<string, boolean>>(loadSavedChecklist);

  const handleCopy = async (key: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = content;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    }
  };

  const toggleChecklist = (id: string) => {
    setChecklist((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        window.localStorage.setItem('tazdeed_setup_checklist_v1', JSON.stringify(next));
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  };

  const completedSteps = SETUP_CHECKLIST.filter((s) => checklist[s.id]).length;
  const sqlLineCount = supabaseSchemaSql.split('\n').length;
  const gasLineCount = appsScriptCode.split('\n').length;

  return (
    <div className="space-y-6">
      {/* Header & Single Source of Truth Summary */}
      <div className="bg-white border border-[#E6E2D8] rounded-lg p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F3F1EC] pb-4">
          <div className="space-y-1 max-w-2xl">
            <h3 className="font-display text-lg font-bold text-[#1E1B4B]">
              One-Click Supabase, Apps Script ও অফিসিয়াল ব্র্যান্ড কিট হাব
            </h3>
            <p className="text-xs text-[#475569] leading-relaxed">
              রেপোর মূল ফাইল থেকেই সরাসরি লোড হয়—ভবিষ্যতে স্কিমা, স্ক্রিপ্ট বা গাইড আপডেট করলে এখানকার কপি বাটন স্বয়ংক্রিয়ভাবে আপডেট থাকবে।
            </p>
            <p className="text-xs text-[#5C4033] font-mono tabular-nums pt-1">
              {hasGoogleBackendConfig || dataSource === 'google-sheet-primary'
                ? 'Google Sheet + Drive Live'
                : hasSupabaseConfig || dataSource === 'supabase-cache'
                  ? 'Supabase Public Cache'
                  : 'Local Preview'}{' '}
              · v2.0.0 · 14 Master Sheet Tabs + Drive · 4-Table Supabase Public Cache
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy('quick_sql', supabaseSchemaSql)}
              className="inline-flex items-center gap-1.5 min-h-11 px-3.5 py-2 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedKey === 'quick_sql' ? (
                <Check className="w-3.5 h-3.5 text-[#F59E0B]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#F59E0B]" />
              )}
              <span>{copiedKey === 'quick_sql' ? 'SQL কপি হয়েছে' : 'Copy Supabase SQL'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopy('quick_gas', appsScriptCode)}
              className="inline-flex items-center gap-1.5 min-h-11 px-3.5 py-2 text-xs font-semibold text-[#1E1B4B] bg-[#FAF9F6] border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedKey === 'quick_gas' ? (
                <Check className="w-3.5 h-3.5 text-[#1E1B4B]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#1E1B4B]" />
              )}
              <span>{copiedKey === 'quick_gas' ? 'Apps Script কপি হয়েছে' : 'Copy Apps Script'}</span>
            </button>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F3F1EC] rounded-lg w-full sm:w-fit">
          {(
            [
              {
                id: 'guide',
                label: `বাংলা গাইড (${completedSteps}/${SETUP_CHECKLIST.length})`,
                icon: BookOpen,
              },
              { id: 'supabase', label: `Supabase SQL (${sqlLineCount})`, icon: Database },
              { id: 'appscript', label: `Apps Script (${gasLineCount})`, icon: FileCode2 },
              { id: 'brandkit', label: 'অফিসিয়াল ব্র্যান্ড কিট', icon: Palette },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-10 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  subTab === item.id
                    ? 'bg-white text-[#1E1B4B] font-semibold shadow-xs'
                    : 'text-[#475569] hover:text-[#1E1B4B]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span className="tabular-nums">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* SUB-TAB 1: Bangla Setup Guide & Interactive Checklist */}
        {subTab === 'guide' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-1">
            <div className="lg:col-span-4 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-[#1E1B4B]">সেটআপ অগ্রগতি চেকলিস্ট</h4>
                <span className="font-mono text-xs text-[#D97706] font-semibold tabular-nums">
                  {completedSteps}/{SETUP_CHECKLIST.length}
                </span>
              </div>

              <div className="divide-y divide-[#F3F1EC] border border-[#E6E2D8] rounded-md bg-[#FAF9F6]">
                {SETUP_CHECKLIST.map((step) => {
                  const checked = Boolean(checklist[step.id]);
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => toggleChecklist(step.id)}
                      className="w-full text-start p-3.5 flex items-start gap-2.5 hover:bg-white/70 transition-colors cursor-pointer"
                    >
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-[#1E1B4B] shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-4 h-4 text-[#475569] shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-0.5">
                        <p
                          className={`text-xs font-semibold ${
                            checked ? 'line-through text-[#475569]' : 'text-[#1E1B4B]'
                          }`}
                        >
                          {step.title}
                        </p>
                        <p className="text-[11px] text-[#475569] leading-relaxed">{step.detail}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy('guide_md', banglaSetupGuide)}
                  className="inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 text-xs font-medium text-[#1E1B4B] bg-white border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer"
                >
                  {copiedKey === 'guide_md' ? (
                    <Check className="w-3.5 h-3.5 text-[#1E1B4B]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#5C4033]" />
                  )}
                  <span>{copiedKey === 'guide_md' ? 'কপি হয়েছে' : 'গাইড কপি করুন'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      'TAZDEED_SETUP_GUIDE_BN.md',
                      banglaSetupGuide,
                      'text/markdown;charset=utf-8'
                    )
                  }
                  className="inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 text-xs font-medium text-[#1E1B4B] bg-white border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#5C4033]" />
                  <span>Download .md</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-8 border border-[#E6E2D8] rounded-md p-5 bg-white max-h-[620px] overflow-y-auto">
              <SafeMarkdownViewer markdown={banglaSetupGuide} />
            </div>
          </div>
        )}

        {/* SUB-TAB 2: One-Click Supabase SQL Viewer */}
        {subTab === 'supabase' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#475569] space-y-0.5">
                <p className="font-semibold text-[#1E1B4B]">
                  Supabase Slim Public Cache SQL v2.0.0 (মাত্র ৪টি পাবলিক টেবিল + tazdeed-media CDN বাকেট + RLS)
                </p>
                <p>
                  Supabase Dashboard → SQL Editor → New query → পেস্ট করে Run করুন। কোনো প্রাইভেট স্টুডেন্ট, পেমেন্ট বা পাসওয়ার্ড টেবিল এখানে তৈরি হয় না।
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy('sql_tab', supabaseSchemaSql)}
                  className="inline-flex items-center gap-1.5 min-h-11 px-3.5 py-2 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === 'sql_tab' ? (
                    <Check className="w-3.5 h-3.5 text-[#F59E0B]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#F59E0B]" />
                  )}
                  <span>{copiedKey === 'sql_tab' ? 'কপি হয়েছে' : 'Copy Full SQL'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      'tazdeed-supabase-schema.sql',
                      supabaseSchemaSql,
                      'text/sql;charset=utf-8'
                    )
                  }
                  className="inline-flex items-center gap-1.5 min-h-11 px-3.5 py-2 text-xs font-medium text-[#1E1B4B] bg-[#FAF9F6] border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .sql</span>
                </button>
              </div>
            </div>

            <pre className="p-4 bg-[#1E1B4B] text-[#FAF9F6] rounded-md text-[12px] font-mono leading-relaxed overflow-x-auto max-h-[540px] overflow-y-auto">
              <code>{supabaseSchemaSql}</code>
            </pre>
          </div>
        )}

        {/* SUB-TAB 3: One-Click Google Apps Script Viewer */}
        {subTab === 'appscript' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#475569] space-y-0.5">
                <p className="font-semibold text-[#1E1B4B]">
                  Google Apps Script Main Backend v2.0.0 (Web App API · ১৪টি মাস্টার ট্যাব · Google Drive ফোল্ডার · Sheet এডিটে অটো Supabase পাবলিশ)
                </p>
                <p>
                  Google Sheet → Extensions → Apps Script-এ পুরো কোড পেস্ট করে Save করুন এবং Web App হিসেবে Deploy করুন। সব কী Script Properties-এ সুরক্ষিত থাকবে।
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy('gas_tab', appsScriptCode)}
                  className="inline-flex items-center gap-1.5 min-h-11 px-3.5 py-2 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === 'gas_tab' ? (
                    <Check className="w-3.5 h-3.5 text-[#F59E0B]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#F59E0B]" />
                  )}
                  <span>{copiedKey === 'gas_tab' ? 'কপি হয়েছে' : 'Copy Full Apps Script'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      'tazdeed-apps-script.gs',
                      appsScriptCode,
                      'application/javascript;charset=utf-8'
                    )
                  }
                  className="inline-flex items-center gap-1.5 min-h-11 px-3.5 py-2 text-xs font-medium text-[#1E1B4B] bg-[#FAF9F6] border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .gs</span>
                </button>
              </div>
            </div>

            <pre className="p-4 bg-[#1E1B4B] text-[#FAF9F6] rounded-md text-[12px] font-mono leading-relaxed overflow-x-auto max-h-[540px] overflow-y-auto">
              <code>{appsScriptCode}</code>
            </pre>
          </div>
        )}

        {/* SUB-TAB 4: Official Tazdeed Brand Kit Reference Guide */}
        {subTab === 'brandkit' && (
          <div className="space-y-6 pt-1">
            {/* Official Logo Preview & Download */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
              <div className="md:col-span-6 p-5 bg-[#FAF9F6] border border-[#E6E2D8] rounded-lg flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#5C4033]">
                    অফিসিয়াল সিম্বল ও ওয়ার্ডমার্ক (Warm Alabaster)
                  </span>
                  <a
                    href={OFFICIAL_LOGO_URL}
                    download="tazdeed-official-logo.png"
                    className="inline-flex items-center gap-1.5 min-h-9 px-3 py-1.5 text-xs font-semibold text-[#FAF9F6] bg-[#1E1B4B] hover:bg-[#151238] rounded-md"
                  >
                    <Download className="w-3.5 h-3.5 text-[#F59E0B]" />
                    <span>Logo PNG</span>
                  </a>
                </div>
                <div className="py-4 flex items-center justify-center">
                  <TazdeedLogo size="lg" wordmark="Tazdeed" />
                </div>
                <p className="text-xs text-[#475569]">
                  জ্যামিতিক পার্সিয়ান ইন্ডিগো আর্চ-গেটওয়ে এবং ভেতর থেকে উঠে আসা ইলেকট্রিক স্যাফ্রন আলোকরশ্মি—নবায়ন ও জ্ঞানের উন্মেষের প্রতীক।
                </p>
              </div>

              <div className="md:col-span-6 p-5 bg-[#1E1B4B] text-[#FAF9F6] rounded-lg flex flex-col justify-between gap-4">
                <span className="text-xs font-semibold text-[#F59E0B]">
                  ডার্ক সারফেস প্রিভিউ (Persian Indigo ব্যানার)
                </span>
                <div className="py-4 flex items-center justify-center">
                  <TazdeedLogo size="lg" wordmark="Tazdeed" inverse />
                </div>
                <p className="text-xs text-[#FAF9F6]/80">
                  ব্র্যান্ড নাম সর্বদা <strong className="text-[#FAF9F6]">Tazdeed</strong> হিসেবে প্রদর্শিত হবে এবং ডোমেইন রেফারেন্স হিসেবে <span className="font-mono text-[#F59E0B]">tazdeed.com</span> ব্যবহৃত হবে।
                </p>
              </div>
            </div>

            {/* 5 Signature Color Swatches with One-Click Hex Copy */}
            <div className="space-y-3">
              <h4 className="font-display text-base font-bold text-[#1E1B4B]">
                সিগনেচার ৫-কালার প্যালেট (এক ক্লিকে হেক্স কপি করুন)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {BRAND_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => void handleCopy(`hex_${c.hex}`, c.hex)}
                    className="text-start bg-white border border-[#E6E2D8] hover:border-[#1E1B4B] rounded-lg overflow-hidden transition-colors cursor-pointer flex flex-col"
                  >
                    <div
                      className="h-20 w-full p-3 flex items-end justify-between border-b border-[#E6E2D8]"
                      style={{ backgroundColor: c.hex }}
                    >
                      <span
                        className={`font-mono text-xs font-semibold ${
                          c.lightText ? 'text-[#FAF9F6]' : 'text-[#1E1B4B]'
                        }`}
                      >
                        {c.hex}
                      </span>
                      {copiedKey === `hex_${c.hex}` ? (
                        <Check
                          className={`w-4 h-4 ${c.lightText ? 'text-[#F59E0B]' : 'text-[#1E1B4B]'}`}
                        />
                      ) : (
                        <Copy
                          className={`w-3.5 h-3.5 ${c.lightText ? 'text-[#FAF9F6]/80' : 'text-[#1E1B4B]/70'}`}
                        />
                      )}
                    </div>
                    <div className="p-3 space-y-1 flex-1">
                      <p className="text-xs font-bold text-[#1E1B4B]">{c.name}</p>
                      <p className="text-[11px] text-[#475569] leading-relaxed">{c.role}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Locked 4-Group Multilingual Typography Matrix */}
            <div className="space-y-3">
              <h4 className="font-display text-base font-bold text-[#1E1B4B]">
                লকড মাল্টিলিঙ্গুয়াল টাইপোগ্রাফি (ভাষা অনুযায়ী স্বয়ংক্রিয় ফন্ট ম্যাপিং)
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {FONT_GROUPS.map((fg) => (
                  <div
                    key={fg.language}
                    className="p-4 bg-[#FAF9F6] border border-[#E6E2D8] rounded-lg space-y-2"
                  >
                    <p className="text-xs font-semibold text-[#5C4033]">{fg.language}</p>
                    <p className="text-xs font-mono text-[#1E1B4B]">
                      Heading: <span className="font-semibold">{fg.heading}</span> · Body:{' '}
                      <span className="font-semibold">{fg.body}</span>
                    </p>
                    <div className="pt-2 border-t border-[#E6E2D8] space-y-1">
                      <p className="text-base font-bold text-[#1E1B4B]">{fg.sampleHeading}</p>
                      <p className="text-xs text-[#475569]">{fg.sampleBody}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Do / Don't Brand Usage Rules */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 bg-white border border-[#E6E2D8] rounded-lg space-y-2">
                <p className="text-xs font-bold text-[#1E1B4B] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                  <span>করণীয় (Do)</span>
                </p>
                <ul className="space-y-1.5 text-xs text-[#475569]">
                  <li>· সর্বদা Warm Alabaster (#FAF9F6) লাইট ব্যাকগ্রাউন্ড ও Persian Indigo (#1E1B4B) মূল বাটন ব্যবহার করুন।</li>
                  <li>· Electric Saffron (#F59E0B) শুধু গুরুত্বপূর্ণ হাইলাইট, আইকন ও প্রগ্রেস অ্যাকসেন্টে রাখুন।</li>
                  <li>· নতুন কোর্স বা শিক্ষকের ছবি কেবল Admin ড্যাশবোর্ডের মাধ্যমে ডায়নামিক URL হিসেবে যুক্ত করুন।</li>
                </ul>
              </div>
              <div className="p-4 bg-white border border-[#E6E2D8] rounded-lg space-y-2">
                <p className="text-xs font-bold text-[#1E1B4B] flex items-center gap-1.5">
                  <XCircle className="w-4 h-4 text-[#B91C1C]" />
                  <span>বর্জনীয় (Don&apos;t)</span>
                </p>
                <ul className="space-y-1.5 text-xs text-[#475569]">
                  <li>· লোগোর রঙ, অনুপাত বা জ্যামিতিক আর্চ-গেটওয়ে পরিবর্তন করবেন না।</li>
                  <li>· পুরনো এমারাল্ড সবুজ বা হার্ডকোডেড স্টক ছবি/ডেমো ডেটা কোডে যোগ করবেন না।</li>
                  <li>· ডার্ক মোড টগল যোগ করে Warm Alabaster ব্র্যান্ড অভিজ্ঞতা ভাঙবেন না।</li>
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
