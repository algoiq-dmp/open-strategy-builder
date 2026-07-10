import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Library — Kuber Alpha OSF",
};

export default function LibraryLayout({ children }: { children: React.ReactNode }) {
  return children;
}
