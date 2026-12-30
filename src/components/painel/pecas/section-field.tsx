"use client";

import { useState } from "react";
import { Field, Input, Select } from "@/components/ui/field";

const OTHER = "\0outra";

/** A seção da loja onde a peça aparece: uma das que existem, ou outra escrita na hora. `empty` = o que o campo vazio diz */
export function SectionField({ value, sections, empty = "Escolher", onChange }: { value: string; sections: readonly string[]; empty?: string; onChange: (section: string) => void }) {
  // seção escrita à mão que voltou do rascunho
  const [writing, setWriting] = useState(() => value !== "" && !sections.includes(value));
  return (
    <Field label="Seção">
      {writing ? (
        <Input autoFocus={!value} value={value} maxLength={40} autoComplete="off" className="text-[16px]" onChange={(e) => onChange(e.target.value)} onBlur={() => !value.trim() && setWriting(false)} />
      ) : (
        <Select className="text-[16px]" value={value} onChange={(e) => (e.target.value === OTHER ? (setWriting(true), onChange("")) : onChange(e.target.value))}>
          <option value="" disabled>
            {empty}
          </option>
          {sections.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
          <option value={OTHER}>Outra…</option>
        </Select>
      )}
    </Field>
  );
}
