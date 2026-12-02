import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        obsidian: '#070B0A',
        surface: '#0E1513',
        celoGold: '#FCFF52',
        celoEmerald: '#35D07F',
      },
    },
  },
  plugins: [],
};

export default config;
