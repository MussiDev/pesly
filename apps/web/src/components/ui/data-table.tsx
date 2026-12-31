import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface DataColumn<Row> {
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  align?: 'start' | 'end';
  /**
   * Where the cell goes on a phone, where each row becomes a small card: the two edges of the first
   * line, the line under it, or nowhere because another cell already says it.
   */
  phone?: 'title' | 'value' | 'detail' | 'hidden';
}

interface DataTableProps<Row> {
  /** The accessible name of the table. */
  label: string;
  columns: readonly DataColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  /** The totals: one cell per column, by column key. */
  footer?: { label: string; cells: Record<string, ReactNode> };
  rowProps?: (row: Row) => Omit<ComponentProps<'tr'>, 'role' | 'children' | 'ref'>;
}

const PHONE = {
  title: 'max-md:col-start-1 max-md:row-start-1',
  value: 'max-md:col-start-2 max-md:row-start-1 max-md:text-right',
  detail: 'max-md:col-span-2 max-md:text-caption max-md:text-muted-foreground',
  hidden: 'max-md:hidden',
} as const;

/**
 * A table from `md`; on a phone the same cells, re-arranged as a list. The roles are written out
 * because a `display` other than the table's own drops them in some browsers.
 */
export function DataTable<Row>({
  label,
  columns,
  rows,
  rowKey,
  footer,
  rowProps,
}: DataTableProps<Row>) {
  return (
    <table role="table" aria-label={label} className="w-full text-small max-md:block">
      <thead role="rowgroup" className="max-md:sr-only">
        <tr role="row">
          {columns.map((column) => (
            <th
              key={column.key}
              role="columnheader"
              scope="col"
              className={cn(
                'bg-surface px-3 py-2.5 text-left font-medium first:rounded-l-lg last:rounded-r-lg',
                column.align === 'end' && 'text-right',
              )}
            >
              {column.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="max-md:block">
        {rows.map((row) => {
          const extra = rowProps?.(row);
          return (
            <tr
              key={rowKey(row)}
              role="row"
              {...extra}
              className={cn(
                'border-b border-border/70 max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-3 max-md:gap-y-1 max-md:py-3',
                extra?.className,
              )}
            >
              {columns.map((column) => (
                <td
                  key={column.key}
                  role="cell"
                  className={cn(
                    'min-w-0 align-middle wrap-anywhere md:px-3 md:py-2.5',
                    column.align === 'end' && 'tabular-nums md:text-right',
                    PHONE[column.phone ?? 'detail'],
                  )}
                >
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
      {footer === undefined ? null : (
        <tfoot role="rowgroup" className="max-md:block">
          <tr
            role="row"
            className="bg-accent text-accent-foreground max-md:mt-3 max-md:flex max-md:flex-wrap max-md:justify-between max-md:gap-3 max-md:rounded-lg max-md:p-3"
          >
            {columns.map((column, index) => {
              const content = index === 0 ? footer.label : footer.cells[column.key];
              return (
                <td
                  key={column.key}
                  role="cell"
                  className={cn(
                    'font-medium first:rounded-l-lg last:rounded-r-lg md:px-3 md:py-3',
                    column.align === 'end' && 'tabular-nums md:text-right',
                    content === undefined && 'max-md:hidden',
                  )}
                >
                  {content}
                </td>
              );
            })}
          </tr>
        </tfoot>
      )}
    </table>
  );
}
