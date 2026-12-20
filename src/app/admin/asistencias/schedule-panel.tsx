"use client";

import { useEffect, useRef, type ReactNode } from "react";

const schedulePanelId = "programar-entrenamiento";

export function SchedulePanel({ children }: { children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null);
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    function revealFromLink() {
      if (window.location.hash !== `#${schedulePanelId}` || !details.current) return;
      details.current.open = true;
      section.current?.scrollIntoView();
      section.current?.focus({ preventScroll: true });
    }

    // El enlace del Calendario puede montar este panel mediante navegación de Next.
    revealFromLink();
    window.addEventListener("hashchange", revealFromLink);
    return () => window.removeEventListener("hashchange", revealFromLink);
  }, []);

  return (
    <details ref={details} className="mt-5 rounded-2xl border border-outline-variant bg-surface sm:mt-7">
      <summary className="cursor-pointer rounded-2xl px-4 py-3 text-sm font-semibold text-pitch focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch sm:px-6">
        Programar entrenamiento
      </summary>
      <section ref={section} id={schedulePanelId} tabIndex={-1} aria-label="Formulario para programar entrenamiento" className="scroll-mt-24 px-4 pt-2 pb-5 focus-visible:outline-pitch sm:px-6">
        {children}
      </section>
    </details>
  );
}
