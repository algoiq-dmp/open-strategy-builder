import { create } from "zustand";

type HelpView = "home" | "article";

interface HelpState {
  open: boolean;
  view: HelpView;
  currentTopicId: string | null;
  searchQuery: string;

  togglePanel: () => void;
  /** Opens the panel. Pass a topic id to open that article directly (page help). */
  openPanel: (topicId?: string) => void;
  closePanel: () => void;
  selectTopic: (topicId: string) => void;
  goHome: () => void;
  setSearchQuery: (query: string) => void;
}

export const useHelpStore = create<HelpState>((set) => ({
  open: false,
  view: "home",
  currentTopicId: null,
  searchQuery: "",

  togglePanel: () => set((s) => ({ open: !s.open, view: "home", currentTopicId: null, searchQuery: "" })),
  openPanel: (topicId) =>
    set(
      topicId
        ? { open: true, view: "article", currentTopicId: topicId, searchQuery: "" }
        : { open: true, view: "home", currentTopicId: null, searchQuery: "" },
    ),
  closePanel: () => set({ open: false, view: "home", currentTopicId: null, searchQuery: "" }),
  selectTopic: (topicId) => set({ view: "article", currentTopicId: topicId, searchQuery: "" }),
  goHome: () => set({ view: "home", currentTopicId: null, searchQuery: "" }),
  setSearchQuery: (query) => set({ searchQuery: query, view: "home", currentTopicId: null }),
}));
