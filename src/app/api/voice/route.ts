import { connection } from "next/server";

// Voice config for the browser: which engine to use. Never returns the key itself.
// connection() keeps this per-request, so adding the key in Vercel takes effect without a rebuild.
export async function GET() {
  await connection();
  return Response.json({
    engine: process.env.ELEVENLABS_API_KEY ? "elevenlabs" : "browser",
  });
}
