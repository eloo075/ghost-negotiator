"use client";

import { useState } from "react";

const CURSOR_ICON = "https://www.cursor.com/favicon.ico";
const ELEVEN_ICON = "https://elevenlabs.io/favicon.ico";

function LogoImg({
  src,
  alt,
  title,
  className,
}: {
  src: string;
  alt: string;
  title: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span
        title={title}
        className={`inline-flex items-center justify-center rounded bg-white/10 font-semibold text-white/80 ${className}`}
        aria-hidden
      >
        {alt === "Cursor" ? "C" : "11"}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt=""
      title={title}
      width={24}
      height={24}
      className={`object-contain transition duration-200 group-hover:scale-105 group-hover:drop-shadow-[0_0_8px_rgba(0,229,255,0.35)] ${className}`}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

export function HackathonFooter() {
  return (
    <footer
      className="fixed bottom-0 left-0 right-0 z-20 border-t border-white/[0.06] bg-black/30 px-4 py-4 text-center backdrop-blur-sm supports-[backdrop-filter]:bg-black/20"
      style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
    >
      <div className="mx-auto flex max-w-3xl flex-col items-center gap-1.5 font-medium">
        {/* Single line on desktop; wraps naturally on narrow screens */}
        <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[13px] text-white/60 sm:text-sm">
          <span className="whitespace-nowrap">Built with</span>

          <a
            href="https://cursor.com"
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex items-center gap-2 rounded-md px-0.5 text-white/90 no-underline transition hover:text-white"
            title="Built using Cursor IDE"
          >
            <LogoImg
              src={CURSOR_ICON}
              alt="Cursor"
              title="Built using Cursor IDE"
              className="h-[18px] w-[18px] sm:h-6 sm:w-6"
            />
            <span className="font-medium">Cursor</span>
          </a>

          <span
            className="select-none px-0.5 font-semibold text-[#00E5FF]"
            aria-hidden
          >
            +
          </span>

          <a
            href="https://elevenlabs.io"
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex items-center gap-2 rounded-md px-0.5 text-white/90 no-underline transition hover:text-white"
            title="Voice AI by ElevenLabs"
          >
            <LogoImg
              src={ELEVEN_ICON}
              alt="ElevenLabs"
              title="Voice AI by ElevenLabs"
              className="h-[18px] w-[18px] sm:h-6 sm:w-6"
            />
            <span className="font-medium">ElevenLabs</span>
          </a>
        </p>

        <p className="text-[11px] text-white/45 sm:text-xs">Built for #ElevenHacks</p>
      </div>
    </footer>
  );
}
