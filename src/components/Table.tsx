import React from 'react';

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'center' | 'right';
  numeric?: boolean;
  width?: string;
  render: (row: T, index: number) => React.ReactNode;
}

export interface TableProps<T> {
  columns: TableColumn<T>[];
  data: T[];
  keyExtractor: (row: T, index: number) => string;
  loading?: boolean;
  skeletonRows?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  onRowClick?: (row: T) => void;
  className?: string;
}

const ALIGN_CLASSES: Record<'left' | 'center' | 'right', string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

export function Table<T>({
  columns,
  data,
  keyExtractor,
  loading = false,
  skeletonRows = 5,
  emptyTitle = 'Nothing here yet',
  emptyDescription = 'Items will appear here once added.',
  emptyAction,
  onRowClick,
  className = '',
}: TableProps<T>) {
  return (
    <div
      className={[
        'w-full overflow-x-auto rounded-2xl bg-surface',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border-subtle">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                style={column.width ? { width: column.width } : undefined}
                className={[
                  'px-5 py-3.5 text-xs font-medium text-ink-muted whitespace-nowrap',
                  ALIGN_CLASSES[column.align ?? (column.numeric ? 'right' : 'left')],
                ].join(' ')}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>

        <tbody className="divide-y divide-border-subtle">
          {loading ? (
            Array.from({ length: skeletonRows }).map((_, rowIndex) => (
              <tr key={`skeleton-${rowIndex}`} className="h-12">
                {columns.map((column) => (
                  <td key={column.key} className="px-5 py-3.5">
                    <div className="h-4 w-3/4 animate-pulse rounded bg-surface-elevated" />
                  </td>
                ))}
              </tr>
            ))
          ) : data.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-6 py-16 text-center">
                <p className="text-base font-medium text-ink-primary">
                  {emptyTitle}
                </p>
                <p className="mt-1.5 text-sm text-ink-secondary">
                  {emptyDescription}
                </p>
                {emptyAction && (
                  <div className="mt-6 flex justify-center">{emptyAction}</div>
                )}
              </td>
            </tr>
          ) : (
            data.map((row, index) => (
              <tr
                key={keyExtractor(row, index)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={[
                  'transition-colors duration-100',
                  onRowClick
                    ? 'cursor-pointer hover:bg-surface-hover/60'
                    : 'hover:bg-surface-elevated/40',
                ].join(' ')}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={[
                      'px-5 py-3.5 text-ink-primary align-middle',
                      ALIGN_CLASSES[
                        column.align ?? (column.numeric ? 'right' : 'left')
                      ],
                      column.numeric ? 'tabular-nums' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    {column.render(row, index)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
