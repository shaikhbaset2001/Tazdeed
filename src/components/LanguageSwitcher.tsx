import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, Search } from 'lucide-react';
import { getLanguageMeta, LANGUAGES } from '../i18n/languages';
import type { LanguageCode } from '../types/tazdeed';

interface LanguageSwitcherProps {
  value: LanguageCode;
  onChange: (lang: LanguageCode) => void;
  align?: 'start' | 'end';
}

export function LanguageSwitcher({ value, onChange, align = 'end' }: LanguageSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const active = getLanguageMeta(value);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const filtered = LANGUAGES.filter((l) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      l.name.toLowerCase().includes(q) ||
      l.nativeName.toLowerCase().includes(q) ||
      l.code.toLowerCase().includes(q)
    );
  });

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#15221D] bg-white border border-[#E5E1D6] rounded-md hover:border-[#0F4C3A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Globe className="w-3.5 h-3.5 text-[#0F4C3A]" />
        <span>{active.nativeName}</span>
        <span className="text-[#52635C]">({active.code.toUpperCase()})</span>
        <ChevronDown className="w-3.5 h-3.5 text-[#52635C]" />
      </button>

      {open && (
        <div
          role="listbox"
          className={`absolute z-50 mt-2 w-64 bg-white border border-[#E5E1D6] rounded-lg shadow-lg overflow-hidden ${
            align === 'end' ? 'end-0' : 'start-0'
          }`}
        >
          <div className="p-2 border-b border-[#E5E1D6] bg-[#FAF8F3]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#52635C] absolute start-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search 21 languages..."
                className="w-full ps-8 pe-2.5 py-1.5 text-xs bg-white border border-[#E5E1D6] rounded focus:outline-none focus:border-[#0F4C3A]"
              />
            </div>
          </div>
          <div className="max-h-64 overflow-y-auto divide-y divide-[#F2EFE7]">
            {filtered.map((lang) => {
              const selected = lang.code === value;
              return (
                <button
                  key={lang.code}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(lang.code);
                    setOpen(false);
                    setQuery('');
                  }}
                  className={`w-full px-3 py-2 text-start text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#FAF8F3] text-[#0F4C3A] font-semibold'
                      : 'text-[#15221D] hover:bg-[#FAF8F3]'
                  }`}
                >
                  <span className="truncate">
                    <span>{lang.nativeName}</span>
                    <span className="ms-1.5 text-[#52635C] font-normal">· {lang.name}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 shrink-0">
                    {lang.dir === 'rtl' && (
                      <span className="text-[10px] font-mono text-[#B08D57]">RTL</span>
                    )}
                    {selected && <Check className="w-3.5 h-3.5 text-[#0F4C3A]" />}
                  </span>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <p className="px-3 py-4 text-xs text-[#52635C] text-center">No matching language</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
