import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useDataTable } from './use-data-table';
import { DataTableToolbar } from './data-table-toolbar';

vi.mock('@inertiajs/react', () => ({
    router: {
        visit: vi.fn(),
    },
    usePage: () => ({ props: {} }),
}));

vi.mock('@tanstack/react-table', () => ({
    createColumnHelper: () => ({
        accessor: (key: unknown, options: Record<string, unknown>) => ({
            ...options,
            id: options.id ?? 'column',
            accessorFn: typeof key === 'function' ? key : undefined,
        }),
    }),
    flexRender: (render: (props: unknown) => React.ReactNode, propsArg: unknown) => render?.(propsArg) ?? null,
    tableFeatures: (features: Record<string, unknown>) => features,
    columnFilteringFeature: {},
    columnVisibilityFeature: {},
    globalFilteringFeature: {},
    rowPaginationFeature: {},
    rowSelectionFeature: {},
    rowSortingFeature: {},
    metaHelper: () => ({}),
    useTable: (options: Record<string, unknown>) => {
        const data: Array<Record<string, unknown>> = options.data ?? [];
        const getRowId = options.getRowId ?? ((_row: unknown, index: number) => String(index));
        const rows = data.map((row, index) => {
            const rowId = getRowId(row, index);
            return {
                id: rowId,
                original: row,
                index,
                getIsSelected: () => {
                    const rowSelection = (options.state?.rowSelection ?? {}) as Record<string, boolean>;
                    return !!rowSelection[rowId];
                },
            };
        });
        return {
            ...options,
            getHeaderGroups: () => [],
            getRowModel: () => ({ rows }),
            getAllLeafColumns: () => options.columns ?? [],
            state: options.state ?? {},
            setState: vi.fn(),
        };
    },
}));

// Local test-only mock of the dropdown-menu shim. The real shim's
// DropdownMenuTrigger does not toggle `open`, so the menu would never render
// its radio items without this mock. Mirrors the approach in
// data-table.test.tsx: clicking the trigger toggles the controlled `open`
// state, and radio items derive `aria-checked` from the shared group value.
vi.mock('@/components/ui/dropdown-menu', () => {
    const DropdownMenuContext = React.createContext<{
        open: boolean;
        onOpenChange: ((open: boolean) => void) | undefined;
    }>({ open: false, onOpenChange: undefined });

    const DropdownMenuRadioGroupContext = React.createContext<{
        value: string | undefined;
        onValueChange: ((value: string) => void) | undefined;
    }>({ value: undefined, onValueChange: undefined });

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
                <div data-open={open} {...props}>{children}</div>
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
        DropdownMenuItem: ({
            children,
            onSelect,
            ...props
        }: {
            children?: React.ReactNode;
            onSelect?: (event: Event) => void;
        } & Omit<React.HTMLAttributes<HTMLDivElement>, 'children'>) => (
            <div
                {...props}
                role="menuitem"
                onClick={(event: React.MouseEvent) => {
                    props.onClick?.(event);
                    onSelect?.(new Event('select', { bubbles: true, cancelable: false }));
                }}
            >
                {children}
            </div>
        ),
        DropdownMenuLabel: ({ children, ...props }: { children?: React.ReactNode } & Omit<React.HTMLAttributes<HTMLDivElement>, 'children'>) => (
            <div {...props}>{children}</div>
        ),
        DropdownMenuCheckboxItem: ({
            children,
            checked = false,
            onCheckedChange,
            ...props
        }: {
            children?: React.ReactNode;
            checked?: boolean;
            onCheckedChange?: (checked: boolean) => void;
        } & Omit<React.HTMLAttributes<HTMLDivElement>, 'children'>) => (
            <div
                {...props}
                role="menuitemcheckbox"
                aria-checked={checked}
                onClick={(event: React.MouseEvent) => {
                    props.onClick?.(event);
                    onCheckedChange?.(!checked);
                }}
            >
                {children}
            </div>
        ),
        DropdownMenuRadioGroup: ({
            children,
            value,
            onValueChange,
            ...props
        }: {
            children?: React.ReactNode;
            value?: string;
            onValueChange?: (value: string) => void;
        } & Omit<React.HTMLAttributes<HTMLDivElement>, 'children'>) => (
            <DropdownMenuRadioGroupContext.Provider value={{ value, onValueChange }}>
                <div {...props} role="group" aria-orientation="vertical">{children}</div>
            </DropdownMenuRadioGroupContext.Provider>
        ),
        DropdownMenuRadioItem: ({
            children,
            value,
            onCheckedChange,
            ...props
        }: {
            children?: React.ReactNode;
            value: string;
            onCheckedChange?: (checked: boolean) => void;
        } & Omit<React.HTMLAttributes<HTMLDivElement>, 'children'>) => {
            const ctx = React.useContext(DropdownMenuRadioGroupContext);
            const checked = ctx.value === value;
            return (
                <div
                    {...props}
                    role="menuitemradio"
                    aria-checked={checked}
                    onClick={(event: React.MouseEvent) => {
                        props.onClick?.(event);
                        onCheckedChange?.(!checked);
                        ctx.onValueChange?.(value);
                    }}
                >
                    {children}
                </div>
            );
        },
    };
});

Object.defineProperty(global, 'location', {
    value: {
        pathname: '/',
        search: '',
        href: 'http://localhost/',
        origin: 'http://localhost',
        protocol: 'http:',
        host: 'localhost',
        hostname: 'localhost',
        port: '',
    },
    writable: true,
});

const { router } = await import('@inertiajs/react');

function createMockData(overrides: Record<string, unknown> = {}) {
    return {
        data: [],
        meta: {
            current_page: 1,
            per_page: 25,
            from: 1,
            to: 10,
            total: 10,
            last_page: 1,
        },
        query: {
            page: 1,
            per_page: 25,
            search: '',
            sort: [],
            searches: [],
            filters: [],
        },
        columns: [
            { name: 'name', label: 'Name', sortable: true, searchable: true, filterable: false, hidden: false },
            { name: 'email', label: 'Email', sortable: true, searchable: true, filterable: false, hidden: false },
            { name: 'status', label: 'Status', sortable: true, searchable: false, filterable: true, hidden: false },
        ],
        config: {
            debounce: 300,
            per_page_options: [10, 25, 50, 100],
        },
        ...overrides,
    };
}

/** Reads the column definitions that were handed to the table. */
function capturedColumns(result: ReturnType<typeof useDataTable>) {
    return (result.table as unknown as { columns: Array<Record<string, unknown>> }).columns;
}

describe('useDataTable', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
        global.location.search = '';
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('initializes state from initial data', () => {
        const initialData = createMockData({
            query: {
                page: 2,
                per_page: 10,
                search: 'test',
                sort: [{ column: 'name', direction: 'desc' }],
                searches: [{ column: 'email', value: 'example' }],
                filters: [{ column: 'status', value: 'active' }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        expect(capturedResult).not.toBeNull();
        expect(capturedResult!.state.page).toBe(2);
        expect(capturedResult!.state.perPage).toBe(10);
        expect(capturedResult!.state.search).toBe('test');
        expect(capturedResult!.state.sort).toEqual([{ column: 'name', direction: 'desc' }]);
        expect(capturedResult!.state.searches).toEqual({ email: 'example' });
        expect(capturedResult!.state.filters).toEqual({ status: 'active' });
        expect(capturedResult!.table.state.sorting).toEqual([{ id: 'name', desc: true }]);
        expect(capturedResult!.table.state.pagination.pageSize).toBe(10);
    });

    it('handles page change and triggers Inertia visit with correct URL', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handlePageChange(2));

        expect(router.visit).toHaveBeenCalledWith(
            '/?page=2',
            expect.objectContaining({ only: ['data'] })
        );
    });

    it('visits the configured relative endpoint URL instead of the current page', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData, url: '/users' });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handlePageChange(2));

        expect(router.visit).toHaveBeenCalledWith(
            expect.stringContaining('per_page=25'),
            expect.objectContaining({ only: ['data'] })
        );
        expect(router.visit).toHaveBeenCalledWith(
            expect.stringContaining('page=2'),
            expect.objectContaining({ only: ['data'] })
        );
    });

    it('visits the configured absolute endpoint URL', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData, url: 'https://example.com/users' });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handlePageChange(2));

        expect(router.visit).toHaveBeenCalledWith(
            expect.stringContaining('per_page=25'),
            expect.objectContaining({ only: ['data'] })
        );
        expect(router.visit).toHaveBeenCalledWith(
            expect.stringContaining('page=2'),
            expect.objectContaining({ only: ['data'] })
        );
    });

    it('preserves query parameters already present on the configured URL', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData, url: '/users?filters%5Bstatus%5D=active' });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleSearchChange('test'));

        vi.advanceTimersByTime(300);

        expect(router.visit).toHaveBeenCalledWith(
            expect.stringContaining('filters%5Bstatus%5D=active'),
            expect.any(Object)
        );
        expect(router.visit).toHaveBeenCalledWith(
            expect.stringContaining('search=test'),
            expect.any(Object)
        );
        expect(router.visit).toHaveBeenCalledWith(
            expect.stringContaining('page=1'),
            expect.any(Object)
        );
        expect(router.visit).toHaveBeenCalledWith(
            expect.stringContaining('per_page=25'),
            expect.any(Object)
        );
    });

    it('overrides query parameters already present on the configured URL', () => {
        const initialData = createMockData({
            query: { ...createMockData().query, page: 3 },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData, url: '/users?page=3&per_page=50' });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handlePageChange(2));

        expect(router.visit).toHaveBeenCalledWith(
            '/users?per_page=50&page=2',
            expect.objectContaining({ only: ['data'] })
        );
    });

    it('retains a search across pagination visits to the same endpoint', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData, url: '/users' });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleSearchChange('alice'));
        vi.advanceTimersByTime(300);

        expect(router.visit).toHaveBeenLastCalledWith(
            expect.stringContaining('search=alice'),
            expect.any(Object)
        );
        expect(router.visit).toHaveBeenLastCalledWith(
            expect.stringContaining('page=1'),
            expect.any(Object)
        );
        expect(router.visit).toHaveBeenLastCalledWith(
            expect.stringContaining('per_page=25'),
            expect.any(Object)
        );

        act(() => capturedResult!.handlePageChange(2));

        expect(router.visit).toHaveBeenLastCalledWith(
            expect.stringContaining('search=alice'),
            expect.objectContaining({ only: ['data'] })
        );
        expect(router.visit).toHaveBeenLastCalledWith(
            expect.stringContaining('page=2'),
            expect.objectContaining({ only: ['data'] })
        );
        expect(router.visit).toHaveBeenLastCalledWith(
            expect.stringContaining('per_page=25'),
            expect.objectContaining({ only: ['data'] })
        );
    });

    it('keeps a cleared filter cleared across pagination visits to the same endpoint', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({
                data: initialData,
                url: '/users?filters%5Bstatus%5D=active',
            });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('status', ''));
        vi.advanceTimersByTime(300);

        expect(router.visit).toHaveBeenLastCalledWith(
            expect.stringContaining('page=1'),
            expect.any(Object)
        );
        expect(router.visit).toHaveBeenLastCalledWith(
            expect.stringContaining('per_page=25'),
            expect.any(Object)
        );

        act(() => capturedResult!.handlePageChange(2));

        expect(router.visit).toHaveBeenLastCalledWith(
            expect.stringContaining('page=2'),
            expect.objectContaining({ only: ['data'] })
        );
        expect(router.visit).toHaveBeenLastCalledWith(
            expect.stringContaining('per_page=25'),
            expect.objectContaining({ only: ['data'] })
        );
    });

    it('handles per page change and triggers Inertia visit with correct URL', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handlePerPageChange(50));

        expect(router.visit).toHaveBeenCalledWith(
            '/?per_page=50&page=1',
            expect.any(Object)
        );
    });

    it('handles sort change and triggers Inertia visit with correct URL', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleSortChange([{ id: 'name', desc: true }]));

        expect(router.visit).toHaveBeenCalledWith(
            '/?sort=-name',
            expect.any(Object)
        );
    });

    it('handles search change with debounce', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleSearchChange('john'));

        // Should not immediately call router.visit due to debounce
        expect(router.visit).not.toHaveBeenCalled();

        vi.advanceTimersByTime(300);

        expect(router.visit).toHaveBeenCalledWith(
            '/?search=john&page=1',
            expect.any(Object)
        );
    });

    it('handles column search change with debounce', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleColumnSearchChange('name', 'john'));

        vi.advanceTimersByTime(300);

        expect(router.visit).toHaveBeenCalledWith(
            '/?searches%5Bname%5D=john&page=1',
            expect.any(Object)
        );
    });

    it('handles filter change with debounce', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('status', 'active'));

        expect(router.visit).not.toHaveBeenCalled();

        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith(
            '/?filters%5Bstatus%5D=active&page=1',
            expect.any(Object)
        );
    });

    it('clears column search when value is empty', () => {
        const initialData = createMockData({
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [{ column: 'name', value: 'john' }],
                filters: [],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleColumnSearchChange('name', ''));

        vi.advanceTimersByTime(300);

        // When value is empty, the parameter is deleted from URL
        expect(router.visit).toHaveBeenCalledWith(
            '/?page=1',
            expect.any(Object)
        );
    });

    it('clears filter when value is empty', () => {
        const initialData = createMockData({
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'status', value: 'active' }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('status', ''));

        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith(
            '/?page=1',
            expect.any(Object)
        );
    });

    it('uses custom dataPropName for partial reload', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData, dataPropName: 'users' });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handlePageChange(2));

        expect(router.visit).toHaveBeenCalledWith(
            '/?page=2',
            expect.objectContaining({ only: ['users'] })
        );
    });

    it('handles filter change with boolean value', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('is_admin', true));

        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith(
            '/?filters%5Bis_admin%5D=true&page=1',
            expect.any(Object)
        );
    });

    it('handles filter change with false boolean value', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('is_admin', false));

        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith(
            '/?filters%5Bis_admin%5D=false&page=1',
            expect.any(Object)
        );
    });

    it('handles multiple filters', () => {
        const initialData = createMockData({
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'status', value: 'active' }],
            },
        });

        // Set initial URL to match initial data
        global.location.search = '?filters%5Bstatus%5D=active';

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('is_admin', true));

        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith(
            '/?filters%5Bstatus%5D=active&filters%5Bis_admin%5D=true&page=1',
            expect.any(Object)
        );
    });

    it('sends array filter values as repeated filters[col][] params', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('status', ['active', 'inactive']));

        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith(
            '/?filters%5Bstatus%5D%5B%5D=active&filters%5Bstatus%5D%5B%5D=inactive&page=1',
            expect.any(Object)
        );
    });

    it('clears an array filter that arrived as repeated filters[col][] params', () => {
        const initialData = createMockData({
            query: {
                page: 2,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'status', value: ['active', 'inactive'] }],
            },
        });

        global.location.search = '?filters%5Bstatus%5D%5B%5D=active&filters%5Bstatus%5D%5B%5D=inactive&page=2';

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('status', ''));

        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith(
            '/?page=1',
            expect.any(Object)
        );
    });

    it('replaces a scalar filter with an array filter, removing the scalar form', () => {
        const initialData = createMockData({
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'status', value: 'active' }],
            },
        });

        global.location.search = '?filters%5Bstatus%5D=active';

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('status', ['active', 'inactive']));

        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith(
            '/?filters%5Bstatus%5D%5B%5D=active&filters%5Bstatus%5D%5B%5D=inactive&page=1',
            expect.any(Object)
        );
    });

    it('replaces an array filter with a scalar filter, removing the array form', () => {
        const initialData = createMockData({
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'status', value: ['active', 'inactive'] }],
            },
        });

        global.location.search = '?filters%5Bstatus%5D%5B%5D=active&filters%5Bstatus%5D%5B%5D=inactive&page=1';

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('status', 'active'));

        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith(
            '/?filters%5Bstatus%5D=active&page=1',
            expect.any(Object)
        );
    });

    it('sends multi_select filter values as repeated filters[col][] params', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('status', ['draft', 'published']));

        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith(
            '/?filters%5Bstatus%5D%5B%5D=draft&filters%5Bstatus%5D%5B%5D=published&page=1',
            expect.any(Object)
        );
    });

    it('clears a multi_select filter so no repeated filters[col][] params remain', () => {
        const initialData = createMockData({
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'status', value: ['draft', 'published'] }],
            },
        });

        global.location.search = '?filters%5Bstatus%5D%5B%5D=draft&filters%5Bstatus%5D%5B%5D=published&page=1';

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('status', []));

        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith('/?page=1', expect.any(Object));
    });

    it('restores multi_select filter values from server query', () => {
        const initialData = createMockData({
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'status', value: ['draft', 'published'] }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        expect(capturedResult!.state.filters).toEqual({ status: ['draft', 'published'] });
    });

    it('retains multi_select selection after server-response synchronization', () => {
        const initialData = createMockData({
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'status', value: ['draft'] }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = ({ data }: { data: typeof initialData }) => {
            const result = useDataTable({ data });
            capturedResult = result;
            return null;
        };
        const { rerender } = render(<TestWrapper data={initialData} />);

        rerender(
            <TestWrapper
                data={{
                    ...initialData,
                    query: {
                        ...initialData.query,
                        filters: [{ column: 'status', value: ['draft', 'published'] }],
                    },
                }}
            />
        );

        expect(capturedResult!.state.filters).toEqual({ status: ['draft', 'published'] });
    });

    it('matches numeric option values against string query values', () => {
        const numericOptions = [
            { value: 1, label: 'One' },
            { value: 2, label: 'Two' },
            { value: 3, label: 'Three' },
        ];
        const initialData = createMockData({
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'status', value: ['1', '2'] }],
            },
            columns: [
                {
                    name: 'status',
                    label: 'Status',
                    sortable: true,
                    searchable: false,
                    filterable: true,
                    hidden: false,
                    filter_type: 'multi_select',
                    filter_options: numericOptions,
                },
            ],
        });

        global.location.search = '?filters%5Bstatus%5D%5B%5D=1&filters%5Bstatus%5D%5B%5D=2&page=1';

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const table = {
            getAllLeafColumns: () => [
                {
                    id: 'status',
                    columnDef: {
                        meta: {
                            filter_type: 'multi_select',
                            filterable: true,
                            searchable: false,
                            filter_options: numericOptions,
                        },
                        header: 'Status',
                    },
                    getIsVisible: () => true,
                    toggleVisibility: () => {},
                },
            ],
        };
        const TestWrapper = ({ data }: { data: typeof initialData }) => {
            const result = useDataTable({ data });
            capturedResult = result;
            return (
                <DataTableToolbar
                    table={table as unknown as ReturnType<typeof useDataTable>['table']}
                    search={result.state.search}
                    onSearchChange={result.handleSearchChange}
                    filters={result.state.filters}
                    onFilterChange={result.handleFilterChange}
                />
            );
        };
        const { rerender } = render(<TestWrapper data={initialData} />);

        expect(capturedResult!.state.filters).toEqual({ status: ['1', '2'] });

        fireEvent.click(screen.getByRole('button', { name: /^Status/ }));
        expect(screen.getByRole('menuitemcheckbox', { name: 'One' })).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('menuitemcheckbox', { name: 'Two' })).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('menuitemcheckbox', { name: 'Three' })).toHaveAttribute('aria-checked', 'false');

        // Server synchronization echoing string query values preserves all checked options.
        rerender(
            <TestWrapper
                data={{
                    ...initialData,
                    query: {
                        ...initialData.query,
                        filters: [{ column: 'status', value: ['1', '2'] }],
                    },
                }}
            />
        );

        expect(capturedResult!.state.filters).toEqual({ status: ['1', '2'] });
        expect(screen.getByRole('menuitemcheckbox', { name: 'One' })).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('menuitemcheckbox', { name: 'Two' })).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('menuitemcheckbox', { name: 'Three' })).toHaveAttribute('aria-checked', 'false');

        // Selecting a third numeric option preserves the restored string selections.
        fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Three' }));
        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith(
            '/?filters%5Bstatus%5D%5B%5D=1&filters%5Bstatus%5D%5B%5D=2&filters%5Bstatus%5D%5B%5D=3&page=1',
            expect.any(Object)
        );
    });

    it('restores multi_select selection on browser back and forward navigation', () => {
        const statusOptions = [
            { value: 'draft', label: 'Draft' },
            { value: 'published', label: 'Published' },
            { value: 'archived', label: 'Archived' },
        ];
        const makeData = (filters: Array<{ column: string; value: string[] }>) =>
            createMockData({
                query: {
                    page: 1,
                    per_page: 25,
                    search: '',
                    sort: [],
                    searches: [],
                    filters,
                },
                columns: [
                    {
                        name: 'status',
                        label: 'Status',
                        sortable: true,
                        searchable: false,
                        filterable: true,
                        hidden: false,
                        filter_type: 'multi_select',
                        filter_options: statusOptions,
                    },
                ],
            });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const table = {
            getAllLeafColumns: () => [
                {
                    id: 'status',
                    columnDef: {
                        meta: {
                            filter_type: 'multi_select',
                            filterable: true,
                            searchable: false,
                            filter_options: statusOptions,
                        },
                        header: 'Status',
                    },
                    getIsVisible: () => true,
                    toggleVisibility: () => {},
                },
            ],
        };
        const TestWrapper = ({ data }: { data: ReturnType<typeof makeData> }) => {
            const result = useDataTable({ data });
            capturedResult = result;
            return (
                <DataTableToolbar
                    table={table as unknown as ReturnType<typeof useDataTable>['table']}
                    search={result.state.search}
                    onSearchChange={result.handleSearchChange}
                    filters={result.state.filters}
                    onFilterChange={result.handleFilterChange}
                />
            );
        };

        const initialData = makeData([]);
        const { rerender } = render(<TestWrapper data={initialData} />);

        // 1. Select multiple options (draft, published).
        fireEvent.click(screen.getByRole('button', { name: /^Status/ }));
        fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Draft' }));
        fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Published' }));
        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenLastCalledWith(
            '/?filters%5Bstatus%5D%5B%5D=draft&filters%5Bstatus%5D%5B%5D=published&page=1',
            expect.any(Object)
        );

        const firstSelectionData = makeData([{ column: 'status', value: ['draft', 'published'] }]);
        global.location.search = '?filters%5Bstatus%5D%5B%5D=draft&filters%5Bstatus%5D%5B%5D=published&page=1';
        rerender(<TestWrapper data={firstSelectionData} />);

        expect(capturedResult!.state.filters).toEqual({ status: ['draft', 'published'] });
        expect(screen.getByRole('menuitemcheckbox', { name: 'Draft' })).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('menuitemcheckbox', { name: 'Published' })).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('menuitemcheckbox', { name: 'Archived' })).toHaveAttribute('aria-checked', 'false');

        // 2. Change the selection to (draft, archived).
        fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Published' }));
        fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Archived' }));
        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenLastCalledWith(
            '/?filters%5Bstatus%5D%5B%5D=draft&filters%5Bstatus%5D%5B%5D=archived&page=1',
            expect.any(Object)
        );

        const secondSelectionData = makeData([{ column: 'status', value: ['draft', 'archived'] }]);
        global.location.search = '?filters%5Bstatus%5D%5B%5D=draft&filters%5Bstatus%5D%5B%5D=archived&page=1';
        rerender(<TestWrapper data={secondSelectionData} />);

        expect(capturedResult!.state.filters).toEqual({ status: ['draft', 'archived'] });
        expect(screen.getByRole('menuitemcheckbox', { name: 'Draft' })).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('menuitemcheckbox', { name: 'Published' })).toHaveAttribute('aria-checked', 'false');
        expect(screen.getByRole('menuitemcheckbox', { name: 'Archived' })).toHaveAttribute('aria-checked', 'true');

        // 3. Navigate backward: Inertia restores the previous history entry's props & URL.
        global.location.search = '?filters%5Bstatus%5D%5B%5D=draft&filters%5Bstatus%5D%5B%5D=published&page=1';
        rerender(<TestWrapper data={firstSelectionData} />);

        // 4. Verify the previous selection is restored.
        expect(capturedResult!.state.filters).toEqual({ status: ['draft', 'published'] });
        expect(screen.getByRole('menuitemcheckbox', { name: 'Draft' })).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('menuitemcheckbox', { name: 'Published' })).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('menuitemcheckbox', { name: 'Archived' })).toHaveAttribute('aria-checked', 'false');

        // 5. Navigate forward: Inertia restores the newer history entry's props & URL.
        global.location.search = '?filters%5Bstatus%5D%5B%5D=draft&filters%5Bstatus%5D%5B%5D=archived&page=1';
        rerender(<TestWrapper data={secondSelectionData} />);

        // 6. Verify the newer selection is restored.
        expect(capturedResult!.state.filters).toEqual({ status: ['draft', 'archived'] });
        expect(screen.getByRole('menuitemcheckbox', { name: 'Draft' })).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('menuitemcheckbox', { name: 'Published' })).toHaveAttribute('aria-checked', 'false');
        expect(screen.getByRole('menuitemcheckbox', { name: 'Archived' })).toHaveAttribute('aria-checked', 'true');
    });

    it('updates existing filter value', () => {
        const initialData = createMockData({
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'status', value: 'active' }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('status', 'inactive'));

        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith(
            '/?filters%5Bstatus%5D=inactive&page=1',
            expect.any(Object)
        );
    });

    it('clears filter when value is null', () => {
        const initialData = createMockData({
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'status', value: 'active' }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('status', null));

        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith(
            '/?page=1',
            expect.any(Object)
        );
    });

    it('clears filter when value is undefined', () => {
        const initialData = createMockData({
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'status', value: 'active' }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('status', undefined));

        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith(
            '/?page=1',
            expect.any(Object)
        );
    });

    it('resets page to 1 when filter changes', () => {
        const initialData = createMockData({
            query: {
                page: 3,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('status', 'active'));

        expect(router.visit).not.toHaveBeenCalled();

        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith(
            '/?filters%5Bstatus%5D=active&page=1',
            expect.any(Object)
        );
    });

    it('initializes state with multiple filters', () => {
        const initialData = createMockData({
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [
                    { column: 'status', value: 'active' },
                    { column: 'is_admin', value: true },
                    { column: 'role', value: 'admin' },
                ],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        expect(capturedResult).not.toBeNull();
        expect(capturedResult!.state.filters).toEqual({
            status: 'active',
            is_admin: true,
            role: 'admin',
        });
    });

    it('handles filter with special characters in value', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('name', 'john*doe'));

        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith(
            '/?filters%5Bname%5D=john*doe&page=1',
            expect.any(Object)
        );
    });

    it('debounced search: rapid typing schedules only the latest value', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => {
            capturedResult!.handleSearchChange('j');
            capturedResult!.handleSearchChange('jo');
            capturedResult!.handleSearchChange('joh');
            capturedResult!.handleSearchChange('john');
        });

        vi.advanceTimersByTime(300);

        expect(router.visit).toHaveBeenCalledTimes(1);
        expect(router.visit).toHaveBeenCalledWith(
            '/?search=john&page=1',
            expect.any(Object)
        );
    });

    it('debounced column search: rapid typing schedules only the latest value', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => {
            capturedResult!.handleColumnSearchChange('name', 'j');
            capturedResult!.handleColumnSearchChange('name', 'jo');
            capturedResult!.handleColumnSearchChange('name', 'joh');
            capturedResult!.handleColumnSearchChange('name', 'john');
        });

        vi.advanceTimersByTime(300);

        expect(router.visit).toHaveBeenCalledTimes(1);
        expect(router.visit).toHaveBeenCalledWith(
            '/?searches%5Bname%5D=john&page=1',
            expect.any(Object)
        );
    });

    it('typing again before previous timeout does not cancel final request', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleSearchChange('a'));
        vi.advanceTimersByTime(100);

        act(() => capturedResult!.handleSearchChange('ab'));
        vi.advanceTimersByTime(100);

        act(() => capturedResult!.handleSearchChange('abc'));
        vi.advanceTimersByTime(100);

        act(() => capturedResult!.handleSearchChange('abcd'));
        vi.advanceTimersByTime(300);

        expect(router.visit).toHaveBeenCalledTimes(1);
        expect(router.visit).toHaveBeenCalledWith(
            '/?search=abcd&page=1',
            expect.any(Object)
        );
    });

    it('global search and column searches maintain independent pending timers', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => {
            capturedResult!.handleSearchChange('global');
            capturedResult!.handleColumnSearchChange('name', 'column1');
            capturedResult!.handleColumnSearchChange('email', 'column2');
        });

        vi.advanceTimersByTime(300);

        expect(router.visit).toHaveBeenCalledTimes(3);
        const calls = (router.visit as ReturnType<typeof vi.fn>).mock.calls;
        expect(calls.map(c => c[0])).toEqual(
            expect.arrayContaining([
                '/?search=global&page=1',
                '/?searches%5Bname%5D=column1&page=1',
                '/?searches%5Bemail%5D=column2&page=1',
            ])
        );
    });

    it('unmounting the hook clears pending timers', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        const { unmount } = render(<TestWrapper />);

        act(() => capturedResult!.handleSearchChange('test'));

        unmount();

        vi.advanceTimersByTime(300);

        expect(router.visit).not.toHaveBeenCalled();
    });

    it('clearing a search removes its parameter from URL', () => {
        const initialData = createMockData({
            query: {
                page: 1,
                per_page: 25,
                search: 'existing',
                sort: [],
                searches: [{ column: 'name', value: 'john' }],
                filters: [],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleSearchChange(''));

        vi.advanceTimersByTime(300);

        expect(router.visit).toHaveBeenCalledWith(
            '/?page=1',
            expect.any(Object)
        );
    });

    it('search updates reset pagination to page 1', () => {
        const initialData = createMockData({
            query: {
                page: 3,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleSearchChange('test'));

        vi.advanceTimersByTime(300);

        expect(router.visit).toHaveBeenCalledWith(
            '/?search=test&page=1',
            expect.any(Object)
        );
    });

    it('existing filters, sorting, pagination-size parameters, and unrelated query parameters are preserved', () => {
        const initialData = createMockData({
            query: {
                page: 2,
                per_page: 50,
                search: '',
                sort: [{ column: 'name', direction: 'asc' }],
                searches: [],
                filters: [{ column: 'status', value: 'active' }],
            },
        });

        global.location.search = '?page=2&per_page=50&sort=name&filters%5Bstatus%5D=active&custom=preserve';

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleSearchChange('test'));

        vi.advanceTimersByTime(300);

        expect(router.visit).toHaveBeenCalledWith(
            expect.stringContaining('page=1'),
            expect.any(Object)
        );
        expect(router.visit).toHaveBeenCalledWith(
            expect.stringContaining('per_page=50'),
            expect.any(Object)
        );
        expect(router.visit).toHaveBeenCalledWith(
            expect.stringContaining('sort=name'),
            expect.any(Object)
        );
        expect(router.visit).toHaveBeenCalledWith(
            expect.stringContaining('filters%5Bstatus%5D=active'),
            expect.any(Object)
        );
        expect(router.visit).toHaveBeenCalledWith(
            expect.stringContaining('custom=preserve'),
            expect.any(Object)
        );
        expect(router.visit).toHaveBeenCalledWith(
            expect.stringContaining('search=test'),
            expect.any(Object)
        );
    });

    it('changing dataPropName continues to target the correct Inertia prop', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData, dataPropName: 'users' });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleSearchChange('test'));

        vi.advanceTimersByTime(300);

        expect(router.visit).toHaveBeenCalledWith(
            '/?search=test&page=1',
            expect.objectContaining({ only: ['users'] })
        );
    });

    it('initializes text filter input with currentFilterValue from server', () => {
        const initialData = createMockData({
            columns: [
                { name: 'name', label: 'Name', sortable: true, searchable: true, filterable: true, filter_type: 'text', filter_options: [], hidden: false },
                { name: 'email', label: 'Email', sortable: true, searchable: true, filterable: false, hidden: false },
            ],
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'name', value: 'john' }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        expect(capturedResult!.state.filters).toEqual({ name: 'john' });
    });

    it('clears text filter input when filter is cleared via server response', () => {
        const initialData = createMockData({
            columns: [
                { name: 'name', label: 'Name', sortable: true, searchable: true, filterable: true, filter_type: 'text', filter_options: [], hidden: false },
            ],
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'name', value: 'john' }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        expect(capturedResult!.state.filters).toEqual({ name: 'john' });

        act(() => capturedResult!.handleFilterChange('name', ''));

        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenCalledWith(
            '/?page=1',
            expect.any(Object)
        );
    });

    it('updates text filter input when server provides new filter value', () => {
        const initialData = createMockData({
            columns: [
                { name: 'name', label: 'Name', sortable: true, searchable: true, filterable: true, filter_type: 'text', filter_options: [], hidden: false },
            ],
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'name', value: 'initial' }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = ({ data }: { data: typeof initialData }) => {
            const result = useDataTable({ data });
            capturedResult = result;
            return null;
        };
        const { rerender } = render(<TestWrapper data={initialData} />);

        expect(capturedResult!.state.filters).toEqual({ name: 'initial' });

        const updatedData = {
            ...initialData,
            query: {
                ...initialData.query,
                filters: [{ column: 'name', value: 'updated' }],
            },
        };
        rerender(<TestWrapper data={updatedData} />);

        expect(capturedResult!.state.filters).toEqual({ name: 'updated' });
    });

    it('clears text filter input when server removes filter', () => {
        const initialData = createMockData({
            columns: [
                { name: 'name', label: 'Name', sortable: true, searchable: true, filterable: true, filter_type: 'text', filter_options: [], hidden: false },
            ],
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'name', value: 'initial' }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = ({ data }: { data: typeof initialData }) => {
            const result = useDataTable({ data });
            capturedResult = result;
            return null;
        };
        const { rerender } = render(<TestWrapper data={initialData} />);

        expect(capturedResult!.state.filters).toEqual({ name: 'initial' });

        const updatedData = {
            ...initialData,
            query: {
                ...initialData.query,
                filters: [],
            },
        };
        rerender(<TestWrapper data={updatedData} />);

        expect(capturedResult!.state.filters).toEqual({});
    });

    it('select filter retains expected value', () => {
        const initialData = createMockData({
            columns: [
                { name: 'status', label: 'Status', sortable: true, searchable: false, filterable: true, filter_type: 'select', filter_options: [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }], hidden: false },
            ],
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'status', value: 'active' }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        expect(capturedResult!.state.filters).toEqual({ status: 'active' });
    });

    it('boolean filter retains expected value', () => {
        const initialData = createMockData({
            columns: [
                { name: 'is_admin', label: 'Is Admin', sortable: true, searchable: false, filterable: true, filter_type: 'boolean', filter_options: [], hidden: false },
            ],
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'is_admin', value: true }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        expect(capturedResult!.state.filters).toEqual({ is_admin: true });
    });

    it('restores boolean filter with string "true" from server query', () => {
        const initialData = createMockData({
            columns: [
                { name: 'is_admin', label: 'Is Admin', sortable: true, searchable: false, filterable: true, filter_type: 'boolean', filter_options: [], hidden: false },
            ],
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'is_admin', value: 'true' }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        expect(capturedResult!.state.filters).toEqual({ is_admin: 'true' });
    });

    it('restores boolean filter with string "false" from server query', () => {
        const initialData = createMockData({
            columns: [
                { name: 'is_admin', label: 'Is Admin', sortable: true, searchable: false, filterable: true, filter_type: 'boolean', filter_options: [], hidden: false },
            ],
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'is_admin', value: 'false' }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        expect(capturedResult!.state.filters).toEqual({ is_admin: 'false' });
    });

    it('keeps boolean filter selection after server-response synchronization', () => {
        const initialData = createMockData({
            columns: [
                { name: 'is_admin', label: 'Is Admin', sortable: true, searchable: false, filterable: true, filter_type: 'boolean', filter_options: [], hidden: false },
            ],
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'is_admin', value: 'true' }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = ({ data }: { data: typeof initialData }) => {
            const result = useDataTable({ data });
            capturedResult = result;
            return null;
        };
        const { rerender } = render(<TestWrapper data={initialData} />);

        expect(capturedResult!.state.filters).toEqual({ is_admin: 'true' });

        // Simulate a server response that toggles the boolean filter to "false".
        const updatedData = {
            ...initialData,
            query: {
                ...initialData.query,
                filters: [{ column: 'is_admin', value: 'false' }],
            },
        };
        rerender(<TestWrapper data={updatedData} />);

        expect(capturedResult!.state.filters).toEqual({ is_admin: 'false' });
    });

    it('preserves existing boolean-valued behavior after server response', () => {
        const initialData = createMockData({
            columns: [
                { name: 'is_admin', label: 'Is Admin', sortable: true, searchable: false, filterable: true, filter_type: 'boolean', filter_options: [], hidden: false },
            ],
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'is_admin', value: true }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = ({ data }: { data: typeof initialData }) => {
            const result = useDataTable({ data });
            capturedResult = result;
            return null;
        };
        const { rerender } = render(<TestWrapper data={initialData} />);

        expect(capturedResult!.state.filters).toEqual({ is_admin: true });

        const updatedData = {
            ...initialData,
            query: {
                ...initialData.query,
                filters: [{ column: 'is_admin', value: false }],
            },
        };
        rerender(<TestWrapper data={updatedData} />);

        expect(capturedResult!.state.filters).toEqual({ is_admin: false });
    });

    it('renders Yes/No selection from restored filter and keeps it after server response', () => {
        const initialData = createMockData({
            columns: [
                { name: 'is_admin', label: 'Is Admin', sortable: true, searchable: false, filterable: true, filter_type: 'boolean', filter_options: [], hidden: false },
            ],
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'is_admin', value: 'true' }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        // Mock table supplying column metadata to the toolbar; the hook drives
        // the filter state that the toolbar renders.
        const table = {
            getAllLeafColumns: () => [
                {
                    id: 'is_admin',
                    columnDef: {
                        meta: { filter_type: 'boolean', filterable: true, searchable: false },
                        header: 'Is Admin',
                    },
                    getIsVisible: () => true,
                    toggleVisibility: () => {},
                },
            ],
        };
        const TestWrapper = ({ data }: { data: typeof initialData }) => {
            const result = useDataTable({ data });
            capturedResult = result;
            return (
                <DataTableToolbar
                    table={table as unknown as ReturnType<typeof useDataTable>['table']}
                    search={result.state.search}
                    onSearchChange={result.handleSearchChange}
                    filters={result.state.filters}
                    onFilterChange={result.handleFilterChange}
                />
            );
        };
        const { rerender } = render(<TestWrapper data={initialData} />);

        // Restored from the server response: hook state drives the toolbar chip.
        expect(capturedResult!.state.filters).toEqual({ is_admin: 'true' });

        // Open the filter menu and verify the Yes radio is checked.
        fireEvent.click(screen.getByRole('button', { name: /^Is Admin/ }));
        expect(screen.getByRole('menuitemradio', { name: 'Yes' })).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('menuitemradio', { name: 'No' })).toHaveAttribute('aria-checked', 'false');

        // Simulate a server response toggling the boolean filter to "false".
        const updatedData = {
            ...initialData,
            query: {
                ...initialData.query,
                filters: [{ column: 'is_admin', value: 'false' }],
            },
        };
        rerender(<TestWrapper data={updatedData} />);

        expect(capturedResult!.state.filters).toEqual({ is_admin: 'false' });
        expect(screen.getByRole('menuitemradio', { name: 'No' })).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('menuitemradio', { name: 'Yes' })).toHaveAttribute('aria-checked', 'false');
    });

    it('unrelated render does not erase active filter', () => {
        const initialData = createMockData({
            columns: [
                { name: 'name', label: 'Name', sortable: true, searchable: true, filterable: true, filter_type: 'text', filter_options: [], hidden: false },
            ],
            query: {
                page: 1,
                per_page: 25,
                search: '',
                sort: [],
                searches: [],
                filters: [{ column: 'name', value: 'john' }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = ({ data }: { data: typeof initialData }) => {
            const result = useDataTable({ data });
            capturedResult = result;
            return null;
        };
        const { rerender } = render(<TestWrapper data={initialData} />);

        expect(capturedResult!.state.filters).toEqual({ name: 'john' });

        const updatedData = {
            ...initialData,
            data: [{ name: 'jane' }],
        };
        rerender(<TestWrapper data={updatedData} />);

        expect(capturedResult!.state.filters).toEqual({ name: 'john' });
    });

    it('does not overwrite search input when response for earlier query arrives during typing', () => {
        vi.useFakeTimers();
        const makeData = (search: string) =>
            createMockData({
                query: {
                    page: 1,
                    per_page: 25,
                    search,
                    sort: [],
                    searches: [],
                    filters: [],
                },
            });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = ({ data }: { data: ReturnType<typeof createMockData> }) => {
            const result = useDataTable({ data });
            capturedResult = result;
            return null;
        };

        const { rerender } = render(<TestWrapper data={makeData('')} />);

        // User types 'ab'
        act(() => capturedResult!.handleSearchChange('ab'));
        // Debounced request for 'ab' is sent
        act(() => vi.advanceTimersByTime(300));

        // User keeps typing 'c' (new debounce pending)
        act(() => capturedResult!.handleSearchChange('abc'));

        // Response for 'ab' arrives (server echoes back 'ab')
        rerender(<TestWrapper data={makeData('ab')} />);

        // The search input should still be 'abc' (user's current input), not reverted to 'ab'
        expect(capturedResult!.state.search).toBe('abc');
    });

    it('does not overwrite column search input when response for earlier query arrives during typing', () => {
        vi.useFakeTimers();
        const makeData = (searches: Record<string, string>) =>
            createMockData({
                query: {
                    page: 1,
                    per_page: 25,
                    search: '',
                    sort: [],
                    searches: Object.entries(searches).map(([column, value]) => ({ column, value })),
                    filters: [],
                },
            });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = ({ data }: { data: ReturnType<typeof createMockData> }) => {
            const result = useDataTable({ data });
            capturedResult = result;
            return null;
        };

        const { rerender } = render(<TestWrapper data={makeData({})} />);

        // User types 'ab' in column search
        act(() => capturedResult!.handleColumnSearchChange('name', 'ab'));
        // Debounced request for 'ab' is sent
        act(() => vi.advanceTimersByTime(300));

        // User keeps typing 'c'
        act(() => capturedResult!.handleColumnSearchChange('name', 'abc'));

        // Response for 'ab' arrives
        rerender(<TestWrapper data={makeData({ name: 'ab' })} />);

        // The column search should still be 'abc'
        expect(capturedResult!.state.searches.name).toBe('abc');
    });

    it('does not overwrite filter input when response for earlier query arrives during typing', () => {
        vi.useFakeTimers();
        const makeData = (filters: Record<string, unknown>) =>
            createMockData({
                query: {
                    page: 1,
                    per_page: 25,
                    search: '',
                    sort: [],
                    searches: [],
                    filters: Object.entries(filters).map(([column, value]) => ({ column, value })),
                },
            });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = ({ data }: { data: ReturnType<typeof createMockData> }) => {
            const result = useDataTable({ data });
            capturedResult = result;
            return null;
        };

        const { rerender } = render(<TestWrapper data={makeData({})} />);

        // User sets filter to 'active'
        act(() => capturedResult!.handleFilterChange('status', 'active'));
        // Debounced request is sent
        act(() => vi.advanceTimersByTime(300));

        // User changes filter to 'inactive'
        act(() => capturedResult!.handleFilterChange('status', 'inactive'));

        // Response for 'active' arrives
        rerender(<TestWrapper data={makeData({ status: 'active' })} />);

        // The filter should still be 'inactive'
        expect(capturedResult!.state.filters.status).toBe('inactive');
    });

    it('still syncs search input when server clears search (no pending debounce)', () => {
        vi.useFakeTimers();
        const makeData = (search: string) =>
            createMockData({
                query: {
                    page: 1,
                    per_page: 25,
                    search,
                    sort: [],
                    searches: [],
                    filters: [],
                },
            });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = ({ data }: { data: ReturnType<typeof createMockData> }) => {
            const result = useDataTable({ data });
            capturedResult = result;
            return null;
        };

        const { rerender } = render(<TestWrapper data={makeData('test')} />);

        expect(capturedResult!.state.search).toBe('test');

        // Server clears search (no user typing, no pending debounce)
        rerender(<TestWrapper data={makeData('')} />);

        expect(capturedResult!.state.search).toBe('');
    });

    it('still syncs column search when server clears it (no pending debounce)', () => {
        vi.useFakeTimers();
        const makeData = (searches: Record<string, string>) =>
            createMockData({
                query: {
                    page: 1,
                    per_page: 25,
                    search: '',
                    sort: [],
                    searches: Object.entries(searches).map(([column, value]) => ({ column, value })),
                    filters: [],
                },
            });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = ({ data }: { data: ReturnType<typeof createMockData> }) => {
            const result = useDataTable({ data });
            capturedResult = result;
            return null;
        };

        const { rerender } = render(<TestWrapper data={makeData({ name: 'test' })} />);

        expect(capturedResult!.state.searches.name).toBe('test');

        // Server clears column search
        rerender(<TestWrapper data={makeData({})} />);

        expect(capturedResult!.state.searches.name).toBeUndefined();
    });

    it('still syncs filter when server clears it (no pending debounce)', () => {
        vi.useFakeTimers();
        const makeData = (filters: Record<string, unknown>) =>
            createMockData({
                query: {
                    page: 1,
                    per_page: 25,
                    search: '',
                    sort: [],
                    searches: [],
                    filters: Object.entries(filters).map(([column, value]) => ({ column, value })),
                },
            });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = ({ data }: { data: ReturnType<typeof createMockData> }) => {
            const result = useDataTable({ data });
            capturedResult = result;
            return null;
        };

        const { rerender } = render(<TestWrapper data={makeData({ status: 'active' })} />);

        expect(capturedResult!.state.filters.status).toBe('active');

        // Server clears filter
        rerender(<TestWrapper data={makeData({})} />);

        expect(capturedResult!.state.filters.status).toBeUndefined();
    });

    it('back/forward navigation still updates inputs', () => {
        vi.useFakeTimers();
        const makeData = (search: string) =>
            createMockData({
                query: {
                    page: 1,
                    per_page: 25,
                    search,
                    sort: [],
                    searches: [],
                    filters: [],
                },
            });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = ({ data }: { data: ReturnType<typeof createMockData> }) => {
            const result = useDataTable({ data });
            capturedResult = result;
            return null;
        };

        const { rerender } = render(<TestWrapper data={makeData('initial')} />);

        expect(capturedResult!.state.search).toBe('initial');

        // Simulate back/forward navigation - no pending debounce
        rerender(<TestWrapper data={makeData('from-history')} />);

        expect(capturedResult!.state.search).toBe('from-history');
    });

    it('exposes the loading state while a visit is in flight', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        expect(capturedResult!.isLoading).toBe(false);

        act(() => capturedResult!.handlePageChange(2));

        const options = (router.visit as ReturnType<typeof vi.fn>).mock.calls[0][1];

        act(() => options.onStart());

        expect(capturedResult!.isLoading).toBe(true);

        act(() => options.onFinish());

        expect(capturedResult!.isLoading).toBe(false);
    });

    it('reports visit errors and clears the loading state', () => {
        const initialData = createMockData();
        const onError = vi.fn();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({
                data: initialData,
                visitOptions: { onError },
            });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handlePageChange(2));

        const options = (router.visit as ReturnType<typeof vi.fn>).mock.calls[0][1];

        act(() => options.onStart());
        act(() => options.onError({ email: 'is invalid' }));

        expect(capturedResult!.error).toEqual({ email: 'is invalid' });
        expect(capturedResult!.isLoading).toBe(false);
        expect(onError).toHaveBeenCalledWith({ email: 'is invalid' });
    });

    it('replaces the history entry for search, filter and sort visits', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleSearchChange('john'));
        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenLastCalledWith(
            '/?search=john&page=1',
            expect.objectContaining({ replace: true })
        );

        act(() => capturedResult!.handleSortChange([{ id: 'name', desc: true }]));

        expect(router.visit).toHaveBeenLastCalledWith(
            '/?sort=-name',
            expect.objectContaining({ replace: true })
        );

        act(() => capturedResult!.handleFilterChange('status', 'active'));
        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenLastCalledWith(
            '/?filters%5Bstatus%5D=active&page=1',
            expect.objectContaining({ replace: true })
        );
    });

    it('pushes a new history entry for pagination visits', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({ data: initialData });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handlePageChange(2));

        expect(router.visit).toHaveBeenLastCalledWith(
            '/?page=2',
            expect.objectContaining({ replace: false })
        );
    });

    it('lets the visit options override the default replace behaviour', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({
                data: initialData,
                visitOptions: { replace: false },
            });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleSearchChange('john'));
        act(() => vi.advanceTimersByTime(300));

        expect(router.visit).toHaveBeenLastCalledWith(
            '/?search=john&page=1',
            expect.objectContaining({ replace: false })
        );
    });

    it('forwards additional visit options to Inertia', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({
                data: initialData,
                visitOptions: {
                    headers: { 'X-Requested-With': 'XMLHttpRequest' },
                    preserveScroll: false,
                    showProgress: false,
                },
            });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handlePageChange(2));

        expect(router.visit).toHaveBeenLastCalledWith(
            '/?page=2',
            expect.objectContaining({
                headers: { 'X-Requested-With': 'XMLHttpRequest' },
                preserveScroll: false,
                showProgress: false,
                only: ['data'],
            })
        );
    });

    it('reports http exceptions and clears the loading state', () => {
        const initialData = createMockData();
        const onHttpException = vi.fn();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({
                data: initialData,
                visitOptions: { onHttpException },
            });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handlePageChange(2));

        const options = (router.visit as ReturnType<typeof vi.fn>).mock.calls[0][1];

        act(() => options.onStart());
        act(() =>
            options.onHttpException({
                status: 500,
                data: 'Server error',
                headers: {},
            })
        );

        expect(capturedResult!.isLoading).toBe(false);
        expect(onHttpException).toHaveBeenCalledWith({
            status: 500,
            data: 'Server error',
            headers: {},
        });
    });

    it('merges column overrides with the server column meta', () => {
        const initialData = createMockData({
            columns: [
                { name: 'name', label: 'Name', sortable: true, searchable: true, filterable: false, hidden: false },
            ],
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({
                data: initialData,
                columns: [{ id: 'name', meta: { filterable: true } }],
            });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        const columns = capturedColumns(capturedResult!);

        expect(columns).toHaveLength(1);
        expect(columns[0].meta).toEqual({ searchable: true, filterable: true, align: 'left' });
    });

    it('keeps the server capabilities authoritative for column overrides', () => {
        const initialData = createMockData({
            columns: [
                { name: 'name', label: 'Name', sortable: false, searchable: false, filterable: false, hidden: false },
            ],
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({
                data: initialData,
                columns: [
                    {
                        id: 'name',
                        enableSorting: true,
                        enableGlobalFilter: true,
                        enableColumnFilter: true,
                    },
                ],
            });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        const columns = capturedColumns(capturedResult!);

        expect(columns[0].enableSorting).toBe(false);
        expect(columns[0].enableGlobalFilter).toBe(false);
        expect(columns[0].enableColumnFilter).toBe(false);
    });

    it('allows an override to disable a server capability', () => {
        const initialData = createMockData({
            columns: [
                { name: 'name', label: 'Name', sortable: true, searchable: true, filterable: true, hidden: false },
            ],
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({
                data: initialData,
                columns: [{ id: 'name', enableSorting: false }],
            });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        const columns = capturedColumns(capturedResult!);

        expect(columns[0].enableSorting).toBe(false);
        expect(columns[0].enableGlobalFilter).toBe(true);
    });

    it('appends the row actions column', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({
                data: initialData,
                actions: ({ row }) => row.name,
            });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        const columns = capturedColumns(capturedResult!);

        expect(columns).toHaveLength(4);
        expect(columns[3].id).toBe('__actions');
        expect(columns[3].enableSorting).toBe(false);
    });

    it('appends column overrides that do not match a server column as client side columns', () => {
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            const result = useDataTable({
                data: initialData,
                columns: [{ id: 'extra', header: 'Extra', cell: () => 'extra' }],
            });
            capturedResult = result;
            return null;
        };
        render(<TestWrapper />);

        const columns = capturedColumns(capturedResult!);

        expect(columns).toHaveLength(4);
        expect(columns[3].id).toBe('extra');
        expect(columns[3].enableSorting).toBe(false);
    });

    describe('row selection across pages', () => {
        it('persists selection by stable id across pages without leaking to unrelated rows', () => {
            const initialData = createMockData({
                data: [
                    { id: 1, name: 'Alice', email: 'alice@example.com', status: 'active' },
                    { id: 2, name: 'Bob', email: 'bob@example.com', status: 'inactive' },
                ],
            });

            let capturedResult: ReturnType<typeof useDataTable> | null = null;
            const TestWrapper = () => {
                const result = useDataTable({ data: initialData, enableRowSelection: true });
                capturedResult = result;
                return null;
            };
            render(<TestWrapper />);

            const getRowId = (
                capturedResult!.table as unknown as {
                    getRowId: (row: unknown, index: number) => string;
                }
            ).getRowId;

            // Stable ids are namespaced with `id:`
            expect(getRowId(initialData.data[0], 0)).toBe('id:1');
            expect(getRowId(initialData.data[1], 0)).toBe('id:2');

            // Select Alice (id:1) on page 1
            act(() => capturedResult!.setRowSelection({ 'id:1': true }));
            expect(capturedResult!.rowSelection).toEqual({ 'id:1': true });

            // Navigate to page 2: Zed (id:99) gets id:99, which is not selected
            act(() => capturedResult!.handlePageChange(2));
            expect(
                getRowId({ id: 99, name: 'Zed', email: 'zed@example.com', status: 'active' }, 0)
            ).toBe('id:99');
            expect(capturedResult!.rowSelection).not.toHaveProperty('id:99');

            // Return to page 1: selection by stable id persists
            act(() => capturedResult!.handlePageChange(1));
            expect(capturedResult!.rowSelection).toEqual({ 'id:1': true });
        });

        it('keeps selection page-scoped for rows without a stable id', () => {
            const initialData = createMockData({
                data: [{ name: 'Alice', email: 'alice@example.com', status: 'active' }],
            });

            let capturedResult: ReturnType<typeof useDataTable> | null = null;
            const TestWrapper = () => {
                const result = useDataTable({ data: initialData, enableRowSelection: true });
                capturedResult = result;
                return null;
            };
            render(<TestWrapper />);

            const getRowId = () =>
                (
                    capturedResult!.table as unknown as {
                        getRowId: (row: unknown, index: number) => string;
                    }
                ).getRowId;

            // Alice on page 1 index 0 -> fallback:0:1:0 (generation:page:index)
            expect(getRowId()(initialData.data[0], 0)).toBe('fallback:0:1:0');

            // Select Alice on page 1
            act(() => capturedResult!.setRowSelection({ 'fallback:0:1:0': true }));
            expect(capturedResult!.rowSelection).toEqual({ 'fallback:0:1:0': true });

            // Navigate to page 2: Charlie at index 0 -> fallback:0:2:0 (different id, not selected)
            act(() => capturedResult!.handlePageChange(2));
            expect(
                getRowId()({ name: 'Charlie', email: 'charlie@example.com', status: 'active' }, 0)
            ).toBe('fallback:0:2:0');
            expect(capturedResult!.rowSelection).not.toHaveProperty('fallback:0:2:0');

            // Return to page 1: fallback id matches again, selection persists
            act(() => capturedResult!.handlePageChange(1));
            expect(capturedResult!.rowSelection).toEqual({ 'fallback:0:1:0': true });
        });

        it('does not inherit selection when data changes on the same page for rows without a stable id', () => {
            const initialData = createMockData({
                data: [{ name: 'Alice', email: 'alice@example.com', status: 'active' }],
            });

            let capturedResult: ReturnType<typeof useDataTable> | null = null;
            const TestWrapper = ({ data }: { data: ReturnType<typeof createMockData> }) => {
                const result = useDataTable({ data, enableRowSelection: true });
                capturedResult = result;
                return null;
            };
            const { rerender } = render(<TestWrapper data={initialData} />);

            const getRowId = () =>
                (
                    capturedResult!.table as unknown as {
                        getRowId: (row: unknown, index: number) => string;
                    }
                ).getRowId;

            // Select the row at page 1 index 0
            expect(getRowId()(initialData.data[0], 0)).toBe('fallback:0:1:0');
            act(() => capturedResult!.setRowSelection({ 'fallback:0:1:0': true }));
            expect(capturedResult!.rowSelection).toEqual({ 'fallback:0:1:0': true });

            // Replace the dataset with a different row at page 1 index 0 (simulates
            // a search/filter result change while staying on page 1). The generation
            // bumps, so the fallback id changes and selection does not leak to the
            // new row.
            const updatedData = createMockData({
                data: [{ name: 'Charlie', email: 'charlie@example.com', status: 'active' }],
            });
            rerender(<TestWrapper data={updatedData} />);

            expect(getRowId()(updatedData.data[0], 0)).not.toBe('fallback:0:1:0');
            expect(capturedResult!.rowSelection).not.toHaveProperty(
                getRowId()(updatedData.data[0], 0)
            );
        });

        it('does not inherit stable-id selection when data changes on the same page', () => {
            const initialData = createMockData({
                data: [{ id: 1, name: 'Alice', email: 'alice@example.com', status: 'active' }],
            });

            let capturedResult: ReturnType<typeof useDataTable> | null = null;
            const TestWrapper = ({ data }: { data: ReturnType<typeof createMockData> }) => {
                const result = useDataTable({ data, enableRowSelection: true });
                capturedResult = result;
                return null;
            };
            const { rerender } = render(<TestWrapper data={initialData} />);

            // Select Alice (id:1) on page 1
            act(() => capturedResult!.setRowSelection({ 'id:1': true }));
            expect(capturedResult!.rowSelection).toEqual({ 'id:1': true });

            // Replace data with ID 99 at page 1 index 0 (simulates search/filter change)
            const updatedData = createMockData({
                data: [{ id: 99, name: 'Zed', email: 'zed@example.com', status: 'active' }],
            });
            rerender(<TestWrapper data={updatedData} />);

            // ID 99's id (id:99) is not in rowSelection - no inheritance from id:1
            expect(capturedResult!.rowSelection).not.toHaveProperty('id:99');
            expect(capturedResult!.rowSelection).toEqual({ 'id:1': true });

            // Restore original data - ID 1 selection persists
            rerender(<TestWrapper data={initialData} />);
            expect(capturedResult!.rowSelection).toEqual({ 'id:1': true });
        });

        it('actual TanStack row selection state does not leak across dataset changes', () => {
            const initialData = createMockData({
                data: [{ id: 1, name: 'Alice', email: 'alice@example.com', status: 'active' }],
            });

            let capturedResult: ReturnType<typeof useDataTable> | null = null;
            const TestWrapper = ({ data }: { data: ReturnType<typeof createMockData> }) => {
                const result = useDataTable({ data, enableRowSelection: true });
                capturedResult = result;
                return null;
            };
            const { rerender } = render(<TestWrapper data={initialData} />);

            // Select Alice (id:1) - verify the actual TanStack row reports selected
            act(() => capturedResult!.setRowSelection({ 'id:1': true }));
            const aliceRow = capturedResult!.table.getRowModel().rows.find(
                (row: { id: string }) => row.id === 'id:1'
            );
            expect(aliceRow).toBeDefined();
            expect(aliceRow!.getIsSelected()).toBe(true);

            // Replace data with ID 99 at page 1 index 0 (simulates search/filter change)
            const updatedData = createMockData({
                data: [{ id: 99, name: 'Zed', email: 'zed@example.com', status: 'active' }],
            });
            rerender(<TestWrapper data={updatedData} />);

            // ID 99's actual TanStack row must NOT be selected - no inheritance from id:1
            const zedRow = capturedResult!.table.getRowModel().rows.find(
                (row: { id: string }) => row.id === 'id:99'
            );
            expect(zedRow).toBeDefined();
            expect(zedRow!.getIsSelected()).toBe(false);

            // Restore original data - ID 1's actual TanStack row remains selected
            rerender(<TestWrapper data={initialData} />);
            const aliceRowAgain = capturedResult!.table.getRowModel().rows.find(
                (row: { id: string }) => row.id === 'id:1'
            );
            expect(aliceRowAgain).toBeDefined();
            expect(aliceRowAgain!.getIsSelected()).toBe(true);
        });

        it('custom rowKey takes precedence and works across pages', () => {
            const initialData = createMockData({
                data: [
                    { id: 1, name: 'Alice', email: 'alice@example.com', status: 'active' },
                    { id: 99, name: 'Zed', email: 'zed@example.com', status: 'active' },
                ],
            });

            let capturedResult: ReturnType<typeof useDataTable> | null = null;
            const TestWrapper = () => {
                const result = useDataTable({
                    data: initialData,
                    enableRowSelection: true,
                    rowKey: (row) => `custom-${String((row as { id: unknown }).id)}`,
                });
                capturedResult = result;
                return null;
            };
            render(<TestWrapper />);

            const getRowId = (
                capturedResult!.table as unknown as {
                    getRowId: (row: unknown, index: number) => string;
                }
            ).getRowId;

            // Custom rowKey is used regardless of page
            expect(getRowId(initialData.data[0], 0)).toBe('custom-1');
            expect(getRowId(initialData.data[1], 0)).toBe('custom-99');

            // Select custom-1 on page 1
            act(() => capturedResult!.setRowSelection({ 'custom-1': true }));
            expect(capturedResult!.rowSelection).toEqual({ 'custom-1': true });

            // Navigate to page 2: custom-99 is not selected
            act(() => capturedResult!.handlePageChange(2));
            expect(capturedResult!.rowSelection).not.toHaveProperty('custom-99');

            // Return to page 1: custom-1 still selected
            act(() => capturedResult!.handlePageChange(1));
            expect(capturedResult!.rowSelection).toEqual({ 'custom-1': true });
        });

        it('record with id "row-0" does not collide with missing-id row at index 0', () => {
            const initialData = createMockData({
                data: [
                    { name: 'NoId', email: 'noid@example.com', status: 'inactive' },
                    { id: 'row-0', name: 'HasId', email: 'hasid@example.com', status: 'active' },
                ],
            });

            let capturedResult: ReturnType<typeof useDataTable> | null = null;
            const TestWrapper = () => {
                const result = useDataTable({ data: initialData, enableRowSelection: true });
                capturedResult = result;
                return null;
            };
            render(<TestWrapper />);

            const getRowId = (
                capturedResult!.table as unknown as {
                    getRowId: (row: unknown, index: number) => string;
                }
            ).getRowId;

            // Missing id at page 1 index 0 -> fallback:0:1:0
            expect(getRowId(initialData.data[0], 0)).toBe('fallback:0:1:0');
            // id: 'row-0' at page 1 index 1 -> id:row-0 (namespaced)
            expect(getRowId(initialData.data[1], 1)).toBe('id:row-0');
            // They cannot collide despite both involving "row-0"
            expect(getRowId(initialData.data[0], 0)).not.toBe(getRowId(initialData.data[1], 1));
        });

        it('selection state updates correctly through setRowSelection', () => {
            const initialData = createMockData({
                data: [
                    { id: 1, name: 'Alice', email: 'alice@example.com', status: 'active' },
                    { id: 2, name: 'Bob', email: 'bob@example.com', status: 'inactive' },
                ],
            });

            let capturedResult: ReturnType<typeof useDataTable> | null = null;
            const TestWrapper = () => {
                const result = useDataTable({ data: initialData, enableRowSelection: true });
                capturedResult = result;
                return null;
            };
            render(<TestWrapper />);

            // Select Alice
            act(() => capturedResult!.setRowSelection({ 'id:1': true }));
            expect(capturedResult!.rowSelection).toEqual({ 'id:1': true });

            // Deselect Alice
            act(() => capturedResult!.setRowSelection({}));
            expect(capturedResult!.rowSelection).toEqual({});

            // Add Bob using functional updater
            act(() => capturedResult!.setRowSelection({ 'id:1': true }));
            act(() => capturedResult!.setRowSelection((prev) => ({ ...prev, 'id:2': true })));
            expect(capturedResult!.rowSelection).toEqual({ 'id:1': true, 'id:2': true });
        });
    });

    describe('pagination out-of-range recovery', () => {
        function outOfRangeData() {
            return createMockData({
                meta: {
                    current_page: 3,
                    per_page: 25,
                    from: null,
                    to: null,
                    total: 50,
                    last_page: 2,
                },
                query: {
                    page: 3,
                    per_page: 25,
                    search: '',
                    sort: [],
                    searches: [],
                    filters: [],
                },
            });
        }

        function validData() {
            return createMockData({
                meta: {
                    current_page: 2,
                    per_page: 25,
                    from: 26,
                    to: 50,
                    total: 50,
                    last_page: 2,
                },
                query: {
                    page: 2,
                    per_page: 25,
                    search: '',
                    sort: [],
                    searches: [],
                    filters: [],
                },
            });
        }

        it('recovers to the last page when current_page exceeds last_page', () => {
            const TestWrapper = ({ data }: { data: ReturnType<typeof outOfRangeData> }) => {
                useDataTable({ data });
                return null;
            };
            render(<TestWrapper data={outOfRangeData()} />);

            expect(router.visit).toHaveBeenLastCalledWith(
                '/?page=2',
                expect.objectContaining({ replace: true, only: ['data'] })
            );
        });

        it('does not navigate when the current page is already valid', () => {
            const TestWrapper = ({ data }: { data: ReturnType<typeof validData> }) => {
                useDataTable({ data });
                return null;
            };
            render(<TestWrapper data={validData()} />);

            expect(router.visit).not.toHaveBeenCalled();
        });

        it('does not navigate when last_page is 0', () => {
            const data = {
                ...createMockData(),
                meta: { ...createMockData().meta, current_page: 1, last_page: 0, total: 0 },
                query: { ...createMockData().query, page: 1 },
            };

            const TestWrapper = ({
                data,
            }: {
                data: ReturnType<typeof createMockData>;
            }) => {
                useDataTable({ data });
                return null;
            };
            render(<TestWrapper data={data} />);

            expect(router.visit).not.toHaveBeenCalled();
        });

        it('uses replace: true for the recovery visit', () => {
            const TestWrapper = ({ data }: { data: ReturnType<typeof outOfRangeData> }) => {
                useDataTable({ data });
                return null;
            };
            render(<TestWrapper data={outOfRangeData()} />);

            const calls = (router.visit as ReturnType<typeof vi.fn>).mock.calls;
            const recoveryCall = calls.find((call) => call[0] === '/?page=2');
            expect(recoveryCall).toBeDefined();
            expect(recoveryCall![1].replace).toBe(true);
        });

        it('preserves existing filters, sorting and unrelated params during recovery', () => {
            const data = createMockData({
                meta: {
                    current_page: 3,
                    per_page: 25,
                    from: null,
                    to: null,
                    total: 50,
                    last_page: 2,
                },
                query: {
                    page: 3,
                    per_page: 50,
                    search: 'john',
                    sort: [{ column: 'name', direction: 'asc' }],
                    searches: [{ column: 'email', value: 'x' }],
                    filters: [{ column: 'status', value: 'active' }],
                },
            });
            global.location.search =
                '?page=3&per_page=50&sort=name&search=john&filters%5Bstatus%5D=active&custom=preserve';

            const TestWrapper = ({ data }: { data: ReturnType<typeof createMockData> }) => {
                useDataTable({ data });
                return null;
            };
            render(<TestWrapper data={data} />);

            expect(router.visit).toHaveBeenLastCalledWith(
                expect.stringContaining('page=2'),
                expect.objectContaining({ replace: true })
            );
            expect(router.visit).toHaveBeenLastCalledWith(
                expect.stringContaining('per_page=50'),
                expect.any(Object)
            );
            expect(router.visit).toHaveBeenLastCalledWith(
                expect.stringContaining('sort=name'),
                expect.any(Object)
            );
            expect(router.visit).toHaveBeenLastCalledWith(
                expect.stringContaining('search=john'),
                expect.any(Object)
            );
            expect(router.visit).toHaveBeenLastCalledWith(
                expect.stringContaining('custom=preserve'),
                expect.any(Object)
            );
        });

        it('preserves every array filter value during explicit-endpoint recovery', () => {
            const data = createMockData({
                meta: {
                    current_page: 3,
                    per_page: 25,
                    from: null,
                    to: null,
                    total: 50,
                    last_page: 2,
                },
                query: {
                    page: 3,
                    per_page: 25,
                    search: '',
                    sort: [],
                    searches: [],
                    filters: [{ column: 'status', value: ['active', 'pending'] }],
                },
            });

            const TestWrapper = ({ data }: { data: ReturnType<typeof createMockData> }) => {
                useDataTable({ data, url: '/users' });
                return null;
            };
            render(<TestWrapper data={data} />);

            expect(router.visit).toHaveBeenLastCalledWith(
                expect.stringContaining('/users?'),
                expect.objectContaining({ replace: true })
            );
            expect(router.visit).toHaveBeenLastCalledWith(
                expect.stringContaining('filters%5Bstatus%5D%5B%5D=active'),
                expect.any(Object)
            );
            expect(router.visit).toHaveBeenLastCalledWith(
                expect.stringContaining('filters%5Bstatus%5D%5B%5D=pending'),
                expect.any(Object)
            );
            expect(router.visit).toHaveBeenLastCalledWith(
                expect.stringContaining('page=2'),
                expect.any(Object)
            );
        });

        it('does not execute the recovery repeatedly on re-render with the same out-of-range data', () => {
            const TestWrapper = ({ data }: { data: ReturnType<typeof outOfRangeData> }) => {
                useDataTable({ data });
                return null;
            };
            const { rerender } = render(<TestWrapper data={outOfRangeData()} />);

            rerender(<TestWrapper data={outOfRangeData()} />);

            const page2Calls = (router.visit as ReturnType<typeof vi.fn>).mock.calls.filter(
                (call) => call[0] === '/?page=2'
            );
            expect(page2Calls).toHaveLength(1);
        });

        it('does not trigger recovery when a subsequent response is valid', () => {
            const TestWrapper = ({
                data,
            }: {
                data: ReturnType<typeof outOfRangeData> | ReturnType<typeof validData>;
            }) => {
                useDataTable({ data });
                return null;
            };
            const { rerender } = render(<TestWrapper data={outOfRangeData()} />);

            expect(router.visit).toHaveBeenLastCalledWith(
                '/?page=2',
                expect.objectContaining({ replace: true })
            );

            rerender(<TestWrapper data={validData()} />);

            const page2Calls = (router.visit as ReturnType<typeof vi.fn>).mock.calls.filter(
                (call) => call[0] === '/?page=2'
            );
            expect(page2Calls).toHaveLength(1);
        });
    });
});

describe('namespaced multi-table query state', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
        global.location.search = '';
        global.location.pathname = '/dashboard';
    });

    afterEach(() => {
        vi.useRealTimers();
        global.location.pathname = '/';
    });

    const namespacedConfig = (prefix: string) => ({
        debounce: 300,
        per_page_options: [10, 25, 50, 100],
        query_keys: {
            page: `${prefix}[page]`,
            per_page: `${prefix}[per_page]`,
            search: `${prefix}[search]`,
            searches: `${prefix}[searches]`,
            sort: `${prefix}[sort]`,
            filters: `${prefix}[filters]`,
        },
    });

    // Stable data references so the component does not re-render infinitely.
    const usersData = createMockData({ config: namespacedConfig('users') });
    const postsData = createMockData({ config: namespacedConfig('posts') });

    const hydratedUsersData = createMockData({
        config: namespacedConfig('users'),
        query: {
            page: 3,
            per_page: 50,
            search: 'john',
            sort: [{ column: 'name', direction: 'desc' }],
            searches: [{ column: 'email', value: 'example' }],
            filters: [{ column: 'status', value: 'active' }],
        },
    });

    it('writes only its own namespaced params for each keyed table', () => {
        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let postsResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({ data: usersData });
            postsResult = useDataTable({ data: postsData });
            return null;
        };
        render(<TestWrapper />);

        // Table 'users' searches john → only users[...] params in the URL.
        act(() => usersResult!.handleSearchChange('john'));
        vi.advanceTimersByTime(300);

        const usersSearchCalls = (router.visit as ReturnType<typeof vi.fn>).mock.calls.filter(
            (call) =>
                typeof call[0] === 'string' && call[0].includes('users%5Bsearch%5D=john')
        );
        expect(usersSearchCalls.length).toBeGreaterThan(0);
        usersSearchCalls.forEach(([url]) => {
            expect(url).toContain('users%5Bsearch%5D=john');
            expect(url).not.toContain('posts%5B');
        });

        // Table 'posts' searches doe → only posts[...] params in the URL.
        act(() => postsResult!.handleSearchChange('doe'));
        vi.advanceTimersByTime(300);

        const postsSearchCalls = (router.visit as ReturnType<typeof vi.fn>).mock.calls.filter(
            (call) =>
                typeof call[0] === 'string' && call[0].includes('posts%5Bsearch%5D=doe')
        );
        expect(postsSearchCalls.length).toBeGreaterThan(0);
        postsSearchCalls.forEach(([url]) => {
            expect(url).toContain('posts%5Bsearch%5D=doe');
            expect(url).not.toContain('users%5B');
        });
    });

    it('preserves the other table namespaced params from the current URL', () => {
        global.location.search = '?users%5Bsearch%5D=john&users%5Bpage%5D=1';

        let postsResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            postsResult = useDataTable({ data: postsData });
            return null;
        };
        render(<TestWrapper />);

        act(() => postsResult!.handlePageChange(2));

        const postsPageCalls = (router.visit as ReturnType<typeof vi.fn>).mock.calls.filter(
            (call) =>
                typeof call[0] === 'string' && call[0].includes('posts%5Bpage%5D=2')
        );
        expect(postsPageCalls.length).toBeGreaterThan(0);
        const lastUrl = postsPageCalls[postsPageCalls.length - 1][0];
        expect(lastUrl).toContain('users%5Bsearch%5D=john');
        expect(lastUrl).toContain('users%5Bpage%5D=1');
        expect(lastUrl).toContain('posts%5Bpage%5D=2');
    });

    it('initializes state from namespaced server query state', () => {
        let usersResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            usersResult = useDataTable({ data: hydratedUsersData });
            return null;
        };
        render(<TestWrapper />);

        expect(usersResult!.state.page).toBe(3);
        expect(usersResult!.state.perPage).toBe(50);
        expect(usersResult!.state.search).toBe('john');
    });

    it('keeps both tables independent when sharing an explicit URL', () => {
        global.location.search = '?users%5Bpage%5D=1&posts%5Bpage%5D=1';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let postsResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({
                data: usersData,
                url: '/dashboard',
                dataPropName: 'users',
            });
            postsResult = useDataTable({
                data: postsData,
                url: '/dashboard',
                dataPropName: 'posts',
            });
            return null;
        };
        render(<TestWrapper />);

        // Update users to page 2.
        act(() => usersResult!.handlePageChange(2));

        const usersPage2Calls = (router.visit as ReturnType<typeof vi.fn>).mock.calls.filter(
            (call) =>
                typeof call[0] === 'string' && call[0].includes('users%5Bpage%5D=2')
        );
        expect(usersPage2Calls.length).toBeGreaterThan(0);
        const usersUrl = usersPage2Calls[usersPage2Calls.length - 1][0];
        expect(usersUrl).toContain('users%5Bpage%5D=2');
        expect(usersUrl).toContain('posts%5Bpage%5D=1');
        expect((usersPage2Calls[0][1] as Record<string, unknown>).only).toEqual(['users']);

        // Simulate the browser URL updating after users' visit.
        const usersQuery = usersUrl.split('?')[1];
        global.location.search = usersQuery ? '?' + usersQuery : '';

        // Update posts to page 2 — users' page=2 must survive.
        act(() => postsResult!.handlePageChange(2));

        const postsPage2Calls = (router.visit as ReturnType<typeof vi.fn>).mock.calls.filter(
            (call) =>
                typeof call[0] === 'string' && call[0].includes('posts%5Bpage%5D=2')
        );
        expect(postsPage2Calls.length).toBeGreaterThan(0);
        const postsUrl = postsPage2Calls[postsPage2Calls.length - 1][0];
        expect(postsUrl).toContain('posts%5Bpage%5D=2');
        expect(postsUrl).toContain('users%5Bpage%5D=2');
        // Users has a pending page change, so the reload refreshes both props.
        expect((postsPage2Calls[0][1] as Record<string, unknown>).only).toEqual([
            'users',
            'posts',
        ]);
    });

    it('does not restore a posts search cleared between users visits', () => {
        global.location.search = '?posts%5Bsearch%5D=old';
        let usersResult: ReturnType<typeof useDataTable>;
        let postsResult: ReturnType<typeof useDataTable>;
        const TestWrapper = () => {
            usersResult = useDataTable({
                data: usersData,
                url: '/dashboard?scope=staff',
                dataPropName: 'users',
            });
            postsResult = useDataTable({
                data: postsWithSearch,
                url: '/dashboard',
                dataPropName: 'posts',
            });
            return null;
        };
        const postsWithSearch = {
            ...postsData,
            query: { ...postsData.query, search: 'old' },
        };
        const lastUrl = () =>
            new URL(vi.mocked(router.visit).mock.calls.at(-1)![0] as string, 'http://localhost');
        render(<TestWrapper />);

        act(() => usersResult.handlePageChange(2));
        expect(lastUrl().searchParams.get('posts[search]')).toBe('old');

        act(() => postsResult.handleSearchChange(''));
        act(() => vi.advanceTimersByTime(300));
        expect(lastUrl().searchParams.has('posts[search]')).toBe(false);
        global.location.search = lastUrl().search;

        act(() => usersResult.handlePageChange(3));
        expect(lastUrl().searchParams.has('posts[search]')).toBe(false);
        expect(lastUrl().searchParams.get('scope')).toBe('staff');
    });

    it.each(['new', ''])('paginates with a pending users search of "%s"', (search) => {
        global.location.search = '?users%5Bsearch%5D=old&posts%5Bsearch%5D=first';
        const usersWithSearch = {
            ...usersData,
            query: { ...usersData.query, search: 'old' },
        };
        let usersResult: ReturnType<typeof useDataTable>;
        const TestWrapper = () => {
            usersResult = useDataTable({ data: usersWithSearch, url: '/dashboard' });
            return null;
        };
        const lastCall = () => vi.mocked(router.visit).mock.calls.at(-1)!;
        const lastParams = () => new URL(lastCall()[0] as string, 'http://localhost').searchParams;
        render(<TestWrapper />);

        act(() => usersResult.handleSearchChange(search));
        act(() => vi.advanceTimersByTime(300));
        expect(lastParams().get('users[search]')).toBe(search || null);

        // The users response is still pending while the posts URL changes.
        global.location.search = '?users%5Bsearch%5D=old&posts%5Bsearch%5D=latest';
        act(() => usersResult.handlePageChange(2));
        expect(lastParams().get('users[page]')).toBe('2');
        expect(lastParams().get('users[search]')).toBe(search || null);
        expect(lastParams().get('posts[search]')).toBe('latest');

        // Once pagination succeeds, later browser history is authoritative again.
        const acknowledge = lastCall()[1]?.onSuccess as () => void;
        global.location.search = '?' + lastParams().toString();
        act(() => acknowledge());
        global.location.search = '?users%5Bsearch%5D=restored&posts%5Bsearch%5D=latest';
        act(() => usersResult.handlePageChange(3));
        expect(lastParams().get('users[search]')).toBe('restored');
    });

    it('keeps both tables independent when update order is reversed on an explicit URL', () => {
        global.location.search = '?users%5Bpage%5D=1&posts%5Bpage%5D=1';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let postsResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({ data: usersData, url: '/dashboard' });
            postsResult = useDataTable({ data: postsData, url: '/dashboard' });
            return null;
        };
        render(<TestWrapper />);

        // Update posts first, then users.
        act(() => postsResult!.handlePageChange(3));
        const postsFirstUrl = ((router.visit as ReturnType<typeof vi.fn>).mock.calls.at(-1) as [
            string,
            unknown,
        ])[0];
        expect(postsFirstUrl).toContain('posts%5Bpage%5D=3');
        expect(postsFirstUrl).toContain('users%5Bpage%5D=1');

        global.location.search = postsFirstUrl.split('?')[1]
            ? '?' + postsFirstUrl.split('?')[1]
            : '';

        act(() => usersResult!.handlePageChange(4));
        const usersSecondUrl = ((router.visit as ReturnType<typeof vi.fn>).mock.calls.at(-1) as [
            string,
            unknown,
        ])[0];
        expect(usersSecondUrl).toContain('users%5Bpage%5D=4');
        expect(usersSecondUrl).toContain('posts%5Bpage%5D=3');
    });

    it('preserves unrelated query parameters across explicit-URL updates', () => {
        global.location.search = '?theme=dark&locale=en&users%5Bpage%5D=1';

        let usersResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({ data: usersData, url: '/dashboard' });
            return null;
        };
        render(<TestWrapper />);

        act(() => usersResult!.handlePageChange(2));

        const usersPage2Calls = (router.visit as ReturnType<typeof vi.fn>).mock.calls.filter(
            (call) =>
                typeof call[0] === 'string' && call[0].includes('users%5Bpage%5D=2')
        );
        expect(usersPage2Calls.length).toBeGreaterThan(0);
        const url = usersPage2Calls[usersPage2Calls.length - 1][0];
        expect(url).toContain('users%5Bpage%5D=2');
        expect(url).toContain('theme=dark');
        expect(url).toContain('locale=en');
    });

    it('preserves pending state across rapid consecutive table updates without URL changes', () => {
        global.location.search = '?users%5Bpage%5D=1&posts%5Bpage%5D=1';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let postsResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({
                data: usersData,
                url: '/dashboard',
                dataPropName: 'users',
            });
            postsResult = useDataTable({
                data: postsData,
                url: '/dashboard',
                dataPropName: 'posts',
            });
            return null;
        };
        render(<TestWrapper />);

        // Users navigates to page 2; the browser URL is not updated until
        // Inertia responds, so it still reads users[page]=1.
        act(() => usersResult!.handlePageChange(2));
        const usersPage2 = vi
            .mocked(router.visit)
            .mock.calls.filter(
                (call) =>
                    typeof call[0] === 'string' && call[0].includes('users%5Bpage%5D=2')
            );
        expect(usersPage2.length).toBeGreaterThan(0);
        expect(usersPage2[usersPage2.length - 1][0]).toContain('users%5Bpage%5D=2');
        expect(usersPage2[usersPage2.length - 1][0]).toContain('posts%5Bpage%5D=1');

        // Before the browser URL changes, posts navigates to page 3.
        // Users' pending page=2 must be preserved.
        act(() => postsResult!.handlePageChange(3));
        const postsPage3 = vi
            .mocked(router.visit)
            .mock.calls.filter(
                (call) =>
                    typeof call[0] === 'string' && call[0].includes('posts%5Bpage%5D=3')
            );
        expect(postsPage3.length).toBeGreaterThan(0);
        expect(postsPage3[postsPage3.length - 1][0]).toContain('posts%5Bpage%5D=3');
        expect(postsPage3[postsPage3.length - 1][0]).toContain('users%5Bpage%5D=2');

        // Before the browser URL changes again, users navigates to page 4.
        act(() => usersResult!.handlePageChange(4));
        const usersPage4 = vi
            .mocked(router.visit)
            .mock.calls.filter(
                (call) =>
                    typeof call[0] === 'string' && call[0].includes('users%5Bpage%5D=4')
            );
        expect(usersPage4.length).toBeGreaterThan(0);
        expect(usersPage4[usersPage4.length - 1][0]).toContain('users%5Bpage%5D=4');
        expect(usersPage4[usersPage4.length - 1][0]).toContain('posts%5Bpage%5D=3');
    });

    it('does not forward unrelated current-page params to a different-path endpoint', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '?tab=users&theme=dark&users%5Bpage%5D=1';

        let usersResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({ data: usersData, url: '/api/users' });
            return null;
        };
        render(<TestWrapper />);

        act(() => usersResult!.handlePageChange(2));

        const url = vi.mocked(router.visit).mock.calls.at(-1)![0] as string;
        expect(url).toContain('/api/users?');
        expect(url).toContain('users%5Bpage%5D=2');
        expect(url).not.toContain('tab=users');
        expect(url).not.toContain('theme=dark');
    });

    it('preserves unrelated current-page params when endpoint shares the page path', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '?tab=users&users%5Bpage%5D=1';

        let usersResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({ data: usersData, url: '/dashboard' });
            return null;
        };
        render(<TestWrapper />);

        act(() => usersResult!.handlePageChange(2));

        const url = vi.mocked(router.visit).mock.calls.at(-1)![0] as string;
        expect(url).toContain('/dashboard?');
        expect(url).toContain('users%5Bpage%5D=2');
        expect(url).toContain('tab=users');
    });

    it('clears a pending filter update across tables without URL changes', () => {
        global.location.search =
            '?users%5Bfilters%5D%5Bstatus%5D=active&posts%5Bpage%5D=1';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let postsResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({
                data: usersData,
                url: '/dashboard',
                dataPropName: 'users',
            });
            postsResult = useDataTable({
                data: postsData,
                url: '/dashboard',
                dataPropName: 'posts',
            });
            return null;
        };
        render(<TestWrapper />);

        // Users clears the active filter (pending; browser URL not yet updated).
        act(() => usersResult!.handleFilterChange('status', undefined));
        act(() => vi.advanceTimersByTime(300));

        // Before the browser URL updates, posts changes page.
        act(() => postsResult!.handlePageChange(2));

        const postsPage2 = vi
            .mocked(router.visit)
            .mock.calls.filter(
                (call) =>
                    typeof call[0] === 'string' && call[0].includes('posts%5Bpage%5D=2')
            );
        expect(postsPage2.length).toBeGreaterThan(0);
        const postsUrl = postsPage2[postsPage2.length - 1][0];
        // The cleared users filter must not be re-sent in posts' outgoing URL.
        expect(postsUrl).not.toContain('users%5Bfilters%5D%5Bstatus%5D');
        expect(postsUrl).toContain('posts%5Bpage%5D=2');
    });

    it('clears indexed filter entries when a filter is cleared', () => {
        global.location.search =
            '?users%5Bfilters%5D%5Bstatus%5D%5B0%5D=active&users%5Bfilters%5D%5Bstatus%5D%5B1%5D=pending&users%5Bpage%5D=1';

        let usersResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({ data: usersData, url: '/dashboard' });
            return null;
        };
        render(<TestWrapper />);

        act(() => usersResult!.handleFilterChange('status', undefined));
        act(() => vi.advanceTimersByTime(300));

        const calls = vi.mocked(router.visit).mock.calls;
        const url = calls[calls.length - 1][0] as string;
        expect(url).not.toContain('users%5Bfilters%5D%5Bstatus%5D');
        expect(url).not.toContain('users%5Bfilters%5D%5Bstatus%5D%5B0%5D');
        expect(url).not.toContain('users%5Bfilters%5D%5Bstatus%5D%5B1%5D');
        expect(url).toContain('users%5Bpage%5D=1');
    });

    it('replaces indexed filter entries with new values', () => {
        global.location.search =
            '?users%5Bfilters%5D%5Bstatus%5D%5B0%5D=active&users%5Bfilters%5D%5Bstatus%5D%5B1%5D=pending&users%5Bpage%5D=1';

        let usersResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({ data: usersData, url: '/dashboard' });
            return null;
        };
        render(<TestWrapper />);

        act(() => usersResult!.handleFilterChange('status', 'archived'));
        act(() => vi.advanceTimersByTime(300));

        const calls = vi.mocked(router.visit).mock.calls;
        const url = calls[calls.length - 1][0] as string;
        expect(url).toContain('users%5Bfilters%5D%5Bstatus%5D=archived');
        expect(url).not.toContain('users%5Bfilters%5D%5Bstatus%5D%5B0%5D');
        expect(url).not.toContain('users%5Bfilters%5D%5Bstatus%5D%5B1%5D');
        expect(url).toContain('users%5Bpage%5D=1');
    });

    it('preserves multi-value filters when another table updates pagination', () => {
        global.location.search =
            '?users%5Bpage%5D=1&posts%5Bfilters%5D%5Bstatus%5D%5B%5D=active&posts%5Bfilters%5D%5Bstatus%5D%5B%5D=pending';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let postsResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({
                data: usersData,
                url: '/dashboard',
                dataPropName: 'users',
            });
            postsResult = useDataTable({
                data: postsData,
                url: '/dashboard',
                dataPropName: 'posts',
            });
            return null;
        };
        render(<TestWrapper />);

        // Users changes page before the browser URL updates.
        act(() => usersResult!.handlePageChange(2));

        const calls = vi.mocked(router.visit).mock.calls;
        const usersUrl = calls[calls.length - 1][0] as string;
        expect(usersUrl).toContain('users%5Bpage%5D=2');
        expect(usersUrl).toContain('posts%5Bfilters%5D%5Bstatus%5D%5B%5D=active');
        expect(usersUrl).toContain('posts%5Bfilters%5D%5Bstatus%5D%5B%5D=pending');

        // Posts changes page — users' page change and posts' multi-value
        // filters must both survive.
        act(() => postsResult!.handlePageChange(3));

        const postsUrl = vi.mocked(router.visit).mock.calls.at(-1)![0] as string;
        expect(postsUrl).toContain('posts%5Bpage%5D=3');
        expect(postsUrl).toContain('users%5Bpage%5D=2');
        expect(postsUrl).toContain('posts%5Bfilters%5D%5Bstatus%5D%5B%5D=active');
        expect(postsUrl).toContain('posts%5Bfilters%5D%5Bstatus%5D%5B%5D=pending');
    });

    it('acknowledges pending state across tables after a successful visit', () => {
        global.location.search = '?users%5Bpage%5D=1&posts%5Bpage%5D=1';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let postsResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({
                data: usersData,
                url: '/dashboard',
                dataPropName: 'users',
            });
            postsResult = useDataTable({
                data: postsData,
                url: '/dashboard',
                dataPropName: 'posts',
            });
            return null;
        };
        render(<TestWrapper />);

        // 1. Users changes page to 2 (pending, no browser URL update yet).
        act(() => usersResult!.handlePageChange(2));

        const usersPage2 = vi
            .mocked(router.visit)
            .mock.calls.filter(
                (call) =>
                    typeof call[0] === 'string' && call[0].includes('users%5Bpage%5D=2')
            );
        expect(usersPage2.length).toBeGreaterThan(0);
        expect(usersPage2[usersPage2.length - 1][0]).toContain('users%5Bpage%5D=2');

        // 2. Posts visits before the users response completes.
        act(() => postsResult!.handlePageChange(3));

        const postsPage3 = vi
            .mocked(router.visit)
            .mock.calls.filter(
                (call) =>
                    typeof call[0] === 'string' && call[0].includes('posts%5Bpage%5D=3')
            );
        expect(postsPage3.length).toBeGreaterThan(0);
        expect(postsPage3[postsPage3.length - 1][0]).toContain('posts%5Bpage%5D=3');
        expect(postsPage3[postsPage3.length - 1][0]).toContain('users%5Bpage%5D=2');

        // 3. Posts succeeds with the users change included — this acknowledges
        //    the pending users[page]=2 for all tables sharing the endpoint.
        const postsSuccess = postsPage3[postsPage3.length - 1][1]?.onSuccess as
            | (() => void)
            | undefined;
        expect(postsSuccess).toBeDefined();
        act(() => {
            if (!postsSuccess) {
                throw new Error('Expected posts onSuccess callback to be registered');
            }
            postsSuccess();
        });

        // 4. Browser history changes the users page to 5.
        global.location.search = '?users%5Bpage%5D=5&posts%5Bpage%5D=3';

        // 5. A subsequent users sort change preserves the restored page=5
        //    rather than replaying stale pending users[page]=2.
        act(() => usersResult!.handleSortChange([{ id: 'name', desc: true }]));

        const usersSortUrl = vi
            .mocked(router.visit)
            .mock.calls.filter(
                (call) =>
                    typeof call[0] === 'string' && call[0].includes('users%5Bsort%5D=')
            );
        expect(usersSortUrl.length).toBeGreaterThan(0);
        const usersUrl = usersSortUrl[usersSortUrl.length - 1][0];
        expect(usersUrl).toContain('users%5Bpage%5D=5');
        expect(usersUrl).toContain('users%5Bsort%5D=-name');
        expect(usersUrl).toContain('posts%5Bpage%5D=3');
        // The stale pending users[page]=2 must not be replayed.
        const usersPageParam = new URL(usersUrl, 'http://localhost').searchParams.get('users[page]');
        expect(usersPageParam).toBe('5');
    });

    it('rolls back a failed explicit-URL visit so the failed edit is not replayed', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let postsResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({
                data: usersData,
                url: '/api/tables',
                dataPropName: 'users',
            });
            postsResult = useDataTable({
                data: postsData,
                url: '/api/tables',
                dataPropName: 'posts',
            });
            return null;
        };
        render(<TestWrapper />);

        // Users changes page to 2 (pending).
        act(() => usersResult!.handlePageChange(2));
        const usersPage2 = vi
            .mocked(router.visit)
            .mock.calls.filter(
                (call) =>
                    typeof call[0] === 'string' && call[0].includes('users%5Bpage%5D=2')
            );
        expect(usersPage2.length).toBeGreaterThan(0);

        // Simulate a validation error (422) — the visit fails.
        const usersError = usersPage2[usersPage2.length - 1][1]?.onError as
            | ((errors: unknown) => void)
            | undefined;
        expect(usersError).toBeDefined();
        act(() => {
            if (!usersError) {
                throw new Error('Expected users onError callback to be registered');
            }
            usersError({});
        });

        // Posts visits the same different-path endpoint where browser
        // reconciliation is skipped. The failed users[page]=2 must NOT be in
        // posts' outgoing URL because it was rolled back.
        act(() => postsResult!.handlePageChange(2));
        const postsPage2 = vi
            .mocked(router.visit)
            .mock.calls.filter(
                (call) =>
                    typeof call[0] === 'string' && call[0].includes('posts%5Bpage%5D=2')
            );
        expect(postsPage2.length).toBeGreaterThan(0);
        const postsUrl = postsPage2[postsPage2.length - 1][0];
        expect(postsUrl).toContain('posts%5Bpage%5D=2');
        expect(postsUrl).not.toContain('users%5Bpage%5D=2');
    });

    it('rolls back after a network failure on an explicit-URL visit', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let postsResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({
                data: usersData,
                url: '/api/tables',
                dataPropName: 'users',
            });
            postsResult = useDataTable({
                data: postsData,
                url: '/api/tables',
                dataPropName: 'posts',
            });
            return null;
        };
        render(<TestWrapper />);

        // Users changes page to 2 (pending).
        act(() => usersResult!.handlePageChange(2));
        const usersPage2 = vi
            .mocked(router.visit)
            .mock.calls.filter(
                (call) =>
                    typeof call[0] === 'string' && call[0].includes('users%5Bpage%5D=2')
            );
        expect(usersPage2.length).toBeGreaterThan(0);

        // Simulate a network failure — the visit fails.
        const usersNetworkError = usersPage2[usersPage2.length - 1][1]
            ?.onNetworkError as ((error: Error) => void) | undefined;
        expect(usersNetworkError).toBeDefined();
        act(() => {
            if (!usersNetworkError) {
                throw new Error('Expected users onNetworkError callback to be registered');
            }
            usersNetworkError(new Error('Network error'));
        });

        // Posts visits the same different-path endpoint. The failed users[page]=2
        // must NOT be in posts' outgoing URL.
        act(() => postsResult!.handlePageChange(2));
        const postsPage2 = vi
            .mocked(router.visit)
            .mock.calls.filter(
                (call) =>
                    typeof call[0] === 'string' && call[0].includes('posts%5Bpage%5D=2')
            );
        expect(postsPage2.length).toBeGreaterThan(0);
        const postsUrl = postsPage2[postsPage2.length - 1][0];
        expect(postsUrl).toContain('posts%5Bpage%5D=2');
        expect(postsUrl).not.toContain('users%5Bpage%5D=2');
    });

    it('rolls back after an HTTP exception on an explicit-URL visit', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let postsResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({
                data: usersData,
                url: '/api/tables',
                dataPropName: 'users',
            });
            postsResult = useDataTable({
                data: postsData,
                url: '/api/tables',
                dataPropName: 'posts',
            });
            return null;
        };
        render(<TestWrapper />);

        // Users changes page to 2 (pending).
        act(() => usersResult!.handlePageChange(2));
        const usersPage2 = vi
            .mocked(router.visit)
            .mock.calls.filter(
                (call) =>
                    typeof call[0] === 'string' && call[0].includes('users%5Bpage%5D=2')
            );
        expect(usersPage2.length).toBeGreaterThan(0);

        // Simulate an HTTP exception — the visit fails.
        const usersHttpException = usersPage2[usersPage2.length - 1][1]
            ?.onHttpException as ((response: unknown) => void) | undefined;
        expect(usersHttpException).toBeDefined();
        act(() => {
            if (!usersHttpException) {
                throw new Error('Expected users onHttpException callback to be registered');
            }
            usersHttpException({ status: 422 });
        });

        // Posts visits the same different-path endpoint. The failed users[page]=2
        // must NOT be in posts' outgoing URL.
        act(() => postsResult!.handlePageChange(2));
        const postsPage2 = vi
            .mocked(router.visit)
            .mock.calls.filter(
                (call) =>
                    typeof call[0] === 'string' && call[0].includes('posts%5Bpage%5D=2')
            );
        expect(postsPage2.length).toBeGreaterThan(0);
        const postsUrl = postsPage2[postsPage2.length - 1][0];
        expect(postsUrl).toContain('posts%5Bpage%5D=2');
        expect(postsUrl).not.toContain('users%5Bpage%5D=2');
    });

    it('includes pending table props in custom visitOptions.only', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '?users%5Bpage%5D=1&posts%5Bpage%5D=1';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let postsResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({
                data: usersData,
                url: '/dashboard',
                dataPropName: 'users',
            });
            postsResult = useDataTable({
                data: postsData,
                url: '/dashboard',
                dataPropName: 'posts',
                visitOptions: { only: ['summary', 'posts'] },
            });
            return null;
        };
        render(<TestWrapper />);

        // Users changes page to 2 (pending).
        act(() => usersResult!.handlePageChange(2));
        const usersPage2 = vi
            .mocked(router.visit)
            .mock.calls.filter(
                (call) =>
                    typeof call[0] === 'string' && call[0].includes('users%5Bpage%5D=2')
            );
        expect(usersPage2.length).toBeGreaterThan(0);

        // Posts visits with a custom only: ['summary', 'posts']. The merged
        // only must preserve 'summary' and still include 'users'.
        act(() => postsResult!.handlePageChange(2));
        const postsPage2 = vi
            .mocked(router.visit)
            .mock.calls.filter(
                (call) =>
                    typeof call[0] === 'string' && call[0].includes('posts%5Bpage%5D=2')
            );
        expect(postsPage2.length).toBeGreaterThan(0);
        const only = postsPage2[postsPage2.length - 1][1]?.only as
            | string[]
            | undefined;
        expect(only).toEqual(expect.arrayContaining(['summary', 'users', 'posts']));
    });

    it('rolls back shared endpoint state when a second table adopts pending changes and fails', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let postsResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({
                data: usersData,
                url: '/api/tables',
                dataPropName: 'users',
            });
            postsResult = useDataTable({
                data: postsData,
                url: '/api/tables',
                dataPropName: 'posts',
            });
            return null;
        };
        render(<TestWrapper />);

        // 1. Users changes its search to "bob" (pending).
        act(() => {
            usersResult!.handleSearchChange('bob');
            vi.advanceTimersByTime(300);
        });
        const usersSearchCalls = vi
            .mocked(router.visit)
            .mock.calls.filter(
                (call) =>
                    typeof call[0] === 'string' && call[0].includes('users%5Bsearch%5D=bob')
            );
        expect(usersSearchCalls.length).toBeGreaterThan(0);

        // 2. Before users' request completes, posts makes a visit that adopts users[search]=bob.
        act(() => postsResult!.handlePageChange(2));
        const postsPage2Calls = vi
            .mocked(router.visit)
            .mock.calls.filter(
                (call) =>
                    typeof call[0] === 'string' && call[0].includes('posts%5Bpage%5D=2')
            );
        expect(postsPage2Calls.length).toBeGreaterThan(0);
        expect(postsPage2Calls[postsPage2Calls.length - 1][0]).toContain(
            'users%5Bsearch%5D=bob'
        );

        // 3. Posts' visit fails.
        const postsError = postsPage2Calls[postsPage2Calls.length - 1][1]?.onError as
            | ((errors: unknown) => void)
            | undefined;
        expect(postsError).toBeDefined();
        act(() => {
            postsError!({});
        });

        // 4. Users subsequently makes another request (pagination).
        // Neither the failed users[search]=bob nor posts[page]=2 should be replayed.
        vi.mocked(router.visit).mockClear();
        act(() => usersResult!.handlePageChange(2));
        expect(vi.mocked(router.visit)).toHaveBeenCalledTimes(1);
        const nextUsersUrl = vi.mocked(router.visit).mock.calls[0][0] as string;
        expect(nextUsersUrl).toContain('users%5Bpage%5D=2');
        expect(nextUsersUrl).not.toContain('users%5Bsearch%5D=bob');
        expect(nextUsersUrl).not.toContain('posts%5Bpage%5D=2');
    });

    it('updates shared acknowledged state when a second table succeeds after adopting pending changes', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let postsResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({
                data: usersData,
                url: '/api/tables',
                dataPropName: 'users',
            });
            postsResult = useDataTable({
                data: postsData,
                url: '/api/tables',
                dataPropName: 'posts',
            });
            return null;
        };
        render(<TestWrapper />);

        // 1. Users changes its search to "bob" (pending).
        act(() => {
            usersResult!.handleSearchChange('bob');
            vi.advanceTimersByTime(300);
        });

        // 2. Before users' request completes, posts adopts users[search]=bob and succeeds.
        act(() => postsResult!.handlePageChange(2));
        const postsCall = vi.mocked(router.visit).mock.calls.at(-1);
        const postsSuccess = postsCall?.[1]?.onSuccess as (() => void) | undefined;
        expect(postsSuccess).toBeDefined();
        act(() => {
            postsSuccess!();
        });

        // 3. Users makes a new visit (page 3) which fails.
        act(() => usersResult!.handlePageChange(3));
        const usersPage3Call = vi.mocked(router.visit).mock.calls.at(-1);
        const usersPage3Error = usersPage3Call?.[1]?.onError as
            | ((errors: unknown) => void)
            | undefined;
        expect(usersPage3Error).toBeDefined();
        act(() => {
            usersPage3Error!({});
        });

        // 4. Users makes a subsequent visit (sort): the previously acknowledged
        // users[search]=bob and posts[page]=2 must be preserved, while failed
        // users[page]=3 must be rolled back.
        vi.mocked(router.visit).mockClear();
        act(() => usersResult!.handleSortChange([{ id: 'name', desc: false }]));
        expect(vi.mocked(router.visit)).toHaveBeenCalledTimes(1);
        const nextUrl = vi.mocked(router.visit).mock.calls[0][0] as string;
        expect(nextUrl).toContain('users%5Bsearch%5D=bob');
        expect(nextUrl).toContain('posts%5Bpage%5D=2');
        expect(nextUrl).not.toContain('users%5Bpage%5D=3');
    });

    it('shares pending edits between explicit and implicit visits to the same endpoint', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '?users%5Bpage%5D=1&posts%5Bpage%5D=1';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let postsResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({
                data: usersData,
                url: '/dashboard',
                dataPropName: 'users',
            });
            postsResult = useDataTable({
                data: postsData,
                dataPropName: 'posts',
            });
            return null;
        };
        render(<TestWrapper />);

        // Explicit-URL table requests page 2 (pending).
        act(() => usersResult!.handlePageChange(2));

        // Implicit-URL table on the same path requests page 3 before response.
        act(() => postsResult!.handlePageChange(3));
        const lastCall = vi.mocked(router.visit).mock.calls.at(-1);
        const lastUrl = lastCall?.[0] as string;
        const only = lastCall?.[1]?.only as string[] | undefined;

        expect(lastUrl).toContain('users%5Bpage%5D=2');
        expect(lastUrl).toContain('posts%5Bpage%5D=3');
        expect(only).toEqual(expect.arrayContaining(['users', 'posts']));
    });

    it('discards canceled pending edits when no successor adopted them', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let postsResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({
                data: usersData,
                url: '/api/tables',
                dataPropName: 'users',
            });
            postsResult = useDataTable({
                data: postsData,
                url: '/api/tables',
                dataPropName: 'posts',
            });
            return null;
        };
        render(<TestWrapper />);

        act(() => usersResult!.handlePageChange(2));
        const cancelCb = vi.mocked(router.visit).mock.calls.at(-1)?.[1]?.onCancel as
            | (() => void)
            | undefined;
        expect(cancelCb).toBeDefined();
        act(() => {
            cancelCb!();
        });

        vi.mocked(router.visit).mockClear();
        act(() => postsResult!.handleSortChange([{ id: 'title', desc: false }]));
        const nextUrl = vi.mocked(router.visit).mock.calls[0][0] as string;
        expect(nextUrl).not.toContain('users%5Bpage%5D=2');
    });

    it('restores the search control value when a visit fails and rolls back', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '';

        const initialWithSearch: DataTableResult<TestUser> = {
            ...usersData,
            query: {
                ...usersData.query,
                search: 'alice',
            },
        };

        let usersResult: ReturnType<typeof useDataTable<TestUser>> | null = null;
        const TestWrapper = () => {
            usersResult = useDataTable({
                data: initialWithSearch,
                url: '/api/tables',
                dataPropName: 'users',
            });
            return null;
        };
        render(<TestWrapper />);

        expect(usersResult!.state.search).toBe('alice');

        act(() => {
            usersResult!.handleSearchChange('bob');
            vi.advanceTimersByTime(300);
        });
        expect(usersResult!.state.search).toBe('bob');

        const networkErrCb = vi.mocked(router.visit).mock.calls.at(-1)?.[1]
            ?.onNetworkError as ((err: Error) => void) | undefined;
        expect(networkErrCb).toBeDefined();
        act(() => {
            networkErrCb!(new Error('Network down'));
        });

        expect(usersResult!.state.search).toBe('alice');
    });

    it('preserves visitOptions.only: [] as a full reload', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            usersResult = useDataTable({
                data: usersData,
                url: '/dashboard',
                dataPropName: 'users',
                visitOptions: { only: [] },
            });
            return null;
        };
        render(<TestWrapper />);

        act(() => usersResult!.handlePageChange(2));
        const only = vi.mocked(router.visit).mock.calls.at(-1)?.[1]?.only;
        expect(only).toEqual([]);
    });

    it('does not acknowledge pending edits for props excluded by visitOptions.except', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let postsResult: ReturnType<typeof useDataTable> | null = null;

        const TestWrapper = () => {
            usersResult = useDataTable({
                data: usersData,
                url: '/api/tables',
                dataPropName: 'users',
            });
            postsResult = useDataTable({
                data: postsData,
                url: '/api/tables',
                dataPropName: 'posts',
                visitOptions: { except: ['users'] },
            });
            return null;
        };
        render(<TestWrapper />);

        // Users changes page to 2 (pending).
        act(() => usersResult!.handlePageChange(2));

        // Posts visits with except: ['users'] — must NOT include users in only
        // and must NOT clear users' pending state on success.
        act(() => postsResult!.handlePageChange(2));
        const postsCall = vi.mocked(router.visit).mock.calls.at(-1);
        const postsOnly = postsCall?.[1]?.only as string[] | undefined;
        const postsExcept = postsCall?.[1]?.except as string[] | undefined;
        expect(postsOnly).toEqual(['posts']);
        expect(postsExcept).toEqual(['users']);

        const postsSuccess = postsCall?.[1]?.onSuccess as (() => void) | undefined;
        act(() => {
            postsSuccess!();
        });

        // A subsequent users sort still includes 'users' in only and carries
        // users[page]=2 because it was not acknowledged by posts' excluded visit.
        vi.mocked(router.visit).mockClear();
        act(() => usersResult!.handleSortChange([{ id: 'name', desc: false }]));
        const nextCall = vi.mocked(router.visit).mock.calls[0];
        const nextUrl = nextCall[0] as string;
        expect(nextUrl).toContain('users%5Bpage%5D=2');
        expect(nextCall[1]?.only).toEqual(expect.arrayContaining(['users']));

        // If that users visit fails, users[page]=2 is still rolled back to 1
        // because posts' excluded visit did not mark it acknowledged.
        const usersError = nextCall[1]?.onError as ((errors: unknown) => void) | undefined;
        act(() => {
            usersError!({});
        });
        vi.mocked(router.visit).mockClear();
        act(() => postsResult!.handlePageChange(3));
        const afterRollbackUrl = vi.mocked(router.visit).mock.calls[0][0] as string;
        expect(afterRollbackUrl).not.toContain('users%5Bpage%5D=2');
    });

    it('does not recreate acknowledged endpoint state when onSuccess fires after unmount', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            usersResult = useDataTable({
                data: usersData,
                url: '/api/unmount-test',
                dataPropName: 'users',
            });
            return null;
        };
        const { unmount } = render(<TestWrapper />);

        act(() => usersResult!.handlePageChange(2));
        const onSuccess = vi.mocked(router.visit).mock.calls.at(-1)?.[1]?.onSuccess as
            | (() => void)
            | undefined;

        // Unmount before the server responds, then fire late onSuccess.
        unmount();
        act(() => {
            onSuccess!();
        });

        // Re-mounting should seed fresh from initialData (page 1), not stale page 2.
        vi.mocked(router.visit).mockClear();
        render(<TestWrapper />);
        act(() => usersResult!.handleSortChange([{ id: 'name', desc: false }]));
        const nextUrl = vi.mocked(router.visit).mock.calls[0][0] as string;
        expect(nextUrl).toContain('users%5Bpage%5D=1');
        expect(nextUrl).not.toContain('users%5Bpage%5D=2');
    });

    it('re-seeds endpoint query parameters after Strict Mode cleanup', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '';

        const outOfRangeData: DataTableResult<TestUser> = {
            ...usersData,
            meta: {
                ...usersData.meta,
                current_page: 5,
                last_page: 2,
            },
        };

        let usersResult: ReturnType<typeof useDataTable<TestUser>> | null = null;
        const TestWrapper = () => {
            usersResult = useDataTable({
                data: outOfRangeData,
                url: '/api/users?scope=staff',
                dataPropName: 'users',
            });
            return null;
        };

        render(
            <React.StrictMode>
                <TestWrapper />
            </React.StrictMode>
        );

        vi.mocked(router.visit).mockClear();
        act(() => usersResult!.handlePageChange(2));
        const nextUrl = vi.mocked(router.visit).mock.calls[0][0] as string;
        expect(nextUrl).toContain('scope=staff');
        expect(nextUrl).toContain('users%5Bpage%5D=2');
    });
});

