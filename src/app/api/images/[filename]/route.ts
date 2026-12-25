import { auth } from "@/auth";
import { signPrivateImage } from "@/lib/private-images";

export async function GET(request: Request, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  const image = await signPrivateImage(filename, {
    getUserId: async () => (await auth())?.user?.id,
    invitationToken: new URL(request.url).searchParams.get("invitation"),
  });
  return new Response(null, image.status === 200
    ? { status: 307, headers: { Location: image.url, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } }
    : { status: image.status, headers: { "Cache-Control": "private, no-store" } });
}
