'use client';

import React from 'react';
import { render, screen } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DataTableFilterChip, DataTableToolbar } from './data-table-toolbar';

// Local test-only mock of the dropdown-menu shim so the multi_select chip's
// checkbox toggling can be exercised without the real Radix context. Clicking
// the trigger toggles the controlled `open` state; clicking a checkbox item
// invokes `onCheckedChange` with the next checked state and keeps the menu
// open.
vi.mock('@/components/ui/dropdown-menu', () => {
    const DropdownMenuContext = React.createContext<{
        open: boolean;
        onOpenChange: ((open: boolean) => void) | undefined;
    }>({ open: false, onOpenChange: undefined });

    return {
        DropdownMenu: ({
            children,
            open,
            onOpenChange,
            ...props
        }: {
            children?: React.ReactNode;
            open?: boolean;
            onOpenChange?: (_open: boolean) => void;
        } & Omit<React.HTMLAttributes<HTMLDivElement>, 'children'>) => (
            <DropdownMenuContext.Provider value={{ open: open ?? false, onOpenChange }}>
                <div data-open={String(open ?? false)} {...props}>{children}</div>
            </DropdownMenuContext.Provider>
        ),
        DropdownMenuTrigger: ({
            children,
            asChild,
            ...props
        }: {
            children?: React.ReactNode;
            asChild?: boolean;
        } & Omit<React.HTMLAttributes<HTMLDivElement>, 'children'>) => {
            const ctx = React.useContext(DropdownMenuContext);
            const handleClick = () => {
                if (ctx.onOpenChange) {
                    ctx.onOpenChange(!ctx.open);
                }
            };
            if (asChild && React.isValidElement(children)) {
                const child = children as React.ReactElement<{
                    onClick?: (event: React.MouseEvent) => void;
                }>;
                return React.cloneElement(child, {
                    onClick: (event: React.MouseEvent) => {
                        child.props.onClick?.(event);
                        handleClick();
                    },
                });
            }
            return <div {...props} onClick={handleClick}>{children}</div>;
        },
        DropdownMenuContent: ({ children, ...props }: { children?: React.ReactNode } & Omit<React.HTMLAttributes<HTMLDivElement>, 'children'>) => (
            <div {...props}>{children}</div>
        ),
        DropdownMenuSeparator: ({ ...props }: React.HTMLAttributes<HTMLDivElement>) => <div {...props} />,
        DropdownMenuLabel: ({ children, ...props }: { children?: React.ReactNode } & Omit<React.HTMLAttributes<HTMLDivElement>, 'children'>) => (
            <div {...props}>{children}</div>
        ),
        DropdownMenuItem: ({
            children,
            onClick,
            ...props
        }: {
            children?: React.ReactNode;
            onClick?: (event: React.MouseEvent) => void;
        } & Omit<React.HTMLAttributes<HTMLDivElement>, 'children'>) => (
            <div
                {...props}
                role="menuitem"
                onClick={(event: React.MouseEvent) => {
                    onClick?.(event);
                }}
            >
                {children}
            </div>
        ),
        DropdownMenuCheckboxItem: ({
            children,
            checked = false,
            onCheckedChange,
            onSelect,
            ...props
        }: {
            children?: React.ReactNode;
            checked?: boolean;
            onCheckedChange?: (checked: boolean) => void;
            onSelect?: (event: Event) => void;
        } & Omit<React.HTMLAttributes<HTMLDivElement>, 'children' | 'onSelect'>) => {
            const ctx = React.useContext(DropdownMenuContext);
            return (
                <div
                    {...props}
                    role="menuitemcheckbox"
                    aria-checked={checked}
                    onClick={() => {
                        const selectEvent = new Event('select', { cancelable: true });
                        onSelect?.(selectEvent);
                        onCheckedChange?.(!checked);
                        if (!selectEvent.defaultPrevented) {
                            ctx.onOpenChange?.(false);
                        }
                    }}
                >
                    {children}
                </div>
            );
        },
    };
});

const multiSelectOptions = [
    { value: 'draft', label: 'Draft' },
    { value: 'published', label: 'Published' },
    { value: 'archived', label: 'Archived' },
];

const noop = vi.fn();

// Renders a multi_select chip that keeps its own `filterValue` state in sync
// with `onFilterChange`, mirroring how `useDataTable` drives the chip. Returns
// the recorded change calls so assertions can inspect each transition.
function renderMultiSelectChip(initialValue: unknown) {
    const calls: Array<[string, unknown]> = [];

    function Harness() {
        const [filterValue, setFilterValue] = React.useState<unknown>(initialValue);
        const handleChange = React.useCallback((column: string, value: unknown) => {
            calls.push([column, value]);
            setFilterValue(value);
        }, []);

        return (
            <DataTableFilterChip
                columnId="status"
                label="Status"
                filterValue={filterValue}
                searchValue=""
                filterType="multi_select"
                filterOptions={multiSelectOptions}
                canSearch={false}
                canFilter
                onFilterChange={handleChange}
                onColumnSearchChange={noop}
                onClearFilter={noop}
            />
        );
    }

    render(<Harness />);

    return {
        lastCall: () => calls[calls.length - 1],
        calls,
    };
}

describe('DataTableToolbar multi_select filter', () => {
    it('adds multiple selections without removing previous ones', () => {
        const { lastCall } = renderMultiSelectChip([]);

        // Open the menu.
        fireEvent.click(screen.getByRole('button', { name: /Status/ }));

        // Select Draft.
        fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /Draft/ }));
        expect(lastCall()).toEqual(['status', ['draft']]);

        // Select Published while Draft stays selected.
        fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /Published/ }));
        expect(lastCall()).toEqual(['status', ['draft', 'published']]);

        // Select Archived too.
        fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /Archived/ }));
        expect(lastCall()).toEqual(['status', ['draft', 'published', 'archived']]);
    });

    it('deselects only the clicked option while preserving the rest', () => {
        const { lastCall } = renderMultiSelectChip(['draft', 'published', 'archived']);

        fireEvent.click(screen.getByRole('button', { name: /Status/ }));

        // Deselect Published only.
        fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /Published/ }));
        expect(lastCall()).toEqual(['status', ['draft', 'archived']]);
    });

    it('emits undefined when the last selected option is deselected', () => {
        const { lastCall } = renderMultiSelectChip(['draft']);

        fireEvent.click(screen.getByRole('button', { name: /Status/ }));
        fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /Draft/ }));

        expect(lastCall()).toEqual(['status', undefined]);
    });

    it('keeps the dropdown open when toggling multi_select checkboxes', () => {
        const { container } = render(
            <DataTableFilterChip
                columnId="status"
                label="Status"
                filterValue={[]}
                searchValue=""
                filterType="multi_select"
                filterOptions={multiSelectOptions}
                canSearch={false}
                canFilter
                onFilterChange={noop}
                onColumnSearchChange={noop}
                onClearFilter={noop}
            />
        );

        fireEvent.click(screen.getByRole('button', { name: /Status/ }));
        expect(container.querySelector('[data-open="true"]')).not.toBeNull();

        fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /Draft/ }));
        expect(container.querySelector('[data-open="true"]')).not.toBeNull();
    });
});

describe('DataTableToolbar narrow-viewport behavior', () => {
    it('keeps the global search input visible on narrow viewports', () => {
        render(
            <DataTableToolbar
                search=""
                onSearchChange={vi.fn()}
                isFiltered={false}
            />
        );

        expect(screen.getByLabelText('Global search')).toBeInTheDocument();
        expect(screen.getByPlaceholderText('Search...')).toBeInTheDocument();
    });

    it('wraps search and custom toolbar content predictably instead of forcing horizontal overflow', () => {
        render(
            <DataTableToolbar
                search=""
                onSearchChange={vi.fn()}
                isFiltered={false}
            >
                <button>Custom action</button>
            </DataTableToolbar>
        );

        const search = screen.getByLabelText('Global search');

        const container = search.parentElement;
        expect(container).toHaveClass('flex-wrap');
        expect(container).toContainElement(screen.getByRole('button', { name: 'Custom action' }));
    });
});
