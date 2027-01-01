"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { apiPost } from "@/api/client";
import {
  Send,
  Bot,
  Sparkles,
  Loader2,
  Lightbulb,
  FileText,
  Copy,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";

/**
 * Public "Ask AI" panel.
 *
 * Answers come from the deployed backend LLM provider (`POST /api/llm/generate`).
 * When the provider is not configured, or the visitor is not signed in, the
 * panel shows the real error instead of canned/sample answers. No mock data.
 */

interface SuggestionChip {
  label: string;
  question: string;
}

const suggestionChips: SuggestionChip[] = [
  {
    label: "Iron Condor setup",
    question: "How do I build an iron condor strategy for NIFTY weekly expiry?",
  },
  {
    label: "Backtesting practices",
    question: "What are the best practices for backtesting options strategies?",
  },
  {
    label: "Position sizing",
    question: "How should I size positions for a multi-strategy portfolio?",
  },
  {
    label: "Greeks management",
    question: "How do I manage delta and theta for options strategies?",
  },
  {
    label: "Risk management",
    question: "What risk management rules should I apply to intraday strategies?",
  },
];

const SYSTEM_PROMPT =
  "You are the Strategy Factory assistant. Answer concisely about options strategy design, validation and the Strategy Factory workflow. Never claim live trading, paper trading readiness or profitability. Strategy Factory prepares strategy definitions; execution belongs to Kuber Alpha.";

export function AiAsk() {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async (query?: string) => {
    const q = (query ?? question).trim();
    if (!q || loading) return;

    setLoading(true);
    setError(null);
    setAnswer(null);

    try {
      const result = await apiPost<{ text?: string }>(
        "/llm/generate",
        {
          prompt: q,
          system: SYSTEM_PROMPT,
          temperature: 0.3,
          maxTokens: 1200,
          responseFormat: "text",
        },
        { timeout: 60_000 },
      );
      const text = typeof result?.text === "string" ? result.text.trim() : "";
      if (!text) {
        setError(
          "The backend returned an empty response. Check the LLM provider configuration on the server.",
        );
      } else {
        setAnswer(text);
      }
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "The assistant is unavailable.";
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = () => {
    if (!answer) return;
    navigator.clipboard.writeText(answer).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <section
      id="ask-ai"
      className="relative bg-white py-16 sm:py-20 lg:py-16 2xl:py-24"
    >
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ type: "spring", stiffness: 200, damping: 25 }}
          className="mb-10 text-center"
        >
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-purple-200 bg-purple-50 px-4 py-1.5 text-sm font-semibold text-purple-700">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Live backend assistant — requires configured LLM provider
          </div>
          <h2 className="text-3xl font-extrabold tracking-tight text-gray-900 sm:text-4xl">
            Ask Strategy Factory AI
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-base text-gray-600">
            Answers come from the configured server-side LLM provider. If the
            provider is not configured or you are not signed in, the panel
            tells you — it never shows sample answers.
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-40px" }}
          transition={{ delay: 0.1, type: "spring", stiffness: 200, damping: 25 }}
          className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-lg shadow-gray-200/50"
        >
          <div className="border-b border-gray-100 p-5 sm:p-6">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-purple-500 to-blue-600 shadow-md">
                <Bot className="h-5 w-5 text-white" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  Strategy Factory Assistant
                </h3>
                <p className="text-base text-gray-600">
                  Ask about strategies, validation, or the Strategy Factory workflow
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSubmit();
              }}
              className="flex gap-2"
            >
              <input
                ref={inputRef}
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="e.g., How do I build an iron condor for NIFTY weekly expiry?"
                aria-label="Ask the Strategy Factory assistant"
                className="flex-1 rounded-lg border border-gray-300 px-4 py-3 text-base text-gray-900 placeholder:text-gray-500 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                disabled={loading}
              />
              <motion.button
                type="submit"
                disabled={!question.trim() || loading}
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold shadow-sm transition-all duration-200",
                  question.trim() && !loading
                    ? "bg-blue-600 text-white hover:bg-blue-700 hover:shadow-md"
                    : "cursor-not-allowed bg-gray-200 text-gray-500",
                )}
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">Send</span>
              </motion.button>
            </form>

            <div className="mt-4 flex flex-wrap gap-2">
              {suggestionChips.map((chip) => (
                <motion.button
                  key={chip.label}
                  type="button"
                  whileHover={{ scale: 1.04, y: -1 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => {
                    setQuestion(chip.question);
                    void handleSubmit(chip.question);
                  }}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-gray-50 px-3 py-1.5 text-sm font-medium text-gray-700 transition-all duration-200 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50"
                >
                  <Lightbulb className="h-4 w-4" aria-hidden="true" />
                  {chip.label}
                </motion.button>
              ))}
            </div>
          </div>

          <AnimatePresence mode="wait">
            {loading && (
              <motion.div
                key="loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex items-center justify-center py-16"
              >
                <div className="flex items-center gap-3">
                  <Loader2 className="h-5 w-5 animate-spin text-blue-600" aria-hidden="true" />
                  <span className="text-base text-gray-600">
                    Waiting for the LLM provider…
                  </span>
                </div>
              </motion.div>
            )}

            {error && (
              <motion.div
                key="error"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="p-6"
              >
                <div
                  role="alert"
                  className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4"
                >
                  <AlertTriangle
                    className="mt-0.5 h-5 w-5 shrink-0 text-red-600"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-semibold text-red-800">
                      Assistant unavailable
                    </p>
                    <p className="mt-1 break-words text-sm text-red-700">
                      {error}
                    </p>
                    <p className="mt-2 text-sm text-red-700">
                      Sign in and ask an administrator to configure the backend
                      LLM provider to use this assistant. You can still use the{" "}
                      <Link
                        href="/ai-builder"
                        className="font-semibold underline underline-offset-2"
                      >
                        AI Strategy Builder
                      </Link>{" "}
                      inside the app.
                    </p>
                  </div>
                </div>
              </motion.div>
            )}

            {answer && !loading && (
              <motion.div
                key="response"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <div className="space-y-3 p-5 sm:p-6">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-blue-600" aria-hidden="true" />
                    <h4 className="text-sm font-bold uppercase tracking-wider text-gray-700">
                      Answer
                    </h4>
                  </div>
                  <p className="whitespace-pre-wrap text-base leading-relaxed text-gray-800">
                    {answer}
                  </p>
                </div>
                <div className="flex items-center justify-between bg-gray-50/50 px-5 py-3 sm:px-6">
                  <span className="text-base text-gray-600">
                    AI-generated text from the configured provider — validate
                    before use.
                  </span>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 shadow-sm transition-all hover:border-gray-300 hover:text-gray-900"
                  >
                    {copied ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" aria-hidden="true" />
                        Copy answer
                      </>
                    )}
                  </motion.button>
                </div>
              </motion.div>
            )}

            {!answer && !loading && !error && (
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex flex-col items-center justify-center py-16 text-center"
              >
                <Bot className="mb-3 h-12 w-12 text-gray-300" aria-hidden="true" />
                <p className="text-base text-gray-600">
                  Ask a question above to query the configured LLM provider.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </section>
  );
}
