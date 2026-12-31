import { useEffect, useRef, useState } from "react";

const preference = "tempo.pieceSounds";
const sounds = [
  "move",
  "capture",
  "castle",
  "promotion",
  "check",
  "mate",
] as const;

function cue(san: string) {
  if (san.endsWith("#")) return "mate";
  if (san.endsWith("+")) return "check";
  if (san.startsWith("O-O")) return "castle";
  if (san.includes("=")) return "promotion";
  if (san.includes("x")) return "capture";
  return "move";
}

export function usePieceSounds() {
  const [enabled, setEnabled] = useState(() => {
    try {
      return localStorage.getItem(preference) !== "off";
    } catch {
      return true;
    }
  });
  const clips = useRef(new Map<string, HTMLAudioElement>());

  useEffect(() => {
    const bank = clips.current;
    for (const name of sounds) {
      bank.set(name, new Audio("./sounds/" + name + ".wav"));
    }
    return () => {
      bank.forEach((clip) => clip.pause());
      bank.clear();
    };
  }, []);

  function toggle() {
    if (enabled) clips.current.forEach((clip) => clip.pause());
    setEnabled(!enabled);
    try {
      localStorage.setItem(preference, enabled ? "off" : "on");
    } catch {
      // The toggle still works when the browser blocks storage.
    }
  }

  function playSound(san: string) {
    if (!enabled || !san) return;
    const clip = clips.current.get(cue(san));
    if (!clip) return;
    clip.currentTime = 0;
    clip.volume = 0.72;
    // A browser may block playback. The board should still accept the move.
    void clip.play().catch(() => {});
  }
  return { enabled, toggle, playSound };
}
