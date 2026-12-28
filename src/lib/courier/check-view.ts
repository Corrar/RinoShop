import type { CourierFileKind } from "@prisma/client";
import type { FixAsk } from "./types";

/** O andamento da conferência como a tela lê. Sem motivo interno: "PERSON" diz só que uma pessoa vai conferir */

/** SENT chegou, ainda sem leitura · READING lendo agora · AGAIN não deu desta vez, tenta sozinho mais tarde · PERSON com uma pessoa */
export type CheckStage = "SENT" | "READING" | "AGAIN" | "PERSON";
/** A foto nova de quem já está na rede (PHOTO_NEW) aparece como PHOTO: para ele é a foto do perfil */
export type ShownFile = Exclude<CourierFileKind, "PHOTO_NEW">;
export const shownFiles = (list: CourierFileKind[]): ShownFile[] => [...new Set(list.map((k) => (k === "PHOTO_NEW" ? "PHOTO" : k)))].sort();
/** `since`: quando este envio chegou; não muda entre SENT, READING e AGAIN */
export type CheckView = { stage: CheckStage; since: string; files: ShownFile[] };

/** correções que o agente pede antes de passar para uma pessoa. Fica aqui para o texto do admin usar o mesmo número */
export const MAX_FIXES = 5;

/** O passo do cadastro (signup-steps.ts) onde se corrige um dado digitado; null = é arquivo, ou não dá para saber */
export type AskField = "you" | "name" | "bike";
export type AskView = { text: string; files: ShownFile[]; field: AskField | null };

/** O que GET /api/motoboy/verificacao responde. `due`: a leitura parou e abrir a tela de novo a retoma */
export type CheckProgress = { stage: CheckStage | null; situation: string; due: boolean };

/** Sai da frase, que é sempre a de auto-check/decide.ts: assim vale também para os pedidos já gravados */
export function askField(a: FixAsk): AskField | null {
  if (/^a placa do documento da moto não é a do seu cadastro/i.test(a.text)) return "bike";
  if (a.files.length || !/^no cadastro, .*confira o que você digitou/i.test(a.text)) return null;
  return /CPF|nome/.test(a.text) ? "name" : "you";
}
