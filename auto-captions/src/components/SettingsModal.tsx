import React, { useState } from 'react';
import { CheckCircle2, ExternalLink, Eye, EyeOff, KeyRound, ShieldCheck, Sparkles, X } from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../constants/presets';
import { ApiSettings } from '../types/captions';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ApiSettings;
  onSave: (next: ApiSettings) => void;
  hasNetlifyServerKey: boolean;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onSave,
  hasNetlifyServerKey,
}) => {
  const [draft, setDraft] = useState<ApiSettings>(settings);
  const [showKey, setShowKey] = useState(false);

  if (!isOpen) return null;

  const activeKey = draft.provider === 'groq' ? draft.groqApiKey : draft.openaiApiKey;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-lg max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]">
        <div className="flex shrink-0 items-center justify-between border-b border-zinc-800 px-4 sm:px-6 py-3.5 sm:py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-zinc-100">AI Transcription Settings</h2>
              <p className="text-xs text-zinc-400">100% Free with Groq Whisper Large v3</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5">
          {hasNetlifyServerKey && (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
              <div>
                <p className="font-semibold">Netlify Server API Key Detected!</p>
                <p className="text-emerald-300/80 mt-0.5">
                  Your site already has <code className="font-mono">GROQ_API_KEY</code> configured on Netlify, so you can generate captions immediately without entering a key here.
                </p>
              </div>
            </div>
          )}

          {/* Provider Toggle */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-2">
              AI Speech Provider
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setDraft({ ...draft, provider: 'groq' })}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                  draft.provider === 'groq'
                    ? 'border-violet-500 bg-violet-500/15 text-zinc-100'
                    : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-sm font-bold">Groq Whisper v3</span>
                  <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                    FREE
                  </span>
                </div>
                <span className="text-[11px] text-zinc-400 mt-1">
                  Ultra-fast (~3s per 10 min video), generous free daily quota
                </span>
              </button>

              <button
                type="button"
                onClick={() => setDraft({ ...draft, provider: 'openai' })}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                  draft.provider === 'openai'
                    ? 'border-violet-500 bg-violet-500/15 text-zinc-100'
                    : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-sm font-bold">OpenAI Whisper</span>
                  <span className="rounded-full bg-zinc-700/60 px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                    PAID
                  </span>
                </div>
                <span className="text-[11px] text-zinc-400 mt-1">
                  Official OpenAI API ($0.006 / min pay-as-you-go)
                </span>
              </button>
            </div>
          </div>

          {/* API Key Input */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {draft.provider === 'groq' ? 'Groq API Key (gsk_...)' : 'OpenAI API Key (sk-...)'}
              </label>
              {draft.provider === 'groq' && (
                <a
                  href="https://console.groq.com/keys"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-violet-400 hover:text-violet-300"
                >
                  Get Free Key (30 sec) <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={activeKey}
                onChange={(e) =>
                  setDraft(
                    draft.provider === 'groq'
                      ? { ...draft, groqApiKey: e.target.value }
                      : { ...draft, openaiApiKey: e.target.value }
                  )
                }
                placeholder={
                  draft.provider === 'groq'
                    ? 'gsk_xxxxxxxxxxxxxxxxxxxxxxxxxxxx'
                    : 'sk-xxxxxxxxxxxxxxxxxxxxxxxxxxxx'
                }
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 pr-10 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-violet-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-200"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-zinc-500">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              Saved locally in your browser only — never sent to any third-party server.
            </p>
          </div>

          {/* Language & Grouping */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                Caption Display Language
              </label>
              <select
                value={draft.language}
                onChange={(e) => setDraft({ ...draft, language: e.target.value })}
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 focus:border-violet-500 focus:outline-none"
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                Words Per Caption ({draft.wordsPerCaption})
              </label>
              <input
                type="range"
                min={1}
                max={10}
                value={draft.wordsPerCaption}
                onChange={(e) =>
                  setDraft({ ...draft, wordsPerCaption: Number(e.target.value) })
                }
                className="w-full accent-violet-500 mt-2.5"
              />
              <div className="flex justify-between text-[10px] text-zinc-500 mt-0.5">
                <span>1 (Punchy)</span>
                <span>4 (Reels)</span>
                <span>10 (Cinema)</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 text-xs text-zinc-400 space-y-1">
            <p className="font-semibold text-zinc-300 flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              Pro Tip for Netlify Anywhere Access:
            </p>
            <p>
              When deploying on Netlify, you can either paste your Groq key once per browser OR add{' '}
              <code className="text-violet-300 font-mono">GROQ_API_KEY</code> in Netlify Site Settings → Environment Variables so every device works automatically!
            </p>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-violet-600 px-5 py-2 text-sm font-semibold text-white hover:bg-violet-500 transition shadow-lg shadow-violet-600/20"
            >
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

