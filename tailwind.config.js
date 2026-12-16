/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Vazirmatn', 'system-ui', 'sans-serif'],
      },
      colors: {
        coral: '#F97316',
        cobalt: '#2563EB',
        emeraldStudio: '#10B981',
        violetStudio: '#7C3AED',
      },
    },
  },
  plugins: [],
}
