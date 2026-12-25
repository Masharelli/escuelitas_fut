import { revalidatePath } from "next/cache";
import { z } from "zod";

import { respondToFamilyCallup } from "@/lib/callups";
import {
  MobileApiError,
  mobileJson,
  parseJsonBody,
  withMobileRoute,
} from "@/lib/mobile/http";
import { requireMobileActor } from "@/lib/mobile/sessions";

const respondCallupBodySchema = z
  .object({
    schoolId: z
      .string()
      .trim()
      .min(1)
      .refine((value) => value !== "all", {
        message: "Debes indicar una escuela concreta.",
      }),
    rsvp: z.enum(["yes", "no"]),
  })
  .strict();

function safeRevalidateFamilyWebViews() {
  try {
    revalidatePath("/padres");
    revalidatePath("/padres/agenda");
  } catch {
    // Fuera del almacén estático de Next (p. ej. pruebas directas de handler) no hay caché de ruta activa.
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ callupId: string }> }
): Promise<Response> {
  return withMobileRoute(async () => {
    const actor = await requireMobileActor(request);
    const { callupId } = await context.params;
    if (!callupId || !callupId.trim()) {
      throw new MobileApiError(
        422,
        "INVALID_CALLUP_ID",
        "Identificador de convocatoria inválido."
      );
    }

    const rawBody = await parseJsonBody(request);
    const parsed = respondCallupBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new MobileApiError(
        422,
        "INVALID_CALLUP_PAYLOAD",
        "Indica una escuela concreta y una respuesta válida (yes o no)."
      );
    }

    const result = await respondToFamilyCallup({
      userId: actor.userId,
      callupId,
      schoolId: parsed.data.schoolId,
      rsvp: parsed.data.rsvp,
    });

    if (!result) {
      throw new MobileApiError(
        404,
        "NOT_FOUND",
        "Recurso no disponible."
      );
    }

    if (result.changed) {
      safeRevalidateFamilyWebViews();
    }

    return mobileJson(
      {
        callupId: result.callupId,
        rsvp: result.rsvp,
        respondedAt: result.respondedAt.toISOString(),
      },
      200
    );
  });
}
