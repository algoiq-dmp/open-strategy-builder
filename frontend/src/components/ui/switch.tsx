import * as React from "react";
import { cn } from "@/lib/utils";

interface SwitchProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  size?: "sm" | "default" | "lg";
  onCheckedChange?: (checked: boolean) => void;
}

const Switch = React.forwardRef<HTMLInputElement, SwitchProps>(
  ({ className, size = "default", onCheckedChange, onChange, ...props }, ref) => {
    const sizeClasses = {
      sm: "h-4 w-7 after:h-3 after:w-3",
      default: "h-5 w-9 after:h-4 after:w-4",
      lg: "h-6 w-11 after:h-5 after:w-5",
    };

    return (
      <label
        className={cn(
          "relative inline-flex cursor-pointer items-center",
          className
        )}
      >
        <input
          type="checkbox"
          className="peer sr-only"
          ref={ref}
          onChange={(e) => {
            onChange?.(e);
            onCheckedChange?.(e.target.checked);
          }}
          {...props}
        />
        <div
          className={cn(
            "rounded-full bg-muted-foreground/30 after:absolute after:start-[2px] after:top-[2px] after:rounded-full after:bg-white after:transition-all peer-checked:bg-primary peer-checked:after:translate-x-full",
            sizeClasses[size]
          )}
        />
      </label>
    );
  }
);
Switch.displayName = "Switch";

export { Switch };
