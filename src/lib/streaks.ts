// Logging streak with Duolingo-style earned freezes, plus the badges it unlocks.
// Pure: everything is recomputed from the list of days with any log (meal, weigh-in,
// workout, activity), so freezes need no stored state. Only "which badges has the user
// already seen" lives in the DB (user_badges, migration 022).
//
// Rules
// - A day counts when anything was logged. Today never breaks the streak — it's still
//   in progress — and counts as soon as something is logged.
// - Every 7 logged days in a streak earns a freeze, holding at most 2.
// - A missed day spends a freeze: the streak survives but doesn't grow. With no freeze
//   left the streak breaks (and freezes reset — they belong to the streak).

export const FREEZE_EVERY = 7;
export const MAX_FREEZES = 2;
export const STREAK_MILESTONES = [3, 7, 14, 30, 66, 100, 200, 365] as const;

export type BadgeKey =
  | `streak_${(typeof STREAK_MILESTONES)[number]}`
  | 'perfect_week'
  | 'perfect_month'
  | 'perfect_year'
  | 'comeback'
  | 'freeze_saved';

export interface BadgeEarned {
  key: BadgeKey;
  earnedOn: string; // first time for milestones, latest time for repeatable badges
  count: number; // times earned (repeatable badges; 1 for the rest)
}

export type StreakDayState = 'logged' | 'frozen' | 'missed' | 'today';

export interface StreakResult {
  currentStreak: number;
  bestStreak: number;
  freezes: number;
  frozenDays: string[];
  badges: BadgeEarned[];
}

// --- Date helpers on YYYY-MM-DD (UTC math) --------------------------------------------
const DAY_MS = 86_400_000;
const toUTC = (d: string) =>
  Date.UTC(
    Number(d.slice(0, 4)),
    Number(d.slice(5, 7)) - 1,
    Number(d.slice(8, 10))
  );
const addDays = (d: string, n: number) =>
  new Date(toUTC(d) + n * DAY_MS).toISOString().slice(0, 10);
const weekday = (d: string) => new Date(toUTC(d)).getUTCDay(); // 0 = Sunday

export function computeStreak(
  loggedDays: string[],
  today: string
): StreakResult {
  const logged = new Set(loggedDays.filter(d => d <= today));
  const first = [...logged].sort()[0];
  const empty = {
    currentStreak: 0,
    bestStreak: 0,
    freezes: 0,
    frozenDays: [],
    badges: [],
  };
  if (!first) {
    return empty;
  }

  let run = 0;
  let best = 0;
  let freezes = 0;
  let broken = false; // a streak broke since the last log
  const frozenDays: string[] = [];
  const found = new Map<BadgeKey, BadgeEarned>();
  const earn = (key: BadgeKey, day: string, repeatable = false) => {
    const prev = found.get(key);
    if (!prev) {
      found.set(key, { key, earnedOn: day, count: 1 });
    } else if (repeatable) {
      found.set(key, { key, earnedOn: day, count: prev.count + 1 });
    }
  };

  for (let day = first; day <= today; day = addDays(day, 1)) {
    if (logged.has(day)) {
      if (broken) {
        earn('comeback', day, true);
      }
      broken = false;
      run++;
      best = Math.max(best, run);
      if (run % FREEZE_EVERY === 0) {
        freezes = Math.min(MAX_FREEZES, freezes + 1);
      }
      for (const m of STREAK_MILESTONES) {
        if (run === m) {
          earn(`streak_${m}`, day);
        }
      }
    } else if (day === today) {
      // Still time to log today
    } else if (run > 0) {
      if (freezes > 0) {
        freezes--;
        frozenDays.push(day);
        earn('freeze_saved', day, true);
      } else {
        run = 0;
        freezes = 0;
        broken = true;
      }
    }

    // Perfect week / month / year: every day of that calendar period logged (frozen
    // days don't count), awarded on its last day
    if (logged.has(day)) {
      const allLoggedSince = (start: string) => {
        for (let d = start; d < day; d = addDays(d, 1)) {
          if (!logged.has(d)) {
            return false;
          }
        }
        return true;
      };
      if (weekday(day) === 6 && allLoggedSince(addDays(day, -6))) {
        earn('perfect_week', day, true);
      }
      if (
        addDays(day, 1).slice(8) === '01' &&
        allLoggedSince(`${day.slice(0, 7)}-01`)
      ) {
        earn('perfect_month', day, true);
      }
      if (
        day.slice(5) === '12-31' &&
        allLoggedSince(`${day.slice(0, 4)}-01-01`)
      ) {
        earn('perfect_year', day, true);
      }
    }
  }

  return {
    currentStreak: run,
    bestStreak: best,
    freezes,
    frozenDays,
    badges: [...found.values()],
  };
}

// Last `count` days ending today, for the streak sheet's calendar
export function streakDays(
  loggedDays: string[],
  frozenDays: string[],
  today: string,
  count = 35
): { date: string; state: StreakDayState }[] {
  const logged = new Set(loggedDays);
  const frozen = new Set(frozenDays);
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(today, i - count + 1);
    const state: StreakDayState = logged.has(date)
      ? 'logged'
      : frozen.has(date)
        ? 'frozen'
        : date === today
          ? 'today'
          : 'missed';
    return { date, state };
  });
}
