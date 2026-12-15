export type ThemeName = "dark" | "light";

export type GhostBlend = "lighter" | "multiply";

export interface Theme {
  background: string;
  foreground: string;
  ghost: GhostBlend;
  ghostA: string;
  ghostB: string;
}

export const THEMES: Record<ThemeName, Theme> = {
  dark: {
    background: "#000000",
    foreground: "#ededed",
    ghost: "lighter",
    ghostA: "#ff3b3b",
    ghostB: "#00e5ff",
  },
  light: {
    background: "#ffffff",
    foreground: "#000000",
    ghost: "multiply",
    ghostA: "#e0001b",
    ghostB: "#0096c7",
  },
};

export const GHOST_ALPHA = 0.75;
export const GHOST_OFFSET_COLS = 2;
