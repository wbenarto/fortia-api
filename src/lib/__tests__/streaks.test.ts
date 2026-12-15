import { computeStreak, streakDays } from '@/lib/streaks';

// Consecutive days starting at `from`
const run = (from: string, n: number) =>
  Array.from({ length: n }, (_, i) =>
    new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000)
      .toISOString()
      .slice(0, 10)
  );
const keys = (r: ReturnType<typeof computeStreak>) =>
  r.badges.map(b => b.key).sort();

describe('computeStreak', () => {
  it('returns zeros with no logs', () => {
    expect(computeStreak([], '2026-12-06')).toMatchObject({
      currentStreak: 0,
      bestStreak: 0,
      freezes: 0,
      badges: [],
    });
  });

  it('counts consecutive days and unlocks milestones', () => {
    // Dec 1 (Tue) – Dec 7 (Mon): no full Sunday–Saturday week
    const r = computeStreak(run('2026-12-01', 7), '2026-12-07');
    expect(r.currentStreak).toBe(7);
    expect(keys(r)).toEqual(['streak_3', 'streak_7']);
    expect(r.badges.find(b => b.key === 'streak_3')?.earnedOn).toBe(
      '2026-12-03'
    );
  });

  it("doesn't break the streak while today is still unlogged", () => {
    const r = computeStreak(run('2026-12-01', 4), '2026-12-05');
    expect(r.currentStreak).toBe(4);
  });

  it('earns a freeze every 7 days and spends it on a missed day', () => {
    const days = [...run('2026-12-01', 7), ...run('2026-12-09', 2)]; // Dec 8 missed
    const r = computeStreak(days, '2026-12-10');
    expect(r.currentStreak).toBe(9); // frozen day keeps the streak but doesn't add
    expect(r.frozenDays).toEqual(['2026-12-08']);
    expect(r.freezes).toBe(0);
    expect(keys(r)).toContain('freeze_saved');
  });

  it('holds at most 2 freezes', () => {
    const r = computeStreak(run('2026-11-01', 28), '2026-11-28');
    expect(r.freezes).toBe(2);
  });

  it('breaks when misses outnumber freezes, then awards a comeback', () => {
    // 7 days → 1 freeze; Dec 8 and 9 missed → second miss breaks it
    const days = [...run('2026-12-01', 7), '2026-12-10'];
    const r = computeStreak(days, '2026-12-10');
    expect(r.currentStreak).toBe(1);
    expect(r.bestStreak).toBe(7);
    expect(keys(r)).toContain('comeback');
  });

  it('awards a perfect week for a full Sunday–Saturday week, repeatably', () => {
    // Nov 29 2026 is a Sunday; two full weeks → Dec 12
    const r = computeStreak(run('2026-11-29', 14), '2026-12-12');
    const pw = r.badges.find(b => b.key === 'perfect_week');
    expect(pw).toMatchObject({ count: 2, earnedOn: '2026-12-12' });
  });

  it('awards a perfect month on the last day of a fully logged month', () => {
    const r = computeStreak(run('2026-11-01', 30), '2026-11-30');
    expect(r.badges.find(b => b.key === 'perfect_month')).toMatchObject({
      count: 1,
      earnedOn: '2026-11-30',
    });
    // One missed day in the month (even if a freeze covers it) → no perfect month
    const gap = run('2026-11-01', 30).filter(d => d !== '2026-11-20');
    expect(keys(computeStreak(gap, '2026-11-30'))).not.toContain(
      'perfect_month'
    );
  });

  it('awards a perfect year on Dec 31 of a fully logged year', () => {
    const r = computeStreak(run('2026-01-01', 365), '2026-12-31');
    expect(keys(r)).toContain('perfect_year');
    expect(r.badges.find(b => b.key === 'perfect_month')?.count).toBe(12);
  });

  it('counts every freeze that saves the streak', () => {
    // 14 days → 2 freezes, then Dec 15 and Dec 17 missed
    const days = [
      ...run('2026-12-01', 14),
      '2026-12-16',
      ...run('2026-12-18', 2),
    ];
    const r = computeStreak(days, '2026-12-19');
    expect(r.badges.find(b => b.key === 'freeze_saved')?.count).toBe(2);
  });

  it('ignores logs after today', () => {
    const r = computeStreak(['2026-12-05', '2026-12-07'], '2026-12-06');
    expect(r.currentStreak).toBe(1);
  });
});

describe('streakDays', () => {
  it('marks logged, frozen, missed and today', () => {
    const d = streakDays(['2026-12-03'], ['2026-12-04'], '2026-12-05', 4);
    expect(d.map(x => x.state)).toEqual([
      'missed',
      'logged',
      'frozen',
      'today',
    ]);
  });
});
