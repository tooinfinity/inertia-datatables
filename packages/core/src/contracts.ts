/** Framework-neutral contract shared by frontend adapters. */
export type DataTableColumnAlign = 'left' | 'center' | 'right';

export type DataTableColumnFilterType = 'text' | 'select' | 'multi_select' | 'boolean';

export interface DataTableColumnContract {
    name: string;
    label: string;
    sortable: boolean;
    searchable: boolean;
    filterable: boolean;
    hidden: boolean;
    filter_type?: DataTableColumnFilterType | null;
    filter_options?: Array<{ value: string | number; label: string }>;
    align?: DataTableColumnAlign;
}

export interface DataTableMeta {
    current_page: number;
    per_page: number;
    from: number | null;
    to: number | null;
    total: number;
    last_page: number;
}

export interface DataTableQuery {
    page: number;
    per_page: number;
    search: string;
    sort: Array<{ column: string; direction: string }>;
    searches: Array<{ column: string; value: string }>;
    filters: Array<{ column: string; value: unknown }>;
}

export interface DataTableQueryKeys {
    page: string;
    per_page: string;
    search: string;
    searches: string;
    sort: string;
    filters: string;
}

export interface DataTableConfig {
    debounce: number;
    max_sorts?: number;
    per_page_options: number[];
    query_keys?: DataTableQueryKeys;
}

export interface DataTableResponse<TData = Record<string, unknown>> {
    data: TData[];
    meta: DataTableMeta;
    query: DataTableQuery;
    columns: DataTableColumnContract[];
    config: DataTableConfig;
}
