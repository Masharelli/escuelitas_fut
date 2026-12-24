"use client";

import { useId } from "react";
import { usePathname } from "next/navigation";

import { switchSchool } from "./actions";

export type SwitchableSchool = { id: string; name: string };
export type SchoolSwitchAction = (data: FormData) => Promise<void>;

/**
 * Selector de escuela activa para usuarios que pertenecen a varias. Al cambiar
 * envía la elección al servidor (cookie) y recarga la misma ruta. Si el usuario
 * sólo tiene una escuela, este componente no se renderiza (lo decide el shell).
 */
export function SchoolSwitcher({
  schools,
  activeId,
  action = switchSchool,
  compact = false,
}: {
  schools: SwitchableSchool[];
  activeId: string;
  action?: SchoolSwitchAction;
  compact?: boolean;
}) {
  const pathname = usePathname();
  const id = useId();

  return (
    <form action={action} className={compact ? "w-full min-w-0" : "mt-3"}>
      <input type="hidden" name="next" value={pathname} />
      <label className="sr-only" htmlFor={id}>
        Cambiar de escuela
      </label>
      <div className="relative">
        <select
          key={activeId}
          id={id}
          name="schoolId"
          defaultValue={activeId}
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
          className={`md-field appearance-none pr-8 text-sm font-medium text-ellipsis ${compact ? "min-h-11 py-1.5" : "min-h-12"}`}
        >
          {schools.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <svg
          className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-soft"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="m7 10 5 5 5-5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </form>
  );
}
