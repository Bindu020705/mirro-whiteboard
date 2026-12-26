import { useEffect, useRef, useState } from 'react';
import {
  Timer,
  Crosshair,
  StickyNote,
  SmilePlus,
  Play,
  Pause,
  RotateCcw,
  X,
} from 'lucide-react';

import type { LiveReaction } from '../hooks/useBoardCollab';

const REACTIONS = ['👍', '❤️', '🔥', '🤯', '🎉', '👋'];

interface FloatingBurst {
  id: number;
  emoji: string;
  left: number;
  drift: number;
}

interface CollabToolsProps {
  boardId: string;
  liveReactions?: LiveReaction[];
  onSendReaction?: (emoji: string) => void;
}

export function CollabToolsButton({
  boardId,
  liveReactions = [],
  onSendReaction,
}: CollabToolsProps) {
  const [open, setOpen] = useState(false);
  const [laserOn, setLaserOn] = useState(false);
  const [showTimer, setShowTimer] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(300);
  const [timerRunning, setTimerRunning] = useState(false);
  const [showNote, setShowNote] = useState(false);
  const [noteText, setNoteText] = useState(() => {
    try {
      return localStorage.getItem(`mirro_note_${boardId}`) ?? '';
    } catch {
      return '';
    }
  });
  const [bursts, setBursts] = useState<FloatingBurst[]>([]);
  const burstIdRef = useRef(0);
  const laserDotRef = useRef<HTMLDivElement>(null);
  const menuWrapRef = useRef<HTMLDivElement>(null);

  // Close menu when clicking anywhere outside (works even inside backdrop-blur header pills)
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // Countdown timer loop
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  // Persist quick note per board
  useEffect(() => {
    try {
      localStorage.setItem(`mirro_note_${boardId}`, noteText);
    } catch {
      // ignore
    }
  }, [boardId, noteText]);

  // Lightweight laser pointer (GPU transform, zero React re-renders)
  useEffect(() => {
    if (!laserOn) return;
    const onMove = (e: PointerEvent) => {
      if (!laserDotRef.current) return;
      laserDotRef.current.style.opacity = '1';
      laserDotRef.current.style.transform = `translate3d(${e.clientX - 8}px, ${e.clientY - 8}px, 0)`;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLaserOn(false);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('keydown', onKey);
    };
  }, [laserOn]);

  const fireReaction = (emoji: string) => {
    // Broadcast live reaction with sender name to all connected viewers
    onSendReaction?.(emoji);
    // Keep subtle bottom floating emoji burst for delight
    const newItems: FloatingBurst[] = Array.from({ length: 4 }).map(() => ({
      id: ++burstIdRef.current,
      emoji,
      left: 28 + Math.random() * 44,
      drift: (Math.random() - 0.5) * 60,
    }));
    setBursts((prev) => [...prev, ...newItems]);
    setTimeout(() => {
      const ids = new Set(newItems.map((b) => b.id));
      setBursts((prev) => prev.filter((b) => !ids.has(b.id)));
    }, 1800);
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <>
      <div ref={menuWrapRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          title="Reactions, Laser pointer, Timer & Note"
          aria-label="Collaboration tools"
          className={`inline-flex h-8 items-center gap-1 rounded-xl border px-2 text-xs font-medium transition ${
            open || laserOn || timerRunning
              ? 'border-[#5B4DFF]/40 bg-[#EEF2FF] text-[#5B4DFF]'
              : 'border-[#E6E8F2] bg-white text-[#475569] hover:bg-[#F4F3FF] hover:text-[#1E2235]'
          }`}
        >
          <SmilePlus className="h-4 w-4" />
        </button>

        {open && (
          <div className="absolute right-0 top-10 z-40 w-60 overflow-hidden rounded-2xl border border-[#DDD8FF] bg-white p-2 shadow-xl shadow-indigo-900/10">
              {/* Emoji reactions row */}
              <div className="flex items-center justify-between gap-1 border-b border-[#F1F3F6] px-1 pb-2.5 pt-1">
                {REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => fireReaction(emoji)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-lg transition hover:scale-125 hover:bg-[#F4F3FF]"
                    aria-label={`React ${emoji}`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              {/* Tools */}
              <div className="mt-1.5 space-y-0.5 text-sm">
                <button
                  type="button"
                  onClick={() => {
                    setLaserOn((v) => !v);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
                    laserOn ? 'bg-[#EEF2FF] text-[#5B4DFF]' : 'text-[#20242C] hover:bg-[#F4F3FF]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Crosshair className="h-4 w-4" />
                    Laser pointer
                  </span>
                  {laserOn && <span className="text-[10px] font-semibold">ON</span>}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowTimer((v) => !v);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
                    showTimer ? 'bg-[#EEF2FF] text-[#5B4DFF]' : 'text-[#20242C] hover:bg-[#F4F3FF]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Timer className="h-4 w-4" />
                    Timer
                  </span>
                  {timerRunning && (
                    <span className="font-mono text-[10px] font-semibold">
                      {formatTime(secondsLeft)}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowNote((v) => !v);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
                    showNote ? 'bg-[#EEF2FF] text-[#5B4DFF]' : 'text-[#20242C] hover:bg-[#F4F3FF]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <StickyNote className="h-4 w-4" />
                    Note
                  </span>
                </button>
              </div>
            </div>
        )}
      </div>

      {/* Live Reaction Feed pinned top-right below the History / top bar */}
      {liveReactions.length > 0 && (
        <div
          className="pointer-events-none fixed right-4 top-[74px] z-[65] flex flex-col items-end gap-2"
          aria-live="polite"
        >
          {liveReactions.map((rx) => (
            <div
              key={rx.id}
              className="animate-mirro-fade-up flex items-center gap-2 rounded-full border border-[#DDD8FF] bg-white/95 px-3 py-1.5 shadow-lg shadow-indigo-900/10 backdrop-blur-md"
            >
              <span className="text-lg leading-none">{rx.emoji}</span>
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: rx.color }}
              />
              <span className="text-xs font-semibold text-[#1E2235]">{rx.name}</span>
            </div>
          ))}
        </div>
      )}

      {/* Floating Reaction Bursts */}
      {bursts.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden" aria-hidden="true">
          {bursts.map((b) => (
            <span
              key={b.id}
              className="mirro-reaction-pop absolute bottom-16 text-3xl"
              style={{
                left: `${b.left}%`,
                ['--drift' as string]: `${b.drift}px`,
              }}
            >
              {b.emoji}
            </span>
          ))}
        </div>
      )}

      {/* Laser Pointer Dot */}
      {laserOn && (
        <div
          ref={laserDotRef}
          className="pointer-events-none fixed left-0 top-0 z-[70] h-4 w-4 rounded-full bg-rose-500 opacity-0 ring-4 ring-rose-500/30"
          style={{ willChange: 'transform', boxShadow: '0 0 14px rgba(244,63,94,0.95)' }}
          aria-hidden="true"
        />
      )}

      {/* Floating Timer Widget */}
      {showTimer && (
        <div className="fixed left-1/2 top-20 z-30 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-[#DDD8FF] bg-white/95 px-3.5 py-2 shadow-xl backdrop-blur-md">
          <Timer className="h-4 w-4 text-[#5B4DFF]" />
          <span
            className={`min-w-[52px] font-mono text-sm font-bold ${
              secondsLeft === 0 ? 'text-rose-600' : 'text-[#1E2235]'
            }`}
          >
            {formatTime(secondsLeft)}
          </span>
          <div className="flex items-center gap-1">
            {[60, 180, 300].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setTimerRunning(false);
                  setSecondsLeft(s);
                }}
                className="rounded-md bg-[#F4F3FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#5B4DFF] hover:bg-[#E5E2FF]"
              >
                {s / 60}m
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              if (secondsLeft === 0) setSecondsLeft(300);
              setTimerRunning((v) => !v);
            }}
            aria-label={timerRunning ? 'Pause timer' : 'Start timer'}
            className="rounded-lg bg-[#5B4DFF] p-1 text-white hover:bg-[#493CE6]"
          >
            {timerRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setTimerRunning(false);
              setSecondsLeft(300);
            }}
            aria-label="Reset timer"
            className="rounded-lg p-1 text-[#697386] hover:bg-[#F4F3FF]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setTimerRunning(false);
              setShowTimer(false);
            }}
            aria-label="Close timer"
            className="rounded-lg p-1 text-[#697386] hover:bg-[#F4F3FF]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Floating Scratchpad Note */}
      {showNote && (
        <div className="fixed bottom-16 right-4 z-40 w-72 overflow-hidden rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] shadow-2xl">
          <div className="flex items-center justify-between border-b border-[#FDE68A] px-3 py-2">
            <span className="text-xs font-semibold text-[#92400E]">Meeting Note</span>
            <button
              type="button"
              onClick={() => setShowNote(false)}
              aria-label="Close note"
              className="rounded p-0.5 text-[#92400E] hover:bg-amber-200/50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <textarea
            rows={5}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Jot down quick meeting notes or reminders (saved locally per board)..."
            className="w-full resize-none bg-transparent p-3 text-xs text-[#451A03] placeholder:text-amber-700/60 focus:outline-none"
          />
        </div>
      )}
    </>
  );
}
