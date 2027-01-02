import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Kuber Alpha Readiness — Strategy Factory",
};

export default function ReadinessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
