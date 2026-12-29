import type { ITheme } from '@xterm/xterm';

const style = getComputedStyle(document.documentElement);
const cssVar = (token: string) => style.getPropertyValue(token) || undefined;

export function getTerminalTheme(overrides?: ITheme): ITheme {
  return {
    cursor: cssVar('--hera-elements-terminal-cursorColor'),
    cursorAccent: cssVar('--hera-elements-terminal-cursorColorAccent'),
    foreground: cssVar('--hera-elements-terminal-textColor'),
    background: cssVar('--hera-elements-terminal-backgroundColor'),
    selectionBackground: cssVar('--hera-elements-terminal-selection-backgroundColor'),
    selectionForeground: cssVar('--hera-elements-terminal-selection-textColor'),
    selectionInactiveBackground: cssVar('--hera-elements-terminal-selection-backgroundColorInactive'),

    // ansi escape code colors
    black: cssVar('--hera-elements-terminal-color-black'),
    red: cssVar('--hera-elements-terminal-color-red'),
    green: cssVar('--hera-elements-terminal-color-green'),
    yellow: cssVar('--hera-elements-terminal-color-yellow'),
    blue: cssVar('--hera-elements-terminal-color-blue'),
    magenta: cssVar('--hera-elements-terminal-color-magenta'),
    cyan: cssVar('--hera-elements-terminal-color-cyan'),
    white: cssVar('--hera-elements-terminal-color-white'),
    brightBlack: cssVar('--hera-elements-terminal-color-brightBlack'),
    brightRed: cssVar('--hera-elements-terminal-color-brightRed'),
    brightGreen: cssVar('--hera-elements-terminal-color-brightGreen'),
    brightYellow: cssVar('--hera-elements-terminal-color-brightYellow'),
    brightBlue: cssVar('--hera-elements-terminal-color-brightBlue'),
    brightMagenta: cssVar('--hera-elements-terminal-color-brightMagenta'),
    brightCyan: cssVar('--hera-elements-terminal-color-brightCyan'),
    brightWhite: cssVar('--hera-elements-terminal-color-brightWhite'),

    ...overrides,
  };
}
