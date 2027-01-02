import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const labelVariants = cva(
  "text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
);

export interface LabelProps
  extends React.LabelHTMLAttributes<HTMLLabelElement>,
    VariantProps<typeof labelVariants> {}

const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  ({ className, ...props }, ref) => (
    <label
      ref={ref}
      // Labels are 14px minimum — a caller's `text-xs` must not shrink them.
      className={cn(labelVariants(), className?.replace(/\btext-xs\b/g, "text-sm"))}
      {...props}
    />
  )
);
Label.displayName = "Label";

export { Label };
