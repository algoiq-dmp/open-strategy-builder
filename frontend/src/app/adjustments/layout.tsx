import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Adjustment Studio — Strategy Factory",
};

export default function AdjustmentsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
