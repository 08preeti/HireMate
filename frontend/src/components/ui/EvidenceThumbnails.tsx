"use client";

import { useEffect, useState } from "react";
import {
  fetchEvidenceBlobUrl,
  type EvidenceAttachment,
} from "@/services/reports";

export default function EvidenceThumbnails({
  attachments,
  mode,
}: {
  attachments?: EvidenceAttachment[];
  mode: "user" | "admin";
}) {
  const [urls, setUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!attachments?.length) return;
    let cancelled = false;
    const created: string[] = [];

    Promise.all(
      attachments.map(async (att) => {
        try {
          const blobUrl = await fetchEvidenceBlobUrl(att.url, mode);
          if (cancelled) {
            URL.revokeObjectURL(blobUrl);
            return;
          }
          created.push(blobUrl);
          setUrls((prev) => ({ ...prev, [att.url]: blobUrl }));
        } catch {
          // Leave missing thumbnail as fallback label
        }
      }),
    );

    return () => {
      cancelled = true;
      created.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [attachments, mode]);

  if (!attachments?.length) return null;

  return (
    <div className="mt-3 flex flex-wrap gap-2.5">
      {attachments.map((file, idx) => {
        const src = urls[file.url];
        return (
          <a
            key={file.id || file.url || idx}
            href={src || "#"}
            target={src ? "_blank" : undefined}
            rel="noreferrer"
            onClick={(e) => {
              if (!src) e.preventDefault();
            }}
            className="group block overflow-hidden rounded-lg border border-slate-200 bg-white"
            title={file.name || "Evidence photo"}
          >
            {src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                loading="lazy"
                src={src}
                alt={file.name || `Evidence ${idx + 1}`}
                className="h-20 w-24 object-cover transition group-hover:opacity-90"
              />
            ) : (
              <div className="flex h-20 w-24 items-center justify-center bg-slate-100 px-2 text-center text-[11px] text-slate-500">
                {file.name || "Photo"}
              </div>
            )}
          </a>
        );
      })}
    </div>
  );
}
