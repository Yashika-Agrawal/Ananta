import React from 'react';
import { X, BookOpen } from 'lucide-react';
import {
  formatReferenceForDisplay,
  formatVerseForDisplay,
  SourceLayerEntry,
  SourceLayerKind,
} from '../../data/dhruvaExperience';

interface ScripturalDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  devanagariTitle: string;
  sanskritVerse: string;
  sourceText: string;
  verified?: boolean;
  sourceUrl?: string;
  narration?: string;
  sourceLayers?: SourceLayerEntry[];
  traditionalPurport?: string;
  philosophicalContext?: string;
}

const LAYER_BADGE: Record<SourceLayerKind, string> = {
  'primary-source': 'Primary Source',
  'other-scripture': 'Other Scripture',
  commentary: 'Commentary',
  retelling: 'Retelling',
  'ananta-adaptation': 'Ananta Adaptation',
};

export const ScripturalDrawer: React.FC<ScripturalDrawerProps> = ({
  isOpen,
  onClose,
  title,
  devanagariTitle,
  sanskritVerse,
  sourceText,
  verified = false,
  sourceUrl,
  narration,
  sourceLayers,
  traditionalPurport,
  philosophicalContext,
}) => {
  if (!isOpen) return null;

  const displayVerse = formatVerseForDisplay(sanskritVerse, verified);
  const displaySource = formatReferenceForDisplay(sourceText, verified);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#02050c]/75 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Scriptural Sources"
    >
      <div className="w-full max-w-xl h-full bg-[#070f1d] border-l border-[#d9bc86]/20 shadow-2xl p-6 sm:p-8 overflow-y-auto flex flex-col justify-between text-[#eae0cc]">
        <div>
          {/* Top Header */}
          <div className="flex items-center justify-between pb-4 border-b border-[#d9bc86]/15 mb-6">
            <div className="flex items-center gap-2 text-[#d9bc86] text-[11px] font-sans tracking-[0.22em] uppercase">
              <BookOpen className="w-4 h-4" />
              <span>Scriptural Sources</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-[#b8ae99] hover:text-[#f5ebd6] transition-colors"
              aria-label="Close scriptural drawer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Titles */}
          <h2 className="text-xl font-cinzel text-[#f4ead5] tracking-[0.14em] mb-1">
            {title}
          </h2>
          <p className="font-rozha text-[#d9bc86]/85 text-base mb-6">
            {devanagariTitle}
          </p>

          {/* Sanskrit Shloka Block */}
          <div className="border border-[#d9bc86]/20 bg-[#0b1526] p-5 mb-6">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[10px] font-mono tracking-wider text-[#d9bc86]/80 uppercase">
                Sanskrit Verse
              </span>
              <span
                className={`text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 border ${
                  verified
                    ? 'border-emerald-400/40 text-emerald-200'
                    : 'border-[#d9bc86]/30 text-[#cfc3aa]'
                }`}
              >
                {verified ? 'Verified' : 'Unverified — pending check'}
              </span>
            </div>
            <blockquote className="font-rozha text-lg sm:text-xl text-[#f3e6cc] leading-relaxed whitespace-pre-line mb-3">
              {displayVerse}
            </blockquote>
            <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-[#b8ae99]">
              <span className="text-[#d9bc86]">{displaySource}</span>
              {verified && sourceUrl && (
                <a
                  href={sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="underline hover:text-[#f5ebd6]"
                >
                  Source link
                </a>
              )}
            </div>
          </div>

          {/* Narration / Retelling text */}
          {narration && (
            <div className="mb-6">
              <span className="text-[10px] uppercase tracking-[0.22em] text-[#b8ae99] block mb-2">
                Beat Narration (Retelling)
              </span>
              <p className="font-cormorant italic text-base text-[#e6dac3] leading-relaxed">
                {narration}
              </p>
            </div>
          )}

          {/* Structured Source Layers */}
          {sourceLayers && sourceLayers.length > 0 && (
            <div className="space-y-3 mb-6">
              <h3 className="font-cinzel text-xs tracking-[0.22em] text-[#d9bc86] uppercase">
                Source Layers &amp; Variants
              </h3>
              {sourceLayers.map((entry, idx) => (
                <div
                  key={`${entry.layer}-${idx}`}
                  className="border border-white/10 bg-[#091324] p-4 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] uppercase tracking-[0.18em] text-[#d9bc86]">
                      {LAYER_BADGE[entry.layer]} • {entry.label}
                    </span>
                    <span className="text-[10px] font-mono text-[#a9a08d]">
                      {entry.verified ? 'verified' : 'unverified'}
                      {entry.needsReview ? ' • needs review' : ''}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#ddd2bc] leading-relaxed">
                    {entry.layer === 'primary-source'
                      ? formatVerseForDisplay(entry.text, entry.verified)
                      : entry.text}
                  </p>
                  {entry.reference && (
                    <p className="text-[11px] text-[#a9a08d]">
                      {formatReferenceForDisplay(entry.reference, entry.verified)}
                    </p>
                  )}
                  {entry.variants && entry.variants.length > 0 && (
                    <ul className="pt-1.5 space-y-1 border-t border-white/5 text-[11px] text-[#c7bca7]">
                      {entry.variants.map((variant, vIdx) => (
                        <li key={vIdx}>• {variant}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Legacy fallback fields if used outside Phase 2 */}
          {traditionalPurport && (
            <div className="space-y-2 text-xs sm:text-sm text-[#ddd2bc] leading-relaxed mb-5">
              <h3 className="font-cinzel text-xs tracking-[0.2em] text-[#d9bc86] uppercase">
                Traditional Purport
              </h3>
              <p className="font-cormorant italic text-base text-[#ebe0ca]">
                &ldquo;{traditionalPurport}&rdquo;
              </p>
            </div>
          )}

          {philosophicalContext && (
            <div className="space-y-2 text-xs text-[#b8ae99] leading-relaxed mb-4">
              <h3 className="font-cinzel text-xs tracking-[0.2em] text-[#d9bc86]/80 uppercase">
                Context
              </h3>
              <p className="bg-[#091324] p-3 border border-white/10">{philosophicalContext}</p>
            </div>
          )}
        </div>

        <div className="pt-5 border-t border-[#d9bc86]/15 text-[11px] text-[#a9a08d] flex items-center justify-between">
          <span>Retellings are kept distinct from scriptural citations</span>
          <span className="text-[#d9bc86]/80">VERIFY.md</span>
        </div>
      </div>
    </div>
  );
};
