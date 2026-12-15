import { ErrorResponses, handleDatabaseError } from '@/lib/errorUtils';
import { addDays, isDateString, loadLoggedDays } from '@/lib/progress';
import { computeStreak, streakDays } from '@/lib/streaks';
import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';

const sql = neon(process.env.DATABASE_URL!);
const LOOKBACK_DAYS = 400;

// GET ?clerkId&today=YYYY-MM-DD (user's local date)
// → { currentStreak, bestStreak, freezes, days (last 35), badges, unseen }
// Recomputes the streak from logs, records newly earned badges, and returns the ones
// whose celebration the user hasn't seen yet (POST /api/streak/seen clears them).
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const clerkId = searchParams.get('clerkId');
    const todayParam = searchParams.get('today');
    if (!clerkId) {
      return ErrorResponses.badRequest('Clerk ID is required');
    }
    const today = isDateString(todayParam)
      ? todayParam
      : new Date().toISOString().slice(0, 10);

    const loggedDays = await loadLoggedDays(
      clerkId,
      addDays(today, -LOOKBACK_DAYS),
      today
    );
    const streak = computeStreak(loggedDays, today);

    // Record what's earned. A repeatable badge earned again (higher count) is
    // un-seen so it celebrates again; counts never go down.
    await Promise.all(
      streak.badges.map(
        b => sql`
          INSERT INTO user_badges (clerk_id, badge_key, earned_on, count)
          VALUES (${clerkId}, ${b.key}, ${b.earnedOn}::date, ${b.count})
          ON CONFLICT (clerk_id, badge_key) DO UPDATE SET
            earned_on = CASE WHEN EXCLUDED.count > user_badges.count
                             THEN EXCLUDED.earned_on ELSE user_badges.earned_on END,
            seen_at   = CASE WHEN EXCLUDED.count > user_badges.count
                             THEN NULL ELSE user_badges.seen_at END,
            count     = GREATEST(user_badges.count, EXCLUDED.count)
        `
      )
    );

    const rows = (await sql`
      SELECT badge_key, to_char(earned_on, 'YYYY-MM-DD') AS earned_on, count, seen_at
      FROM user_badges WHERE clerk_id = ${clerkId}
      ORDER BY earned_on DESC
    `) as {
      badge_key: string;
      earned_on: string;
      count: number;
      seen_at: string | null;
    }[];
    const badges = rows.map(r => ({
      key: r.badge_key,
      earnedOn: r.earned_on,
      count: r.count,
    }));

    return NextResponse.json({
      success: true,
      data: {
        currentStreak: streak.currentStreak,
        bestStreak: streak.bestStreak,
        freezes: streak.freezes,
        days: streakDays(loggedDays, streak.frozenDays, today),
        badges,
        unseen: badges.filter((_, i) => !rows[i].seen_at),
      },
    });
  } catch (error) {
    console.error('Streak GET error:', error);
    return handleDatabaseError(error);
  }
}
