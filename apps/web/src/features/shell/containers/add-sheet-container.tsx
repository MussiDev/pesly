'use client';

import { AddSheet, type AddSheetProps } from '../components/add-sheet';
import { useAddTargets } from '../use-add-targets';

/** The add sheet with the person's cards and groups, asked for each time it opens. */
export function AddSheetContainer(props: Omit<AddSheetProps, 'targets'>) {
  const targets = useAddTargets(props.open);
  return <AddSheet {...props} targets={targets} />;
}
