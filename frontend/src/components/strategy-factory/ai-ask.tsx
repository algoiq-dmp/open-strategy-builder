"use client";

import React, { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import {
  Send,
  Bot,
  Sparkles,
  Loader2,
  ChevronRight,
  Lightbulb,
  FileText,
  ListChecks,
  Link2,
  CheckCircle2,
  BookOpen,
  Copy,
} from "lucide-react";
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
    label: "Best backtesting practices",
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
  {
    label: "Walk forward analysis",
    question: "Explain walk-forward validation and why it matters.",
  },
];

interface AiResponse {
  summary: string;
  explanation: string;
  bulletPoints: string[];
  relatedComponents: string[];
  bestPractices: string[];
  references: string[];
}

const mockResponses: Record<string, AiResponse> = {
  default: {
    summary:
      "Strategy Factory provides an end-to-end pipeline for designing, testing, and deploying algorithmic trading strategies at institutional scale.",
    explanation:
      "The platform covers the complete strategy lifecycle from ideation through AI-assisted building, rigorous backtesting, walk-forward validation, paper trading, and finally live deployment via DXCC, Kuber Alpha, and Vega OMS. All components are part of the Algo IQ Ecosystem, ensuring seamless data flow and execution.",
    bulletPoints: [
      "AI Strategy Builder generates complete strategies from natural language descriptions",
      "Backtesting Engine provides institutional-grade historical validation with tick-level data",
      "Walk Forward Engine prevents overfitting through out-of-sample validation",
      "DXCC compiles strategies into executable packages with full validation",
      "Kuber Alpha handles capital allocation and portfolio construction",
      "Vega OMS routes orders to multiple brokers via FIX protocol",
    ],
    relatedComponents: [
      "AI Strategy Builder",
      "Backtesting Engine",
      "DXCC Strategy Compiler",
      "Kuber Alpha",
      "Vega OMS",
    ],
    bestPractices: [
      "Always validate strategies with walk-forward analysis before deployment",
      "Paper trade for at least 2 weeks before committing real capital",
      "Use multiple confirmation signals for entry/exit decisions",
      "Keep risk per trade below 2% of total capital",
    ],
    references: [
      "Strategy Factory Documentation",
      "API Reference Guides",
      "Architecture Overview",
    ],
  },
  iron_condor: {
    summary:
      "An Iron Condor is a neutral, defined-risk options strategy that profits from range-bound movement in the underlying.",
    explanation:
      "To build an Iron Condor for NIFTY weekly expiry, sell an OTM call spread and an OTM put spread simultaneously. The strategy collects premium from both sides while capping risk. For NIFTY weekly expiries, typically set strikes at 1 standard deviation (approx. 16-20 delta) for both the short call and short put. Buy further OTM strikes (approx. 8-10 delta) as protective wings. The width between short and long strikes determines max risk.",
    bulletPoints: [
      "Select the NIFTY weekly expiry from the live contract master (NIFTY weekly expiry is Tuesday; never assume a weekday)",
      "Sell 1 OTM call at ~16 delta, buy 1 further OTM call at ~8 delta",
      "Sell 1 OTM put at ~16 delta, buy 1 further OTM put at ~8 delta",
      "Premium collected = max profit; spread width - premium = max loss",
      "Ideal entry: Monday/Tuesday when theta decay accelerates",
      "Manage at 50% of max profit or 2x premium loss",
    ],
    relatedComponents: [
      "AI Strategy Builder",
      "Visual Rule Builder",
      "Backtesting Engine",
      "Risk Management (Kavach)",
    ],
    bestPractices: [
      "Keep spread width consistent on both sides",
      "Enter when IV is above historical average",
      "Close at 50-60% of max profit to reduce gamma risk",
      "Avoid holding through major economic events",
    ],
    references: [
      "Iron Condor Strategy Guide",
      "Options Greeks Deep Dive",
      "NIFTY Weekly Expiry Patterns",
    ],
  },
};

function TypewriterText({
  text,
  delay = 0,
}: {
  text: string;
  delay?: number;
}) {
  const [displayed, setDisplayed] = useState("");
  const [started, setStarted] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setStarted(true), delay * 1000);
    return () => clearTimeout(timer);
  }, [delay]);

  useEffect(() => {
    if (!started) return;
    let i = 0;
    setDisplayed("");
    const interval = setInterval(() => {
      i++;
      setDisplayed(text.slice(0, i));
      if (i >= text.length) clearInterval(interval);
    }, 15);
    return () => clearInterval(interval);
  }, [text, started]);

  return <span>{displayed || (started ? "" : text.slice(0, 0))}</span>;
}

function ResponseSection({
  title,
  icon: Icon,
  children,
  delay,
}: {
  title: string;
  icon: React.ElementType;
  children: React.ReactNode;
  delay: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, type: "spring", stiffness: 200, damping: 25 }}
    >
      <div className="flex items-center gap-2 mb-2">
        <Icon className="h-4 w-4 text-blue-600" />
        <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">
          {title}
        </h4>
      </div>
      <div className="text-sm text-gray-700">{children}</div>
    </motion.div>
  );
}

export function AiAsk() {
  const [question, setQuestion] = useState("");
  const [response, setResponse] = useState<AiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async (query?: string) => {
    const q = query || question.trim();
    if (!q) return;

    setLoading(true);
    setError(null);
    setResponse(null);

    try {
      await new Promise((resolve) => setTimeout(resolve, 1500));

      let result: AiResponse;
      if (q.toLowerCase().includes("iron condor") || q.toLowerCase().includes("condor")) {
        result = mockResponses.iron_condor;
      } else {
        result = mockResponses.default;
      }

      setResponse(result);
    } catch {
      setError("Failed to get a response. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = () => {
    if (!response) return;
    const text = [
      `## ${response.summary}`,
      "",
      response.explanation,
      "",
      "### Key Points",
      ...response.bulletPoints.map((b) => `- ${b}`),
      "",
      "### Related Components",
      ...response.relatedComponents.map((c) => `- ${c}`),
      "",
      "### Best Practices",
      ...response.bestPractices.map((b) => `- ${b}`),
    ].join("\n");

    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <section id="ask-ai" className="relative bg-white py-16 sm:py-20 lg:py-16 2xl:py-24">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ type: "spring", stiffness: 200, damping: 25 }}
          className="text-center mb-10"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-purple-200 bg-purple-50 px-4 py-1.5 text-xs font-semibold text-purple-600 mb-4">
            <Sparkles className="h-3.5 w-3.5" />
            DEMO — canned knowledge answers
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-gray-900">
            Ask Strategy Factory AI (Demo)
          </h2>
          <p className="mt-3 text-lg text-gray-500 max-w-xl mx-auto">
            Preview the assistant with sample answers. A live assistant requires
            `LLM_API_KEY` to be configured on the backend.
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-40px" }}
          transition={{ delay: 0.1, type: "spring", stiffness: 200, damping: 25 }}
          className="rounded-2xl border border-gray-200 bg-white shadow-lg shadow-gray-200/50 overflow-hidden"
        >
          <div className="p-5 sm:p-6 border-b border-gray-100">
            <div className="flex items-center gap-3 mb-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-purple-500 to-blue-600 shadow-md">
                <Bot className="h-5 w-5 text-white" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-gray-900">
                  Strategy Factory AI Assistant
                </h3>
                <p className="text-xs text-gray-500">
                  Ask anything about strategies, backtesting, or the ecosystem
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSubmit();
              }}
              className="flex gap-2"
            >
              <input
                ref={inputRef}
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="e.g., How do I build an iron condor for NIFTY weekly expiry?"
                className="flex-1 rounded-lg border border-gray-300 px-4 py-3 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all"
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
                    : "bg-gray-200 text-gray-400 cursor-not-allowed"
                )}
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">Send</span>
              </motion.button>
            </form>

            <div className="flex flex-wrap gap-2 mt-4">
              {suggestionChips.map((chip) => (
                <motion.button
                  key={chip.label}
                  whileHover={{ scale: 1.04, y: -1 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => {
                    setQuestion(chip.question);
                    setTimeout(() => handleSubmit(chip.question), 200);
                  }}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-medium text-gray-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 transition-all duration-200 disabled:opacity-50"
                >
                  <Lightbulb className="h-3 w-3" />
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
                  <Loader2 className="h-5 w-5 text-blue-600 animate-spin" />
                  <span className="text-sm text-gray-500">
                    Analysing knowledge base...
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
                <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                  <p className="text-sm text-red-700">{error}</p>
                </div>
              </motion.div>
            )}

            {response && !loading && (
              <motion.div
                key="response"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="divide-y divide-gray-100"
              >
                <div className="p-5 sm:p-6 space-y-5">
                  <ResponseSection
                    title="Executive Summary"
                    icon={FileText}
                    delay={0.1}
                  >
                    <p className="font-medium text-gray-900">{response.summary}</p>
                  </ResponseSection>

                  <ResponseSection
                    title="Detailed Explanation"
                    icon={BookOpen}
                    delay={0.2}
                  >
                    <p className="leading-relaxed">{response.explanation}</p>
                  </ResponseSection>

                  <ResponseSection
                    title="Key Points"
                    icon={ListChecks}
                    delay={0.3}
                  >
                    <ul className="space-y-1.5">
                      {response.bulletPoints.map((point, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-2 text-sm"
                        >
                          <ChevronRight className="h-4 w-4 text-blue-500 flex-shrink-0 mt-0.5" />
                          {point}
                        </li>
                      ))}
                    </ul>
                  </ResponseSection>

                  <ResponseSection
                    title="Related Components"
                    icon={Link2}
                    delay={0.4}
                  >
                    <div className="flex flex-wrap gap-2">
                      {response.relatedComponents.map((comp, i) => (
                        <span
                          key={i}
                          className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700"
                        >
                          {comp}
                        </span>
                      ))}
                    </div>
                  </ResponseSection>

                  <ResponseSection
                    title="Best Practices"
                    icon={CheckCircle2}
                    delay={0.5}
                  >
                    <ul className="space-y-1.5">
                      {response.bestPractices.map((bp, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-2 text-sm"
                        >
                          <CheckCircle2 className="h-4 w-4 text-emerald-500 flex-shrink-0 mt-0.5" />
                          {bp}
                        </li>
                      ))}
                    </ul>
                  </ResponseSection>

                  {response.references.length > 0 && (
                    <ResponseSection
                      title="References"
                      icon={BookOpen}
                      delay={0.6}
                    >
                      <ul className="space-y-1">
                        {response.references.map((ref, i) => (
                          <li
                            key={i}
                            className="text-sm text-blue-600 hover:underline cursor-pointer"
                          >
                            {ref}
                          </li>
                        ))}
                      </ul>
                    </ResponseSection>
                  )}
                </div>

                <div className="flex items-center justify-between px-5 sm:px-6 py-3 bg-gray-50/50">
                  <span className="text-xs text-gray-400">
                    Responses are AI-generated and should be validated.
                  </span>
                  <motion.button
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:text-gray-900 hover:border-gray-300 transition-all shadow-sm"
                  >
                    {copied ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Response
                      </>
                    )}
                  </motion.button>
                </div>
              </motion.div>
            )}

            {!response && !loading && !error && (
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex flex-col items-center justify-center py-16 text-center"
              >
                <Bot className="h-12 w-12 text-gray-300 mb-3" />
                <p className="text-sm text-gray-400">
                  Ask a question above to get started
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </section>
  );
}
