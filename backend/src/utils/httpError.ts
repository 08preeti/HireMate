export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.name = "HttpError";
    (this as any).status = status;
    (this as any).extra = extra;
  }
}

export function sendError(res, err: any, fallbackMessage?: any, key = "message") {
  if (err instanceof HttpError) {
    return res.status((err as any).status).json({ [key]: err.message, ...(err as any).extra });
  }
  if (err?.name === "CastError")
    return res.status(400).json({ [key]: "Invalid id or value" });
  console.error(fallbackMessage, err);
  return res.status(500).json({ [key]: fallbackMessage });
}
