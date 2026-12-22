"use client";

import { useRef, useState } from "react";

export function InvitationLink({ url }: { url: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");

  async function copyLink() {
    try {
      const absolute = new URL(url, window.location.origin).href;
      await navigator.clipboard.writeText(absolute);
      setMessage("Enlace copiado.");
    } catch {
      input.current?.focus();
      input.current?.select();
      setMessage("Selecciona y copia el enlace manualmente.");
    }
  }

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-[1_1_18rem] text-sm font-medium text-ink-soft">
          Enlace de acceso
          <input ref={input} readOnly value={url} className="mt-1 block min-h-11 w-full rounded-lg border border-outline-variant bg-surface px-3 text-sm text-ink" />
        </label>
        <button type="button" className="md-button md-outlined" onClick={copyLink}>Copiar enlace</button>
      </div>
      {message && <p role="status" className="mt-2 text-sm text-pitch">{message}</p>}
    </div>
  );
}
