"use client";

import React, { useState, useRef, useCallback } from "react";

interface VoiceInputProps {
  onTranscript: (text: string) => void;
  disabled?: boolean;
}

export function VoiceInput({ onTranscript, disabled }: VoiceInputProps) {
  const [isListening, setIsListening] = useState(false);
  const [interim, setInterim] = useState("");
  const recognitionRef = useRef<any>(null);

  const startListening = useCallback(() => {
    const SpeechRecognitionAPI = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionAPI) {
      alert("Voice input is not supported in this browser. Try Chrome or Edge.");
      return;
    }

    const recognition = new SpeechRecognitionAPI();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onresult = (event: any) => {
      let final = "";
      let interimText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          final += transcript + " ";
        } else {
          interimText += transcript;
        }
      }
      if (final) onTranscript(final.trim());
      setInterim(interimText);
    };

    recognition.onerror = () => {
      setIsListening(false);
      setInterim("");
    };

    recognition.onend = () => {
      setIsListening(false);
      setInterim("");
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  }, [onTranscript]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    setIsListening(false);
    setInterim("");
  }, []);

  const toggleListening = () => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  };

  return (
    <div className="flex items-center gap-3">
      <button
        onClick={toggleListening}
        disabled={disabled}
        className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-all hover:scale-[1.05] active:scale-[0.95] ${
          isListening
            ? "bg-destructive text-destructive-foreground shadow-lg shadow-destructive/30"
            : "bg-muted text-muted-foreground hover:text-foreground"
        } disabled:opacity-50`}
        title={isListening ? "Stop listening" : "Start voice input"}
        aria-label={isListening ? "Stop listening" : "Start voice input"}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <line x1="12" y1="19" x2="12" y2="22" />
        </svg>
        {isListening && (
          <span
            className="absolute -inset-1 rounded-full border-2 border-destructive animate-pulse"
          />
        )}
      </button>
      {isListening && (
        <div className="flex items-center gap-2">
          <span
            className="h-2 w-2 rounded-full bg-destructive animate-pulse"
          />
          <span className="text-xs text-muted-foreground">
            {interim || "Listening..."}
          </span>
        </div>
      )}
    </div>
  );
}
