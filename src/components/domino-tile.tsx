import { PIP_LAYOUT } from "@/lib/domino-ui";

export type TileState = "normal" | "playable" | "dim" | "selected";
const RING: Record<TileState, string> = {
  normal: "drop-shadow-[0_2px_1.5px_rgba(0,0,0,0.55)]",
  playable: "drop-shadow-[0_0_6px_rgba(212,175,55,0.9)]",
  dim: "opacity-40",
  selected: "drop-shadow-[0_0_8px_rgba(212,175,55,1)] -translate-y-3",
};

/**
 * Una ficha de dominó dibujada con SVG. `a` y `b` son las dos caras (en horizontal: izquierda y derecha;
 * en vertical: arriba y abajo). `long` es el lado largo en píxeles. Sin `faceDown` se ven los puntos.
 */
export function DominoTile({
  a,
  b,
  orientation = "vertical",
  long = 56,
  state = "normal",
  faceDown = false,
  className = "",
}: {
  a: number;
  b: number;
  orientation?: "horizontal" | "vertical";
  long?: number;
  state?: TileState;
  faceDown?: boolean;
  className?: string;
}) {
  const H = 50; // cada cara es un cuadrado de 50×50 en el sistema de coordenadas del SVG
  const horizontal = orientation === "horizontal";
  const vbW = horizontal ? 2 * H : H;
  const vbH = horizontal ? H : 2 * H;
  const width = horizontal ? long : long / 2;
  const height = horizontal ? long / 2 : long;

  const face = (value: number, ox: number, oy: number) =>
    PIP_LAYOUT[value].map(([cx, cy], i) => <circle key={`${ox}-${oy}-${i}`} cx={ox + 13 + cx * 12} cy={oy + 13 + cy * 12} r={4.8} fill="#1c1c1c" />);

  return (
    <svg
      viewBox={`0 0 ${vbW} ${vbH}`}
      width={width}
      height={height}
      role="img"
      aria-label={faceDown ? "Ficha boca abajo" : `Ficha ${a}-${b}`}
      className={`shrink-0 transition-transform ${RING[state]} ${className}`}
    >
      <defs>
        <linearGradient id="tile-ivory" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fffaf0" />
          <stop offset="1" stopColor="#eadfc4" />
        </linearGradient>
      </defs>
      <rect x={1} y={1} width={vbW - 2} height={vbH - 2} rx={8} fill={faceDown ? "#2a4a3c" : "url(#tile-ivory)"} stroke={faceDown ? "#1d3a2d" : "#a89c78"} strokeWidth={2} />
      {faceDown ? (
        <rect x={vbW / 2 - 6} y={vbH / 2 - 6} width={12} height={12} rx={2} fill="#d4af37" opacity={0.7} transform={`rotate(45 ${vbW / 2} ${vbH / 2})`} />
      ) : (
        <>
          {horizontal ? <line x1={H} y1={7} x2={H} y2={H - 7} stroke="#8a7f62" strokeWidth={2} /> : <line x1={7} y1={H} x2={H - 7} y2={H} stroke="#8a7f62" strokeWidth={2} />}
          <circle cx={vbW / 2} cy={vbH / 2} r={3.2} fill="#b08d2a" />
          {face(a, 0, 0)}
          {horizontal ? face(b, H, 0) : face(b, 0, H)}
        </>
      )}
    </svg>
  );
}
