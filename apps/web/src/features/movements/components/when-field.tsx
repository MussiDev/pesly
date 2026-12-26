'use client';

import { useLocale } from 'next-intl';
import { useState } from 'react';
import { FoldRow } from '@/components/ui/fold-row';
import { Input } from '@/components/ui/input';
import { formatWallClock } from '@/lib/wall-clock';
import { MovementField } from './movement-field';

interface WhenFieldProps {
  label: string;
  name: string;
  type: 'date' | 'datetime-local';
  defaultValue: string;
  /** Told about every edit, for a form that keeps the value itself. */
  onChange?: (value: string) => void;
  error: string | undefined;
}

/** A date that is almost always the offered one: folded, it says it; a tap opens the input. */
export function WhenField({ label, name, type, defaultValue, onChange, error }: WhenFieldProps) {
  const locale = useLocale();
  const [value, setValue] = useState(defaultValue);

  return (
    <FoldRow label={label} value={formatWallClock(value, locale)} forceOpen={Boolean(error)}>
      <MovementField label={label} error={error}>
        {(control) => (
          <Input
            name={name}
            type={type}
            value={value}
            onChange={(event) => {
              setValue(event.currentTarget.value);
              onChange?.(event.currentTarget.value);
            }}
            required
            {...control}
          />
        )}
      </MovementField>
    </FoldRow>
  );
}
