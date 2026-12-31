"use client";

import { useEffect, useRef } from "react";

/**
 * The waiver in a box that has to be scrolled to the end. `onRead` runs when
 * it has been, or at once when all of it already fits.
 */
export function WaiverBox({
  waiver,
  read,
  onRead,
}: {
  waiver: { title: string; version: string; html: string } | null;
  read: boolean;
  onRead: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  function check() {
    const el = ref.current;
    if (!el || read) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 12) onRead();
  }

  useEffect(() => {
    if (waiver) check();
    // Only a new text can change whether it fits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiver]);

  return (
    <>
      <div
        ref={ref}
        onScroll={check}
        tabIndex={0}
        role="region"
        aria-label="Release form"
        className="mt-8 max-h-[min(55vh,28rem)] overflow-y-auto rounded-2xl border border-border bg-surface p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:p-6"
      >
        {waiver ? (
          <>
            <p className="font-display text-xs uppercase tracking-wider text-secondary">
              Version {waiver.version}
            </p>
            <h2 className="mt-2 font-display text-xl font-semibold text-brown">{waiver.title}</h2>
            <div className="prose-cms mt-4" dangerouslySetInnerHTML={{ __html: waiver.html }} />
          </>
        ) : (
          <p className="text-secondary">Loading the form…</p>
        )}
      </div>
      <p className={`mt-3 font-display text-sm ${read ? "text-primary-text" : "text-secondary"}`}>
        {read ? "You've reached the end. You can sign below." : "Scroll to the end to sign."}
      </p>
    </>
  );
}
