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
  if (size !== "192" && size !== "512") {
    return new Response("Not found", { status: 404 });
  }

  const dimension = Number(size);
  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: "100%",
          height: "100%",
          background: "#0f766e",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "68%",
            height: "40%",
            borderRadius: dimension * 0.06,
            background: "#f6f5ef",
            color: "#13202a",
            fontSize: dimension * 0.25,
            fontWeight: 700,
          }}
        >
          POS
        </div>
      </div>
    ),
    { width: dimension, height: dimension },
  );
}