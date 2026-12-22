/** Loads the fonts and turns tokens.json into CSS variables. */
import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-900.css';
import tokens from './tokens.json';
import './kit.css';

export function applyTheme(root: HTMLElement = document.documentElement): void {
  const set = (name: string, value: string) => root.style.setProperty(`--${name}`, value);
  for (const list of [tokens.color.tokens, tokens.spacing.tokens, tokens.radius.tokens]) {
    for (const t of list) set(t.name, t.value);
  }
  for (const [name, value] of Object.entries(tokens.type.families)) set(`font-${name}`, value);
}

export const fontsReady = () => Promise.all(['400 1em "Lilita One"', '700 1em Nunito', '900 1em Nunito'].map((f) => document.fonts.load(f)));
