import type { Metadata } from "next";
import { HelpScreen } from "@/components/motoboy-app/help/guide";
import { requireRider } from "@/lib/courier/app-access";

export const metadata: Metadata = { title: "Como usar o app" };

export default async function RiderHelpPage() {
  await requireRider("/motoboy/ajuda");
  return <HelpScreen />;
}
