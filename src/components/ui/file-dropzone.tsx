"use client";

import { useRef, useState } from "react";
import { ImagePlus, Star, X, Camera } from "lucide-react";
import { cn } from "@/lib/utils";

export type DropFile = {
  id: string;
  file?: File;
  name: string;
  url?: string;
  isCover?: boolean;
};

function fileId() {
  return `f-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function FileDropzone({
  files,
  onChange,
  multiple = true,
  accept = "image/*,application/pdf,.doc,.docx,.xls,.xlsx",
  label = "Перетащите файлы сюда или нажмите, чтобы выбрать",
  coverHint = "Нажмите на фото, чтобы сделать его первым",
  disabled,
  className,
}: {
  files: DropFile[];
  onChange: (files: DropFile[]) => void;
  multiple?: boolean;
  accept?: string;
  label?: string;
  coverHint?: string;
  disabled?: boolean;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const allowCamera = /image|\*/i.test(accept);

  function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list);
    if (!incoming.length) return;
    const mapped: DropFile[] = incoming.map((file, index) => ({
      id: fileId(),
      file,
      name: file.name,
      url: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
      isCover: files.length === 0 && index === 0,
    }));
    onChange(multiple ? [...files, ...mapped] : mapped.slice(0, 1));
  }

  function setCover(id: string) {
    onChange(
      files.map((f, index) => {
        const match = f.id === id;
        return { ...f, isCover: match };
      }).sort((a, b) => Number(Boolean(b.isCover)) - Number(Boolean(a.isCover)))
    );
  }

  function remove(id: string) {
    const next = files.filter((f) => f.id !== id);
    if (next.length && !next.some((f) => f.isCover)) next[0].isCover = true;
    onChange(next);
  }

  return (
    <div className={cn("space-y-2", className)}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
        }}
        className={cn(
          "flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-6 text-center text-sm transition-colors",
          drag ? "border-brand bg-brand/5 text-brand" : "border-border text-muted-foreground hover:border-brand/50 hover:bg-surface-hover"
        )}
      >
        <ImagePlus size={22} />
        <span>{label}</span>
        {files.length > 0 ? <span className="text-[11px]">{coverHint}</span> : null}
      </button>
      {allowCamera && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => cameraRef.current?.click()}
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <Camera size={14} /> Снять фото с камеры
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) addFiles(e.target.files);
          e.target.value = "";
        }}
      />
      {allowCamera && (
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      )}
      {files.length > 0 ? (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {files.map((file) => (
            <li key={file.id} className="relative">
              <button
                type="button"
                onClick={() => setCover(file.id)}
                className={cn(
                  "block aspect-square w-full overflow-hidden rounded-xl border bg-surface-hover",
                  file.isCover ? "border-brand ring-2 ring-brand/30" : "border-border"
                )}
                title="Сделать первым"
              >
                {file.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={file.url} alt={file.name} className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full items-center justify-center px-2 text-[10px] text-muted-foreground">
                    {file.name}
                  </span>
                )}
              </button>
              {file.isCover ? (
                <span className="absolute left-1 top-1 inline-flex items-center gap-1 rounded-full bg-brand px-1.5 py-0.5 text-[9px] font-semibold text-white">
                  <Star size={10} /> Первое
                </span>
              ) : null}
              <button
                type="button"
                className="absolute right-1 top-1 rounded-full bg-white/90 p-0.5 text-muted-foreground shadow"
                onClick={() => remove(file.id)}
                aria-label="Удалить файл"
              >
                <X size={12} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
