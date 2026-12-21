const SVG = 'http://www.w3.org/2000/svg';

/**
 * An icon of a weapon, ability or slick: `id` names a symbol of the sprite in app/index.html.
 * Drawn icons look the same everywhere, unlike emoji, which some systems cannot show.
 */
export function icon(id: string, className = 'vs-icon') {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', `#${id}`);
  svg.append(use);
  return svg;
}
