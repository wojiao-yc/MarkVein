// ANSI colors are independent of the default foreground. Shell command syntax
// (notably PowerShell's bright yellow/white) needs its own light-mode palette.
const LIGHT_ANSI = Object.freeze({
  black: '#17212e', red: '#b42336', green: '#22663e', yellow: '#806000',
  blue: '#2459a6', magenta: '#8347a3', cyan: '#086b78', white: '#4c5868',
  brightBlack: '#667085', brightRed: '#c12d42', brightGreen: '#287747', brightYellow: '#8a6500',
  brightBlue: '#316ac0', brightMagenta: '#9453b3', brightCyan: '#167b88', brightWhite: '#303b49'
});

const DARK_ANSI = Object.freeze({
  black: '#17212e', red: '#ed8290', green: '#8ccc91', yellow: '#e3c17b',
  blue: '#8baff1', magenta: '#c59dea', cyan: '#79c7d4', white: '#d6dce5',
  brightBlack: '#8492a6', brightRed: '#ffa0aa', brightGreen: '#a7dfab', brightYellow: '#f3d697',
  brightBlue: '#abc7ff', brightMagenta: '#dbb8ff', brightCyan: '#9adee8', brightWhite: '#ffffff'
});

export const TERMINAL_MINIMUM_CONTRAST = 4.5;

export function createTerminalTheme(theme = {}, mode = 'light') {
  const dark = mode === 'dark';
  const palette = dark ? DARK_ANSI : LIGHT_ANSI;
  const next = {
    ...palette,
    background: String(theme.background || (dark ? '#20242c' : '#ffffff')),
    foreground: String(theme.foreground || (dark ? '#e5e8ee' : '#202631')),
    cursor: String(theme.cursor || (dark ? '#9aadd6' : '#5268ad')),
    selectionBackground: dark ? '#354863' : '#dbe6f3',
    selectionInactiveBackground: dark ? '#29384e' : '#e8edf4'
  };
  next.cursorAccent = next.background;
  next.selectionForeground = next.foreground;
  for (const key of [
    ...Object.keys(palette), 'cursorAccent', 'selectionBackground',
    'selectionInactiveBackground', 'selectionForeground'
  ]) {
    if (theme[key]) next[key] = String(theme[key]);
  }
  if (Array.isArray(theme.extendedAnsi)) next.extendedAnsi = theme.extendedAnsi.slice(0, 240).map(String);
  return next;
}
