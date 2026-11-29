/**
 * A-14 copy for minute figures: a chart axis or a total states its unit, and a total above
 * two hours switches to hours and minutes (PAGE-SPECIFICATIONS A-14 accessibility).
 */
export function formatMinutes(minutes: number): string {
  if (minutes < 120) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** Axis ticks keep the unit but drop the minutes once a total passes two hours. */
export function axisMinutes(minutes: number): string {
  if (minutes <= 120) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  return `${hours} h`;
}

/** AC-FR-085-1, AC-FR-085-2: the variance always shows its sign, so -30 and +20 read apart. */
export function signedMinutes(minutes: number): string {
  if (minutes > 0) return `+${formatMinutes(minutes)}`;
  if (minutes < 0) return `-${formatMinutes(-minutes)}`;
  return "0 min";
}

/** AC-FR-084-1: "Goal met on 5 of 7 days (71 percent)". */
export function goalHitText(daysMet: number, daysTotal: number, percent: number): string {
  return `Goal met on ${daysMet} of ${daysTotal} ${daysTotal === 1 ? "day" : "days"} (${percent} percent)`;
}

/** A-14: the archived label is text, never only a colour or a dimmed row. */
export function subjectName(name: string, archived: boolean): string {
  return archived ? `${name} (archived)` : name;
}