import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { reviewSchema } from "@/lib/validations";
import { apiRateLimit, checkRateLimit } from "@/lib/rate-limit";
import { getClientIp, hasTrustedOrigin, rateLimitIdentifier } from "@/lib/request-security";
import { invalidateCachePattern, cacheKeys } from "@/lib/redis";

export async function POST(request: NextRequest) {
  try {
    if (!hasTrustedOrigin(request)) {
      return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
    }
    const session = await auth();
    // Rate limiting by IP
    const ip = getClientIp(request);
    const rateCheck = await checkRateLimit(apiRateLimit, rateLimitIdentifier(ip, session?.user?.id));
    if (!rateCheck.success) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateCheck.reset),
            "X-RateLimit-Remaining": String(rateCheck.remaining),
          },
        }
      );
    }

    if (!session?.user?.id) {
      return NextResponse.json({ error: "You must be logged in to submit a review" }, { status: 401 });
    }

    const body = await request.json();

    // Validate with Zod
    const validated = reviewSchema.safeParse(body);
    if (!validated.success) {
      return NextResponse.json(
        {
          error: "Invalid review data",
          details: validated.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { trekId, heading, rating, text } = validated.data;

    // Verify the trek exists
    const trek = await prisma.trek.findUnique({ where: { id: trekId }, select: { id: true } });
    if (!trek) {
      return NextResponse.json({ error: "Trek not found" }, { status: 404 });
    }

    // Resolve the user id from the database instead of trusting the session
    // value blindly. With JWT sessions the id can go stale (e.g. a user row was
    // re-created by a reseed, or an OAuth account id leaked in) — passing it
    // straight through made `trekReview.create` fail on the
    // `trek_reviews_userId_fkey` constraint, surfacing as a generic 500.
    // The email is authoritative, so fall back to it, and if neither matches a
    // real user the review is still stored with userId NULL (author is kept).
    let userId: string | null = null;
    if (session.user?.id) {
      const byId = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { id: true },
      });
      if (byId) userId = byId.id;
    }
    if (!userId && session.user?.email) {
      const byEmail = await prisma.user.findUnique({
        where: { email: session.user.email },
        select: { id: true },
      });
      if (byEmail) userId = byEmail.id;
    }

    // Create the review (pending admin approval)
    const review = await prisma.trekReview.create({
      data: {
        trekId,
        userId,
        author: session.user.name || "Anonymous",
        heading: heading || null,
        rating,
        text,
        approved: false,
      },
    });

    // Invalidate homepage cache so review stats update
    await invalidateCachePattern(cacheKeys.pattern.home);

    return NextResponse.json({ success: true, review }, { status: 201 });
  } catch (error) {
    console.error("Review submission error:", error);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
