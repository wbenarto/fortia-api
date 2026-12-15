import { ErrorResponses, handleDatabaseError } from '@/lib/errorUtils';
import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';

const sql = neon(process.env.DATABASE_URL!);

// POST { clerkId, keys: string[] } → marks those badges' celebrations as seen
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const clerkId = body.clerkId;
    const keys: string[] = Array.isArray(body.keys)
      ? body.keys.filter((k: unknown) => typeof k === 'string').slice(0, 50)
      : [];
    if (!clerkId) {
      return ErrorResponses.badRequest('Clerk ID is required');
    }
    if (keys.length) {
      await sql`
        UPDATE user_badges SET seen_at = NOW()
        WHERE clerk_id = ${clerkId} AND badge_key = ANY(${keys}) AND seen_at IS NULL
      `;
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Streak seen error:', error);
    return handleDatabaseError(error);
  }
}
