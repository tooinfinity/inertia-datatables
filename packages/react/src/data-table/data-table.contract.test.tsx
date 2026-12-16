import { act, render } from '@testing-library/react';
import { router } from '@inertiajs/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import requestsFixture from '../../../../tests/Fixtures/contracts/requests.json';
import emptyResponseFixture from '../../../../tests/Fixtures/contracts/responses/empty.json';
import responseFixture from '../../../../tests/Fixtures/contracts/responses/standard.json';
import errorFixture from '../../../../tests/Fixtures/contracts/errors/malformed-filter.json';
import type {
    DataTableColumnAlign,
    DataTableColumnFilterType,
    DataTableErrors,
    DataTableResponse,
} from './types';
import { useDataTable } from './use-data-table';

vi.mock('@inertiajs/react', () => ({
    router: { visit: vi.fn() },
    usePage: () => ({ props: {} }),
}));

type ContractRow = {
    id: number;
    name: string;
    email: string;
    status: string;
};

// JSON imports widen string literals, so validate enum fields before checking
// the complete fixture against the public response contract with `satisfies`.
function columnAlign(value: string): DataTableColumnAlign {
    if (value === 'left' || value === 'center' || value === 'right') {
        return value;
    }

    throw new Error(`Unsupported column alignment: ${value}`);
}

function columnFilterType(value: string | null): DataTableColumnFilterType | null {
    if (value === null || value === 'text' || value === 'select' || value === 'multi_select' || value === 'boolean') {
        return value;
    }

    throw new Error(`Unsupported column filter type: ${value}`);
}

const response = {
    ...responseFixture,
    columns: responseFixture.columns.map((column) => ({
        ...column,
        align: columnAlign(column.align),
        filter_type: columnFilterType(column.filter_type),
    })),
} satisfies DataTableResponse<ContractRow>;
const emptyResponse = {
    ...emptyResponseFixture,
    columns: emptyResponseFixture.columns.map((column) => ({
        ...column,
        align: columnAlign(column.align),
        filter_type: columnFilterType(column.filter_type),
    })),
} satisfies DataTableResponse<ContractRow>;
const request = requestsFixture.feature_rich;
const latestVisit = () => (router.visit as ReturnType<typeof vi.fn>).mock.calls.at(-1)!;

afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    window.history.replaceState({}, '', '/');
});

describe('frontend contract fixtures', () => {
    it('accepts and reads the shared response and nullable empty pagination metadata', () => {
        expect(response.data).toEqual(responseFixture.data);
        expect(response.meta).toEqual(responseFixture.meta);
        expect(response.columns[2]).toMatchObject({
            name: 'status',
            filter_type: 'select',
            filter_options: [
                { value: 'active', label: 'Active' },
                { value: 'pending', label: 'Pending' },
            ],
            align: 'center',
        });
        expect(response.config.query_keys).toEqual({
            page: 'page', per_page: 'per_page', search: 'search', searches: 'searches', sort: 'sort', filters: 'filters',
        });
        expect(emptyResponse.data).toEqual([]);
        expect(emptyResponse.meta.from).toBeNull();
        expect(emptyResponse.meta.to).toBeNull();
    });

    it('parses fixture query state and serializes sort, column search, filters, and pagination through the public hook', () => {
        vi.useFakeTimers();
        let table: ReturnType<typeof useDataTable<ContractRow>> | undefined;
        const Wrapper = () => {
            table = useDataTable<ContractRow>({ data: response });
            return null;
        };
        render(<Wrapper />);

        expect(table!.state).toEqual({
            page: request.expected.page,
            perPage: request.expected.per_page,
            search: request.expected.search,
            sort: request.expected.sort.map((sort) => ({ column: sort.column, direction: sort.direction })),
            searches: Object.fromEntries(request.expected.searches.map(({ column, value }) => [column, value])),
            filters: Object.fromEntries(request.expected.filters.map(({ column, value }) => [column, value])),
        });

        act(() => table!.handleSortChange(request.expected.sort.map(({ column, direction }) => ({
            id: column,
            desc: direction === 'desc',
        }))));
        expect(new URL(`http://localhost${latestVisit()[0]}`).searchParams.get('sort'))
            .toBe(request.input.sort);

        act(() => table!.handleColumnSearchChange('email', request.expected.searches[0].value));
        act(() => vi.advanceTimersByTime(response.config.debounce));
        expect(new URL(`http://localhost${latestVisit()[0]}`).searchParams.get('searches[email]'))
            .toBe(request.input.searches.email);

        act(() => table!.handleFilterChange('status', request.expected.filters[0].value));
        act(() => vi.advanceTimersByTime(response.config.debounce));
        const filterParams = new URL(`http://localhost${latestVisit()[0]}`).searchParams;
        expect(filterParams.getAll('filters[status][]')).toEqual(request.input.filters.status);

        act(() => table!.handleSearchChange(request.expected.search));
        act(() => vi.advanceTimersByTime(response.config.debounce));
        const searchParams = new URL(`http://localhost${latestVisit()[0]}`).searchParams;
        expect(searchParams.get('search')).toBe(request.input.search);
        expect(searchParams.get('page')).toBe('1');

        act(() => table!.handlePerPageChange(request.expected.per_page));
        const pageSizeParams = new URL(`http://localhost${latestVisit()[0]}`).searchParams;
        expect(pageSizeParams.get('per_page')).toBe(request.input.per_page);
        expect(pageSizeParams.get('page')).toBe('1');

        act(() => table!.handlePageChange(request.expected.page));
        expect(new URL(`http://localhost${latestVisit()[0]}`).searchParams.get('page'))
            .toBe(String(request.input.page));
    });

    it('uses custom names and a table query key from the shared request fixture', () => {
        const namespaced = requestsFixture.custom_namespaced;
        const keyedResponse: DataTableResponse<ContractRow> = {
            ...response,
            config: {
                ...response.config,
                query_keys: namespaced.query_config,
            },
        };
        let table: ReturnType<typeof useDataTable<ContractRow>> | undefined;
        const Wrapper = () => {
            table = useDataTable<ContractRow>({ data: keyedResponse, queryKey: namespaced.query_key });
            return null;
        };
        render(<Wrapper />);

        act(() => table!.handlePageChange(Number(namespaced.input.users.p)));
        const params = new URL(`http://localhost${latestVisit()[0]}`).searchParams;
        expect(params.get(`users[${namespaced.query_config.page}]`)).toBe(namespaced.input.users.p);
    });

    it('forwards the shared Inertia validation error shape through the public hook callback', () => {
        const validationErrors: DataTableErrors = errorFixture.inertia.errors;
        const onError = vi.fn();
        let table: ReturnType<typeof useDataTable<ContractRow>> | undefined;
        const Wrapper = () => {
            table = useDataTable<ContractRow>({ data: response, visitOptions: { onError } });
            return null;
        };
        render(<Wrapper />);

        act(() => table!.handlePageChange(2));
        const options = latestVisit()[1];
        act(() => options.onError(validationErrors));

        expect(onError).toHaveBeenCalledWith(errorFixture.inertia.errors);
    });
});
