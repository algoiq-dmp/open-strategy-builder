import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Strategy Factory — Enterprise AI Strategy Development Platform",
  description:
    "Build, validate, optimise and deploy professional algorithmic trading strategies using AI-assisted creation, institutional backtesting, and automated execution. Part of the Algo IQ Ecosystem.",
};

export default function StrategyFactoryLayout({ children }: { children: React.ReactNode }) {
  // The marketing surface owns a light token scope so it never inherits the
  // dark application chrome (scrollbars, form controls, overscroll).
  return <div className="marketing min-h-dvh">{children}</div>;
}
