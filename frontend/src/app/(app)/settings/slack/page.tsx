import { redirect } from "next/navigation";

/** Slack now lives in Configurações → Integrações e dados; this route stays for OAuth callbacks and old links. */
export default async function SlackSettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slack } = await searchParams;
  const status = slack === "connected" || slack === "error" ? `&slack=${slack}` : "";
  redirect(`/settings?section=slack${status}#slack`);
}
