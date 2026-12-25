import { MobileApiError, mobileJson, withMobileRoute } from "@/lib/mobile/http";
import { requireMobileActor } from "@/lib/mobile/sessions";
import { signPrivateImage } from "@/lib/private-images";

/** Devuelve la URL firmada en JSON: así el cliente nunca reenvía su Bearer a Storage. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ filename: string }> }
): Promise<Response> {
  return withMobileRoute(async () => {
    const { userId } = await requireMobileActor(request);
    const image = await signPrivateImage((await params).filename, {
      getUserId: async () => userId,
    });
    if (image.status === 404) {
      throw new MobileApiError(404, "NOT_FOUND", "Recurso no disponible.");
    }
    if (image.status !== 200) {
      throw new MobileApiError(503, "IMAGES_UNAVAILABLE", "La imagen no está disponible por ahora.");
    }
    return mobileJson({ url: image.url });
  });
}
