/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/**/*.{js,jsx,ts,tsx}',
    './src/app/**/*.{js,jsx,ts,tsx}',
    './src/components/**/*.{js,jsx,ts,tsx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#D97732',
          dark: '#B85C22',
          light: '#E78A3C',
        },
        terracotta: {
          DEFAULT: '#C96A2B',
          light: '#E78A3C',
          dark: '#B85C22',
        },
        cream: {
          DEFAULT: '#F2F2F2',
          light: '#F8F8F8',
          dark: '#ECECEC',
        },
        surface: {
          DEFAULT: '#FFFFFF',
          alt: '#F8F8F8',
        },
        background: '#F8F8F8',
        ink: '#1E1E1E',
        textPrimary: '#1E1E1E',
        textSecondary: '#7A7A7A',
        muted: '#7A7A7A',
        border: {
          DEFAULT: '#ECECEC',
          dark: '#E0E0E0',
        },
        gold: {
          DEFAULT: '#E8A33D',
          light: '#F2B65A',
        },
        sage: {
          DEFAULT: '#7A9B7A',
          light: '#A3BBA3',
        },
        success: '#16A34A',
        danger: '#EF4444',
        warning: '#F59E0B',
        info: '#06B6D4',
        gray: {
          50: '#FAFAFA',
          100: '#F7F7F7',
          200: '#F2F2F2',
          300: '#ECECEC',
          400: '#CCCCCC',
          500: '#A3A3A3',
          600: '#7A7A7A',
          700: '#555555',
        },
      },
      fontFamily: {
        sans: ['Vazirmatn', 'Vazirmatn-Fallback', 'ui-text-sans', 'system-ui', 'sans-serif'],
        medium: ['Vazirmatn-Medium', 'Vazirmatn', 'ui-text-sans', 'system-ui', 'sans-serif'],
        semibold: ['Vazirmatn-SemiBold', 'Vazirmatn', 'ui-text-sans', 'system-ui', 'sans-serif'],
        bold: ['Vazirmatn-Bold', 'Vazirmatn', 'ui-text-sans', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        sm: '0.375rem',
        md: '0.75rem',
        lg: '1rem',
        xl: '1.25rem',
        '2xl': '1.5rem',
        card: '1.5rem',
        pill: '9999px',
      },
      boxShadow: {
        soft: '0 8px 24px rgba(0,0,0,0.05)',
        card: '0 12px 28px rgba(0,0,0,0.07)',
        float: '0 16px 40px rgba(0,0,0,0.09)',
        glow: '0 8px 24px rgba(217,119,50,0.28)',
      },
      transitionProperty: {
        'colors': 'color, background-color, border-color, text-decoration-color, fill, stroke',
      },
    },
  },
  plugins: [],
};
