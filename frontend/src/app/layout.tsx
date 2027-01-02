import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Providers } from "./providers";
import { CommandPalette } from "@/components/keyboard-shortcuts";
import { AppFrame } from "@/components/layout/app-frame";

/**
 * Brand typeface — bundled locally (Latin variable + italic variable) so the
 * ALGO STRATEGY FACTORY lockup renders in Montserrat with no third-party font
 * request. Used by BrandLogo via `var(--font-montserrat)`.
 */
const montserrat = localFont({
  src: [
    {
      path: "./fonts/Montserrat-Variable-latin.woff2",
      weight: "100 900",
      style: "normal",
    },
    {
      path: "./fonts/Montserrat-Italic-Variable-latin.woff2",
      weight: "100 900",
      style: "italic",
    },
  ],
  variable: "--font-montserrat",
  display: "swap",
  fallback: ["Inter", "Segoe UI", "ui-sans-serif", "system-ui", "sans-serif"],
});

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  "http://localhost:8030";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "ALGO Strategy Factory",
  description:
    "Options Strategy Factory — Design algorithmic options strategies without code",
  applicationName: "ALGO Strategy Factory",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: "ALGO Strategy Factory by ALGO IQ",
    description: "Design, validate and operate algorithmic options strategies.",
    type: "website",
    siteName: "ALGO Strategy Factory",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "ALGO Strategy Factory by ALGO IQ — Build Strategies · Use Reusable Blocks · Backtest & Optimise · Deploy to Execution · Monitor & Scale",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "ALGO Strategy Factory by ALGO IQ",
    description: "Design, validate and operate algorithmic options strategies.",
    images: ["/og-image.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#0F2B5C",
  width: "device-width",
  initialScale: 1,
};

const structuredData = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "ALGO Strategy Factory",
  applicationCategory: "FinanceApplication",
  operatingSystem: "Web",
  description:
    "Options strategy design, validation and Kuber Alpha preparation platform. Strategy Factory never routes orders.",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "INR",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning className={montserrat.variable}>
      <body className="min-h-screen bg-background text-foreground antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        <Providers>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground focus:text-sm"
          >
            Skip to main content
          </a>
          <div>
            <AppFrame>{children}</AppFrame>
          </div>
          <CommandPalette />
        </Providers>
      </body>
    </html>
  );
}
