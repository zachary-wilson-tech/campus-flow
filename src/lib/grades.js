// A class has `parts` (homework, midterm, final). Each part has:
//   n  name
//   w  weight in percent, or points possible
//   s  score in percent, or points earned; '' means not graded yet

export const round2 = (n) => Math.round(n * 100) / 100;
export const isScored = (score) => score !== '' && score != null;

/** Allows for rounding: three equal parts are 33.33% each, which adds up to 99.99%. */
export const addsUpTo100 = (total) => Math.abs(total - 100) <= 0.05;

/** Points classes as weights and percent scores, so one formula handles both kinds. */
export function toPercentParts(course) {
  if (course.mode !== 'points') return course.parts;
  return course.parts.map((p) => ({
    ...p,
    w: +p.w || 0,
    s: isScored(p.s) && +p.w ? (p.s / p.w) * 100 : '',
  }));
}

/**
 * The grade so far, and the average needed on everything ungraded to finish at `target`.
 *
 *   needed = (target * total weight - points already earned) / weight left
 *
 * `need` is null when nothing is left. Above 100 means the target is out of reach.
 */
export function computeGrade(parts, target) {
  let total = 0;
  let graded = 0;
  let earned = 0;
  for (const part of parts) {
    const weight = +part.w || 0;
    total += weight;
    if (isScored(part.s)) {
      graded += weight;
      earned += weight * part.s;
    }
  }
  const rest = total - graded;
  return {
    tot: total,
    rest,
    now: graded ? earned / graded : null,
    need: rest > 0 && total ? (target * total - earned) / rest : null,
  };
}

/** Switches a class between percent weights and points, converting what's already entered. */
export function setGradingMode(course, mode) {
  if ((course.mode || 'percent') === mode) return;
  const total = course.parts.reduce((sum, p) => sum + (+p.w || 0), 0);
  for (const p of course.parts) {
    if (isScored(p.s) && +p.w) {
      p.s = mode === 'points' ? round2((p.s * p.w) / 100) : round2((p.s / p.w) * 100);
    }
    if (mode !== 'points' && +p.w && total) p.w = round2((p.w / total) * 100);
  }
  course.mode = mode;
}
