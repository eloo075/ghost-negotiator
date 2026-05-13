"use client";

import { HackathonFooter } from "./components/HackathonFooter";
import { DemoSuccessOverlay } from "./components/DemoSuccessOverlay";
import { Conversation } from "@elevenlabs/client";
import { Dumbbell, Globe, PhoneCall, Wallet } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

type AppState = "idle" | "initiating" | "calling" | "on-call";

type PresetId = "gym" | "internet" | "bill";

type ChatMessage = {
  id: string;
  speaker: "agent" | "receptionist" | "error";
  text: string;
  createdAt: number;
};

const PRESETS: {
  id: PresetId;
  icon: ReactNode;
  title: string;
  description: string;
  enabled: boolean;
}[] = [
  {
    id: "gym",
    icon: <Dumbbell className="h-8 w-8 text-[#00E5FF]" />,
    title: "🏋️ Cancel Gym Membership",
    description: "Lotfi handles the awkward membership cancel call.",
    enabled: true,
  },
  {
    id: "internet",
    icon: <Globe className="h-8 w-8 text-[#B026FF]" />,
    title: "🌐 Cancel Internet Subscription",
    description: "End that ISP subscription without the hold music.",
    enabled: false,
  },
  {
    id: "bill",
    icon: <Wallet className="h-8 w-8 text-[#00E5FF]" />,
    title: "💰 Negotiate My Bill",
    description: "Push for a better rate — politely, but firmly.",
    enabled: false,
  },
];

const statusLabel: Record<AppState, string> = {
  idle: "Choose a scenario",
  initiating: "Initiating call...",
  calling: "Calling...",
  "on-call": "On call",
};

export default function Home() {
  const [appState, setAppState] = useState<AppState>("idle");
  const [selectedPreset, setSelectedPreset] = useState<PresetId | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [errorMessage, setErrorMessage] = useState("");
  const [isConversationLive, setIsConversationLive] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState("disconnected");
  const [conversationMode, setConversationMode] = useState("idle");
  const [audioPacketCount, setAudioPacketCount] = useState(0);
  const [callSeconds, setCallSeconds] = useState(0);
  const [, setAgentInputLevel] = useState(0);
  const [demoMode, setDemoMode] = useState(false);
  const [demoSuccessOpen, setDemoSuccessOpen] = useState(false);

  const conversationRef =
    useRef<Awaited<ReturnType<typeof Conversation.startSession>> | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const pendingPromptRef = useRef("");
  const agentRespondedRef = useRef(false);
  const keepAliveIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const appStateRef = useRef<AppState>("idle");
  const reconnectAttemptsRef = useRef(0);
  const manualEndRef = useRef(false);
  const agentMicProbeRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const agentSpeechStateRef = useRef(false);
  const userSpeakingRef = { current: false };
  const demoTimersRef = useRef<number[]>([]);

  const isOnCall = appState === "calling" || appState === "on-call";
  const isLiveCall = appState === "on-call";
  const currentStatus = useMemo(() => statusLabel[appState], [appState]);
  const isCallEnergetic = connectionStatus === "connected" && audioPacketCount > 0;

  const clearDemoTimers = () => {
    demoTimersRef.current.forEach((t) => window.clearTimeout(t));
    demoTimersRef.current = [];
  };

  const pushMessage = (speaker: ChatMessage["speaker"], text: string) => {
    setMessages((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random()}`, speaker, text, createdAt: Date.now() },
    ]);
  };

  const pushOrMergeAgentMessage = (text: string) => {
    const cleaned = text.trim();
    if (!cleaned) return;

    setMessages((prev) => {
      const last = prev[prev.length - 1];
      const now = Date.now();

      if (
        last &&
        last.speaker === "agent" &&
        now - last.createdAt < 6000 &&
        (cleaned.startsWith(last.text) ||
          last.text.startsWith(cleaned) ||
          last.text.length < 140)
      ) {
        return [
          ...prev.slice(0, -1),
          {
            ...last,
            text: cleaned,
            createdAt: now,
          },
        ];
      }

      return [
        ...prev,
        {
          id: `${now}-${Math.random()}`,
          speaker: "agent",
          text: cleaned,
          createdAt: now,
        },
      ];
    });
  };

  const startAgentConversation = async () => {
    const agentId = process.env.NEXT_PUBLIC_ELEVENLABS_AGENT_ID;
    if (!agentId) {
      const message = "Missing NEXT_PUBLIC_ELEVENLABS_AGENT_ID";
      console.error(message);
      setErrorMessage("Agent ID is missing. Check your environment variables.");
      pushMessage("error", "Agent ID is missing. Check your environment variables.");
      setAppState("idle");
      setSelectedPreset(null);
      return;
    }

    try {
      pendingPromptRef.current = "";
      agentRespondedRef.current = false;
      setAudioPacketCount(0);
      console.log("🎙️ Starting agent conversation...");

      const conversation = await Conversation.startSession({
        agentId,
        connectionType: "websocket",
        preferHeadphonesForIosDevices: true,
        clientTools: {},
        onConnect: ({ conversationId }) => {
          console.log("Agent connected:", conversationId);
          setIsConversationLive(true);
          setConnectionStatus("connected");
          if (keepAliveIntervalRef.current) {
            clearInterval(keepAliveIntervalRef.current);
          }
          keepAliveIntervalRef.current = setInterval(() => {
            if (conversationRef.current && appStateRef.current === "on-call") {
              conversationRef.current.sendUserActivity();
            }
          }, 3500);
        },
        onDisconnect: (details) => {
          console.log("Agent disconnected:", details);
          setIsConversationLive(false);
          setConnectionStatus("disconnected");
          if (keepAliveIntervalRef.current) {
            clearInterval(keepAliveIntervalRef.current);
            keepAliveIntervalRef.current = null;
          }
          const reason =
            typeof details === "object" && details && "reason" in details
              ? String(details.reason)
              : "unknown";
          const shouldRetry =
            !manualEndRef.current &&
            reason !== "user" &&
            reconnectAttemptsRef.current < 1;
          if (shouldRetry) {
            reconnectAttemptsRef.current += 1;
            setConnectionStatus("reconnecting");
            console.log("Retrying agent session after early disconnect...");
            setTimeout(() => {
              void startAgentConversation();
            }, 700);
            return;
          }
          setAppState("idle");
          setSelectedPreset(null);
        },
        onStatusChange: ({ status }) => {
          console.log("Agent status:", status);
          setConnectionStatus(status);
        },
        onModeChange: ({ mode }) => {
          console.log("Agent mode:", mode);
          setConversationMode(mode);
        },
        onMessage: (message) => {
          console.log("📩 Agent message:", message);
          if (!message.message) return;

          if (message.source === "ai") {
            agentRespondedRef.current = true;
            pushOrMergeAgentMessage(message.message);
            return;
          }
          pushMessage("receptionist", message.message);
        },
        onVadScore: ({ vadScore }) => {
          if (!userSpeakingRef.current && vadScore >= 0.6) {
            userSpeakingRef.current = true;
            console.log("👂 User speaking detected");
          } else if (userSpeakingRef.current && vadScore <= 0.2) {
            userSpeakingRef.current = false;
            console.log("🤐 User stopped");
          }
        },
        onAudio: () => {
          setAudioPacketCount((count) => count + 1);
        },
        onError: (message, context) => {
          console.error("Agent conversation error:", message, context);
          console.log("Conversation object:", conversationRef.current);
          setErrorMessage(message || "Failed to connect to the agent.");
          pushMessage("error", message || "Failed to connect to the agent.");
          if (
            message?.toLowerCase().includes("mic") ||
            message?.toLowerCase().includes("microphone")
          ) {
            alert("Mic permission required");
          }
          setIsConversationLive(false);
          setConnectionStatus("error");
          if (keepAliveIntervalRef.current) {
            clearInterval(keepAliveIntervalRef.current);
            keepAliveIntervalRef.current = null;
          }
          setAppState("idle");
          setSelectedPreset(null);
        },
        onDebug: (debugEvent) => {
          console.log("Agent debug event:", debugEvent);
        },
      });

      conversationRef.current = conversation;
      conversation.setVolume({ volume: 1 });
      conversation.setMicMuted(false);
      reconnectAttemptsRef.current = 0;

      if (agentMicProbeRef.current) {
        clearInterval(agentMicProbeRef.current);
      }
      agentSpeechStateRef.current = false;
      agentMicProbeRef.current = setInterval(() => {
        const c = conversationRef.current;
        if (!c || appStateRef.current !== "on-call") return;
        const level = c.getInputVolume?.() ?? 0;
        setAgentInputLevel(level);
        if (!agentSpeechStateRef.current && level >= 0.18) {
          agentSpeechStateRef.current = true;
          console.log("👂 User speaking detected");
        } else if (agentSpeechStateRef.current && level <= 0.08) {
          agentSpeechStateRef.current = false;
          console.log("🤐 User stopped");
        }
      }, 250);
    } catch (error) {
      console.error("Failed to start agent conversation:", error);
      const details =
        error instanceof Error ? error.message : "Unknown connection error";
      setErrorMessage(`Failed to connect to the agent. ${details}`);
      pushMessage("error", `Failed to connect to the agent. ${details}`);
      setAppState("idle");
      setIsConversationLive(false);
      setSelectedPreset(null);
    }
  };

  const runPresetFlow = async (presetId: PresetId) => {
    const preset = PRESETS.find((p) => p.id === presetId);
    if (!preset?.enabled) {
      alert("Coming soon");
      return;
    }

    setErrorMessage("");
    setMessages([]);
    setSelectedPreset(presetId);
    setAppState("initiating");

    await new Promise((r) => setTimeout(r, 1500));
    setAppState("calling");

    // DEMO MODE (gym): extended calling + scripted conversation + success overlay
    if (demoMode && presetId === "gym") {
      await new Promise((r) => setTimeout(r, 7000));
      setIsConversationLive(true);
      setConnectionStatus("connected");
      setConversationMode("listening");
      setAppState("on-call");
      setCallSeconds(0);
      setMessages([]);
      setDemoSuccessOpen(false);
      clearDemoTimers();

      const add = (ms: number, fn: () => void) => {
        const t = window.setTimeout(fn, ms);
        demoTimersRef.current.push(t);
      };

      // Receptionist speaks first (auto)
      add(0, () =>
        pushMessage("receptionist", "Tracks Fitness front desk, how can I help?")
      );
      add(5000, () =>
        pushOrMergeAgentMessage("Hi, this is Lotfi. I'd like to cancel my membership.")
      );
      add(10000, () =>
        pushMessage("receptionist", "Are you sure? We can offer 30% off.")
      );
      add(15000, () =>
        pushOrMergeAgentMessage("Thanks, but I really need to cancel. I'm moving.")
      );
      add(20000, () =>
        pushMessage("receptionist", "Okay, there's a cancellation fee.")
      );
      add(25000, () => pushOrMergeAgentMessage("That's fine."));
      add(30000, () => pushMessage("receptionist", "Done. You're cancelled."));
      add(35000, () =>
        pushOrMergeAgentMessage("Perfect, thanks. Have a great day!")
      );
      add(37000, () => setDemoSuccessOpen(true));
      add(41000, () => {
        setDemoSuccessOpen(false);
        void endCall();
      });

      return;
    }

    await new Promise((r) => setTimeout(r, 1500));
    setAppState("on-call");
    await startAgentConversation();
  };

  const endCall = async () => {
    manualEndRef.current = true;
    try {
      if (conversationRef.current) {
        await conversationRef.current.endSession();
      }
    } catch (error) {
      console.error("End call failed:", error);
    } finally {
      clearDemoTimers();
      setDemoSuccessOpen(false);
      if (keepAliveIntervalRef.current) {
        clearInterval(keepAliveIntervalRef.current);
        keepAliveIntervalRef.current = null;
      }
      if (agentMicProbeRef.current) {
        clearInterval(agentMicProbeRef.current);
        agentMicProbeRef.current = null;
      }
      setAgentInputLevel(0);
      conversationRef.current = null;
      setIsConversationLive(false);
      setAppState("idle");
      setSelectedPreset(null);
      reconnectAttemptsRef.current = 0;
      manualEndRef.current = false;
    }
  };

  useEffect(() => {
    appStateRef.current = appState;
  }, [appState]);

  useEffect(() => {
    // DEMO MODE enabled by URL: ?demo=1
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    setDemoMode(sp.get("demo") === "1");
  }, []);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (appState !== "on-call") {
      setCallSeconds(0);
      return;
    }

    const timerId = setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);

    return () => clearInterval(timerId);
  }, [appState]);

  useEffect(() => {
    return () => {
      void endCall();
      clearDemoTimers();
      if (keepAliveIntervalRef.current) {
        clearInterval(keepAliveIntervalRef.current);
        keepAliveIntervalRef.current = null;
      }
    };
  }, []);

  const formatTime = (timestamp: number) =>
    new Date(timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

  const formatTimer = (totalSeconds: number) => {
    const minutes = Math.floor(totalSeconds / 60)
      .toString()
      .padStart(2, "0");
    const seconds = (totalSeconds % 60).toString().padStart(2, "0");
    return `${minutes}:${seconds}`;
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-black pb-28 text-white sm:pb-32">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(0,229,255,0.14),transparent_40%),radial-gradient(circle_at_80%_15%,rgba(176,38,255,0.14),transparent_35%),linear-gradient(to_bottom_right,#030304,#000000)]" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(0,0,0,0.5)_100%)]" />
      <div className="pointer-events-none absolute -left-28 top-24 h-72 w-72 rounded-full bg-[#00E5FF]/10 blur-3xl animate-[float_9s_ease-in-out_infinite]" />
      <div className="pointer-events-none absolute -right-24 bottom-20 h-72 w-72 rounded-full bg-[#B026FF]/10 blur-3xl animate-[float_11s_ease-in-out_infinite]" />

      <section className="relative mx-auto flex min-h-screen w-full max-w-4xl flex-col items-center px-5 pb-8 pt-[max(2rem,env(safe-area-inset-top))] sm:px-8 sm:pb-10 sm:pt-[max(2.5rem,env(safe-area-inset-top))]">
        {appState === "on-call" ? (
          <div className="absolute right-5 top-5 z-10 rounded-full border border-red-300/50 bg-red-500/20 px-3 py-1 text-sm font-semibold tracking-wide text-red-100 sm:right-8 sm:top-8">
            {formatTimer(callSeconds)}
          </div>
        ) : null}

        <header className="mb-8 space-y-2 text-center">
          <h1 className="bg-gradient-to-r from-white to-white/70 bg-clip-text text-3xl font-bold tracking-tight text-transparent sm:text-4xl">
            👻 Ghost Negotiator
          </h1>
          <p className="text-base font-semibold text-white/75 sm:text-lg">
            Make the calls you hate. In your voice.
          </p>
        </header>

        {appState === "idle" || appState === "initiating" || appState === "calling" ? (
          <div className="mb-8 grid w-full max-w-lg grid-cols-1 gap-4 sm:max-w-3xl sm:grid-cols-3">
            {PRESETS.map((preset) => {
              const isSelected = selectedPreset === preset.id;
              const isBusy = appState === "initiating" || appState === "calling";
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={isBusy}
                  onClick={() => void runPresetFlow(preset.id)}
                  className={`group flex flex-col items-start rounded-2xl border bg-white/5 p-5 text-left shadow-lg backdrop-blur-xl transition duration-500 ease-out sm:min-h-[200px] ${
                    isSelected && isBusy
                      ? "scale-[1.03] border-[#00E5FF]/60 shadow-[0_0_32px_rgba(0,229,255,0.25)]"
                      : "border-white/10 hover:border-white/20 hover:shadow-[0_0_24px_rgba(0,229,255,0.12)]"
                  } ${!preset.enabled ? "opacity-90" : ""} disabled:cursor-wait disabled:opacity-70`}
                >
                  <div className="mb-3 flex w-full items-start justify-between">
                    <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                      {preset.icon}
                    </div>
                    {!preset.enabled ? (
                      <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white/50">
                        Soon
                      </span>
                    ) : null}
                  </div>
                  <span className="text-sm font-bold leading-snug sm:text-base">
                    {preset.title}
                  </span>
                  <p className="mt-2 text-xs leading-relaxed text-white/55 sm:text-sm">
                    {preset.description}
                  </p>
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="flex w-full flex-1 flex-col items-center gap-6">
          {appState === "calling" && demoMode && selectedPreset === "gym" ? (
            <div className="animate-[state-shift_450ms_ease-out] flex flex-col items-center gap-4">
              <div className="relative flex h-[220px] w-[220px] items-center justify-center rounded-full border border-white/10 bg-white/5 shadow-[0_0_40px_rgba(0,229,255,0.10)] backdrop-blur-xl sm:h-[240px] sm:w-[240px]">
                <span className="absolute inset-0 rounded-full border border-white/10 animate-[ripple_1.3s_ease-out_infinite]" />
                <span className="absolute inset-[-18px] rounded-full border border-white/10 opacity-60 animate-[ripple_1.3s_ease-out_infinite] [animation-delay:200ms]" />
                <span className="absolute inset-[-36px] rounded-full border border-white/10 opacity-40 animate-[ripple_1.3s_ease-out_infinite] [animation-delay:400ms]" />
                <div className="relative z-10 flex flex-col items-center">
                  <PhoneCall className="h-16 w-16 text-white/90 animate-pulse sm:h-20 sm:w-20" />
                  <span className="mt-3 text-xs font-semibold uppercase tracking-widest text-white/70">
                    Ringing
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          {isOnCall ? (
            <div className="animate-[state-shift_450ms_ease-out] flex flex-col items-center gap-4">
              <div
                className={`relative flex h-[200px] w-[200px] items-center justify-center rounded-full border backdrop-blur-xl transition duration-300 sm:h-[220px] sm:w-[220px] ${
                  isCallEnergetic
                    ? "border-red-300/70 bg-red-500/20 shadow-[0_0_70px_rgba(239,68,68,0.55)]"
                    : "border-red-400/60 bg-red-500/20 shadow-[0_0_55px_rgba(239,68,68,0.45)]"
                } animate-pulse`}
              >
                <span className="absolute inset-0 rounded-full animate-ping bg-red-500/20" />
                <span className="absolute inset-[-14px] rounded-full border border-red-400/25 animate-[ripple_1.6s_ease-out_infinite]" />
                <div className="relative z-10 flex flex-col items-center">
                  <PhoneCall className="h-14 w-14 text-red-200 sm:h-16 sm:w-16" />
                  <span className="mt-2 text-xs font-semibold uppercase tracking-widest text-red-200/90">
                    Live call
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={endCall}
                className="rounded-xl border border-red-400/50 bg-gradient-to-r from-red-500/30 to-red-600/20 px-7 py-3 text-base font-semibold text-red-100 transition hover:scale-[1.02] hover:bg-red-500/30"
              >
                End Call
              </button>
            </div>
          ) : null}

          <p
            key={currentStatus}
            className="animate-[status-fade_350ms_ease-out] text-center text-2xl font-bold text-white/95 sm:text-3xl"
          >
            {appState === "calling" && demoMode && selectedPreset === "gym" ? (
              <span className="inline-flex items-center gap-1">
                Calling
                <span className="inline-flex w-8 justify-start">
                  <span className="animate-pulse">.</span>
                  <span className="animate-pulse [animation-delay:160ms]">.</span>
                  <span className="animate-pulse [animation-delay:320ms]">.</span>
                </span>
              </span>
            ) : (
              currentStatus
            )}
          </p>

          <div className="relative w-full rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-xl sm:p-8">
            {isConversationLive ? (
              <div className="absolute right-5 top-5 flex items-center gap-1.5 rounded-full border border-red-300/50 bg-red-500/20 px-2.5 py-1 text-xs font-semibold tracking-wide text-red-100">
                <span className="h-2 w-2 rounded-full bg-red-300 animate-pulse" />
                LIVE
              </div>
            ) : null}

            <div className="flex min-h-[280px] flex-col gap-4 overflow-y-auto rounded-xl border border-white/5 bg-black/20 p-4 sm:min-h-[340px] sm:p-6">
              {errorMessage ? (
                <div className="my-auto w-full text-center text-base font-semibold text-red-300 sm:text-lg">
                  {errorMessage}
                </div>
              ) : messages.length > 0 ? (
                messages.map((message) => (
                  <div
                    key={message.id}
                    className={`max-w-[92%] rounded-2xl px-5 py-4 text-base font-semibold shadow-[0_0_20px_rgba(0,0,0,0.2)] sm:max-w-[85%] sm:text-lg ${
                      message.speaker === "agent"
                        ? "mr-auto animate-[bubble-in_300ms_ease-out] rounded-bl-md border border-white/10 bg-white/10 text-white shadow-[0_0_28px_rgba(255,255,255,0.08)]"
                        : message.speaker === "receptionist"
                        ? "ml-auto animate-[bubble-bounce_420ms_ease-out] rounded-br-md bg-[#00E5FF]/20 text-white shadow-[0_0_26px_rgba(0,229,255,0.25)]"
                        : "mx-auto border border-red-400/40 bg-red-500/10 text-red-200"
                    }`}
                  >
                    {message.speaker === "agent" ? (
                      <div className="mb-1 flex items-center justify-between text-xs font-medium text-white/70">
                        <span className="flex items-center gap-2">
                          🤖 Lotfi (AI)
                          <span className="flex h-3 items-end gap-0.5">
                            <span className="h-1.5 w-0.5 rounded-full bg-white/80 animate-[wave_1s_ease-in-out_infinite]" />
                            <span className="h-2.5 w-0.5 rounded-full bg-white/80 animate-[wave_1s_ease-in-out_140ms_infinite]" />
                            <span className="h-1.5 w-0.5 rounded-full bg-white/80 animate-[wave_1s_ease-in-out_280ms_infinite]" />
                          </span>
                        </span>
                        <span>{formatTime(message.createdAt)}</span>
                      </div>
                    ) : null}
                    {message.speaker === "receptionist" ? (
                      <div className="mb-1 flex items-center justify-between text-xs font-medium text-cyan-100/80">
                        <span>📞 Receptionist</span>
                        <span>{formatTime(message.createdAt)}</span>
                      </div>
                    ) : null}
                    {message.text}
                  </div>
                ))
              ) : (
                <div className="my-auto flex w-full flex-col items-center justify-center gap-3 px-4 text-center">
                  <p className="text-lg font-semibold text-white/75 sm:text-xl">
                    Tap a scenario above to start
                  </p>
                  <p className="animate-[status-fade_2.5s_ease-in-out_infinite] text-2xl text-[#00E5FF]/75">
                    ↑
                  </p>
                  <p className="max-w-sm text-sm text-white/45">
                    The gym scenario is live. Internet and bill negotiation
                    coming soon.
                  </p>
                </div>
              )}
              {appState === "on-call" && conversationMode === "speaking" ? (
                <div className="mr-auto mt-1 flex max-w-[85%] items-center gap-2 rounded-2xl rounded-bl-md border border-white/10 bg-white/10 px-4 py-2 text-xs text-white/80">
                  <span className="h-1.5 w-1.5 rounded-full bg-white/80 animate-pulse" />
                  <span className="h-1.5 w-1.5 rounded-full bg-white/80 animate-pulse [animation-delay:120ms]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-white/80 animate-pulse [animation-delay:240ms]" />
                  Lotfi is speaking...
                </div>
              ) : null}
              {appState === "on-call" &&
              conversationMode === "listening" &&
              messages.length > 0 ? (
                <div className="mr-auto mt-1 flex max-w-[85%] items-center gap-2 rounded-2xl rounded-bl-md border border-white/10 bg-white/10 px-4 py-2 text-sm text-white/70">
                  <span className="h-1.5 w-1.5 rounded-full bg-white/70 animate-pulse" />
                  <span className="h-1.5 w-1.5 rounded-full bg-white/70 animate-pulse [animation-delay:150ms]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-white/70 animate-pulse [animation-delay:300ms]" />
                  <span className="text-xs">Listening…</span>
                </div>
              ) : null}
              <div ref={transcriptEndRef} />
            </div>
          </div>
        </div>
      </section>

      <DemoSuccessOverlay
        open={demoSuccessOpen}
        callDurationSeconds={callSeconds}
        onDismiss={() => {
          setDemoSuccessOpen(false);
          void endCall();
        }}
      />

      <HackathonFooter />
    </main>
  );
}
