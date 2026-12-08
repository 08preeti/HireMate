/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // HireMate brand palette (previously hard-coded as hex in inline styles)
        brand: {
          DEFAULT: "#006491",
          dark: "#004f73",
          light: "#e8f4f8",
          // Numeric scale used by the Super Admin portal (standalone design language).
          50: "#EFF6FF",
          100: "#DBEAFE",
          200: "#BFDBFE",
          300: "#93C5FD",
          400: "#60A5FA",
          500: "#3B82F6",
          600: "#2563EB",
          700: "#1D4ED8",
          800: "#1E40AF",
          900: "#1E3A8A",
        },
        navy: {
          950: "#070D1A",
          900: "#0B1426",
          850: "#0F1A30",
          800: "#14213B",
          700: "#1D2E4F",
        },
        slate: {
          25: "#FBFCFE",
        },
        success: {
          50: "#ECFDF5",
          100: "#D1FAE5",
          500: "#10B981",
          700: "#047857",
        },
        warning: {
          50: "#FFFBEB",
          100: "#FEF3C7",
          500: "#F59E0B",
          700: "#B45309",
        },
        danger: {
          DEFAULT: "#E8002A",
          dark: "#c0001f",
          50: "#FEF2F2",
          100: "#FEE2E2",
          500: "#EF4444",
          700: "#B91C1C",
        },
      },
      boxShadow: {
        card: "0 1px 2px 0 rgba(15, 23, 42, 0.04), 0 1px 3px 0 rgba(15, 23, 42, 0.03)",
        lift: "0 12px 32px -12px rgba(15, 23, 42, 0.18)",
        soft: "0 24px 60px -30px rgba(15, 23, 42, 0.28)",
      },
      fontFamily: {
        app: ["Inter", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "sans-serif"],
        poppins: ["Poppins", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "sans-serif"],
        plain: ["sans-serif"],
      },
      keyframes: {
        "slide-in": {
          from: { opacity: "0", transform: "translateX(100%)" },
          to: { opacity: "1", transform: "translateX(0)" },
        },
        "slide-up": {
          from: { opacity: "0", transform: "translateY(20px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "pop-in": {
          from: { opacity: "0", transform: "translateY(16px) scale(.97)" },
          to: { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        "draw-check": {
          to: { strokeDashoffset: "0" },
        },
        "pulse-soft": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: ".4" },
        },
        "pulse-mic": {
          "0%, 100%": {
            boxShadow: "0 0 0 8px rgba(232,0,42,.2), 0 4px 16px rgba(232,0,42,.4)",
          },
          "50%": {
            boxShadow: "0 0 0 16px rgba(232,0,42,.1), 0 4px 16px rgba(232,0,42,.4)",
          },
        },
      },
      animation: {
        "slide-in": "slide-in .3s ease",
        "slide-up": "slide-up .4s ease",
        "fade-in": "fade-in .2s ease-out",
        "pop-in": "pop-in .28s cubic-bezier(.2,.8,.2,1)",
        "draw-check": "draw-check .4s ease-out .25s forwards",
        "pulse-mic": "pulse-mic 1s ease-in-out infinite",
        "pulse-soft": "pulse-soft 1.5s infinite",
      },
    },
  },
  plugins: [],
};