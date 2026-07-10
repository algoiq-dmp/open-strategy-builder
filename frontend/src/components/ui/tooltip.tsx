import * as React from "react";
import { cn } from "@/lib/utils";

interface TooltipProps {
  content: string;
  children: React.ReactNode;
  side?: "top" | "bottom" | "left" | "right";
}

function Tooltip({ content, children, side = "top" }: TooltipProps) {
  const [visible, setVisible] = React.useState(false);

  return (
    <div
      className="relative inline-flex"
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
    >
      {children}
      {visible && (
        <div
          className={cn(
            "absolute z-50 rounded-md bg-popover px-3 py-1.5 text-xs text-popover-foreground shadow-lg border border-border animate-fade-in whitespace-nowrap",
            side === "top" && "bottom-full left-1/2 -translate-x-1/2 mb-2",
            side === "bottom" && "top-full left-1/2 -translate-x-1/2 mt-2",
            side === "left" && "right-full top-1/2 -translate-y-1/2 mr-2",
            side === "right" && "left-full top-1/2 -translate-y-1/2 ml-2"
          )}
        >
          {content}
          <div
            className={cn(
              "absolute h-2 w-2 rotate-45 bg-popover border-border",
              side === "top" && "top-full left-1/2 -translate-x-1/2 -mt-1 border-b border-r",
              side === "bottom" && "bottom-full left-1/2 -translate-x-1/2 -mb-1 border-t border-l",
              side === "left" && "left-full top-1/2 -translate-y-1/2 -ml-1 border-t border-r",
              side === "right" && "right-full top-1/2 -translate-y-1/2 -mr-1 border-b border-l"
            )}
          />
        </div>
      )}
    </div>
  );
}

export { Tooltip };
