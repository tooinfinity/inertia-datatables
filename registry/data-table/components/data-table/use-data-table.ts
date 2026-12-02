'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

// useLayoutEffect in the browser to apply generation changes before paint;
// falls back to useEffect during server-side rendering to avoid SSR warnings.
const useIsomorphicLayoutEffect =
    typeof window !== 'undefined' && typeof window.document !== 'undefined'
        ? useLayoutEffect
        : useEffect;
import {
    createColumnHelper,
    useTable,
    type ColumnDef,
    type ColumnFiltersState,
    type ColumnVisibilityState,
    type PaginationState,
    type RowData,
    type RowSelectionState,
    type SortingState,
} from '@tanstack/react-table';
import { router, usePage } from '@inertiajs/react';
import type {
    DataTableState,
    DataTableOptions,
    DataTableColumn,
    DataTableColumnDef,
    DataTableErrors,
    DataTableHttpException,
    DataTableQuery,
} from './types';
import { dataTableFeatures, type DataTableFeatures } from './table-features';
import { defaultCellFormatter } from './cell-formatters';

type ColumnSearchesState = Record<string, string>;

type StateUpdater<T> = T | ((_old: T) => T);

/**
 * Effective query-string key names. Defaults match the PHP defaults when the
 * backend does not send `config.query_keys` (older versions).
 */
interface QueryKeys {
    page: string;
    per_page: string;
    search: string;
    searches: string;
    sort: string;
    filters: string;
}

const DEFAULT_QUERY_KEYS: QueryKeys = {
    page: 'page',
    per_page: 'per_page',
    search: 'search',
    searches: 'searches',
    sort: 'sort',
    filters: 'filters',
};

/**
 * Seeds DataTable-owned query parameters from the initial server state into the
 * endpoint query, preserving any parameters already configured on the endpoint
 * URL itself. Empty values are skipped so they do not pollute the URL.
 */
function seedEndpointQuery(
    params: URLSearchParams,
    query: DataTableQuery,
    keys: QueryKeys
): URLSearchParams {
    const setIfMissing = (key: string, value: string | undefined) => {
        if (value !== '' && value !== null && value !== undefined && !params.has(key)) {
            params.set(key, value);
        }
    };

    setIfMissing(keys.page, String(query.page));
    setIfMissing(keys.per_page, String(query.per_page));
    setIfMissing(keys.search, query.search);

    const sortString = query.sort
        .map((s) => (s.direction === 'desc' ? `-${s.column}` : s.column))
        .join(',');
    setIfMissing(keys.sort, sortString || undefined);

    query.searches.forEach((s) => {
        setIfMissing(`${keys.searches}[${s.column}]`, s.value);
    });

    query.filters.forEach((f) => {
        const key = `${keys.filters}[${f.column}]`;
        if (Array.isArray(f.value)) {
            // Preserve an existing endpoint filter entirely; otherwise append
            // every selected value so an initial/recovery visit does not
            // silently drop array members already present on the URL.
            if (!params.has(`${key}[]`)) {
                f.value.forEach((v) => params.append(`${key}[]`, String(v)));
            }
        } else if (f.value !== '' && f.value !== null && f.value !== undefined) {
            setIfMissing(key, String(f.value as string));
        }
    });

    return params;
}

/** Id of the client side column that renders the row actions. */
export const DATA_TABLE_ACTIONS_COLUMN_ID = '__actions';

/**
 * Pending query params per explicit endpoint URL, shared across all table
 * instances targeting that URL.
 *
 * When two tables share an endpoint and issue rapid successive visits before
 * Inertia has updated the browser URL, each table needs to see the other's
 * latest pending state. This map bridges that gap: every visit reads the
 * shared pending state for its URL and writes back its merged result, so
 * consecutive visits compose correctly even when the browser URL lags behind.
 */
const pendingEndpointParamsByUrl = new Map<string, Record<string, Record<string, unknown>>>();
const endpointQueryByUrl = new Map<string, URLSearchParams>();
const acknowledgedQueryByUrl = new Map<string, URLSearchParams>();
const endpointBrowserKeysByUrl = new Map<string, Set<string>>();
const seededInstancesByUrl = new Map<string, Set<object>>();
const rollbackListenersByUrl = new Map<string, Set<(acknowledged: URLSearchParams) => void>>();
const mountCountByUrl = new Map<string, number>();

function resolveEndpointIdentity(endpoint: string): string {
    const endpointUrl = new URL(endpoint, window.location.href);

    return endpointUrl.pathname + endpointUrl.search;
}

function applyParamsToSearchParams(
    target: URLSearchParams,
    params: Record<string, unknown>
): void {
    Object.entries(params).forEach(([key, value]) => {
        // Remove any leftover scalar or array form of this key so
        // multi-value filters (`filters[col][]=a&filters[col][]=b`) are
        // written correctly and can be fully cleared. Also remove
        // indexed array entries (`filters[col][0]`, `filters[col][1]`)
        // so clearing a filter fully removes all its values.
        const indexedPrefix = `${key}[`;
        const keysToDelete: string[] = [key, `${key}[]`];
        for (const existingKey of target.keys()) {
            if (existingKey.startsWith(indexedPrefix)) {
                keysToDelete.push(existingKey);
            }
        }
        keysToDelete.forEach((k) => target.delete(k));

        if (Array.isArray(value)) {
            value.forEach((item) => target.append(`${key}[]`, String(item as string)));
        } else if (value !== '' && value !== null && value !== undefined) {
            target.set(key, String(value as string));
        }
    });
}

/**
 * Reads the current Inertia page props without requiring an Inertia context.
 *
 * Returns `null` when the component is rendered outside of an Inertia page.
 */
function useInertiaPageProps(): Record<string, unknown> | null {
    try {
        const page = usePage();
        return (page?.props ?? null) as Record<string, unknown> | null;
    } catch {
        return null;
    }
}

/**
 * Detects whether the bundle runs in a development environment.
 *
 * Vite exposes `import.meta.env.DEV`, every other toolchain is detected
 * through `process.env.NODE_ENV`.
 */
function isDevelopmentEnvironment(): boolean {
    const viteDev = (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV;

    if (typeof viteDev === 'boolean') {
        return viteDev;
    }

    const nodeEnv = (globalThis as { process?: { env?: { NODE_ENV?: string } } }).process?.env
        ?.NODE_ENV;

    return nodeEnv === 'development';
}

export function useDataTable<TData extends RowData = Record<string, unknown>>({
    data: initialData,
    dataPropName = 'data',
    columns: columnOverrides,
    cells,
    actions,
    visitOptions,
    url,
    rowKey,
    enableRowSelection,
    onRowSelectionChange,
}: DataTableOptions<TData>) {
    const mountedRef = useRef(false);
    const debounceTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
    const sortingRef = useRef<SortingState>([]);
    const warnedPropRef = useRef<string | null>(null);
    // Tracks the last explicit endpoint URL this hook instance seeded into the
    // shared endpoint-level query state (`endpointQueryByUrl` and
    // `acknowledgedQueryByUrl`), plus a stable token for this hook instance so
    // Strict Mode cleanup re-seeds if the endpoint maps were cleared.
    const endpointUrlRef = useRef<string | null>(null);
    const instanceTokenRef = useRef<object>({});
    // Track the last value sent to the server for each debounced field
    const lastSentRef = useRef<{
        search: string;
        searches: Record<string, string>;
        filters: Record<string, unknown>;
    }>({
        search: initialData.query.search,
        searches: Object.fromEntries(initialData.query.searches.map((s) => [s.column, s.value])),
        filters: Object.fromEntries(initialData.query.filters.map((f) => [f.column, f.value])),
    });
    // Tracks the recovery context (page + endpoint) for which an
    // out-of-range recovery visit was already initiated, so repeated renders
    // (incl. StrictMode double-invoke) do not issue duplicate recovery visits.
    // Cleared once a valid response arrives or the page becomes valid again.
    const recoveredPageRef = useRef<{ page: number; url: string | null } | null>(null);

    const [state, setState] = useState<DataTableState>({
        page: initialData.query.page,
        perPage: initialData.query.per_page,
        search: initialData.query.search,
        sort: initialData.query.sort.map((s) => ({
            column: s.column,
            direction: s.direction as 'asc' | 'desc',
        })),
        searches: Object.fromEntries(
            initialData.query.searches.map((s) => [s.column, s.value])
        ),
        filters: Object.fromEntries(
            initialData.query.filters.map((f) => [f.column, f.value])
        ),
    });

    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<DataTableErrors | null>(null);

    const debounceMs = initialData.config?.debounce ?? 300;
    const perPageOptions = initialData.config?.per_page_options ?? [10, 25, 50, 100];
    const KEYS: QueryKeys = useMemo<QueryKeys>(
        () => ({
            ...DEFAULT_QUERY_KEYS,
            ...(initialData.config?.query_keys),
        }),
        [initialData.config?.query_keys]
    );

    const initialColumnVisibility = useMemo<Record<string, boolean>>(() => {
        const visibility: Record<string, boolean> = {};
        initialData.columns.forEach((col) => {
            visibility[col.name] = !col.hidden;
        });
        return visibility;
    }, [initialData.columns]);

    const columnHelper = useMemo(() => createColumnHelper<DataTableFeatures, TData>(), []);

    const columns = useMemo<ColumnDef<DataTableFeatures, TData, unknown>[]>(() => {
        const overrides = new Map<string, DataTableColumnDef<TData>>();

        (columnOverrides ?? []).forEach((override) => {
            if (override.id) {
                overrides.set(override.id, override);
            }
        });

        const serverColumns = initialData.columns.map((col: DataTableColumn<TData>) => {
            const override = overrides.get(col.name);
            const renderer = cells?.[col.name] ?? col.cell ?? defaultCellFormatter;

            const base = columnHelper.accessor(
                (row: TData) => row[col.name as keyof TData] as unknown,
                {
                    header: col.label,
                    id: col.name,
                    cell: (info) => renderer(info),
                    enableSorting: col.sortable,
                    enableGlobalFilter: col.searchable,
                    enableColumnFilter: col.filterable,
                    meta: {
                        searchable: col.searchable,
                        filterable: col.filterable,
                        filter_type: col.filter_type,
                        filter_options: col.filter_options,
                        align: col.align ?? 'left',
                    },
                }
            );

            if (!override) {
                return base;
            }

            // The server capabilities stay authoritative, an override may only
            // disable them. Enabling a capability the server does not support
            // would produce a rejected request.
            return {
                ...base,
                ...override,
                enableSorting: col.sortable && override.enableSorting !== false,
                enableGlobalFilter: col.searchable && override.enableGlobalFilter !== false,
                enableColumnFilter: col.filterable && override.enableColumnFilter !== false,
                meta: {
                    ...(base.meta),
                    ...(override.meta),
                },
            } as ColumnDef<DataTableFeatures, TData, unknown>;
        });

        const serverColumnNames = new Set(initialData.columns.map((col) => col.name));

        // Overrides that do not match a server column become client side columns.
        const clientColumns = Array.from(overrides.entries())
            .filter(([id]) => !serverColumnNames.has(id))
            .map(([id, override]) =>
                ({
                    ...override,
                    id,
                    enableSorting: false,
                    enableGlobalFilter: false,
                    enableColumnFilter: false,
                    meta: {
                        ...(override.meta),
                        client_only: true,
                    },
                }) as ColumnDef<DataTableFeatures, TData, unknown>
            );

        if (!actions) {
            return [...serverColumns, ...clientColumns];
        }

        const actionsColumn: ColumnDef<DataTableFeatures, TData, unknown> = {
            id: DATA_TABLE_ACTIONS_COLUMN_ID,
            header: () => null,
            cell: (info) =>
                actions({
                    row: info.row.original,
                    rowIndex: info.row.index,
                }),
            enableSorting: false,
            enableGlobalFilter: false,
            enableColumnFilter: false,
            meta: {
                client_only: true,
            },
        };

        return [...serverColumns, ...clientColumns, actionsColumn];
    }, [initialData.columns, columnHelper, columnOverrides, cells, actions]);

    const [sorting, setSorting] = useState<SortingState>(
        state.sort.map((s) => ({ id: s.column, desc: s.direction === 'desc' }))
    );

    const [pagination, setPagination] = useState<PaginationState>({
        pageIndex: state.page - 1,
        pageSize: state.perPage,
    });

    const [globalFilter, setGlobalFilter] = useState<string>(state.search);

    const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>(
        Object.entries(state.filters).map(([key, value]) => ({ id: key, value })) as ColumnFiltersState
    );

    const [columnSearches, setColumnSearches] = useState<ColumnSearchesState>(state.searches);

    const [columnVisibility, setColumnVisibility] = useState<ColumnVisibilityState>(initialColumnVisibility);

    const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
    // Tracks how many times the dataset has been replaced while the hook is
    // mounted. Used to namespace fallback row ids so that rows without a stable
    // id cannot silently inherit another row's selection when the data on the
    // current page changes (search, filter, sort, per-page) but the page does
    // not.
    const [dataGeneration, setDataGeneration] = useState(0);
    const prevDataRef = useRef(initialData.data);

    // Detect dataset replacement while mounted and bump the generation so that
    // fallback ids for rows without a stable id change, preventing selection
    // from leaking to a different row at the same page/index after a data
    // update. Runs synchronously before paint (layout effect) so the new
    // generation is applied before the updated table commits, avoiding any
    // transient selection leak for rows without a stable id. Rows with a stable
    // id (or custom rowKey) are unaffected.
    useIsomorphicLayoutEffect(() => {
        if (prevDataRef.current !== initialData.data) {
            prevDataRef.current = initialData.data;
            setDataGeneration((gen) => gen + 1);
        }
    }, [initialData.data]);

    const handleRowSelectionChange = useCallback(
        (updater: StateUpdater<RowSelectionState>) => {
            setRowSelection((prev) => {
                const next = typeof updater === 'function' ? updater(prev) : updater;
                onRowSelectionChange?.(next);
                return next;
            });
        },
        [onRowSelectionChange]
    );

    const pageProps = useInertiaPageProps();

    useEffect(() => {
        if (!isDevelopmentEnvironment() || !pageProps) {
            return;
        }

        if (Object.keys(pageProps).length === 0 || pageProps[dataPropName] !== undefined) {
            return;
        }

        if (warnedPropRef.current === dataPropName) {
            return;
        }

        warnedPropRef.current = dataPropName;

        console.warn(
            `[inertia-datatables] The Inertia page prop "${dataPropName}" was not found on the current page. ` +
                'Partial reloads will not refresh the table. Pass the correct "dataPropName" to <DataTable />.'
        );
    }, [pageProps, dataPropName]);

    useEffect(() => {
        sortingRef.current = sorting;
    }, [sorting]);

    const visitWithParams = useCallback(
        (params: Record<string, unknown>, overrides: { replace?: boolean; forceReplace?: boolean } = {}) => {
            // Target the explicit endpoint URL when one is configured
            // (e.g. a Laravel Wayfinder generated URL), otherwise the current
            // page pathname. The URL is treated as same-origin: only its
            // pathname and query are used for the visit.
            const endpoint = url ?? window.location.pathname;
            const endpointUrl = new URL(endpoint, window.location.href);
            // Only merge the browser URL when the endpoint shares the current
            // page path. Different-path endpoints must not inherit unrelated
            // current-page parameters (e.g. `tab=users` on `/dashboard` should
            // not be forwarded to `/api/posts`).
            const currentPathname = window.location.pathname;
            const isSamePath = endpointUrl.pathname === currentPathname;

            const {
                onStart,
                onFinish,
                onSuccess,
                onError,
                onHttpException,
                onNetworkError,
                onCancel,
                replace,
                only,
                except,
                ...restVisitOptions
            } = visitOptions ?? {};
            const exceptSet = new Set(except ?? []);

            // Determine the effective query. For an explicit endpoint we retain
            // state across visits so search→pagination and clear→pagination
            // keep their related parameters. When `url` is omitted, the browser
            // location is the source of truth. Both paths share pending
            // parameters via `resolvedEndpoint` so explicit and implicit visits
            // targeting the same endpoint coordinate cleanly.
            const resolvedEndpoint = resolveEndpointIdentity(endpoint);
            let currentParams: URLSearchParams;
            if (url) {
                const seededInstances = seededInstancesByUrl.get(resolvedEndpoint);
                if (endpointUrlRef.current !== url || !seededInstances?.has(instanceTokenRef.current)) {
                    // Seed this table's initial server state into the shared
                    // endpoint query and acknowledged baseline without
                    // overwriting parameters already established by another
                    // table sharing the same endpoint.
                    const existingQuery = endpointQueryByUrl.get(resolvedEndpoint);
                    const seededQuery = seedEndpointQuery(
                        existingQuery
                            ? new URLSearchParams(existingQuery.toString())
                            : new URLSearchParams(endpointUrl.search),
                        initialData.query,
                        KEYS
                    );
                    endpointQueryByUrl.set(resolvedEndpoint, seededQuery);

                    const existingAcknowledged = acknowledgedQueryByUrl.get(resolvedEndpoint);
                    const seededAcknowledged = seedEndpointQuery(
                        existingAcknowledged
                            ? new URLSearchParams(existingAcknowledged.toString())
                            : new URLSearchParams(endpointUrl.search),
                        initialData.query,
                        KEYS
                    );
                    acknowledgedQueryByUrl.set(resolvedEndpoint, seededAcknowledged);

                    if (!endpointBrowserKeysByUrl.has(resolvedEndpoint)) {
                        endpointBrowserKeysByUrl.set(resolvedEndpoint, new Set<string>());
                    }
                    const instances = seededInstances ?? new Set<object>();
                    instances.add(instanceTokenRef.current);
                    seededInstancesByUrl.set(resolvedEndpoint, instances);
                    endpointUrlRef.current = url;
                }
                // Start from our authoritative in-memory state rather than
                // blindly adopting the browser URL. The browser URL may be
                // stale if Inertia has not yet propagated our previous
                // navigation, in which case adopting it would resurrect
                // another table's stale state. We only overlay browser values
                // that differ from our state (genuine external changes such
                // as back/forward navigation), never our own pending changes.
                currentParams = new URLSearchParams(
                    endpointQueryByUrl.get(resolvedEndpoint)?.toString() ?? ''
                );

                if (isSamePath) {
                    const browserParams = new URLSearchParams(window.location.search);
                    const sharedByProp = pendingEndpointParamsByUrl.get(resolvedEndpoint) ?? {};
                    const pendingKeys = new Set<string>();
                    Object.values(sharedByProp).forEach((propParams) => {
                        Object.keys(propParams).forEach((k) => pendingKeys.add(k));
                    });
                    let browserKeys = endpointBrowserKeysByUrl.get(resolvedEndpoint);
                    if (!browserKeys) {
                        browserKeys = new Set<string>();
                        endpointBrowserKeysByUrl.set(resolvedEndpoint, browserKeys);
                    }

                    // Group browser params by key, preserving all values for
                    // multi-value params (e.g. filters[col][]=a&filters[col][]=b).
                    const browserByKey = new Map<string, string[]>();
                    for (const [key, value] of browserParams) {
                        const values = browserByKey.get(key) ?? [];
                        values.push(value);
                        browserByKey.set(key, values);
                    }

                    // Overlay external browser changes; skip keys we have
                    // pending changes for since our state is newer. Use
                    // delete+append instead of set() so repeated values are
                    // preserved rather than collapsed to a single value.
                    for (const [key, values] of browserByKey) {
                        if (pendingKeys.has(key)) {
                            continue;
                        }
                        const currentValues = currentParams.getAll(key);
                        if (
                            currentValues.length !== values.length ||
                            !currentValues.every((v, i) => v === values[i])
                        ) {
                            currentParams.delete(key);
                            values.forEach((v) => currentParams.append(key, v));
                        }
                    }

                    // Handle external removals: tracked browser keys no longer
                    // present in the URL (unless we have a pending change).
                    for (const key of browserKeys) {
                        if (!browserParams.has(key) && !pendingKeys.has(key)) {
                            currentParams.delete(key);
                            browserKeys.delete(key);
                        }
                    }

                    // Track new browser keys for future removal detection.
                    for (const key of browserParams.keys()) {
                        browserKeys.add(key);
                    }
                }
            } else {
                currentParams = new URLSearchParams(window.location.search);
            }

            // Merge shared pending state per prop with this table's new params.
            // Props excluded by `except` are kept pending for a future visit
            // that can refresh them, rather than being carried or acknowledged.
            // When `url` is omitted, the browser location is the source of
            // truth for this table's own prior visits, so only pending edits
            // from *other* table props sharing the endpoint are overlaid.
            const existingByProp = pendingEndpointParamsByUrl.get(resolvedEndpoint) ?? {};
            const nextByProp: Record<string, Record<string, unknown>> = {
                ...existingByProp,
                [dataPropName]: url
                    ? {
                          ...(existingByProp[dataPropName] ?? {}),
                          ...params,
                      }
                    : { ...params },
            };
            pendingEndpointParamsByUrl.set(resolvedEndpoint, nextByProp);

            const carriedByProp: Record<string, Record<string, unknown>> = {};
            const carriedParams: Record<string, unknown> = {};
            const onlyFromPending: string[] = [];
            for (const [prop, propParams] of Object.entries(nextByProp)) {
                if (exceptSet.has(prop)) {
                    continue;
                }
                carriedByProp[prop] = propParams;
                onlyFromPending.push(prop);
                Object.assign(carriedParams, propParams);
            }

            applyParamsToSearchParams(currentParams, carriedParams);

            // Persist the effective query for explicit endpoints so cleared
            // parameters stay cleared and unrelated state survives pagination.
            if (url) {
                endpointQueryByUrl.set(resolvedEndpoint, currentParams);
            }
            const hasExcludedPendingProps =
                Object.keys(carriedByProp).length < Object.keys(nextByProp).length;
            const buildAcknowledgedSnapshot = (): URLSearchParams | null => {
                if (!url) {
                    return null;
                }
                if (!hasExcludedPendingProps) {
                    return new URLSearchParams(currentParams.toString());
                }
                const base = new URLSearchParams(
                    acknowledgedQueryByUrl.get(resolvedEndpoint)?.toString() ?? ''
                );
                applyParamsToSearchParams(base, carriedParams);
                return base;
            };
            const visitParamsSnapshot = buildAcknowledgedSnapshot();

            // Acknowledge the pending entries this visit carried only if each
            // prop's entry is still the exact one this visit published (object
            // identity). A terminal outcome must not remove a newer visit's
            // pending state, nor clear pending props excluded via `except`.
            // When shouldRollback is true, the shared endpoint query is rolled
            // back to the last server-acknowledged state so a failed or
            // canceled edit is not replayed by a later visit.
            const acknowledgePending = (shouldRollback = false) => {
                const currentShared = pendingEndpointParamsByUrl.get(resolvedEndpoint);
                if (currentShared) {
                    let removedAny = false;
                    for (const [prop, propParams] of Object.entries(carriedByProp)) {
                        if (currentShared[prop] === propParams) {
                            delete currentShared[prop];
                            removedAny = true;
                        }
                    }
                    if (Object.keys(currentShared).length === 0) {
                        pendingEndpointParamsByUrl.delete(resolvedEndpoint);
                        if (
                            shouldRollback &&
                            removedAny &&
                            url &&
                            (mountCountByUrl.get(resolvedEndpoint) ?? 0) > 0
                        ) {
                            const acknowledged = acknowledgedQueryByUrl.get(resolvedEndpoint);
                            if (acknowledged) {
                                endpointQueryByUrl.set(
                                    resolvedEndpoint,
                                    new URLSearchParams(acknowledged.toString())
                                );
                                rollbackListenersByUrl
                                    .get(resolvedEndpoint)
                                    ?.forEach((listener) => listener(acknowledged));
                            }
                        }
                    }
                }
            };

            // Merge any caller-supplied `only` with the non-excluded pending
            // props, while preserving `only: []` as a full reload.
            const mergedOnly =
                only !== undefined
                    ? only.length === 0
                        ? []
                        : [...new Set([...only, ...onlyFromPending])]
                    : onlyFromPending.length > 0
                      ? onlyFromPending
                      : [dataPropName];

            router.visit(endpointUrl.pathname + '?' + currentParams.toString(), {
                preserveScroll: true,
                preserveState: true,
                ...restVisitOptions,
                ...(except !== undefined ? { except } : {}),
                only: mergedOnly,
                replace: overrides.forceReplace ? true : replace ?? overrides.replace ?? false,
                onStart: () => {
                    setIsLoading(true);
                    setError(null);
                    onStart?.();
                },
                onFinish: () => {
                    setIsLoading(false);
                    onFinish?.();
                },
                onSuccess: () => {
                    // Remember the exact query that was just accepted by the
                    // server (including any adopted shared pending changes) so
                    // a later failed visit rolls back to this state without
                    // prematurely acknowledging newer in-flight visits or
                    // recreating state after the last table unmounts.
                    if (
                        url &&
                        visitParamsSnapshot &&
                        (mountCountByUrl.get(resolvedEndpoint) ?? 0) > 0
                    ) {
                        acknowledgedQueryByUrl.set(
                            resolvedEndpoint,
                            new URLSearchParams(visitParamsSnapshot.toString())
                        );
                    }
                    acknowledgePending(false);
                    onSuccess?.();
                },
                onError: (errors: DataTableErrors) => {
                    acknowledgePending(true);
                    setIsLoading(false);
                    setError(errors);
                    onError?.(errors);
                },
                onHttpException: (response: DataTableHttpException) => {
                    acknowledgePending(true);
                    setIsLoading(false);
                    onHttpException?.(response);
                },
                onNetworkError: (networkError: Error) => {
                    acknowledgePending(true);
                    setIsLoading(false);
                    onNetworkError?.(networkError);
                },
                onCancel: () => {
                    acknowledgePending(true);
                    setIsLoading(false);
                    onCancel?.();
                },
            });
        },
        [dataPropName, visitOptions, url, KEYS, initialData.query]
    );

    const debouncedVisit = useCallback(
        (key: string, params: Record<string, unknown>) => {
            if (debounceTimersRef.current[key]) {
                clearTimeout(debounceTimersRef.current[key]);
            }
            debounceTimersRef.current[key] = setTimeout(() => {
                // Update last sent values when request is actually sent
                if (key === 'search' && KEYS.search in params) {
                    lastSentRef.current.search = String(params[KEYS.search] as string);
                } else if (key.startsWith('searches.') && KEYS.searches in params) {
                    const column = key.replace('searches.', '');
                    const value = params[`${KEYS.searches}[${column}]`];
                    lastSentRef.current.searches = {
                        ...lastSentRef.current.searches,
                        [column]: value === undefined ? '' : String(value as string),
                    };
                } else if (key.startsWith('filters.') && KEYS.filters in params) {
                    const column = key.replace('filters.', '');
                    const value = params[`${KEYS.filters}[${column}]`];
                    lastSentRef.current.filters = {
                        ...lastSentRef.current.filters,
                        [column]: value,
                    };
                }
                visitWithParams(params, { replace: true });
                delete debounceTimersRef.current[key];
            }, debounceMs);
        },
        [visitWithParams, debounceMs, KEYS.search, KEYS.searches, KEYS.filters]
    );

    const handleSortChange = useCallback(
        (updater: StateUpdater<SortingState>) => {
            const newSorting = typeof updater === 'function' ? updater(sortingRef.current) : updater;
            setSorting(newSorting);
            const sortString = newSorting
                .map((s) => (s.desc ? `-${s.id}` : s.id))
                .join(',');
            setState((prev) => ({
                ...prev,
                sort: newSorting.map((s) => ({ column: s.id, direction: s.desc ? 'desc' : 'asc' })),
            }));
            visitWithParams({ [KEYS.sort]: sortString }, { replace: true });
        },
        [visitWithParams, KEYS.sort]
    );

    const handlePageChange = useCallback(
        (page: number) => {
            setState((prev) => ({ ...prev, page }));
            setPagination((prev) => ({ ...prev, pageIndex: page - 1 }));
            visitWithParams({ [KEYS.page]: page });
        },
        [visitWithParams, KEYS.page]
    );

    const handlePerPageChange = useCallback(
        (pageSize: number) => {
            setState((prev) => ({ ...prev, perPage: pageSize, page: 1 }));
            setPagination((prev) => ({ ...prev, pageSize, pageIndex: 0 }));
            visitWithParams({ [KEYS.per_page]: pageSize, [KEYS.page]: 1 });
        },
        [visitWithParams, KEYS.per_page, KEYS.page]
    );

    const handleSearchChange = useCallback(
        (value: string) => {
            setGlobalFilter(value);
            setState((prev) => ({ ...prev, search: value, page: 1 }));
            setPagination((prev) => ({ ...prev, pageIndex: 0 }));
            debouncedVisit('search', { [KEYS.search]: value, [KEYS.page]: 1 });
        },
        [debouncedVisit, KEYS.search, KEYS.page]
    );

    const handleColumnSearchChange = useCallback(
        (column: string, value: string) => {
            setColumnSearches((prev) => {
                const next = { ...prev };
                if (value) {
                    next[column] = value;
                } else {
                    delete next[column];
                }
                return next;
            });
            setState((prev) => ({
                ...prev,
                searches: { ...prev.searches, [column]: value },
                page: 1,
            }));
            setPagination((prev) => ({ ...prev, pageIndex: 0 }));
            debouncedVisit(`searches.${column}`, {
                [`${KEYS.searches}[${column}]`]: value || undefined,
                [KEYS.page]: 1,
            });
        },
        [debouncedVisit, KEYS.searches, KEYS.page]
    );

    const handleFilterChange = useCallback(
        (column: string, value: unknown) => {
            setColumnFilters((prev) => {
                const newFilters = new Map(prev.map((f) => [f.id, f.value]));
                if (value === '' || value === null || value === undefined) {
                    newFilters.delete(column);
                } else {
                    newFilters.set(column, value);
                }
                return Array.from(newFilters.entries()).map(([id, value]) => ({ id, value })) as ColumnFiltersState;
            });
            setState((prev) => ({
                ...prev,
                filters: { ...prev.filters, [column]: value },
                page: 1,
            }));
            setPagination((prev) => ({ ...prev, pageIndex: 0 }));
            const paramValue = value === '' || value === null || value === undefined ? undefined : value;
            debouncedVisit(`filters.${column}`, {
                [`${KEYS.filters}[${column}]`]: paramValue,
                [KEYS.page]: 1,
            });
        },
        [debouncedVisit, KEYS.filters, KEYS.page]
    );

    const handleClearColumnFilter = useCallback(
        (column: string, clearSearch: boolean = false) => {
            if (debounceTimersRef.current[`filters.${column}`]) {
                clearTimeout(debounceTimersRef.current[`filters.${column}`]);
                delete debounceTimersRef.current[`filters.${column}`];
            }
            if (clearSearch && debounceTimersRef.current[`searches.${column}`]) {
                clearTimeout(debounceTimersRef.current[`searches.${column}`]);
                delete debounceTimersRef.current[`searches.${column}`];
            }

            setColumnFilters((prev) => prev.filter((f) => f.id !== column));
            if (clearSearch) {
                setColumnSearches((prev) => {
                    const next = { ...prev };
                    delete next[column];
                    return next;
                });
            }

            setState((prev) => {
                const nextFilters = { ...prev.filters };
                delete nextFilters[column];
                const nextSearches = { ...prev.searches };
                if (clearSearch) {
                    delete nextSearches[column];
                }
                return {
                    ...prev,
                    filters: nextFilters,
                    searches: nextSearches,
                    page: 1,
                };
            });
            setPagination((prev) => ({ ...prev, pageIndex: 0 }));

            delete lastSentRef.current.filters[column];
            if (clearSearch) {
                delete lastSentRef.current.searches[column];
            }

            const params: Record<string, undefined | number> = {
                [`${KEYS.filters}[${column}]`]: undefined,
                [KEYS.page]: 1,
            };
            if (clearSearch) {
                params[`${KEYS.searches}[${column}]`] = undefined;
            }

            debouncedVisit(`column.${column}.clear`, params);
        },
        [debouncedVisit, KEYS.filters, KEYS.searches, KEYS.page]
    );

    const handleColumnVisibilityChange = useCallback(
        (updater: StateUpdater<ColumnVisibilityState>) => {
            const newVisibility = typeof updater === 'function' ? updater(columnVisibility) : updater;
            setColumnVisibility(newVisibility);
        },
        [columnVisibility]
    );

    useEffect(() => {
        const incomingSearch = initialData.query.search;
        const incomingSearches = Object.fromEntries(
            initialData.query.searches.map((s) => [s.column, s.value])
        );
        const incomingFilters = Object.fromEntries(
            initialData.query.filters.map((f) => [f.column, f.value])
        );

        // Check if there's a pending debounce timer for each field type
        // If a timer is pending, the user has typed something new since the last request was sent
        // so we should keep the local draft and not overwrite with the server response
        const searchTimerPending = 'search' in debounceTimersRef.current;
        const searchesTimersPending = Object.keys(debounceTimersRef.current).some((k) =>
            k.startsWith('searches.')
        );
        const filtersTimersPending = Object.keys(debounceTimersRef.current).some((k) =>
            k.startsWith('filters.')
        );

        // Only sync when no pending timer (user has stopped typing or server initiated change)
        const shouldSyncSearch = !searchTimerPending;
        const shouldSyncSearches = !searchesTimersPending;
        const shouldSyncFilters = !filtersTimersPending;

        setState((prev) => ({
            page: initialData.query.page,
            perPage: initialData.query.per_page,
            search: shouldSyncSearch ? incomingSearch : prev.search,
            sort: initialData.query.sort.map((s) => ({
                column: s.column,
                direction: s.direction as 'asc' | 'desc',
            })),
            searches: shouldSyncSearches ? incomingSearches : prev.searches,
            filters: shouldSyncFilters ? incomingFilters : prev.filters,
        }));

        setSorting(
            initialData.query.sort.map((s) => ({
                id: s.column,
                desc: s.direction === 'desc',
            }))
        );
        setPagination({
            pageIndex: initialData.query.page - 1,
            pageSize: initialData.query.per_page,
        });

        if (shouldSyncSearch) {
            setGlobalFilter(incomingSearch);
        }
        if (shouldSyncFilters) {
            setColumnFilters(
                Object.entries(incomingFilters).map(([id, value]) => ({ id, value })) as ColumnFiltersState
            );
        }
        if (shouldSyncSearches) {
            setColumnSearches(incomingSearches);
        }

        // Reconcile the retained endpoint query with the authoritative server
        // state so pagination and other visits use the current values rather
        // than a stale cached value. Pending debounced drafts are preserved so
        // in-flight typing is not reverted by a server response.
        if (url) {
            const endpointIdentity = resolveEndpointIdentity(url);
            const reconcileQuery = (existing: URLSearchParams): URLSearchParams => {
                const nextQuery = new URLSearchParams(existing.toString());

                // Page and page size are always authoritative.
                nextQuery.set(KEYS.page, String(initialData.query.page));
                nextQuery.set(KEYS.per_page, String(initialData.query.per_page));

                // Sorting is always authoritative.
                const sortString = initialData.query.sort
                    .map((s) => (s.direction === 'desc' ? `-${s.column}` : s.column))
                    .join(',');
                if (sortString) {
                    nextQuery.set(KEYS.sort, sortString);
                } else {
                    nextQuery.delete(KEYS.sort);
                }

                if (shouldSyncSearch) {
                    if (incomingSearch) {
                        nextQuery.set(KEYS.search, incomingSearch);
                    } else {
                        nextQuery.delete(KEYS.search);
                    }
                }

                if (shouldSyncSearches) {
                    Array.from(nextQuery.keys())
                        .filter((key) => key.startsWith(`${KEYS.searches}[`))
                        .forEach((key) => nextQuery.delete(key));
                    Object.entries(incomingSearches).forEach(([column, value]) => {
                        nextQuery.set(`${KEYS.searches}[${column}]`, value);
                    });
                }

                if (shouldSyncFilters) {
                    Array.from(nextQuery.keys())
                        .filter((key) => key.startsWith(`${KEYS.filters}[`))
                        .forEach((key) => nextQuery.delete(key));
                    initialData.query.filters.forEach((f) => {
                        const key = `${KEYS.filters}[${f.column}]`;
                        if (Array.isArray(f.value)) {
                            f.value.forEach((v) => nextQuery.append(`${key}[]`, String(v)));
                        } else if (f.value !== '' && f.value !== null && f.value !== undefined) {
                            nextQuery.set(key, String(f.value as string));
                        }
                    });
                }

                return nextQuery;
            };

            const retainedQuery = endpointQueryByUrl.get(endpointIdentity);
            if (retainedQuery) {
                endpointQueryByUrl.set(endpointIdentity, reconcileQuery(retainedQuery));
            }
            const acknowledgedQuery = acknowledgedQueryByUrl.get(endpointIdentity);
            if (acknowledgedQuery) {
                acknowledgedQueryByUrl.set(endpointIdentity, reconcileQuery(acknowledgedQuery));
            }
        }
    }, [initialData.query, KEYS, url]);

    // Automatically recover from an out-of-range page. When records are deleted
    // or modified, the server may report a current_page greater than last_page
    // while returning an empty result for that page. Navigate to the last
    // available page so the table does not stay stuck on an invalid page.
    useEffect(() => {
        const { current_page, last_page } = initialData.meta;
        const endpoint = url ?? window.location.pathname;

        // Nothing to recover: no pages at all, or the current page is valid.
        if (last_page < 1 || current_page <= last_page) {
            recoveredPageRef.current = null;
            return;
        }

        // Avoid issuing duplicate recovery visits for the same recovery context
        // (page + endpoint). A different endpoint or page still recovers.
        if (
            recoveredPageRef.current?.page === current_page &&
            recoveredPageRef.current?.url === endpoint
        ) {
            return;
        }

        recoveredPageRef.current = { page: current_page, url: endpoint };
        visitWithParams({ [KEYS.page]: last_page }, { forceReplace: true });
    }, [initialData.meta, visitWithParams, KEYS.page, url]);

    useEffect(() => {
        const endpointIdentity = resolveEndpointIdentity(url ?? window.location.pathname);
        mountCountByUrl.set(endpointIdentity, (mountCountByUrl.get(endpointIdentity) ?? 0) + 1);

        const handleRollback = (acknowledged: URLSearchParams) => {
            if ('search' in debounceTimersRef.current) {
                return;
            }
            const acknowledgedSearch = acknowledged.get(KEYS.search) ?? '';
            if (lastSentRef.current.search !== acknowledgedSearch) {
                lastSentRef.current.search = acknowledgedSearch;
                setGlobalFilter(acknowledgedSearch);
                setState((prev) => ({
                    ...prev,
                    search: acknowledgedSearch,
                }));
            }
        };

        let listeners = rollbackListenersByUrl.get(endpointIdentity);
        if (!listeners) {
            listeners = new Set();
            rollbackListenersByUrl.set(endpointIdentity, listeners);
        }
        listeners.add(handleRollback);

        return () => {
            Object.values(debounceTimersRef.current).forEach((timer) => clearTimeout(timer));
            debounceTimersRef.current = {};

            listeners.delete(handleRollback);
            if (listeners.size === 0) {
                rollbackListenersByUrl.delete(endpointIdentity);
            }

            const remaining = (mountCountByUrl.get(endpointIdentity) ?? 1) - 1;
            mountCountByUrl.set(endpointIdentity, remaining);
            if (remaining <= 0) {
                mountCountByUrl.delete(endpointIdentity);
                pendingEndpointParamsByUrl.delete(endpointIdentity);
                endpointQueryByUrl.delete(endpointIdentity);
                acknowledgedQueryByUrl.delete(endpointIdentity);
                endpointBrowserKeysByUrl.delete(endpointIdentity);
                seededInstancesByUrl.delete(endpointIdentity);
            }
        };
    }, [url, KEYS.search]);

    if (!mountedRef.current) {
        mountedRef.current = true;
    }

    const handleResetFilters = useCallback(() => {
        Object.values(debounceTimersRef.current).forEach((timer) => clearTimeout(timer));
        debounceTimersRef.current = {};

        setGlobalFilter('');
        setColumnSearches({});
        setColumnFilters([]);
        setState((prev) => ({
            ...prev,
            search: '',
            searches: {},
            filters: {},
            page: 1,
        }));
        setPagination((prev) => ({ ...prev, pageIndex: 0 }));

        lastSentRef.current = {
            search: '',
            searches: {},
            filters: {},
        };

        const resetParams: Record<string, undefined | number> = {
            [KEYS.search]: undefined,
            [KEYS.page]: 1,
        };

        Object.keys(columnSearches).forEach((col) => {
            resetParams[`${KEYS.searches}[${col}]`] = undefined;
        });

        Object.keys(state.filters).forEach((col) => {
            resetParams[`${KEYS.filters}[${col}]`] = undefined;
        });

        visitWithParams(resetParams, { replace: true });
    }, [visitWithParams, KEYS.search, KEYS.searches, KEYS.filters, KEYS.page, columnSearches, state.filters]);

    const isFiltered = useMemo(() => {
        return (
            Boolean(state.search) ||
            Object.values(columnSearches).some((v) => Boolean(v)) ||
            Object.values(state.filters).some(
                (v) => v !== '' && v !== null && v !== undefined
            )
        );
    }, [state.search, columnSearches, state.filters]);

    const table = useTable<DataTableFeatures, TData>({
        features: dataTableFeatures,
        data: initialData.data,
        columns,
        state: {
            sorting,
            pagination,
            globalFilter,
            columnFilters,
            columnVisibility,
            rowSelection,
        },
        onSortingChange: handleSortChange,
        onPaginationChange: setPagination,
        onGlobalFilterChange: setGlobalFilter,
        onColumnFiltersChange: setColumnFilters,
        onColumnVisibilityChange: handleColumnVisibilityChange,
        onRowSelectionChange: handleRowSelectionChange,
        enableRowSelection,
        manualPagination: true,
        manualSorting: true,
        manualFiltering: true,
        pageCount: initialData.meta.last_page,
        // Let TanStack Table own the sorting state transitions (three-state
        // cycling and shift-click multi-sorting). The backend remains
        // authoritative: `SortCollection::limit($queryConfig->maxSorts)` caps
        // the number of sort columns per request, and the server echoes the
        // accepted sort state back which this hook re-syncs locally.
        enableSorting: true,
        enableMultiSort: true,
        enableSortingRemoval: true,
        // Pin the first sort direction to ascending so it never flips when the
        // server returns a different dataset (e.g. a page of null values). An
        // explicit column-level `sortDescFirst` override still wins.
        sortDescFirst: false,
        // Matches the backend `max_sorts` default (config `validation.max_sorts`).
        // The backend enforces its configured maximum on every request; this is
        // the frontend-side cap that prevents exceeding it before the round trip.
        maxMultiSortColCount: 10,
        getRowId: (row: TData, index: number) => {
            // A custom `rowKey` always wins, preserving the public API.
            if (rowKey) {
                return rowKey(row, index);
            }
            // Derive a stable row id from the response data so row selection does
            // not collide across server-side pages (each page restarts its local
            // indexes at zero). The `id:` namespace keeps derived ids separate
            // from fallback ids, so a row with `id: 'fallback:1:0'` cannot
            // collide with a fallback-generated id.
            const rawId = (row as Record<string, unknown>).id;
            const id =
                typeof rawId === 'string' || typeof rawId === 'number' ? String(rawId) : undefined;
            if (id !== undefined) {
                return `id:${id}`;
            }
            // Rows without a stable id get generation-scoped fallback ids
            // (`fallback:<generation>:<page>:<index>`). The generation changes
            // whenever the dataset is replaced, so selection cannot silently
            // transfer to a different row at the same page/index after a data
            // update (search, filter, sort, per-page). Rows without a stable
            // identifier should supply a `rowKey` for reliable cross-page and
            // cross-update selection.
            return `fallback:${dataGeneration}:${state.page}:${index}`;
        },
    });

    return {
        table,
        state,
        setState,
        handlePageChange,
        handlePerPageChange,
        handleSortChange,
        handleSearchChange,
        handleColumnSearchChange,
        handleFilterChange,
        handleClearColumnFilter,
        handleResetFilters,
        isFiltered,
        rowSelection,
        setRowSelection,
        perPageOptions,
        columnSearches,
        isLoading,
        error,
    };
}