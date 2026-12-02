"use client";
import { useAuthUser } from "@/components/auth-user-context";
import { SlackSettingsPageContent } from "@/components/slack-settings";
export default function SlackSettingsPage() {
  const user = useAuthUser();
  return <SlackSettingsPageContent key={user.id} ownerUid={user.id} />;
}
