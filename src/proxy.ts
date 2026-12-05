import { NextResponse, type NextRequest } from "next/server";

// Password gate for test deployments. When SITE_PASSWORD is set, every page and API route
// asks for it (browser login box, any username). This also stops strangers using up the
// free LLM and ElevenLabs quota. Unset = open (local dev).
export function proxy(request: NextRequest) {
  const password = process.env.SITE_PASSWORD;
  if (!password) return NextResponse.next();
  const auth = request.headers.get("authorization") ?? "";
  if (auth.startsWith("Basic ")) {
    try {
      const decoded = atob(auth.slice(6));
      if (decoded.slice(decoded.indexOf(":") + 1) === password) return NextResponse.next();
    } catch {
      // malformed header: fall through to the challenge
    }
  }
  return new NextResponse("Password required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="OkGhumo AI Desk (test)", charset="UTF-8"' },
  });
}

export const config = {
  // /api/hooks/* are called by the owner's phone and check HOOK_SECRET themselves.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/hooks/).*)"],
};
