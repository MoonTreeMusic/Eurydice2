/**
 * The design tokens.
 *
 * One source for the colours, so the desktop stylesheet and the React Native
 * styles cannot drift apart. The desktop applies them as CSS custom
 * properties; React Native reads them as a StyleSheet.
 */

export const colors = {
  bg: '#0f0f0f',
  surface: '#1a1a1a',
  surface2: '#252525',
  border: '#333333',
  text: '#e0e0e0',
  textMuted: '#777777',
  accent: '#1db954',
  accentHover: '#1ed760',
  danger: '#e04b4b',
  /** The row that is playing, or selected. */
  active: '#1a2e1f',
  /** Text drawn on top of the accent colour. */
  onAccent: '#000000',
  /** The handle of the seek bar. */
  thumb: '#ffffff',
}

export const spacing = {
  xs: '4px',
  sm: '8px',
  md: '12px',
  lg: '20px',
}

export const radii = {
  sm: '4px',
  md: '6px',
  pill: '999px',
}

function kebab(name) {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
}

/**
 * Writes the colours onto an element as CSS custom properties.
 *
 * The stylesheet reads them as `var(--accent)` and so on. The desktop calls
 * this before it renders, so the first paint already has the right colours.
 */
export function applyCssVariables(target) {
  const element = target || (typeof document !== 'undefined' ? document.documentElement : null)

  if (!element) {
    return
  }

  for (const [name, value] of Object.entries(colors)) {
    element.style.setProperty(`--${kebab(name)}`, value)
  }
}
