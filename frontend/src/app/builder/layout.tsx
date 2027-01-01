import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Strategy Builder — Strategy Factory",
  description: "Design algorithmic options strategies without code",
};

export default function BuilderLayout({ children }: { children: React.ReactNode }) {
  return children;
}
