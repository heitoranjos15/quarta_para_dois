/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        surface: 'var(--surface)',
        'surface-2': 'var(--surface-2)',
        ink: 'var(--ink)',
        'ink-2': 'var(--ink-2)',
        'ink-3': 'var(--ink-3)',
        rule: 'var(--rule)',
        grid: 'var(--grid)',
        accent: 'var(--accent)',
        result: {
          td: 'var(--r-td)',
          fg: 'var(--r-fg)',
          to: 'var(--r-to)',
          downs: 'var(--r-downs)',
          punt: 'var(--r-punt)',
          end: 'var(--r-end)',
        },
        epa: { pos: 'var(--epa-pos)', neg: 'var(--epa-neg)' },
        nfl: {
          dark: '#013369',
          medium: '#006DB0',
          light: '#D50A0A',
          gold: '#FFB81C',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['"Barlow Condensed"', 'Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}