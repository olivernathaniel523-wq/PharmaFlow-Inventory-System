import React from 'react';

interface BarcodeGraphicProps {
  code: string;
  height?: number;
}

export const BarcodeGraphic: React.FC<BarcodeGraphicProps> = ({ code, height = 36 }) => {
  const bars: { x: number; width: number }[] = [];
  let cursor = 2;

  for (let i = 0; i < code.length; i++) {
    const charCode = code.charCodeAt(i);
    const pattern = [
      ((charCode >> 0) & 1) + 1,
      ((charCode >> 1) & 1) + 1,
      ((charCode >> 2) & 1) + 1,
      ((charCode >> 3) & 1) + 1,
    ];
    for (let j = 0; j < pattern.length; j++) {
      const w = pattern[j];
      if (j % 2 === 0) {
        bars.push({ x: cursor, width: w });
      }
      cursor += w + 1;
    }
  }

  const totalWidth = Math.max(cursor + 2, 60);

  return (
    <div className="inline-flex flex-col items-center bg-white border border-slate-200 rounded-md px-3 py-1.5">
      <svg
        width={totalWidth}
        height={height}
        viewBox={`0 0 ${totalWidth} ${height}`}
        className="block"
        aria-label={`Barcode ${code}`}
      >
        {bars.map((b, idx) => (
          <rect
            key={idx}
            x={b.x}
            y={0}
            width={b.width}
            height={height}
            fill="#0f172a"
          />
        ))}
      </svg>
      <span className="text-[11px] font-mono tracking-wider text-slate-700 mt-1 tabular-nums">
        {code}
      </span>
    </div>
  );
};
