import { ImageResponse } from "next/og";
import type { CardData } from "./card-data";

// The link preview picture, drawn from the details in its address (served from /share/card).
export function previewCard(data: CardData) {
  // The default font has no peso sign, so the picture spells it PHP.
  const php = (text: string) => text.replace(/₱/g, "PHP ");
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 64,
      background: "linear-gradient(115deg, #5b2be0 0%, #7c4dff 55%, #c04de8 100%)", color: "white", fontFamily: "sans-serif" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ fontSize: 40, fontWeight: 800, letterSpacing: 1 }}>{data.business}</div>
        <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: 6, textTransform: "uppercase", opacity: 0.85 }}>{data.kindLabel}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 72, fontWeight: 800 }}>{data.reference}</div>
        <div style={{ fontSize: 38, marginTop: 8, opacity: 0.9 }}>{"For " + data.customer}</div>
      </div>
      {data.list ? (
        // Job orders with a Size column: the pieces per size, with the total beside it.
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", background: "white", color: "#1e1b4b", borderRadius: 28, padding: "28px 40px" }}>
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 26, color: "#6d28d9", fontWeight: 700 }}>{data.list.label}</div>
            <div style={{ fontSize: data.list.text.length > 56 ? 28 : data.list.text.length > 26 ? 36 : 50, fontWeight: 800, lineHeight: 1.2 }}>{data.list.text}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", flexShrink: 0, marginLeft: 32 }}>
            <div style={{ fontSize: 24, color: "#64748b" }}>Total</div>
            <div style={{ fontSize: 40, fontWeight: 800 }}>{php(data.amount)}</div>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", background: "white", color: "#1e1b4b", borderRadius: 28, padding: "28px 40px" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 26, color: "#6d28d9", fontWeight: 700 }}>{data.amountLabel}</div>
            <div style={{ fontSize: 56, fontWeight: 800 }}>{php(data.amount)}</div>
          </div>
          <div style={{ fontSize: 28, color: "#475569", maxWidth: 520, textAlign: "right" }}>{php(data.detail)}</div>
        </div>
      )}
    </div>,
    { width: 1200, height: 630, headers: { "Cache-Control": "public, max-age=86400, s-maxage=31536000, immutable" } },
  );
}
