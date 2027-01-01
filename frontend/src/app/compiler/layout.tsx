import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Strategy Compiler — Strategy Factory",
};

export default function CompilerLayout({ children }: { children: React.ReactNode }) {
  return children;
}
