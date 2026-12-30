"use client";

import { useEffect, useState } from "react";
import { useData } from "@/components/providers";
import { eventPhotoMap, type EventPhotoMap } from "@/lib/event-photos";

const NONE: EventPhotoMap = new Map();

/** Photos by class or event. Empty until they load, and if they cannot be read. */
export function useEventPhotos({ admin = false }: { admin?: boolean } = {}): EventPhotoMap {
  const { provider, revision } = useData();
  const [photos, setPhotos] = useState<EventPhotoMap>(NONE);

  useEffect(() => {
    let cancelled = false;
    (admin ? provider.adminListEventPhotos() : provider.listEventPhotos())
      .then((sets) => {
        if (!cancelled) setPhotos(eventPhotoMap(sets));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [admin, provider, revision]);

  return photos;
}
