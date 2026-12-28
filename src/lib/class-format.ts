import type { Prisma } from "@prisma/client";

/** Turmas que valem: o curso ainda é por turmas. As de quem passou a dar aula em horário livre ficam guardadas, mas não ocupam ninguém */
export const CLASS_FORMAT = { product: { course: { path: ["format"], equals: "CLASS" } } } satisfies Prisma.CourseClassWhereInput;
