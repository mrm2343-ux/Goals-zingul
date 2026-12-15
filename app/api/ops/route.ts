import { NextResponse } from "next/server";
import { parseOps } from "@/lib/ops";
import { requireUser } from "@/lib/session";
import { mutate } from "@/lib/store";

export async function POST(req: Request) {
  const me = await requireUser();
  if (me instanceof NextResponse) return me;
  const ops = parseOps(await req.json().catch(() => null));
  if (!ops) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    return NextResponse.json({ data: await mutate(me.email, ops) });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Could not save" }, { status: 500 });
  }
}
