import { randomUUID } from "node:crypto";

export const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
} as const;

export class MobileApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly headers?: Record<string, string>;

  constructor(
    status: number,
    code: string,
    message: string,
    headers?: Record<string, string>
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

export function createRequestId(): string {
  return randomUUID();
}

export function mobileJson(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return Response.json(body, {
    status,
    headers: {
      ...PRIVATE_NO_STORE_HEADERS,
      ...extraHeaders,
    },
  });
}

export function mobileNoContent(extraHeaders?: Record<string, string>): Response {
  return new Response(null, {
    status: 204,
    headers: {
      ...PRIVATE_NO_STORE_HEADERS,
      ...extraHeaders,
    },
  });
}

export function mobileErrorResponse(
  error: unknown,
  requestId = createRequestId()
): Response {
  if (error instanceof MobileApiError) {
    return mobileJson(
      {
        code: error.code,
        message: error.message,
        requestId,
      },
      error.status,
      error.headers
    );
  }

  // Solo el tipo de error: el mensaje de la base puede incluir datos personales.
  console.error("[mobile-api]", requestId, error instanceof Error ? error.name : "Error");

  return mobileJson(
    {
      code: "INTERNAL_ERROR",
      message: "No se pudo completar la solicitud en este momento.",
      requestId,
    },
    500
  );
}

export async function parseJsonBody(request: Request): Promise<unknown> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    throw new MobileApiError(
      422,
      "INVALID_CONTENT_TYPE",
      "El cuerpo de la solicitud debe enviarse en formato JSON."
    );
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    throw new MobileApiError(422, "INVALID_JSON", "Cuerpo JSON inválido.");
  }

  if (!raw.trim()) {
    throw new MobileApiError(422, "INVALID_JSON", "Cuerpo JSON vacío.");
  }

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new MobileApiError(
        422,
        "INVALID_BODY",
        "El cuerpo debe ser un objeto JSON válido."
      );
    }
    return parsed;
  } catch (error) {
    if (error instanceof MobileApiError) throw error;
    throw new MobileApiError(422, "INVALID_JSON", "Cuerpo JSON inválido.");
  }
}

export async function withMobileRoute(
  handler: (requestId: string) => Promise<Response>
): Promise<Response> {
  const requestId = createRequestId();
  try {
    return await handler(requestId);
  } catch (error) {
    return mobileErrorResponse(error, requestId);
  }
}
