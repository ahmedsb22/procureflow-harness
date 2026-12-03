import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "#070A0F",
        panel: "#0B1017",
        raised: "#101825",
        elevated: "#16202E",
        line: "#1C2735",
        "line-soft": "#141D28",
        ink: "#E9F0F7",
        muted: "#8B9AAC",
        subtle: "#5C6A7C",
        accent: "#34D399",
        "accent-dim": "#0E3A2C",
        cyan: "#67E8F9",
        amber: "#FBBF24",
        rose: "#FB7185",
        violet: "#A78BFA",
        blue: "#7DD3FC",
      },
      fontFamily: {
        sans: [
          "Inter",
          "Segoe UI",
          "system-ui",
          "-apple-system",
          "Helvetica Neue",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Consolas",
          "monospace",
        ],
      },
      boxShadow: {
        panel: "0 1px 0 0 rgba(255,255,255,0.03) inset, 0 20px 50px -30px rgba(0,0,0,0.9)",
        glow: "0 0 0 1px rgba(52,211,153,0.25), 0 12px 40px -18px rgba(52,211,153,0.35)",
      },
      backgroundImage: {
        "grid-fade":
          "radial-gradient(circle at 20% 0%, rgba(52,211,153,0.08), transparent 45%), radial-gradient(circle at 90% 10%, rgba(125,211,252,0.06), transparent 40%)",
      },
      keyframes: {
        "fade-up": {
          from: { opacity: "0", transform: "translateY(6px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        pulseSoft: {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.45" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.35s ease-out both",
        "pulse-soft": "pulseSoft 2.4s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};

export default config;
