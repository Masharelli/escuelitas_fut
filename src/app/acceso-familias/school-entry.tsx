"use client";

import { useEffect, useRef } from "react";

import { switchFamilySchool } from "@/app/padres/school-actions";
import { SubmitButton } from "@/components/submit-button";

export function FamilySchoolEntry({ schoolId }: { schoolId: string }) {
  const form = useRef<HTMLFormElement>(null);
  const submitted = useRef(false);
  useEffect(() => {
    if (submitted.current) return;
    submitted.current = true;
    form.current?.requestSubmit();
  }, []);

  return (
    <form ref={form} action={switchFamilySchool}>
      <input type="hidden" name="schoolId" value={schoolId} />
      <input type="hidden" name="next" value="/padres" />
      <SubmitButton>Entrar al portal familiar</SubmitButton>
    </form>
  );
}
