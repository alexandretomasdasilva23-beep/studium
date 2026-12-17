/**
 * Revisão espaçada — variante documentada de SM-2 (ver docs/ARCHITECTURE.md §SRS).
 * Funções puras: o estado novo depende apenas do estado anterior, da classificação e da hora.
 * Não afirma que o aluno "memorizou" algo; apenas agenda a próxima revisão a partir de desempenho real.
 */
export type Rating = 1 | 2 | 3 | 4; // 1 = não sabia, 2 = difícil, 3 = bom, 4 = fácil

export type CardSchedule = {
  intervalDays: number;
  ease: number;
  reps: number;
  lapses: number;
  dueAt: Date;
  lastReviewedAt: Date | null;
};

export const MIN_EASE = 1.3;
export const LEARN_AGAIN_MINUTES = 10;
const DAY = 86_400_000;

export function newSchedule(now: Date): CardSchedule {
  return { intervalDays: 0, ease: 2.5, reps: 0, lapses: 0, dueAt: now, lastReviewedAt: null };
}

export function schedule(prev: CardSchedule, rating: Rating, now: Date): CardSchedule {
  let { intervalDays, ease, reps, lapses } = prev;
  let dueAt: Date;

  if (rating === 1) {
    lapses += 1;
    reps = 0;
    ease = Math.max(MIN_EASE, ease - 0.2);
    intervalDays = 0;
    dueAt = new Date(now.getTime() + LEARN_AGAIN_MINUTES * 60_000);
  } else {
    if (rating === 2) {
      ease = Math.max(MIN_EASE, ease - 0.15);
      intervalDays = reps === 0 ? 1 : Math.max(1, Math.round(intervalDays * 1.2));
    } else if (rating === 3) {
      intervalDays = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(1, Math.round(intervalDays * ease));
    } else {
      ease = ease + 0.15;
      intervalDays = reps === 0 ? 3 : Math.max(2, Math.round(intervalDays * ease * 1.3));
    }
    reps += 1;
    dueAt = new Date(now.getTime() + intervalDays * DAY);
  }
  return { intervalDays, ease, reps, lapses, dueAt, lastReviewedAt: now };
}

/** Pré-visualização do próximo intervalo para cada botão (transparência). */
export function previewIntervals(prev: CardSchedule, now: Date): Record<Rating, string> {
  const out = {} as Record<Rating, string>;
  for (const r of [1, 2, 3, 4] as Rating[]) {
    const s = schedule(prev, r, now);
    out[r] = s.intervalDays === 0 ? `${LEARN_AGAIN_MINUTES} min` : `${s.intervalDays} d`;
  }
  return out;
}
