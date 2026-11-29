/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: '#1A214D',
          navyDark: '#121738',
          navyLight: '#242D66',
          blue: '#258FCB',
          teal: '#38B5A0',
          cyan: '#52B69A',
          accent: '#06D6A0',
        },
      },
    },
  },
  plugins: [],
};
