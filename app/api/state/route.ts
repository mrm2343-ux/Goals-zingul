import { NextResponse } from "next/server";
import { requireUser } from "@/lib/session";
import { readData } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await requireUser();
  if (me instanceof NextResponse) return me;
  return NextResponse.json({ me, data: await readData(me.email) }, { headers: { "Cache-Control": "no-store" } });
}
