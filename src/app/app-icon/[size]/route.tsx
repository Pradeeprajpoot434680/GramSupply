import { ImageResponse } from "next/og";
export const dynamic = "force-static";
export function generateStaticParams() {
  return [{ size: "192" }, { size: "512" }];
}
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ size: string }> },
) {
  const { size } = await params;
  if (size !== "192" && size !== "512")
    return new Response(null, { status: 404 });
  const width = Number(size);
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#166534",
        color: "#fff",
        fontWeight: 700,
        fontSize: width * 0.36,
        width,
        height: width,
      }}
    >
      GS
    </div>,
    { width, height: width },
  );
}
