import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Plus, X } from 'lucide-react';
import type { BoardObject } from '@mirro/shared';

const VOICE_COLORS = ['#FEF08A', '#BFDBFE', '#BBF7D0', '#FBCFE8', '#FED7AA', '#DDD6FE'];

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

interface VoiceToStickyProps {
  disabled?: boolean;
  stagePos: { x: number; y: number };
  scale: number;
  userId: string;
  onCreateSticky: (obj: BoardObject) => void;
}

export function VoiceToSticky({
  disabled = false,
  stagePos,
  scale,
  userId,
  onCreateSticky,
}: VoiceToStickyProps) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [createdCount, setCreatedCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [showBar, setShowBar] = useState(false);
  const [manualText, setManualText] = useState('');

  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const countRef = useRef(0);
  const keepListeningRef = useRef(false);

  // Use latest viewport coords without restarting SpeechRecognition
  const viewportRef = useRef({ stagePos, scale, userId, onCreateSticky });
  viewportRef.current = { stagePos, scale, userId, onCreateSticky };

  const dropSticky = (rawText: string) => {
    const text = rawText.trim();
    if (!text) return;
    const { stagePos: sp, scale: sc, userId: uid, onCreateSticky: create } = viewportRef.current;
    const idx = countRef.current++;
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const baseX = Math.round(-sp.x / sc + 120);
    const baseY = Math.round(-sp.y / sc + 120);

    const obj: BoardObject = {
      id: `obj_v_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
      type: 'sticky',
      x: baseX + col * 220,
      y: baseY + row * 165,
      w: 200,
      h: 140,
      text: text.charAt(0).toUpperCase() + text.slice(1),
      style: {
        fill: VOICE_COLORS[idx % VOICE_COLORS.length],
        textColor: '#1E293B',
        fontSize: 15,
      },
      zIndex: 2,
      createdBy: uid,
      updatedAt: Date.now(),
    };
    create(obj);
    setCreatedCount((c) => c + 1);
  };

  const stopListening = () => {
    keepListeningRef.current = false;
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    recRef.current = null;
    setListening(false);
    setInterim('');
  };

  const startListening = () => {
    setError(null);
    setShowBar(true);
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      setError('Voice input requires Chrome, Edge, or Safari with microphone support.');
      return;
    }

    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';
      keepListeningRef.current = true;

      rec.onresult = (ev) => {
        let interimBuf = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          const txt = res[0]?.transcript ?? '';
          if (res.isFinal) {
            // Split on sentence punctuation so one breath can create multiple stickies
            const parts = txt
              .split(/[.?!;\n]+/)
              .map((p) => p.trim())
              .filter(Boolean);
            for (const part of parts) dropSticky(part);
          } else {
            interimBuf += txt;
          }
        }
        setInterim(interimBuf.trim());
      };

      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setError('Microphone access was denied. Please allow mic permission in your browser.');
          stopListening();
        } else if (ev.error === 'network') {
          setError(
            'Cloud speech is unavailable in this browser/network (open in Google Chrome or Edge for live mic). You can type an idea below to add a sticky note right now.'
          );
          stopListening();
        } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
          setError(`Voice error: ${ev.error}`);
          stopListening();
        }
      };

      rec.onend = () => {
        if (keepListeningRef.current) {
          // Auto-restart while the user intends to keep dictating
          try {
            rec.start();
          } catch {
            setListening(false);
            keepListeningRef.current = false;
          }
        } else {
          setListening(false);
        }
      };

      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch (err) {
      setError((err as Error).message || 'Could not start microphone.');
      setListening(false);
    }
  };

  const toggle = () => {
    if (disabled) return;
    if (listening) {
      stopListening();
    } else {
      startListening();
    }
  };

  useEffect(() => {
    return () => {
      keepListeningRef.current = false;
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={toggle}
        title={
          disabled
            ? 'Voice to sticky notes (editor access required)'
            : listening
              ? 'Stop voice to sticky notes'
              : 'Voice to sticky notes (speak ideas onto the board)'
        }
        aria-label={listening ? 'Stop voice to sticky notes' : 'Voice to sticky notes'}
        className={`relative inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
          listening
            ? 'border-rose-300 bg-rose-50 text-rose-700 ring-2 ring-rose-300/60'
            : 'border-[#E6E8F2] bg-white text-[#475569] hover:bg-[#F4F3FF] hover:text-[#5B4DFF]'
        }`}
      >
        {listening ? (
          <>
            <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
            <MicOff className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Stop</span>
          </>
        ) : (
          <Mic className="h-3.5 w-3.5" />
        )}
      </button>

      {showBar && (
        <div className="fixed bottom-16 left-1/2 z-40 flex w-[calc(100vw-24px)] max-w-md -translate-x-1/2 flex-col gap-2 rounded-2xl border border-[#DDD8FF] bg-white/95 p-3 shadow-2xl shadow-indigo-900/15 backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  listening ? 'animate-pulse bg-rose-500' : 'bg-slate-300'
                }`}
              />
              <span className="text-xs font-semibold text-[#1E2235]">
                {listening ? 'Listening — speak your ideas' : 'Voice to Sticky Notes'}
              </span>
              {createdCount > 0 && (
                <span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-semibold text-[#5B4DFF]">
                  {createdCount} added
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                stopListening();
                setShowBar(false);
                setError(null);
              }}
              aria-label="Close voice bar"
              className="rounded-lg p-1 text-[#697386] hover:bg-[#F4F3FF]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {error ? (
            <div className="space-y-2">
              <p className="rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-900">
                {error}
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!manualText.trim()) return;
                  dropSticky(manualText);
                  setManualText('');
                }}
                className="flex gap-1.5"
              >
                <input
                  type="text"
                  value={manualText}
                  onChange={(e) => setManualText(e.target.value)}
                  placeholder="Type an idea to drop as a sticky..."
                  className="min-w-0 flex-1 rounded-lg border border-[#E3E7ED] px-2.5 py-1.5 text-xs focus:border-[#5B4DFF] focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#5B4DFF] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#493CE6]"
                >
                  <Plus className="h-3 w-3" />
                  Add
                </button>
              </form>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => startListening()}
                  className="text-[11px] font-semibold text-[#5B4DFF] hover:underline"
                >
                  Retry mic
                </button>
              </div>
            </div>
          ) : (
            <p className="min-h-[20px] text-xs italic text-[#475569]">
              {interim
                ? `"${interim}"`
                : listening
                  ? 'Pause after each idea to drop it as a live sticky note...'
                  : 'Click the mic icon to resume dictating sticky notes.'}
            </p>
          )}

          {interim && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  dropSticky(interim);
                  setInterim('');
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#5B4DFF] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#493CE6]"
              >
                <Plus className="h-3 w-3" />
                Add sticky now
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
