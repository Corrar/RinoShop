import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { enrollmentSnapshot, getTrackedEnrollment } from "@/lib/enrollments";

const headers = { "Cache-Control": "private, no-store" };

/** Situação da matrícula agora (EnrollmentSnapshot, com as aulas em `schedule`), para a tela aberta e a lista do aparelho: ?t=<segredo> */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/matricula/[id]">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  const e = await getTrackedEnrollment(id, request.nextUrl.searchParams.get("t"), user?.id ?? null);
  if (!e) return NextResponse.json({ error: "not_found" }, { status: 404, headers });
  return NextResponse.json(enrollmentSnapshot(e), { headers });
}
