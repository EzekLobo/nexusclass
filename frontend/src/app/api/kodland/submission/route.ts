import { kodlandSubmissionRoute } from "@/lib/kodland-submission-http";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request) { return kodlandSubmissionRoute(request); }
