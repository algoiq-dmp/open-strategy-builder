import { BRAND_LOGO_SVG } from "@/lib/brand-assets";
import { StrategyPackageFile } from "../types";

export function generateBrandAsset(): StrategyPackageFile {
  return {
    filename: "assets/asf-logo.svg",
    content: BRAND_LOGO_SVG,
    type: "text",
    category: "visual",
    description: "ALGO STRATEGY FACTORY by ALGO IQ vector logo used on package covers.",
  };
}
