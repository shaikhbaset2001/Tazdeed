import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, Search } from 'lucide-react';
import { getLanguageMeta, LANGUAGES } from '../i18n/languages';
import type { LanguageCode } from '../types/tazdeed';

interface LanguageSwitcherProps {
  value: LanguageCode;
  onChange: (lang: LanguageCode) => void;
  align?: 'start' | 'end';
  fullWidth?: boolean;
}

export function LanguageSwitcher({
  value,
  onChange,
  align = 'end',
  fullWidth = false,
}: LanguageSwitcherProps) {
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
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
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
    <div ref={containerRef} className={`relative ${fullWidth ? 'block w-full' : 'inline-block'}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={`inline-flex items-center justify-between gap-2 min-h-11 px-3 py-2 text-xs font-medium text-[#1E293B] bg-white border border-[#E6E2D8] rounded-md hover:border-[#1E1B4B] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          fullWidth ? 'w-full' : ''
        }`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <Globe className="w-4 h-4 text-[#1E1B4B] shrink-0" />
          <span className="truncate">{active.nativeName}</span>
          <span className="text-[#475569] font-mono">({active.code.toUpperCase()})</span>
        </span>
        <ChevronDown className="w-4 h-4 text-[#475569] shrink-0" />
      </button>

      {open && (
        <div
          role="listbox"
          className={`absolute z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] bg-white border border-[#E6E2D8] rounded-lg shadow-lg overflow-hidden ${
            align === 'end' ? 'end-0' : 'start-0'
          }`}
        >
          <div className="p-2 border-b border-[#E6E2D8] bg-[#FAF9F6]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#475569] absolute start-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search 21 languages..."
                className="w-full min-h-9 ps-8 pe-2.5 py-1.5 text-xs bg-white text-[#1E293B] border border-[#E6E2D8] rounded focus:outline-none focus:border-[#1E1B4B]"
              />
            </div>
          </div>
          <div className="max-h-64 overflow-y-auto divide-y divide-[#F3F1EC]">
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
                  className={`w-full min-h-10 px-3 py-2 text-start text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#FAF9F6] text-[#1E1B4B] font-semibold'
                      : 'text-[#1E293B] hover:bg-[#FAF9F6]'
                  }`}
                >
                  <span className="truncate">
                    <span>{lang.nativeName}</span>
                    <span className="ms-1.5 text-[#475569] font-normal">· {lang.name}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 shrink-0">
                    {lang.dir === 'rtl' && (
                      <span className="text-[10px] font-mono font-semibold text-[#5C4033]">RTL</span>
                    )}
                    {selected && <Check className="w-3.5 h-3.5 text-[#F59E0B]" />}
                  </span>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <p className="px-3 py-4 text-xs text-[#475569] text-center">No matching language</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
