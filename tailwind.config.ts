import type { Config } from "tailwindcss";
export default {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: { primary: "var(--primary)", "primary-foreground": "white" },
    },
  },
} satisfies Config;
