import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Knowledge Base — Strategy Factory",
};

export default function KnowledgeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
