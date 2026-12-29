'use client';

import { useState } from 'react';

export interface RequestIds {
  /** The same content gets the same id, so sending it again is a retry and not a second record. */
  idFor(content: unknown): string;
  /** Call once it was saved: the same content sent afterwards is a new record. */
  forget(content: unknown): void;
}

function createRequestIds(): RequestIds {
  const ids = new Map<string, string>();
  return {
    idFor(content) {
      const key = JSON.stringify(content);
      const id = ids.get(key) ?? crypto.randomUUID();
      ids.set(key, id);
      return id;
    },
    forget(content) {
      ids.delete(JSON.stringify(content));
    },
  };
}

/**
 * One id per content typed on this screen, also after other content was tried in between, so a lost
 * answer never records it twice. It lives as long as the screen does.
 */
export function useRequestIds(): RequestIds {
  const [requestIds] = useState(createRequestIds);
  return requestIds;
}
