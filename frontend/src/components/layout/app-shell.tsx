"use client";

import React from "react";
import { PageContainer, type PageContainerWidth } from "./page-container";

interface AppShellProps {
  children: React.ReactNode;
  /** @deprecated Pass `!p-0` via the page body's own layout instead where possible. */
  pageContainerClassName?: string;
  /** `full` (default) fills the viewport; `prose` for long-form reading pages. */
  width?: PageContainerWidth;
}

/**
 * Page-body wrapper.
 *
 * The application chrome (Sidebar + Topbar) is mounted once by AppFrame in the
 * root layout; this component only provides the content container so that
 * existing pages keep their padding contract.
 */
export function AppShell({
  children,
  pageContainerClassName,
  width = "full",
}: AppShellProps) {
  return (
    <PageContainer className={pageContainerClassName} width={width}>
      {children}
    </PageContainer>
  );
}
