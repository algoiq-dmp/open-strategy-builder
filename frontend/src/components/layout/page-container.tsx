"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { useUIStore } from "@/stores/ui-store";

interface PageContainerProps {
  children: React.ReactNode;
  className?: string;
}

export function PageContainer({ children, className }: PageContainerProps) {
  const { sidebarOpen } = useUIStore();

  return (
    <main
      className={cn(
        "min-h-screen pt-14 pb-8 px-6 transition-all duration-300",
        sidebarOpen ? "ml-64" : "ml-16",
        className
      )}
    >
      {children}
    </main>
  );
}
