"use client";

import type { ComponentProps } from "react";

/** Botón de envío que pide confirmación antes de una acción difícil de revertir. */
export function ConfirmButton({ message, ...props }: { message: string } & ComponentProps<"button">) {
  return (
    <button
      type="submit"
      {...props}
      onClick={(event) => {
        if (!window.confirm(message)) event.preventDefault();
      }}
    />
  );
}
