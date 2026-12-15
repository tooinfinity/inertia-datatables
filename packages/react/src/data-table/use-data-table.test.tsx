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
        global.location.pathname = '/';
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

    it('namespaces every query category and preserves another table on the shared endpoint', () => {
        const first = createMockData({
            query: {
                page: 2,
                per_page: 10,
                search: 'alice',
                sort: [{ column: 'name', direction: 'desc' }],
                searches: [{ column: 'email', value: 'example.com' }],
                filters: [{ column: 'status', value: ['active', 'pending'] }],
            },
        });
        const second = createMockData();
        global.location.search = '?orders%5Bpage%5D=3&orders%5Bsearch%5D=invoice&custom=preserve';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let ordersResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            usersResult = useDataTable({ data: first, queryKey: 'users', dataPropName: 'users' });
            ordersResult = useDataTable({ data: second, queryKey: 'orders', dataPropName: 'orders' });
            return null;
        };
        render(<TestWrapper />);

        expect(usersResult!.state).toMatchObject({
            page: 2,
            perPage: 10,
            search: 'alice',
            sort: [{ column: 'name', direction: 'desc' }],
            searches: { email: 'example.com' },
            filters: { status: ['active', 'pending'] },
        });
        expect(ordersResult!.state).toMatchObject({ page: 1, perPage: 25, search: '' });

        act(() => usersResult!.handleSortChange([{ id: 'email', desc: true }]));
        expect(router.visit).toHaveBeenLastCalledWith(
            expect.stringContaining('users%5Bsort%5D=-email'),
            expect.objectContaining({ only: ['users'] })
        );

        act(() => usersResult!.handlePageChange(4));
        expect(router.visit).toHaveBeenLastCalledWith(
            expect.stringContaining('users%5Bpage%5D=4'),
            expect.objectContaining({ only: ['users'] })
        );
    });

    it('preserves concurrent pending query updates from tables sharing an explicit endpoint', () => {
        global.location.pathname = '/dashboard';
        global.location.search =
            '?users%5Bpage%5D=3&users%5Bper_page%5D=10&users%5Bsearch%5D=old&users%5Bsort%5D=-name&users%5Bsearches%5D%5Bemail%5D=example.com&users%5Bfilters%5D%5Bstatus%5D=active';
        const usersData = createMockData({
            query: {
                page: 3,
                per_page: 10,
                search: 'old',
                sort: [{ column: 'name', direction: 'desc' }],
                searches: [{ column: 'email', value: 'example.com' }],
                filters: [{ column: 'status', value: 'active' }],
            },
        });
        const ordersData = createMockData();

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let ordersResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            usersResult = useDataTable({ data: usersData, url: '/dashboard', queryKey: 'users' });
            ordersResult = useDataTable({ data: ordersData, url: '/dashboard', queryKey: 'orders' });
            return null;
        };
        render(<TestWrapper />);

        act(() => usersResult!.handleSearchChange('alice'));
        act(() => vi.advanceTimersByTime(300));
        act(() => usersResult!.handlePageChange(5));
        act(() => ordersResult!.handleFilterChange('status', 'paid'));
        act(() => vi.advanceTimersByTime(300));

        const ordersVisit = router.visit.mock.calls.at(-1)![0];
        expect(ordersVisit).toContain('users%5Bpage%5D=5');
        expect(ordersVisit).toContain('users%5Bper_page%5D=10');
        expect(ordersVisit).toContain('users%5Bsearch%5D=alice');
        expect(ordersVisit).toContain('users%5Bsort%5D=-name');
        expect(ordersVisit).toContain('users%5Bsearches%5D%5Bemail%5D=example.com');
        expect(ordersVisit).toContain('users%5Bfilters%5D%5Bstatus%5D=active');
        expect(ordersVisit).toContain('orders%5Bfilters%5D%5Bstatus%5D=paid');
    });

    it('restores both keyed tables when Inertia navigates backward and forward in history', async () => {
        const makeTableData = (query: ReturnType<typeof createMockData>['query']) => createMockData({ query });
        const initialUsers = makeTableData({
            page: 2,
            per_page: 10,
            search: 'old-user',
            sort: [{ column: 'name', direction: 'desc' }],
            searches: [{ column: 'email', value: 'example.com' }],
            filters: [{ column: 'status', value: 'active' }],
        });
        const initialOrders = makeTableData({
            page: 4,
            per_page: 50,
            search: 'old-order',
            sort: [{ column: 'email', direction: 'asc' }],
            searches: [{ column: 'name', value: 'invoice' }],
            filters: [{ column: 'status', value: 'pending' }],
        });
        const nextUsers = makeTableData({
            ...initialUsers.query,
            page: 1,
            search: 'alice',
            filters: [{ column: 'status', value: 'active' }],
        });
        const nextOrders = makeTableData({
            ...initialOrders.query,
            page: 2,
            search: 'invoice',
            filters: [{ column: 'status', value: 'paid' }],
        });
        const initialSearch =
            '?users%5Bpage%5D=2&users%5Bper_page%5D=10&users%5Bsearch%5D=old-user&users%5Bsort%5D=-name&users%5Bsearches%5D%5Bemail%5D=example.com&users%5Bfilters%5D%5Bstatus%5D=active' +
            '&orders%5Bpage%5D=4&orders%5Bper_page%5D=50&orders%5Bsearch%5D=old-order&orders%5Bsort%5D=email&orders%5Bsearches%5D%5Bname%5D=invoice&orders%5Bfilters%5D%5Bstatus%5D=pending';
        const nextSearch = '?users%5Bsearch%5D=alice&orders%5Bsearch%5D=invoice';

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let ordersResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = ({ users, orders }: { users: typeof initialUsers; orders: typeof initialOrders }) => {
            usersResult = useDataTable({ data: users, queryKey: 'users' });
            ordersResult = useDataTable({ data: orders, queryKey: 'orders' });
            return null;
        };
        const { rerender } = render(<TestWrapper users={initialUsers} orders={initialOrders} />);
        const onPopState = (event: PopStateEvent) => {
            global.location.search = event.state.search;
            rerender(
                event.state.entry === 'initial' ?
                    <TestWrapper users={initialUsers} orders={initialOrders} /> :
                    <TestWrapper users={nextUsers} orders={nextOrders} />
            );
        };
        window.addEventListener('popstate', onPopState);
        window.history.replaceState({ entry: 'initial', search: initialSearch }, '', '/?entry=initial');

        // Inertia visits create the subsequent history entry and server response.
        act(() => usersResult!.handleSearchChange('alice'));
        act(() => ordersResult!.handleSearchChange('invoice'));
        act(() => vi.advanceTimersByTime(300));
        global.location.search = nextSearch;
        window.history.pushState({ entry: 'next', search: nextSearch }, '', '/?entry=next');
        rerender(<TestWrapper users={nextUsers} orders={nextOrders} />);

        expect(usersResult!.state).toMatchObject({ page: 1, search: 'alice' });
        expect(ordersResult!.state).toMatchObject({ page: 2, search: 'invoice' });

        // Inertia restores the prior entry's URL and server props on back.
        await act(async () => {
            await new Promise<void>((resolve) => {
                window.addEventListener('popstate', () => resolve(), { once: true });
                window.history.back();
            });
        });

        expect(usersResult!.state).toMatchObject({
            page: 2,
            perPage: 10,
            search: 'old-user',
            sort: [{ column: 'name', direction: 'desc' }],
            searches: { email: 'example.com' },
            filters: { status: 'active' },
        });
        expect(ordersResult!.state).toMatchObject({
            page: 4,
            perPage: 50,
            search: 'old-order',
            sort: [{ column: 'email', direction: 'asc' }],
            searches: { name: 'invoice' },
            filters: { status: 'pending' },
        });

        // Inertia restores the subsequent entry on forward navigation.
        await act(async () => {
            await new Promise<void>((resolve) => {
                window.addEventListener('popstate', () => resolve(), { once: true });
                window.history.forward();
            });
        });

        expect(usersResult!.state).toMatchObject({ page: 1, search: 'alice' });
        expect(ordersResult!.state).toMatchObject({ page: 2, search: 'invoice' });
        window.removeEventListener('popstate', onPopState);
    });

    it('rejects a query namespace that collides with a configured query name', () => {
        const initialData = createMockData();
        const TestWrapper = () => useDataTable({ data: initialData, queryKey: 'search' });

        expect(() => render(<TestWrapper />)).toThrow(
            'queryKey "search" cannot match a configured query parameter name'
        );
    });

    it('uses custom configured query names inside the namespace', () => {
        global.location.search = '?orders%5Bpage%5D=3&orders%5Bsearch%5D=invoice&custom=preserve';
        const initialData = createMockData({
            config: {
                debounce: 300,
                per_page_options: [10, 25, 50],
                query_keys: {
                    page: 'p',
                    per_page: 'pp',
                    search: 'q',
                    searches: 'se',
                    sort: 's',
                    filters: 'fi',
                },
            },
        });
        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            capturedResult = useDataTable({ data: initialData, queryKey: 'users' });
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleColumnSearchChange('name', 'ada'));
        act(() => vi.advanceTimersByTime(300));
        expect(router.visit).toHaveBeenLastCalledWith(
            expect.stringContaining('users%5Bse%5D%5Bname%5D=ada'),
            expect.any(Object)
        );
        expect(router.visit.mock.calls.at(-1)![0]).toContain('users%5Bp%5D=1');

        act(() => capturedResult!.handleFilterChange('status', ['active', 'pending']));
        act(() => vi.advanceTimersByTime(300));
        const filterVisit = router.visit.mock.calls.at(-1)![0];
        expect(filterVisit).toContain('users%5Bfi%5D%5Bstatus%5D%5B%5D=active');
        expect(filterVisit).toContain('users%5Bfi%5D%5Bstatus%5D%5B%5D=pending');
        expect(filterVisit).toContain('users%5Bp%5D=1');
        expect(filterVisit).toContain('orders%5Bpage%5D=3');
        expect(filterVisit).toContain('custom=preserve');
    });

    it('does not clear a later table visit when an earlier shared-endpoint visit is cancelled', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '?users%5Bsearch%5D=old';
        const usersData = createMockData({
            query: { ...createMockData().query, search: 'old' },
        });
        const ordersData = createMockData();

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let ordersResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            usersResult = useDataTable({ data: usersData, url: '/dashboard', queryKey: 'users' });
            ordersResult = useDataTable({ data: ordersData, url: '/dashboard', queryKey: 'orders' });
            return null;
        };
        render(<TestWrapper />);

        act(() => usersResult!.handleSearchChange('pending-user-search'));
        act(() => vi.advanceTimersByTime(300));
        const earlierVisit = router.visit.mock.calls.at(-1)!;

        act(() => ordersResult!.handleFilterChange('status', 'paid'));
        act(() => vi.advanceTimersByTime(300));
        const laterVisit = router.visit.mock.calls.at(-1)!;

        act(() => earlierVisit[1].onCancel());
        act(() => ordersResult!.handlePageChange(2));

        const nextVisit = router.visit.mock.calls.at(-1)![0];
        expect(laterVisit[0]).toContain('orders%5Bfilters%5D%5Bstatus%5D=paid');
        expect(nextVisit).toContain('orders%5Bfilters%5D%5Bstatus%5D=paid');
        expect(nextVisit).toContain('orders%5Bpage%5D=2');
    });

    it('does not replay query updates from the latest failed shared-endpoint visit', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '?users%5Bsearch%5D=old';
        const usersData = createMockData({
            query: { ...createMockData().query, search: 'old' },
        });
        const ordersData = createMockData();

        let usersResult: ReturnType<typeof useDataTable> | null = null;
        let ordersResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            usersResult = useDataTable({ data: usersData, url: '/dashboard', queryKey: 'users' });
            ordersResult = useDataTable({ data: ordersData, url: '/dashboard', queryKey: 'orders' });
            return null;
        };
        render(<TestWrapper />);

        act(() => usersResult!.handleSearchChange('failed-search'));
        act(() => vi.advanceTimersByTime(300));
        act(() => ordersResult!.handleFilterChange('status', 'failed-filter'));
        act(() => vi.advanceTimersByTime(300));
        act(() => router.visit.mock.calls.at(-1)![1].onNetworkError(new Error('request failed')));

        act(() => ordersResult!.handlePageChange(2));

        const retryVisit = router.visit.mock.calls.at(-1)![0];
        expect(retryVisit).not.toContain('users%5Bsearch%5D=failed-search');
        expect(retryVisit).toContain('users%5Bsearch%5D=old');
        expect(retryVisit).not.toContain('orders%5Bfilters%5D%5Bstatus%5D=failed-filter');
        expect(retryVisit).toContain('orders%5Bpage%5D=2');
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

    it('preserves live flat query parameters when visiting a keyed table on the shared page', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '?page=4&search=alice&users%5Bpage%5D=1';
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            capturedResult = useDataTable({ data: initialData, url: '/dashboard', queryKey: 'users' });
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handlePageChange(2));

        const params = new URLSearchParams(router.visit.mock.calls.at(-1)![0].split('?')[1]);
        expect(params.get('page')).toBe('4');
        expect(params.get('search')).toBe('alice');
        expect(params.get('users[page]')).toBe('2');
    });

    it('does not restore a configured filter cleared before a later pagination visit', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '?users%5Bfilters%5D%5Bstatus%5D=active';
        const initialData = createMockData({
            query: {
                ...createMockData().query,
                filters: [{ column: 'status', value: 'active' }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            capturedResult = useDataTable({
                data: initialData,
                url: '/dashboard?users%5Bfilters%5D%5Bstatus%5D=active',
                queryKey: 'users',
            });
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleClearColumnFilter('status'));
        act(() => vi.advanceTimersByTime(300));
        const [clearUrl, clearOptions] = router.visit.mock.calls.at(-1)!;
        expect(new URL(clearUrl, 'http://localhost').searchParams.has('users[filters][status]')).toBe(false);
        act(() => clearOptions.onSuccess?.());
        global.location.search = new URL(clearUrl, 'http://localhost').search;

        act(() => capturedResult!.handlePageChange(2));

        const params = new URLSearchParams(router.visit.mock.calls.at(-1)![0].split('?')[1]);
        expect(params.get('users[page]')).toBe('2');
        expect(params.has('users[filters][status]')).toBe(false);
    });

    it('does not restore a configured multi-value filter cleared to an empty array', () => {
        global.location.pathname = '/dashboard';
        global.location.search =
            '?users%5Bfilters%5D%5Bstatus%5D%5B%5D=active&users%5Bfilters%5D%5Bstatus%5D%5B%5D=pending';
        const initialData = createMockData({
            query: {
                ...createMockData().query,
                filters: [{ column: 'status', value: ['active', 'pending'] }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            capturedResult = useDataTable({
                data: initialData,
                url: '/dashboard?users%5Bfilters%5D%5Bstatus%5D%5B%5D=active&users%5Bfilters%5D%5Bstatus%5D%5B%5D=pending',
                queryKey: 'users',
            });
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleFilterChange('status', []));
        act(() => vi.advanceTimersByTime(300));
        const [clearUrl, clearOptions] = router.visit.mock.calls.at(-1)!;
        expect(new URL(clearUrl, 'http://localhost').searchParams.has('users[filters][status][]')).toBe(false);
        act(() => clearOptions.onSuccess?.());
        global.location.search = new URL(clearUrl, 'http://localhost').search;

        act(() => capturedResult!.handlePageChange(2));

        const params = new URLSearchParams(router.visit.mock.calls.at(-1)![0].split('?')[1]);
        expect(params.get('users[page]')).toBe('2');
        expect(params.has('users[filters][status][]')).toBe(false);
    });

    it('preserves every value when seeding an absent keyed multi-value filter', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '';
        const initialData = createMockData({
            query: {
                ...createMockData().query,
                filters: [{ column: 'status', value: ['active', 'pending'] }],
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            capturedResult = useDataTable({ data: initialData, url: '/dashboard', queryKey: 'users' });
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handlePageChange(2));

        const params = new URLSearchParams(router.visit.mock.calls.at(-1)![0].split('?')[1]);
        expect(params.getAll('users[filters][status][]')).toEqual(['active', 'pending']);
    });

    it('seeds a keyed explicit endpoint on another path without leaking flat DataTable parameters', () => {
        const initialData = createMockData({
            query: {
                ...createMockData().query,
                page: 3,
                per_page: 10,
                search: 'server-search',
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            capturedResult = useDataTable({
                data: initialData,
                url: '/reports?page=9&per_page=50&search=legacy&custom=preserve',
                queryKey: 'users',
            });
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handlePageChange(4));

        const params = new URLSearchParams(router.visit.mock.calls.at(-1)![0].split('?')[1]);
        expect(params.get('users[page]')).toBe('4');
        expect(params.get('users[per_page]')).toBe('10');
        expect(params.get('users[search]')).toBe('server-search');
        expect(params.get('custom')).toBe('preserve');
        expect(params.has('page')).toBe(false);
        expect(params.has('per_page')).toBe(false);
        expect(params.has('search')).toBe(false);
    });

    it('preserves configured keyed endpoint values without leaking flat DataTable parameters', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '?orders%5Bpage%5D=2&search=legacy-browser';
        const initialData = createMockData({
            query: {
                ...createMockData().query,
                page: 3,
                per_page: 10,
                search: 'server-search',
            },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            capturedResult = useDataTable({
                data: initialData,
                url: '/dashboard?users%5Bpage%5D=8&users%5Bper_page%5D=50&users%5Bsearch%5D=configured&search=legacy-endpoint&custom=preserve',
                queryKey: 'users',
            });
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handlePageChange(4));

        const params = new URLSearchParams(router.visit.mock.calls.at(-1)![0].split('?')[1]);
        expect(params.get('users[page]')).toBe('4');
        expect(params.get('users[per_page]')).toBe('50');
        expect(params.get('users[search]')).toBe('configured');
        expect(params.get('orders[page]')).toBe('2');
        expect(params.get('custom')).toBe('preserve');
        expect(params.get('search')).toBe('legacy-browser');
        expect(params.has('page')).toBe(false);
        expect(params.has('per_page')).toBe(false);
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

    it('preserves an unkeyed pending search when a keyed table paginates on the same endpoint', () => {
        global.location.pathname = '/dashboard';
        global.location.search = '?search=old&custom=preserve';

        const unkeyedData = createMockData({
            query: { ...createMockData().query, search: 'old' },
        });
        const keyedData = createMockData();

        let unkeyedResult: ReturnType<typeof useDataTable> | null = null;
        let keyedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            unkeyedResult = useDataTable({
                data: unkeyedData,
                dataPropName: 'searchResults',
                url: '/dashboard',
            });
            keyedResult = useDataTable({
                data: keyedData,
                dataPropName: 'userResults',
                url: '/dashboard',
                queryKey: 'users',
            });
            return null;
        };
        render(<TestWrapper />);

        // The first synchronous visit is still pending when the keyed table
        // starts its pagination visit, which interrupts the earlier visit.
        act(() => unkeyedResult!.handleSearchChange('new'));
        act(() => vi.advanceTimersByTime(300));
        expect(router.visit).toHaveBeenCalledTimes(1);

        act(() => keyedResult!.handlePageChange(2));

        const paginationVisit = router.visit.mock.calls.at(-1)![0];
        expect(paginationVisit).toContain('search=new');
        expect(paginationVisit).not.toContain('search=old');
        expect(paginationVisit).toContain('users%5Bpage%5D=2');
        expect(paginationVisit).toContain('custom=preserve');
        expect(router.visit.mock.calls.at(-1)![1]).toEqual(
            expect.objectContaining({ only: ['userResults', 'searchResults'] })
        );
    });

    it('preserves a submitted search when pagination occurs before the browser URL updates', () => {
        global.location.pathname = '/users';
        global.location.search = '?search=old&custom=preserve';
        const initialData = createMockData({
            query: { ...createMockData().query, search: 'old' },
        });

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            capturedResult = useDataTable({ data: initialData, url: '/users' });
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handleSearchChange('new'));
        act(() => vi.advanceTimersByTime(300));
        act(() => capturedResult!.handlePageChange(2));

        const pageVisit = router.visit.mock.calls.at(-1)![0];
        expect(pageVisit).toContain('search=new');
        expect(pageVisit).not.toContain('search=old');
        expect(pageVisit).toContain('page=2');
        expect(pageVisit).toContain('custom=preserve');
    });

    it('preserves repeated configured endpoint parameters on the current path', () => {
        global.location.pathname = '/users';
        global.location.search = '';
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            capturedResult = useDataTable({
                data: initialData,
                url: '/users?tags%5B%5D=a&tags%5B%5D=b',
            });
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handlePageChange(2));

        const pageVisit = router.visit.mock.calls.at(-1)![0];
        expect(pageVisit.match(/tags%5B%5D=/g)).toHaveLength(2);
        expect(pageVisit).toContain('tags%5B%5D=a');
        expect(pageVisit).toContain('tags%5B%5D=b');
    });

    it('preserves configured endpoint parameters on the current path without restoring cleared filters', () => {
        global.location.pathname = '/users';
        global.location.search = '?custom=preserve&view=active';
        const initialData = createMockData();

        let capturedResult: ReturnType<typeof useDataTable> | null = null;
        const TestWrapper = () => {
            capturedResult = useDataTable({
                data: initialData,
                url: '/users?filters%5Bstatus%5D=active&view=compact',
            });
            return null;
        };
        render(<TestWrapper />);

        act(() => capturedResult!.handlePageChange(2));
        let pageVisit = router.visit.mock.calls.at(-1)![0];
        expect(pageVisit).toContain('filters%5Bstatus%5D=active');
        expect(pageVisit).toContain('view=compact');
        expect(pageVisit).not.toContain('view=active');
        expect(pageVisit).toContain('custom=preserve');

        act(() => capturedResult!.handleFilterChange('status', ''));
        act(() => vi.advanceTimersByTime(300));
        act(() => capturedResult!.handlePageChange(3));

        pageVisit = router.visit.mock.calls.at(-1)![0];
        expect(pageVisit).not.toContain('filters%5Bstatus%5D=active');
        expect(pageVisit).toContain('view=compact');
        expect(pageVisit).toContain('custom=preserve');
        expect(pageVisit).toContain('page=3');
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
