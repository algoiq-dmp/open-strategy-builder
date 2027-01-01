import { create } from "zustand";
import { persist } from "zustand/middleware";

export type DensityMode = "compact" | "comfortable" | "presentation";

const DENSITY_CYCLE: DensityMode[] = ["comfortable", "compact", "presentation"];

/**
 * UI state that is actually consumed.
 *
 * `searchQuery`, `notifications` and `activeModal` were removed: nothing read
 * them (search is handled by the command palette, toasts by ToastProvider, and
 * modals by their own components). Keeping unused state is a trap for future
 * contributors.
 *
 * P3: `density` and `focusMode` are persisted display preferences. They are
 * applied to `<html data-density data-focus-mode>` by AppFrame so CSS tokens
 * (and the 12px type floor) stay in one place.
 */
interface UIState {
  sidebarOpen: boolean;
  theme: "dark" | "light";
  density: DensityMode;
  focusMode: boolean;

  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  setTheme: (theme: "dark" | "light") => void;
  setDensity: (density: DensityMode) => void;
  cycleDensity: () => void;
  setFocusMode: (enabled: boolean) => void;
  toggleFocusMode: () => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      sidebarOpen: true,
      theme: "dark",
      density: "comfortable",
      focusMode: false,

      toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
      setSidebarOpen: (open) => set({ sidebarOpen: open }),
      setTheme: (theme) => set({ theme }),
      setDensity: (density) => set({ density }),
      cycleDensity: () =>
        set((state) => {
          const index = DENSITY_CYCLE.indexOf(state.density);
          return { density: DENSITY_CYCLE[(index + 1) % DENSITY_CYCLE.length] };
        }),
      setFocusMode: (enabled) => set({ focusMode: enabled }),
      toggleFocusMode: () => set((state) => ({ focusMode: !state.focusMode })),
    }),
    {
      name: "osf-ui-preferences",
      partialize: (state) => ({
        theme: state.theme,
        density: state.density,
        focusMode: state.focusMode,
      }),
    },
  ),
);
