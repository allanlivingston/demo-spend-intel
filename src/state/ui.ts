// Which overlays are open (welcome card, walkthrough, situation picker). Not saved: a reload starts with them closed.
import { create } from "zustand";

type Ui = {
  situations: boolean;
  /** The demo walkthrough is open: playing, or (with welcome) waiting on its first-visit card. */
  walk: boolean;
  /** The first-visit card is up: the walkthrough waits for Watch the demo. */
  welcome: boolean;
  /** The recommendation card under the pointer: the live chart marks the day its cause started. */
  hoverDriver: string | null;
};
export const useUi = create<Ui & { set: (p: Partial<Ui>) => void }>((set) => ({
  situations: false,
  walk: false,
  welcome: false,
  hoverDriver: null,
  set: (p) => set(p),
}));
