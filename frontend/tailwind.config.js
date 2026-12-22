/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'var(--canvas)',
        surface: {
          DEFAULT: 'var(--surface)',
          raised: 'var(--surface-raised)',
          sunken: 'var(--surface-sunken)',
        },
        brand: {
          primary: 'var(--blue-600)',
          heading: 'var(--text-heading)',
          body: 'var(--text-body)',
          link: 'var(--text-link)',
          muted: 'var(--text-muted)',
          decorative: 'var(--text-decorative)',
        },
        blue: {
          950: 'var(--blue-950)',
          900: 'var(--blue-900)',
          800: 'var(--blue-800)',
          400: 'var(--blue-400)',
          300: 'var(--blue-300)',
          50: 'var(--blue-50)',
          100: 'var(--blue-100)',
          200: 'var(--blue-200)',
          500: 'var(--blue-500)',
          600: 'var(--blue-600)',
          700: 'var(--blue-700)',
        },
        border: {
          DEFAULT: 'var(--border)',
          strong: 'var(--border-strong)',
        },
        scope: {
          1: 'var(--scope-1)',
          2: 'var(--scope-2)',
          3: 'var(--scope-3)',
          biogenic: 'var(--biogenic)',
        },
        status: {
          success: 'var(--success)',
          warning: 'var(--warning)',
          danger: 'var(--danger)',
          info: 'var(--info)',
        },
        grade: {
          a: 'var(--grade-a)',
          b: 'var(--grade-b)',
          c: 'var(--grade-c)',
          d: 'var(--grade-d)',
          e: 'var(--grade-e)',
        },
      },
      borderRadius: {
        sm: 'var(--r-sm)',
        md: 'var(--r-md)',
        lg: 'var(--r-lg)',
        xl: 'var(--r-xl)',
        pill: 'var(--r-pill)',
      },
      boxShadow: {
        'nm-raised': 'var(--nm-raised)',
        'nm-raised-sm': 'var(--nm-raised-sm)',
        'nm-raised-lg': 'var(--nm-raised-lg)',
        'nm-pressed': 'var(--nm-pressed)',
        'nm-inset-input': 'var(--nm-inset-input)',
      },
      // One layer order for the whole app (ADR-001). Never write a raw
      // z-index number: pick the layer by what the thing is.
      zIndex: {
        raised: '10',     // a cell or card lifted over its neighbours
        sticky: '20',     // sticky table heads, sticky side rails
        bottombar: '30',  // fixed page action bars
        header: '40',     // the app header
        dropdown: '50',   // menus and popovers opened from the header or a page
        drawer: '60',     // mobile navigation drawer and its backdrop
        modal: '70',      // dialogs and their backdrop
        toast: '80',      // notices that must stay readable over dialogs
        tooltip: '90',    // hover help, always on top
      },
      fontFamily: {
        // One corporate typeface for all text. Figures that used to be set in
        // a code font now use the same face with tabular numerals (index.css).
        sans: ['"IBM Plex Sans"', '"Segoe UI"', 'system-ui', '-apple-system', 'Arial', 'sans-serif'],
        mono: ['"IBM Plex Sans"', '"Segoe UI"', 'system-ui', '-apple-system', 'Arial', 'sans-serif'],
        // The IINVTY wordmark only: kept exactly as it was.
        brand: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
