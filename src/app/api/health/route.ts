import { NextResponse } from "next/server";

/**
 * For uptime monitors: the site is up and answering. Touches nothing else,
 * so checking it every minute costs no database requests (Home makes a
 * dozen each time it's loaded).
 */
export function GET() {
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

export const HEAD = GET;
