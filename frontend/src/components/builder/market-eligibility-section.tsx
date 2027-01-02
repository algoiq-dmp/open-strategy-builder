"use client";

import React, { useState } from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Label,
  Input,
  Button,
  Badge,
} from "@/components/ui";
import type { MarketEligibilityRule } from "@/types";
import {
  EXPIRY_TYPES,
  MARKET_CONDITIONS,
  MARKET_INDICES,
} from "@/lib/market-eligibility";
import { uuid } from "@/lib/utils";
import { Plus, Trash2 } from "lucide-react";

function EligibilityParamsEditor({
  parameters,
  onCommit,
}: {
  parameters: Record<string, unknown>;
  onCommit: (params: Record<string, unknown>) => void;
}) {
  const [text, setText] = useState(() => JSON.stringify(parameters ?? {}));
  const [error, setError] = useState<string | null>(null);

  const handleChange = (next: string) => {
    setText(next);
    try {
      const parsed = JSON.parse(next || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setError("Parameters must be a JSON object");
        return;
      }
      setError(null);
      onCommit(parsed as Record<string, unknown>);
    } catch {
      setError("Invalid JSON — parameters not updated");
    }
  };

  return (
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground">Parameters (JSON object)</Label>
      <textarea
        aria-label="Eligibility parameters JSON"
        className="flex min-h-[48px] w-full rounded-md border border-input bg-background px-2 py-1.5 font-mono text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        placeholder='{"minAdx": 20}'
        value={text}
        onChange={(e) => handleChange(e.target.value)}
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

export function MarketEligibilitySection() {
  const { strategy, updateMarket, updateEligibility } = useStrategyStore();
  const { market, eligibility } = strategy;
  const [stockDraft, setStockDraft] = useState("");

  const indices = market?.indices ?? [];
  const stocks = market?.stocks ?? [];
  const expiries = market?.expiry ?? [];
  const tradingHours = market?.tradingHours ?? { start: "09:15", end: "15:30" };
  const customSessions = market?.customSessions ?? [];
  const rules = eligibility ?? [];

  const toggleIndex = (index: (typeof MARKET_INDICES)[number]) => {
    const next = indices.includes(index)
      ? indices.filter((i) => i !== index)
      : [...indices, index];
    updateMarket({ indices: next });
  };

  const toggleExpiry = (expiry: (typeof EXPIRY_TYPES)[number]) => {
    const next = expiries.includes(expiry)
      ? expiries.filter((e) => e !== expiry)
      : [...expiries, expiry];
    updateMarket({ expiry: next });
  };

  const addStock = () => {
    const value = stockDraft.trim().toUpperCase();
    if (!value) return;
    if (!stocks.includes(value)) updateMarket({ stocks: [...stocks, value] });
    setStockDraft("");
  };

  const updateSession = (index: number, patch: Partial<{ name: string; start: string; end: string }>) => {
    updateMarket({
      customSessions: customSessions.map((session, i) =>
        i === index ? { ...session, ...patch } : session,
      ),
    });
  };

  const addSession = () => {
    updateMarket({
      customSessions: [...customSessions, { name: "", start: "09:15", end: "15:30" }],
    });
  };

  const removeSession = (index: number) => {
    updateMarket({ customSessions: customSessions.filter((_, i) => i !== index) });
  };

  const updateRule = (id: string, patch: Partial<MarketEligibilityRule>) => {
    updateEligibility(rules.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)));
  };

  const addRule = () => {
    const nextPriority = rules.reduce((max, r) => Math.max(max, r.priority || 0), 0) + 1;
    updateEligibility([
      ...rules,
      {
        id: uuid(),
        condition: "TRENDING",
        enabled: true,
        mandatory: false,
        priority: nextPriority,
        confidence: 75,
        parameters: {},
      },
    ]);
  };

  const removeRule = (id: string) => {
    updateEligibility(rules.filter((rule) => rule.id !== id));
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium">Market &amp; Eligibility</CardTitle>
        <CardDescription>
          Choose the instruments/expiry/trading session this strategy targets and optional market
          condition filters. Saved with the strategy configuration.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Indices</Label>
            <div className="flex flex-wrap gap-1.5">
              {MARKET_INDICES.map((index) => {
                const selected = indices.includes(index);
                return (
                  <button
                    key={index}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleIndex(index)}
                    className={`rounded-md border px-2.5 py-1 text-sm font-medium transition-colors ${
                      selected
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:border-muted-foreground"
                    }`}
                  >
                    {index}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <Label>Expiry preference</Label>
            <div className="flex flex-wrap gap-1.5">
              {EXPIRY_TYPES.map((expiry) => {
                const selected = expiries.includes(expiry);
                return (
                  <button
                    key={expiry}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleExpiry(expiry)}
                    className={`rounded-md border px-2.5 py-1 text-sm font-medium transition-colors ${
                      selected
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:border-muted-foreground"
                    }`}
                  >
                    {expiry}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="market-stock-input">Stocks / custom symbols (optional)</Label>
            <div className="flex gap-2">
              <Input
                id="market-stock-input"
                placeholder="e.g. RELIANCE"
                value={stockDraft}
                onChange={(e) => setStockDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addStock();
                  }
                }}
              />
              <Button type="button" variant="outline" size="sm" onClick={addStock}>
                Add
              </Button>
            </div>
            {stocks.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {stocks.map((stock) => (
                  <Badge key={stock} variant="outline" size="sm">
                    {stock}
                    <button
                      type="button"
                      aria-label={`Remove ${stock}`}
                      className="ml-1 hover:text-destructive"
                      onClick={() => updateMarket({ stocks: stocks.filter((s) => s !== stock) })}
                    >
                      ×
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label>Trading hours</Label>
            <div className="flex items-center gap-2">
              <div className="space-y-1">
                <Label htmlFor="market-start" className="text-xs text-muted-foreground">Start</Label>
                <Input
                  id="market-start"
                  type="time"
                  value={tradingHours.start}
                  onChange={(e) =>
                    updateMarket({ tradingHours: { ...tradingHours, start: e.target.value } })
                  }
                />
              </div>
              <span className="mt-4 text-muted-foreground">to</span>
              <div className="space-y-1">
                <Label htmlFor="market-end" className="text-xs text-muted-foreground">End</Label>
                <Input
                  id="market-end"
                  type="time"
                  value={tradingHours.end}
                  onChange={(e) =>
                    updateMarket({ tradingHours: { ...tradingHours, end: e.target.value } })
                  }
                />
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Custom sessions (optional)</Label>
            <Button type="button" variant="outline" size="sm" onClick={addSession}>
              <Plus className="mr-1 h-3 w-3" /> Add session
            </Button>
          </div>
          {customSessions.length === 0 ? (
            <p className="text-xs text-muted-foreground">No custom sessions configured.</p>
          ) : (
            <div className="space-y-2">
              {customSessions.map((session, index) => (
                <div key={index} className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[160px] flex-1 space-y-1">
                    <Label htmlFor={`session-name-${index}`} className="text-xs text-muted-foreground">Name</Label>
                    <Input
                      id={`session-name-${index}`}
                      placeholder="e.g. Opening range"
                      value={session.name}
                      onChange={(e) => updateSession(index, { name: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`session-start-${index}`} className="text-xs text-muted-foreground">Start</Label>
                    <Input
                      id={`session-start-${index}`}
                      type="time"
                      value={session.start}
                      onChange={(e) => updateSession(index, { start: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`session-end-${index}`} className="text-xs text-muted-foreground">End</Label>
                    <Input
                      id={`session-end-${index}`}
                      type="time"
                      value={session.end}
                      onChange={(e) => updateSession(index, { end: e.target.value })}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove custom session ${index + 1}`}
                    onClick={() => removeSession(index)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2 border-t border-border/50 pt-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <Label>Eligibility conditions (optional)</Label>
              <p className="text-xs text-muted-foreground">
                Market filters recorded with the strategy. Enable/mark mandatory and tune priority/confidence.
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={addRule}>
              <Plus className="mr-1 h-3 w-3" /> Add condition
            </Button>
          </div>
          {rules.length === 0 ? (
            <p className="text-xs text-muted-foreground">No eligibility conditions configured.</p>
          ) : (
            <div className="space-y-2">
              {rules.map((rule, index) => (
                <div
                  key={rule.id}
                  className="space-y-2 rounded-lg border border-border/60 bg-muted/10 p-3"
                >
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="min-w-[160px] flex-1 space-y-1">
                      <Label htmlFor={`elig-condition-${rule.id}`} className="text-xs text-muted-foreground">
                        Condition {index + 1}
                      </Label>
                      <select
                        id={`elig-condition-${rule.id}`}
                        value={rule.condition}
                        onChange={(e) =>
                          updateRule(rule.id, { condition: e.target.value as MarketEligibilityRule["condition"] })
                        }
                        className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm"
                      >
                        {MARKET_CONDITIONS.map((condition) => (
                          <option key={condition.value} value={condition.value}>
                            {condition.label} ({condition.value})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`elig-priority-${rule.id}`} className="text-xs text-muted-foreground">Priority</Label>
                      <Input
                        id={`elig-priority-${rule.id}`}
                        type="number"
                        min={1}
                        className="w-20"
                        value={rule.priority}
                        onChange={(e) =>
                          updateRule(rule.id, { priority: parseInt(e.target.value, 10) || 1 })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`elig-confidence-${rule.id}`} className="text-xs text-muted-foreground">Confidence %</Label>
                      <Input
                        id={`elig-confidence-${rule.id}`}
                        type="number"
                        min={0}
                        max={100}
                        className="w-24"
                        value={rule.confidence}
                        onChange={(e) => {
                          const raw = parseInt(e.target.value, 10);
                          const confidence = Number.isNaN(raw) ? 0 : Math.max(0, Math.min(100, raw));
                          updateRule(rule.id, { confidence });
                        }}
                      />
                    </div>
                    <div className="flex items-center gap-3 pb-1">
                      <label className="flex items-center gap-1.5 text-xs">
                        <input
                          type="checkbox"
                          checked={rule.enabled}
                          onChange={(e) => updateRule(rule.id, { enabled: e.target.checked })}
                        />
                        Enabled
                      </label>
                      <label className="flex items-center gap-1.5 text-xs">
                        <input
                          type="checkbox"
                          checked={rule.mandatory}
                          onChange={(e) => updateRule(rule.id, { mandatory: e.target.checked })}
                        />
                        Mandatory
                      </label>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove eligibility condition ${index + 1}`}
                      onClick={() => removeRule(rule.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                  <EligibilityParamsEditor
                    key={rule.id}
                    parameters={rule.parameters || {}}
                    onCommit={(parameters) => updateRule(rule.id, { parameters })}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
