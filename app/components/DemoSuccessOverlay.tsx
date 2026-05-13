"use client";

import { CheckCircle2 } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";

function playSuccessChime() {
  try {
    const AudioContextCtor =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioContextCtor();
    const gain = ctx.createGain();
    gain.gain.value = 0.3;
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    const mk = (freq: number, start: number, dur: number) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      osc.connect(gain);
      osc.start(start);
      osc.stop(start + dur);
    };

    // Two quick ascending notes: C5 -> E5
    mk(523.25, now, 0.12);
    mk(659.25, now + 0.13, 0.14);

    setTimeout(() => {
      void ctx.close();
    }, 500);
  } catch {
    // ignore if blocked
  }
}

export function DemoSuccessOverlay({
  open,
  onDismiss,
  callDurationSeconds,
}: {
  open: boolean;
  onDismiss: () => void;
  callDurationSeconds: number;
}) {
  const [showHint, setShowHint] = useState(false);

  const detailsLine = useMemo(() => {
    const m = Math.floor(callDurationSeconds / 60);
    const s = callDurationSeconds % 60;
    const mm = String(m);
    const ss = String(s).padStart(2, "0");
    return `Call duration: ${mm}:${ss} • No fee paid`;
  }, [callDurationSeconds]);

  useEffect(() => {
    if (!open) return;
    setShowHint(false);
    playSuccessChime();
    const t = setTimeout(() => setShowHint(true), 2000);
    return () => clearTimeout(t);
  }, [open]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-5 backdrop-blur-[20px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.4 }}
          onClick={onDismiss}
          role="button"
          aria-label="Dismiss success overlay"
        >
          <motion.div
            className="relative w-full max-w-md rounded-3xl border border-[#00FF94]/15 bg-[rgba(15,15,25,0.85)] p-10 text-center shadow-[0_0_60px_rgba(0,255,148,0.4)]"
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ type: "spring", stiffness: 240, damping: 18 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative mx-auto mb-6 flex w-fit items-center justify-center">
              <motion.div
                className="absolute inset-[-22px] rounded-full border border-[#00FF94]/20"
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1.25, opacity: 0 }}
                transition={{ duration: 1.2, ease: "easeOut", repeat: 2, repeatDelay: 0.15 }}
              />
              <motion.div
                className="absolute inset-[-42px] rounded-full border border-[#00FF94]/15"
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1.35, opacity: 0 }}
                transition={{ duration: 1.35, ease: "easeOut", repeat: 2, repeatDelay: 0.2 }}
              />
              <motion.div
                className="absolute inset-[-62px] rounded-full border border-[#00FF94]/10"
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1.45, opacity: 0 }}
                transition={{ duration: 1.5, ease: "easeOut", repeat: 2, repeatDelay: 0.25 }}
              />

              <motion.div
                className="rounded-full p-2"
                initial={{ scale: 0, rotate: -90 }}
                animate={{ scale: [0, 1.2, 1], rotate: 0 }}
                transition={{ duration: 0.8, times: [0, 0.75, 1], ease: "easeOut" }}
              >
                <CheckCircle2 className="h-20 w-20 text-[#00FF94] sm:h-[120px] sm:w-[120px] drop-shadow-[0_0_18px_rgba(0,255,148,0.35)]" />
              </motion.div>
            </div>

            <motion.h2
              className="text-2xl font-bold text-white sm:text-[32px]"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2, duration: 0.25 }}
            >
              Cancelled Successfully
            </motion.h2>

            <motion.p
              className="mt-3 text-base text-white/70"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.3, duration: 0.25 }}
            >
              Your gym membership has been cancelled
            </motion.p>

            <motion.p
              className="mt-2 text-[13px] italic text-white/50"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.4, duration: 0.25 }}
            >
              {detailsLine}
            </motion.p>

            <AnimatePresence>
              {showHint ? (
                <motion.p
                  className="mt-6 text-xs text-white/40"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  Tap to continue
                </motion.p>
              ) : null}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

