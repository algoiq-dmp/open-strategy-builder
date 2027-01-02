import React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AiChatThread } from "@/components/ai-builder/chat-thread";

beforeAll(() => {
  // jsdom does not implement scrollIntoView; the thread scrolls to the latest message.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => cleanup());

const session = {
  id: "s1",
  title: "Test conversation",
  language: "en",
  status: "ACTIVE",
  messages: [],
  draft: {},
  fieldSources: {},
  pendingQuestions: [],
  assumptions: [],
  warnings: [],
  interpreter: "local",
  preview: {
    generationId: null,
    generationNumber: null,
    status: "ACTIVE",
    ready: false,
    missingFields: [],
    questions: [],
    draft: {},
    fieldSources: {},
    config: null,
    validation: null,
    explanation: null,
    pendingApproval: false,
    saved: null,
  },
  approvals: [],
  savedStrategyId: null,
  savedTemplateId: null,
  savedTemplateCode: null,
  attachments: [
    { id: "att-1", filename: "strategy-notes.txt", mimeType: "text/plain", size: 42, kind: "TEXT", charCount: 42, createdAt: new Date().toISOString() },
  ],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
} as any;

describe("AI Builder attachment management (audit fix)", () => {
  it("exposes a remove control that calls onDeleteAttachment", async () => {
    const onDeleteAttachment = vi.fn(async () => undefined);
    const inputRef = React.createRef<HTMLTextAreaElement>();
    render(
      <AiChatThread
        session={session}
        sending={false}
        onSend={async () => true}
        onUpload={async () => undefined}
        onDeleteAttachment={onDeleteAttachment}
        inputRef={inputRef}
      />,
    );
    const remove = screen.getByLabelText("Remove attachment strategy-notes.txt");
    expect(screen.getByTestId("attachment-usage")).toHaveTextContent("1 attachment · 1 KB stored");
    expect(screen.getByText(/extracted text already sent in chat history remains/i)).toBeInTheDocument();
    fireEvent.click(remove);
    await waitFor(() => expect(onDeleteAttachment).toHaveBeenCalledWith("att-1"));
  });
});
