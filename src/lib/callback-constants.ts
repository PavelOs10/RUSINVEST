export const CALLBACK_MAX_FILE_SIZE = 10 * 1024 * 1024;
export const CALLBACK_MAX_FILES = 5;

export const CALLBACK_STATUS_LABELS: Record<string, string> = {
  new: "Новая",
  in_progress: "В работе",
  done: "Закрыта",
};

export const CALLBACK_ALLOWED_EXTENSIONS = [
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".csv",
  ".zip",
  ".txt",
] as const;
