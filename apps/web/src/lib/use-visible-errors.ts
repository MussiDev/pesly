import { useState } from 'react';

/**
 * The field messages of the last submit, minus the ones whose field was edited since: a message
 * about a value the person already changed is noise until the next submit checks it again. A new
 * `errors` object (the next submit) shows every message again.
 */
export function useVisibleErrors<K extends string, M>(
  errors: Partial<Record<K, M>> | undefined,
): [Partial<Record<K, M>>, (...fields: K[]) => void] {
  const [edited, setEdited] = useState<{ of: typeof errors; fields: ReadonlySet<K> }>({
    of: errors,
    fields: new Set(),
  });
  const hidden = edited.of === errors ? edited.fields : new Set<K>();
  const visible: Partial<Record<K, M>> = { ...errors };
  for (const field of hidden) Reflect.deleteProperty(visible, field);

  function clear(...fields: K[]) {
    if (fields.every((field) => visible[field] === undefined)) return;
    setEdited({ of: errors, fields: new Set([...hidden, ...fields]) });
  }
  return [visible, clear];
}
