"use client";

import { useEffect, useState } from "react";
import { useData } from "@/components/providers";
import type { WaiverSignature } from "@/lib/data";
import { formatDateTime } from "@/lib/format";
import type { WaiverRecord } from "@/lib/waiver-signing";

/** Every waiver signature of a member, with who signed and the text they saw. */
export function WaiverHistory({
  memberId,
  signatures,
}: {
  memberId: string;
  signatures: WaiverSignature[];
}) {
  const { provider, revision } = useData();
  const [records, setRecords] = useState<WaiverRecord[]>([]);

  useEffect(() => {
    let cancelled = false;
    void provider
      .adminListWaiverRecords(memberId)
      .then((next) => {
        if (!cancelled) setRecords(next);
      })
      // The signatures are listed either way.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [provider, memberId, revision]);

  if (signatures.length === 0) return <p className="text-secondary">No signatures on file.</p>;
  return (
    <ul className="divide-y divide-border border-y border-border">
      {signatures.map((w) => {
        const record = records.find((r) => r.id === w.id);
        const contact = [record?.guardianPhone, record?.guardianEmail].filter(Boolean).join(" · ");
        return (
          <li key={w.id} className="py-3">
            <p className="font-display font-medium text-brown">Version {w.version}</p>
            <p className="text-sm text-secondary">
              Signed {formatDateTime(w.signedAt)} as {w.fullNameTyped}
            </p>
            {record?.minorName ? (
              <p className="text-sm text-secondary">
                For {record.minorName}
                {contact ? ` · Parent: ${contact}` : ""}
              </p>
            ) : null}
            {record?.text ? (
              <details className="mt-2">
                <summary className="min-h-11 cursor-pointer py-2 font-display text-sm text-primary-text">
                  Read what was signed
                </summary>
                <div className="rounded-2xl border border-border bg-surface p-4">
                  <p className="font-display font-semibold text-brown">{record.text.title}</p>
                  <div
                    className="prose-cms mt-3 text-sm"
                    dangerouslySetInnerHTML={{ __html: record.text.html }}
                  />
                </div>
              </details>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
