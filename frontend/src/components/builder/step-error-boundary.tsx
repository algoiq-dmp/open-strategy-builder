"use client";

import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui";

interface StepErrorBoundaryProps {
  children: React.ReactNode;
  /** Changing this value (the step number) clears a caught error. */
  resetKey: string | number;
  stepName: string;
}

interface StepErrorBoundaryState {
  error: Error | null;
}

/**
 * Keeps a crashing builder step from taking down the whole shell.
 * Resets automatically when the user moves to another step.
 */
export class StepErrorBoundary extends React.Component<
  StepErrorBoundaryProps,
  StepErrorBoundaryState
> {
  state: StepErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): StepErrorBoundaryState {
    return { error };
  }

  componentDidUpdate(prevProps: StepErrorBoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div
        role="alert"
        className="rounded-lg border border-destructive/40 bg-destructive/5 p-5"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">
              {this.props.stepName} failed to render
            </p>
            <p className="mt-1 break-words font-mono text-xs text-muted-foreground">
              {this.state.error.message}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              Your strategy data is intact. Retry the step, or move to another step
              and come back.
            </p>
            <Button
              size="sm"
              variant="outline"
              className="mt-3"
              onClick={() => this.setState({ error: null })}
            >
              <RotateCcw className="mr-1 h-3.5 w-3.5" />
              Retry step
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
