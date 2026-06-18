"use client";

export function ResizableTh({
  colKey,
  width,
  onResizeStart,
  children,
  className,
}: {
  colKey: string;
  width: number;
  onResizeStart: (key: string, x: number) => void;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <th className={`relative ${className || ""}`} style={{ width: `${width}%` }}>
      {children}
      <span
        role="separator"
        aria-orientation="vertical"
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onResizeStart(colKey, e.clientX);
        }}
        className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-brand/30 active:bg-brand/50"
      />
    </th>
  );
}
