"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";

export type Box = {
  label: string;
  box_2d: [number, number, number, number];
  severity: "LOW" | "MED" | "HIGH";
};

const severityColor = {
  LOW: "#1d4ed8",
  MED: "#92400e",
  HIGH: "#b91c1c",
};

export default function GroundingCanvas({ preview, boxes }: { preview: string; boxes: Box[] }) {
  const [visible, setVisible] = useState(true);
  const [activeBox, setActiveBox] = useState<Box | null>(null);
  const selected = activeBox && boxes.includes(activeBox) ? activeBox : null;

  return (
    <section className="space-y-2" aria-label="Image grounding">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={visible}
          onChange={(event) => {
            setVisible(event.target.checked);
            setActiveBox(null);
          }}
        />
        {visible ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />}
        Show bounding boxes
      </label>
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={preview} alt="Uploaded preview" className="block h-auto w-full" />
        {visible && (
          <>
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full"
              viewBox="0 0 1000 1000"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {boxes.map((box, index) => {
                const [ymin, xmin, ymax, xmax] = box.box_2d;
                return (
                  <rect
                    key={index}
                    x={xmin}
                    y={ymin}
                    width={xmax - xmin}
                    height={ymax - ymin}
                    fill="transparent"
                    stroke={severityColor[box.severity]}
                    strokeWidth={selected === box ? 5 : 3}
                    vectorEffect="non-scaling-stroke"
                    className="pointer-events-auto"
                    onPointerEnter={() => setActiveBox(box)}
                    onPointerLeave={() => setActiveBox(null)}
                  >
                    <animate attributeName="opacity" from="0" to="1" dur="0.18s" />
                  </rect>
                );
              })}
            </svg>
            {boxes.map((box, index) => {
              const [ymin, xmin] = box.box_2d;
              return (
                <button
                  key={index}
                  type="button"
                  className="absolute max-w-[50%] -translate-y-full truncate rounded px-2 py-1 text-xs text-white focus-visible:ring-2"
                  style={{
                    top: `${ymin / 10}%`,
                    left: `${Math.min(xmin / 10, 50)}%`,
                    backgroundColor: severityColor[box.severity],
                  }}
                  onPointerEnter={() => setActiveBox(box)}
                  onPointerLeave={() => setActiveBox(null)}
                  onFocus={() => setActiveBox(box)}
                  onBlur={() => setActiveBox(null)}
                  onClick={() => setActiveBox(box)}
                  title={box.label}
                >
                  {box.label}
                </button>
              );
            })}
          </>
        )}
      </div>
      {visible && selected && (
        <div className="rounded border p-2 text-sm">
          <strong>{selected.label}</strong>
          <span className="ml-2 rounded px-2 py-0.5 text-white"
            style={{ backgroundColor: severityColor[selected.severity] }}>
            {selected.severity}
          </span>
          <p>[ymin, xmin, ymax, xmax] = [{selected.box_2d.join(", ")}]</p>
        </div>
      )}
    </section>
  );
}
