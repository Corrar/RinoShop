import type { Metadata } from "next";
import { BikeScreen } from "@/components/motoboy-app/bike/screen";
import { requireRider } from "@/lib/courier/app-access";
import { bikeView } from "@/lib/courier/bike";

export const metadata: Metadata = { title: "Minha moto" };

export default async function RiderBikePage() {
  const { user } = await requireRider("/motoboy/moto");
  return <BikeScreen view={await bikeView(user.id, new Date())} />;
}
