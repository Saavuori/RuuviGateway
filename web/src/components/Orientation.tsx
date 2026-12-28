/** The tag's position, from the direction of gravity. */
export function Orientation({ x, y, z }: { x: number; y: number; z: number }) {
  const pitch = (Math.atan2(y, z) * 180) / Math.PI;
  const roll = (Math.atan2(-x, Math.hypot(y, z)) * 180) / Math.PI;
  const layers = 9;

  return (
    <div aria-hidden className="grid size-32 shrink-0 place-items-center" style={{ perspective: 500 }}>
      <div style={{ transform: "rotateX(50deg)", transformStyle: "preserve-3d" }}>
        <div
          className="relative size-24 transition-transform duration-700"
          style={{ transform: `rotateX(${pitch}deg) rotateY(${roll}deg)`, transformStyle: "preserve-3d" }}
        >
          {Array.from({ length: layers }, (_, i) => (
            <div
              key={i}
              className={`absolute inset-0 rounded-full border ${i === layers - 1 ? "border-control bg-panel" : "border-control bg-line"}`}
              style={{ transform: `translateZ(${i * 1.5 - 6}px)` }}
            />
          ))}
          <div className="absolute inset-x-0 top-3 mx-auto size-2 rounded-full bg-accent" style={{ transform: "translateZ(7px)" }} />
        </div>
      </div>
    </div>
  );
}
