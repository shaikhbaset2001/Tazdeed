import { useState } from 'react';
import {
  BookOpen,
  Check,
  CheckSquare,
  Copy,
  Database,
  Download,
  FileCode2,
  Sparkles,
  Square,
} from 'lucide-react';
import supabaseSchemaSql from '../../../supabase/schema.sql?raw';
import appsScriptCode from '../../../automation/tazdeed-apps-script.gs?raw';
import banglaSetupGuide from '../../../docs/SETUP_GUIDE_BN.md?raw';

interface AdminSetupHubProps {
  dataSource: 'supabase' | 'local-preview';
  coursesCount: number;
  busy: boolean;
  onRequestSeedStarterCatalog: () => void;
}

type SetupSubTab = 'guide' | 'supabase' | 'appscript';

interface ChecklistStep {
  id: string;
  title: string;
  detail: string;
}

const SETUP_CHECKLIST: ChecklistStep[] = [
  {
    id: 'sql',
    title: '১. Supabase SQL রান সম্পন্ন',
    detail: 'Supabase SQL Editor-এ /supabase/schema.sql পেস্ট করে Run করা হয়েছে (১৩টি খালি টেবিল + RLS)।',
  },
  {
    id: 'vercel',
    title: '২. Vercel Environment Variables সেট',
    detail: 'SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY এবং SESSION_SECRET যোগ করে রি-ডিপ্লয় করা হয়েছে।',
  },
  {
    id: 'gas_paste',
    title: '৩. Google Sheet-এ Apps Script পেস্ট',
    detail: 'Extensions → Apps Script-এ কোড পেস্ট ও সেভ করে Sheet রিলোড দেওয়া হয়েছে।',
  },
  {
    id: 'gas_keys',
    title: '৪. Script Properties-এ Supabase কী সেট',
    detail: 'Tazdeed Sync → 1. Setup Supabase Keys দিয়ে কী ও অ্যালার্ট ইমেইল নিরাপদে সেভ করা হয়েছে।',
  },
  {
    id: 'gas_tabs',
    title: '৫. ১২টি ট্যাব তৈরি ও প্রথম Smart Sync',
    detail: '2. Create / Update All 12 Tabs ও 3. Smart Two-Way Sync চালিয়ে অটো-ট্রিগার চালু করা হয়েছে।',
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
    <div className="space-y-2.5 text-sm leading-relaxed text-[#15221D]">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) return <div key={idx} className="h-1" />;
        if (line === '---') {
          return <hr key={idx} className="border-[#E5E1D6] my-3" />;
        }
        if (line.startsWith('# ')) {
          return (
            <h3 key={idx} className="font-display text-xl font-semibold text-[#15221D] pt-1">
              {line.slice(2)}
            </h3>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h4 key={idx} className="font-display text-base font-semibold text-[#0F4C3A] pt-3">
              {line.slice(3)}
            </h4>
          );
        }
        if (line.startsWith('> ')) {
          return (
            <p
              key={idx}
              className="text-xs text-[#52635C] bg-[#FAF8F3] border border-[#E5E1D6] rounded-md px-3.5 py-2.5"
            >
              {renderInlineCodeAndBold(line.slice(2))}
            </p>
          );
        }
        if (/^\d+\.\s+/.test(line)) {
          return (
            <p key={idx} className="text-[13px] text-[#15221D] ps-3">
              {renderInlineCodeAndBold(line)}
            </p>
          );
        }
        if (line.startsWith('- ') || line.startsWith('   - ')) {
          const indent = line.startsWith('   - ') ? 'ps-7' : 'ps-3';
          const text = line.replace(/^\s*-\s+/, '');
          return (
            <p key={idx} className={`text-[13px] text-[#15221D] ${indent}`}>
              <span className="text-[#B08D57] me-2">·</span>
              {renderInlineCodeAndBold(text)}
            </p>
          );
        }
        return (
          <p key={idx} className="text-[13px] text-[#52635C]">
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
          className="font-mono text-[12px] px-1.5 py-0.5 bg-[#FAF8F3] border border-[#E5E1D6] rounded text-[#0F4C3A]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-[#15221D]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function AdminSetupHub({
  dataSource,
  coursesCount,
  busy,
  onRequestSeedStarterCatalog,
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
      // Fallback textarea copy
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
      <div className="bg-white border border-[#E5E1D6] rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F2EFE7] pb-4">
          <div className="space-y-1 max-w-2xl">
            <h3 className="font-display text-lg font-semibold text-[#15221D]">
              One-Click Supabase ও Google Apps Script সেটআপ হাব
            </h3>
            <p className="text-xs text-[#52635C]">
              রেপোর মূল ফাইল থেকেই সরাসরি লোড হয়—ভবিষ্যতে স্কিমা বা স্ক্রিপ্ট আপডেট করলে এখানকার কপি বাটন ও বাংলা গাইড স্বয়ংক্রিয়ভাবে আপডেট হয়ে যাবে।
            </p>
            <p className="text-xs text-[#52635C] font-mono tabular-nums pt-1">
              Schema v1.1.0 · 13 Empty Tables + RLS · 12 Sheet Sync Tabs · Updated-At Smart Merge
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy('quick_sql', supabaseSchemaSql)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedKey === 'quick_sql' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedKey === 'quick_sql' ? 'SQL কপি হয়েছে' : 'Copy Supabase SQL'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopy('quick_gas', appsScriptCode)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#15221D] bg-[#FAF8F3] border border-[#E5E1D6] hover:border-[#0F4C3A] rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedKey === 'quick_gas' ? (
                <Check className="w-3.5 h-3.5 text-[#0F4C3A]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#0F4C3A]" />
              )}
              <span>{copiedKey === 'quick_gas' ? 'Apps Script কপি হয়েছে' : 'Copy Apps Script'}</span>
            </button>
          </div>
        </div>

        {/* Optional Starter Catalog Action when Live Supabase is Connected & Empty */}
        {dataSource === 'supabase' && coursesCount === 0 && (
          <div className="p-4 bg-[#FAF8F3] border border-[#E5E1D6] rounded-md flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 text-xs">
              <p className="font-semibold text-[#15221D]">
                লাইভ Supabase সংযুক্ত হয়েছে — টেবিলগুলো বর্তমানে খালি আছে
              </p>
              <p className="text-[#52635C]">
                আপনি Google Sheet থেকে নিজের কোর্স সিংক করতে পারেন, অথবা চাইলে এক ক্লিকে Tazdeed-এর প্রাথমিক ৫টি কোর্স, ৪টি প্যাকেজ ও ২ জন শিক্ষক যোগ করতে পারেন।
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onRequestSeedStarterCatalog}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>প্রাথমিক ক্যাটালগ সিড করুন (ঐচ্ছিক)</span>
            </button>
          </div>
        )}

        {/* Sub-Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F2EFE7] rounded-lg w-fit">
          {(
            [
              { id: 'guide', label: `বাংলা গাইড ও চেকলিস্ট (${completedSteps}/${SETUP_CHECKLIST.length})`, icon: BookOpen },
              { id: 'supabase', label: `Supabase SQL (${sqlLineCount} lines)`, icon: Database },
              { id: 'appscript', label: `Google Apps Script (${gasLineCount} lines)`, icon: FileCode2 },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  subTab === item.id
                    ? 'bg-white text-[#0F4C3A] shadow-xs'
                    : 'text-[#52635C] hover:text-[#15221D]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="tabular-nums">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* SUB-TAB 1: Bangla Setup Guide & Interactive Checklist */}
        {subTab === 'guide' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-1">
            {/* Left: Interactive 5-Step Progress Checklist */}
            <div className="lg:col-span-4 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-[#15221D]">সেটআপ অগ্রগতি চেকলিস্ট</h4>
                <span className="font-mono text-xs text-[#0F4C3A] font-semibold tabular-nums">
                  {completedSteps}/{SETUP_CHECKLIST.length}
                </span>
              </div>

              <div className="divide-y divide-[#F2EFE7] border border-[#E5E1D6] rounded-md bg-[#FAF8F3]">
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
                        <CheckSquare className="w-4 h-4 text-[#0F4C3A] shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-4 h-4 text-[#52635C] shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-0.5">
                        <p
                          className={`text-xs font-semibold ${
                            checked ? 'line-through text-[#52635C]' : 'text-[#15221D]'
                          }`}
                        >
                          {step.title}
                        </p>
                        <p className="text-[11px] text-[#52635C] leading-relaxed">{step.detail}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy('guide_md', banglaSetupGuide)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#15221D] bg-white border border-[#E5E1D6] hover:border-[#0F4C3A] rounded-md cursor-pointer"
                >
                  {copiedKey === 'guide_md' ? (
                    <Check className="w-3.5 h-3.5 text-[#0F4C3A]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#52635C]" />
                  )}
                  <span>{copiedKey === 'guide_md' ? 'কপি হয়েছে' : 'গাইড কপি করুন'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile('TAZDEED_SETUP_GUIDE_BN.md', banglaSetupGuide, 'text/markdown;charset=utf-8')
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#15221D] bg-white border border-[#E5E1D6] hover:border-[#0F4C3A] rounded-md cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#52635C]" />
                  <span>Download .md</span>
                </button>
              </div>
            </div>

            {/* Right: Full Rendered Bengali Setup & Maintenance Manual */}
            <div className="lg:col-span-8 border border-[#E5E1D6] rounded-md p-5 bg-white max-h-[620px] overflow-y-auto">
              <SafeMarkdownViewer markdown={banglaSetupGuide} />
            </div>
          </div>
        )}

        {/* SUB-TAB 2: One-Click Supabase SQL Viewer */}
        {subTab === 'supabase' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#52635C] space-y-0.5">
                <p className="font-semibold text-[#15221D]">
                  Supabase One-Click SQL (১৩টি খালি টেবিল · RLS · অটো updated_at ট্রিগার)
                </p>
                <p>
                  Supabase Dashboard → SQL Editor → New query → পেস্ট করে Run করুন। কোনো ডেমো ডেটা নেই এবং বারবার রান করা নিরাপদ।
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy('sql_tab', supabaseSchemaSql)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === 'sql_tab' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedKey === 'sql_tab' ? 'কপি হয়েছে' : 'Copy Full SQL'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile('tazdeed-supabase-schema.sql', supabaseSchemaSql, 'text/sql;charset=utf-8')
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#15221D] bg-[#FAF8F3] border border-[#E5E1D6] hover:border-[#0F4C3A] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .sql</span>
                </button>
              </div>
            </div>

            <pre className="p-4 bg-[#15221D] text-[#FAF8F3] rounded-md text-[12px] font-mono leading-relaxed overflow-x-auto max-h-[540px] overflow-y-auto">
              <code>{supabaseSchemaSql}</code>
            </pre>
          </div>
        )}

        {/* SUB-TAB 3: One-Click Google Apps Script Viewer */}
        {subTab === 'appscript' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#52635C] space-y-0.5">
                <p className="font-semibold text-[#15221D]">
                  Google Apps Script (OnClick মেনু · ১২ ট্যাব · updated_at স্মার্ট সিংক · Drive ব্যাকআপ · ইমেইল অ্যালার্ট · অটো ট্রিগার)
                </p>
                <p>
                  Google Sheet → Extensions → Apps Script-এ পুরো কোড পেস্ট করে Save করুন। কীগুলো কোডে নয়, Script Properties-এ সেভ হবে।
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy('gas_tab', appsScriptCode)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F4C3A] hover:bg-[#0B3A2C] rounded-md cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === 'gas_tab' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#15221D] bg-[#FAF8F3] border border-[#E5E1D6] hover:border-[#0F4C3A] rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .gs</span>
                </button>
              </div>
            </div>

            <pre className="p-4 bg-[#15221D] text-[#FAF8F3] rounded-md text-[12px] font-mono leading-relaxed overflow-x-auto max-h-[540px] overflow-y-auto">
              <code>{appsScriptCode}</code>
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
