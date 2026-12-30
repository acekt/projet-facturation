/** Graduations rondes d'un axe qui part de zéro. Le sommet suit la plus haute valeur : la courbe occupe toute la hauteur. */
export function amountAxis(highest: number): { ticks: number[]; top: number } {
  const max = Math.max(1, highest);
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, ([1, 2, 2.5, 5, 10].find((n) => n * power >= rough * 0.88) ?? 10) * power);
  const ticks = Array.from({ length: Math.floor(max / step) + 1 }, (_, index) => index * step);
  return { ticks, top: Math.max(max * 1.04, ticks[ticks.length - 1]) };
}
