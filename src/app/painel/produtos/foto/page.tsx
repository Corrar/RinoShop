import type { Metadata } from "next";
import { ReadList } from "../read-list";

export const metadata: Metadata = { title: "Cadastrar por foto" };

export default function CadastrarPorFotoPage() {
  return <ReadList />;
}
