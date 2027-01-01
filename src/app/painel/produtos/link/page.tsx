import type { Metadata } from "next";
import { ReadList } from "../read-list";

export const metadata: Metadata = { title: "Trazer pelo link" };

export default function TrazerPeloLinkPage() {
  return <ReadList link />;
}
