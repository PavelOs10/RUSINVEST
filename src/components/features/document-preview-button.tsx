"use client";

import { useState } from "react";
import { Eye } from "lucide-react";
import { DocumentViewer } from "@/components/features/document-viewer";

export function DocumentPreviewButton({
  id,
  fileName,
  mimeType,
}: {
  id: string;
  fileName: string;
  mimeType?: string | null;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="text-xs text-brand hover:underline" onClick={() => setOpen(true)}>
        <span className="inline-flex items-center gap-1">
          <Eye size={14} /> Просмотреть
        </span>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setOpen(false)}>
          <div className="h-[88vh] w-full max-w-5xl" onClick={(e) => e.stopPropagation()}>
            <DocumentViewer documentId={id} fileName={fileName} mimeType={mimeType} onClose={() => setOpen(false)} className="h-full" />
          </div>
        </div>
      )}
    </>
  );
}
