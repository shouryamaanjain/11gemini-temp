"use client";

import { useState, useRef, useCallback } from "react";
import JSZip from "jszip";

type Status =
  | { stage: "idle" }
  | { stage: "generating-text" }
  | { stage: "generating-audio"; current: number; total: number }
  | { stage: "packaging" }
  | { stage: "done" }
  | { stage: "error"; message: string };

const BATCH_SIZE = 5;
const DELAY_BETWEEN_BATCHES_MS = 1200;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/* ── Icons ──────────────────────────────────────────────────── */

function KeyIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
    </svg>
  );
}

function MicIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" x2="12" y1="19" y2="22" />
    </svg>
  );
}

function SparklesIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
      <path d="M5 3v4" /><path d="M19 17v4" />
      <path d="M3 5h4" /><path d="M17 19h4" />
    </svg>
  );
}

function DownloadIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" x2="12" y1="15" y2="3" />
    </svg>
  );
}

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

function XIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

function CheckCircleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <polyline points="22 4 12 14.01 9 11.01" />
    </svg>
  );
}

function AlertIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" x2="12" y1="8" y2="12" />
      <line x1="12" x2="12.01" y1="16" y2="16" />
    </svg>
  );
}

/* ── Main Component ─────────────────────────────────────────── */

export default function Home() {
  const [geminiKey, setGeminiKey] = useState("");
  const [elevenKey, setElevenKey] = useState("");
  const [voiceIds, setVoiceIds] = useState<string[]>([""]);
  const [scenario, setScenario] = useState("");
  const [sampleCount, setSampleCount] = useState(100);
  const [maxChars, setMaxChars] = useState(200);
  const [status, setStatus] = useState<Status>({ stage: "idle" });
  const [sentences, setSentences] = useState<string[]>([]);
  const zipBlobRef = useRef<Blob | null>(null);

  const running =
    status.stage !== "idle" &&
    status.stage !== "done" &&
    status.stage !== "error";

  const handleGenerate = useCallback(async () => {
    if (!geminiKey.trim())
      return setStatus({ stage: "error", message: "Enter your Gemini API key." });
    if (!elevenKey.trim())
      return setStatus({ stage: "error", message: "Enter your ElevenLabs API key." });
    const voices = voiceIds.map((v) => v.trim()).filter(Boolean);
    if (voices.length === 0)
      return setStatus({ stage: "error", message: "Enter at least one Voice ID." });
    if (!scenario.trim())
      return setStatus({ stage: "error", message: "Enter a scenario description." });

    zipBlobRef.current = null;
    setSentences([]);

    // Step 1: Text generation
    setStatus({ stage: "generating-text" });

    let generatedSentences: string[];
    try {
      const res = await fetch("/api/generate-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: geminiKey, scenario, count: sampleCount, maxChars }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `API error ${res.status}`);
      generatedSentences = data.sentences;
      if (!generatedSentences?.length)
        throw new Error("Gemini returned no sentences");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Text generation failed";
      return setStatus({ stage: "error", message: msg });
    }

    setSentences(generatedSentences);
    const total = generatedSentences.length;

    // Step 2: Audio generation in batches
    const audioFiles: { name: string; data: ArrayBuffer }[] = [];
    let completed = 0;
    setStatus({ stage: "generating-audio", current: 0, total });

    for (let i = 0; i < total; i += BATCH_SIZE) {
      const batch = generatedSentences.slice(i, i + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(async (text, batchIdx) => {
          const globalIdx = i + batchIdx;
          const voice = voices[globalIdx % voices.length];
          const res = await fetch("/api/generate-audio", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ apiKey: elevenKey, text, voiceId: voice }),
          });
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(
              (errData as { error?: string }).error ||
                `Audio generation failed for sample ${globalIdx + 1}`
            );
          }
          return {
            name: `sample_${String(globalIdx + 1).padStart(3, "0")}.mp3`,
            data: await res.arrayBuffer(),
          };
        })
      );

      for (const result of results) {
        if (result.status === "fulfilled") {
          audioFiles.push(result.value);
        } else {
          console.error("Audio generation failed:", result.reason);
        }
        completed++;
      }
      setStatus({ stage: "generating-audio", current: completed, total });

      if (i + BATCH_SIZE < total) await sleep(DELAY_BETWEEN_BATCHES_MS);
    }

    if (audioFiles.length === 0) {
      return setStatus({
        stage: "error",
        message: "All audio requests failed. Check your ElevenLabs key and Voice IDs.",
      });
    }

    // Step 3: Package
    setStatus({ stage: "packaging" });
    const zip = new JSZip();
    for (const file of audioFiles) zip.file(file.name, file.data);
    zipBlobRef.current = await zip.generateAsync({ type: "blob" });
    setStatus({ stage: "done" });
  }, [geminiKey, elevenKey, voiceIds, scenario, sampleCount, maxChars]);

  const handleDownload = useCallback(() => {
    if (!zipBlobRef.current) return;
    const url = URL.createObjectURL(zipBlobRef.current);
    const a = document.createElement("a");
    a.href = url;
    a.download = "audio_samples.zip";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, []);

  const handleReset = useCallback(() => {
    setStatus({ stage: "idle" });
    setSentences([]);
    zipBlobRef.current = null;
  }, []);

  const pct =
    status.stage === "generating-audio"
      ? Math.round((status.current / status.total) * 100)
      : 0;

  return (
    <div className="hero-glow relative min-h-screen overflow-hidden">
      <main className="relative z-10 mx-auto max-w-2xl px-5 py-14 sm:px-8">
        {/* ── Header ────────────────────────────────────────── */}
        <div className="mb-10 text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-indigo-500/20 bg-indigo-500/10 px-4 py-1.5 text-xs font-medium text-indigo-300">
            <SparklesIcon className="h-3.5 w-3.5" />
            Gemini + ElevenLabs
          </div>
          <h1 className="mb-2 text-4xl font-bold tracking-tight text-white sm:text-5xl">
            Audio Sample
            <span className="bg-gradient-to-r from-indigo-400 via-purple-400 to-pink-400 bg-clip-text text-transparent">
              {" "}Generator
            </span>
          </h1>
          <p className="text-sm text-gray-400 sm:text-base">
            Turn any scenario into diverse, production-ready audio samples
          </p>
        </div>

        {/* ── Card ──────────────────────────────────────────── */}
        <div className="glass rounded-2xl p-6 sm:p-8">
          {/* API Keys */}
          <div className="mb-6">
            <div className="mb-3 flex items-center gap-2">
              <KeyIcon className="h-4 w-4 text-gray-500" />
              <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                API Keys
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-400">
                  Gemini
                </label>
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder="AIza..."
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-400">
                  ElevenLabs
                </label>
                <input
                  type="password"
                  value={elevenKey}
                  onChange={(e) => setElevenKey(e.target.value)}
                  placeholder="sk_..."
                  className="input-field"
                />
              </div>
            </div>
          </div>

          {/* Divider */}
          <div className="mb-6 border-t border-white/[0.04]" />

          {/* Voice IDs */}
          <div className="mb-6">
            <div className="mb-3 flex items-center gap-2">
              <MicIcon className="h-4 w-4 text-gray-500" />
              <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                Voice IDs
              </span>
              <span className="ml-auto text-[10px] text-gray-600">
                {voiceIds.filter((v) => v.trim()).length} voice{voiceIds.filter((v) => v.trim()).length !== 1 ? "s" : ""}
              </span>
            </div>
            <div className="space-y-2">
              {voiceIds.map((id, i) => (
                <div key={i} className="group flex items-center gap-2">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.04] text-[10px] font-bold text-gray-500">
                    {i + 1}
                  </div>
                  <input
                    type="text"
                    value={id}
                    onChange={(e) => {
                      const next = [...voiceIds];
                      next[i] = e.target.value;
                      setVoiceIds(next);
                    }}
                    placeholder={`Enter voice ID`}
                    className="input-field"
                  />
                  {voiceIds.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setVoiceIds(voiceIds.filter((_, j) => j !== i))
                      }
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-gray-600 opacity-0 transition-all hover:bg-red-500/10 hover:text-red-400 group-hover:opacity-100"
                      title="Remove"
                    >
                      <XIcon className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setVoiceIds([...voiceIds, ""])}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/[0.08] py-2.5 text-xs font-medium text-gray-500 transition-all hover:border-indigo-500/30 hover:bg-indigo-500/5 hover:text-indigo-400"
            >
              <PlusIcon className="h-3.5 w-3.5" />
              Add Voice
            </button>
          </div>

          {/* Divider */}
          <div className="mb-6 border-t border-white/[0.04]" />

          {/* Scenario + Sample Count */}
          <div className="mb-8">
            <div className="mb-3 flex items-center gap-2">
              <SparklesIcon className="h-4 w-4 text-gray-500" />
              <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                Scenario
              </span>
            </div>
            <textarea
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
              rows={4}
              placeholder="Describe the situation, e.g. &quot;A customer complaining about late food delivery to a restaurant support line&quot;"
              className="input-field resize-none"
            />
            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
              <div className="flex items-center gap-3">
                <label className="text-xs font-medium text-gray-400">
                  Samples
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={sampleCount}
                  onChange={(e) => setSampleCount(Math.max(1, Math.min(500, Number(e.target.value) || 1)))}
                  className="input-field w-24 text-center"
                />
              </div>
              <div className="flex items-center gap-3">
                <label className="text-xs font-medium text-gray-400">
                  Max chars per line
                </label>
                <input
                  type="number"
                  min={10}
                  max={5000}
                  step={10}
                  value={maxChars}
                  onChange={(e) => setMaxChars(Math.max(10, Math.min(5000, Number(e.target.value) || 200)))}
                  className="input-field w-24 text-center"
                />
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={handleGenerate}
              disabled={running}
              className="group relative flex items-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 transition-all hover:shadow-xl hover:shadow-indigo-500/30 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
            >
              {running ? (
                <>
                  <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                  </svg>
                  Generating...
                </>
              ) : (
                <>
                  <SparklesIcon className="h-4 w-4" />
                  Generate Samples & Audio
                </>
              )}
            </button>

            {status.stage === "done" && (
              <button
                onClick={handleDownload}
                className="flex items-center gap-2 rounded-xl bg-emerald-500/15 px-6 py-3 text-sm font-semibold text-emerald-400 ring-1 ring-emerald-500/25 transition-all hover:bg-emerald-500/25"
              >
                <DownloadIcon className="h-4 w-4" />
                Download All (.zip)
              </button>
            )}

            {(status.stage === "done" || status.stage === "error") && (
              <button
                onClick={handleReset}
                className="rounded-xl px-5 py-3 text-sm font-medium text-gray-500 transition hover:text-gray-300"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* ── Status Panel ──────────────────────────────────── */}
        {status.stage !== "idle" && (
          <div className="mt-6 overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.02]">
            {/* Steps indicator */}
            <div className="flex border-b border-white/[0.04]">
              <StepTab
                label="Text"
                step={1}
                active={status.stage === "generating-text"}
                done={
                  status.stage === "generating-audio" ||
                  status.stage === "packaging" ||
                  status.stage === "done"
                }
              />
              <StepTab
                label="Audio"
                step={2}
                active={status.stage === "generating-audio"}
                done={status.stage === "packaging" || status.stage === "done"}
              />
              <StepTab
                label="Package"
                step={3}
                active={status.stage === "packaging"}
                done={status.stage === "done"}
              />
            </div>

            <div className="p-5">
              {status.stage === "generating-text" && (
                <div className="flex items-center gap-3">
                  <div className="pulse-dot relative h-2.5 w-2.5 rounded-full bg-indigo-500" />
                  <span className="text-sm text-gray-300">
                    Generating 100 diverse sentences via Gemini...
                  </span>
                </div>
              )}

              {status.stage === "generating-audio" && (
                <div>
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="pulse-dot relative h-2.5 w-2.5 rounded-full bg-purple-500" />
                      <span className="text-sm text-gray-300">
                        Generating audio samples...
                      </span>
                    </div>
                    <span className="font-mono text-xs text-gray-500">
                      {status.current}/{status.total} &middot; {pct}%
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.04]">
                    <div
                      className="progress-fill h-full rounded-full"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              )}

              {status.stage === "packaging" && (
                <div className="flex items-center gap-3">
                  <div className="pulse-dot relative h-2.5 w-2.5 rounded-full bg-amber-500" />
                  <span className="text-sm text-gray-300">
                    Packaging 100 files into a zip archive...
                  </span>
                </div>
              )}

              {status.stage === "done" && (
                <div className="flex items-center gap-3">
                  <CheckCircleIcon className="h-5 w-5 text-emerald-400" />
                  <span className="text-sm font-medium text-emerald-400">
                    All done! Your audio samples are ready to download.
                  </span>
                </div>
              )}

              {status.stage === "error" && (
                <div className="flex items-start gap-3">
                  <AlertIcon className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
                  <span className="text-sm text-red-300">{status.message}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Sentences Preview ─────────────────────────────── */}
        {sentences.length > 0 && (
          <div className="mt-6">
            <button
              type="button"
              className="group mb-3 flex w-full items-center justify-between"
              onClick={() => {
                const el = document.getElementById("sentences-list");
                if (el) el.classList.toggle("hidden");
              }}
            >
              <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                Generated Sentences
              </span>
              <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[10px] font-bold text-gray-400">
                {sentences.length}
              </span>
            </button>
            <div
              id="sentences-list"
              className="custom-scrollbar max-h-64 overflow-y-auto rounded-xl border border-white/[0.06] bg-white/[0.02] p-4"
            >
              <ol className="space-y-1.5 text-xs leading-relaxed text-gray-400">
                {sentences.map((s, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="w-6 shrink-0 text-right font-mono text-gray-600">
                      {i + 1}
                    </span>
                    <span className="text-gray-300">{s}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}

        {/* Footer */}
        <p className="mt-12 text-center text-[11px] text-gray-700">
          Your API keys are sent only to Gemini and ElevenLabs servers via secure server-side routes. Nothing is stored.
        </p>
      </main>
    </div>
  );
}

/* ── Step Tab ───────────────────────────────────────────────── */

function StepTab({
  label,
  step,
  active,
  done,
}: {
  label: string;
  step: number;
  active: boolean;
  done: boolean;
}) {
  return (
    <div
      className={`flex flex-1 items-center justify-center gap-2 py-3 text-xs font-medium transition-colors ${
        active
          ? "bg-white/[0.03] text-indigo-400"
          : done
            ? "text-emerald-500/70"
            : "text-gray-600"
      }`}
    >
      <div
        className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
          active
            ? "bg-indigo-500/20 text-indigo-400"
            : done
              ? "bg-emerald-500/15 text-emerald-500"
              : "bg-white/[0.04] text-gray-600"
        }`}
      >
        {done ? (
          <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        ) : (
          step
        )}
      </div>
      {label}
    </div>
  );
}
