'use client';

import { createContext, useContext, useId, type ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { Input } from './input';
import { Label } from './label';
import { Select } from './select';

/**
 * shadcn/ui-style form field parts, wired through context so label, control, description and
 * message share ids and ARIA attributes. Without react-hook-form: containers own form state.
 */
interface FormItemContextValue {
  id: string;
  invalid: boolean;
  hasDescription: boolean;
  hero: boolean;
}

const FormItemContext = createContext<FormItemContextValue | null>(null);

function useFormItem(): FormItemContextValue {
  const context = useContext(FormItemContext);
  if (!context) throw new Error('Form field parts must be used inside <FormItem>');
  return context;
}

/** The id and ARIA attributes every control gets; it references only the parts that exist. */
function useFieldAria() {
  const { id, invalid, hasDescription } = useFormItem();
  const describedBy = [hasDescription && `${id}-description`, invalid && `${id}-message`]
    .filter(Boolean)
    .join(' ');
  return { id, 'aria-invalid': invalid, 'aria-describedby': describedBy || undefined };
}

/**
 * `invalid` means a `<FormMessage>` with content is rendered; `hasDescription` means a
 * `<FormDescription>` is. The control only references ids that exist.
 */
export function FormItem({
  className,
  invalid = false,
  hasDescription = false,
  tone = 'default',
  ...props
}: ComponentProps<'div'> & {
  invalid?: boolean;
  hasDescription?: boolean;
  /** `hero` for a field on the navy card. */
  tone?: 'default' | 'hero';
}) {
  const hero = tone === 'hero';
  const id = useId();
  return (
    <FormItemContext.Provider value={{ id, invalid, hasDescription, hero }}>
      <div
        data-slot="form-item"
        className={cn('grid', hero ? 'gap-1 text-center' : 'gap-2', className)}
        {...props}
      />
    </FormItemContext.Provider>
  );
}

export function FormLabel({ className, ...props }: ComponentProps<typeof Label>) {
  const { id, invalid, hero } = useFormItem();
  return (
    <Label
      data-slot="form-label"
      data-error={invalid}
      className={cn(
        hero ? 'justify-center text-small text-hero-muted' : 'data-[error=true]:text-destructive',
        className,
      )}
      htmlFor={id}
      {...props}
    />
  );
}

export function FormControl(props: ComponentProps<typeof Input>) {
  const aria = useFieldAria();
  return <Input data-slot="form-control" {...aria} {...props} />;
}

/** `FormControl` for a `<select>`: same ids and ARIA wiring. */
export function FormSelect(props: ComponentProps<typeof Select>) {
  const aria = useFieldAria();
  return <Select data-slot="form-control" {...aria} {...props} />;
}

export function FormDescription({ className, ...props }: ComponentProps<'p'>) {
  const { id } = useFormItem();
  return (
    <p
      data-slot="form-description"
      id={`${id}-description`}
      className={cn('text-small text-muted-foreground', className)}
      {...props}
    />
  );
}

export function FormMessage({ className, children, ...props }: ComponentProps<'p'>) {
  const { id, hero } = useFormItem();
  if (!children) return null;
  return (
    <p
      data-slot="form-message"
      id={`${id}-message`}
      className={cn(
        'text-small',
        hero ? 'font-semibold text-hero-foreground' : 'text-destructive',
        className,
      )}
      {...props}
    >
      {children}
    </p>
  );
}

/**
 * The submit row of a form. On a task page (the shell marks it with `data-task`, and hides the
 * bottom bar there) and below the desk breakpoint it sticks to the bottom of the screen, so saving
 * never needs a scroll past the whole form; the submit button takes the whole width there, and the
 * links out are left to the back link of the shell. Anywhere else it is an ordinary row, and so it is
 * on a phone held sideways (`short`), where a docked row would leave no room for the fields.
 */
export function FormActions({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="form-actions"
      className={cn(
        'flex flex-wrap items-center gap-3',
        'max-desk:in-data-task:sticky max-desk:in-data-task:bottom-0 max-desk:in-data-task:z-10 max-desk:in-data-task:-mx-1 max-desk:in-data-task:border-t max-desk:in-data-task:border-border max-desk:in-data-task:bg-background max-desk:in-data-task:px-1 max-desk:in-data-task:pt-3 max-desk:in-data-task:pb-safe-3 max-desk:in-data-task:short:static',
        'max-desk:in-data-task:[&>a]:hidden max-desk:in-data-task:[&>button]:flex-1 max-desk:in-data-task:[&>button[type=submit]]:h-14 max-desk:in-data-task:[&>button[type=submit]]:basis-full max-desk:in-data-task:[&>button[type=submit]]:text-body max-desk:in-data-task:[&>button[type=submit]]:font-bold',
        className,
      )}
      {...props}
    />
  );
}
