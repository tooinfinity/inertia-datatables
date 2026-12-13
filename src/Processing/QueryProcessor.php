<?php

declare(strict_types=1);

namespace TooInfinity\InertiaDataTables\Processing;

use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Query\Builder as QueryBuilder;
use TooInfinity\InertiaDataTables\Column;
use TooInfinity\InertiaDataTables\DataTableRequest;
use TooInfinity\InertiaDataTables\DataTableResult;
use TooInfinity\InertiaDataTables\Processing\Applicators\FilterApplier;
use TooInfinity\InertiaDataTables\Processing\Applicators\SearchApplier;
use TooInfinity\InertiaDataTables\Processing\Applicators\SortApplier;
use TooInfinity\InertiaDataTables\QueryConfig;
use TooInfinity\InertiaDataTables\Sorting\SortCollection;

/**
 * Orchestrates query processing: columns, eager loads, filters, searches, sorts, and pagination.
 *
 * @template TModel of Model
 */
final readonly class QueryProcessor
{
    private ColumnRegistry $registry;

    private RelationResolver $relations;

    private FilterApplier $filterApplier;

    private SearchApplier $searchApplier;

    private SortApplier $sortApplier;

    private ValueComputer $valueComputer;

    private TableColumns $tableColumns;

    /**
     * @param  array<int, Column>  $columns
     * @param  array<int, string>  $responseKeys
     */
    public function __construct(
        private array $columns,
        private bool $exposeAll = false,
        private array $responseKeys = [],
        ?ColumnRegistry $registry = null,
        ?RelationResolver $relations = null,
        ?FilterApplier $filterApplier = null,
        ?SearchApplier $searchApplier = null,
        ?SortApplier $sortApplier = null,
        ?ValueComputer $valueComputer = null,
        ?TableColumns $tableColumns = null,
    ) {
        $this->tableColumns = $tableColumns ?? new TableColumns;
        $this->registry = $registry ?? new ColumnRegistry($this->columns, $this->responseKeys);
        $this->relations = $relations ?? new RelationResolver;
        $this->searchApplier = $searchApplier ?? new SearchApplier($this->registry, $this->relations);
        $this->filterApplier = $filterApplier ?? new FilterApplier($this->registry, $this->relations, $this->searchApplier);

        if (! $sortApplier instanceof SortApplier) {
            $stableOrdering = new StableOrdering(new Projection, $this->tableColumns);
            $this->sortApplier = new SortApplier($this->registry, $this->relations, $stableOrdering);
        } else {
            $this->sortApplier = $sortApplier;
        }

        $this->valueComputer = $valueComputer ?? new ValueComputer($this->registry, $this->relations);
    }

    /**
     * @param  EloquentBuilder<TModel>|QueryBuilder  $query
     * @return DataTableResult<TModel>
     */
    public function process(
        EloquentBuilder|QueryBuilder $query,
        DataTableRequest $request,
        ?string $defaultSortColumn = null,
        string $defaultSortDirection = 'desc',
        ?int $perPageOverride = null,
    ): DataTableResult {
        $paginationSettings = QueryConfig::paginationSettings();
        $query = clone $query;

        $this->registry->validateRequest($request);
        $this->relations->validateRelations($query, $this->columns);

        $this->registry->applyColumnFields($query, $this->tableColumns);
        $this->relations->applyRelationLoads($query, $this->columns);

        $this->filterApplier->apply($query, $request);
        $this->searchApplier->applyGlobal($query, $request);
        $this->searchApplier->applyColumns($query, $request);

        $isDefaultSort = $request->sorts->isEmpty() && $defaultSortColumn !== null;
        $sorts = $this->sortApplier->resolveSorts($request, $defaultSortColumn, $defaultSortDirection);
        $internalSortAttributes = $this->sortApplier->apply($query, $sorts, $isDefaultSort);

        $maxPerPage = $paginationSettings['max_per_page'];
        $perPage = $this->resolvePerPage($request, $perPageOverride, $maxPerPage);

        // Clamp the page using the final effective page size so the pagination
        // offset (page - 1) * perPage cannot overflow PHP integer arithmetic.
        // The bound is calculated after the table-level perPage override and
        // max_per_page are resolved, so the paginator always receives a page
        // whose offset fits in a signed integer. Since the offset is
        // (page - 1) * perPage, the largest safe page is floor(PHP_INT_MAX /
        // perPage) + 1; page 1 always yields offset 0.
        $safePerPage = max(1, $perPage);
        $maxPage = $safePerPage > 1
            ? intdiv(PHP_INT_MAX, $safePerPage) + 1
            : PHP_INT_MAX;
        $page = min($maxPage, max(1, $request->page));

        $paginator = $query->paginate($perPage, ['*'], 'page', $page);

        if ($internalSortAttributes !== []) {
            foreach ($paginator->items() as $item) {
                if ($item instanceof Model) {
                    $item->makeHidden($internalSortAttributes);
                }
            }
        }

        /** @var \Illuminate\Contracts\Pagination\LengthAwarePaginator<array-key, TModel> $paginator */
        $queryConfig = $request->queryConfig ?? QueryConfig::fromConfig();

        return new DataTableResult(
            paginator: $paginator,
            columns: array_map(fn (Column $column): array => $column->toArray(), $this->columns),
            query: $this->buildQueryState($request, $page, $perPage, $sorts),
            config: $this->buildConfig($perPage, $paginationSettings['per_page_options'], $queryConfig),
            exposeAll: $this->exposeAll,
            responseKeys: $this->responseKeys,
            computedValues: $this->valueComputer->compute($paginator->items(), $query),
        );
    }

    /**
     * @return array{page: int, per_page: int, search: string, sort: array<int, array{column: string, direction: string}>, searches: array<int, array{column: string, value: string}>, filters: array<int, array{column: string, value: mixed}>}
     */
    private function buildQueryState(DataTableRequest $request, int $page, int $perPage, SortCollection $sorts): array
    {
        $queryState = $request->toArray();
        $queryState['page'] = $page;
        $queryState['per_page'] = $perPage;
        $queryState['sort'] = $sorts->toArray();

        return $queryState;
    }

    /**
     * @param  array<int, int>  $configuredOptions
     * @return array{debounce: int, max_sorts: int, per_page_options: array<int, int>, query_keys: array{page: string, per_page: string, search: string, searches: string, sort: string, filters: string}}
     */
    private function buildConfig(int $perPage, array $configuredOptions, QueryConfig $queryConfig): array
    {
        /** @var int $debounce */
        $debounce = config('inertia-datatables.search.debounce', 300);

        return [
            'debounce' => $debounce,
            'max_sorts' => $queryConfig->maxSorts,
            'per_page_options' => $this->resolvePerPageOptions($perPage, $configuredOptions),
            'query_keys' => $queryConfig->toQueryKeys(),
        ];
    }

    private function resolvePerPage(
        DataTableRequest $request,
        ?int $defaultPerPage,
        int $maxPerPage,
    ): int {
        $perPage = $request->perPageProvided
            ? $request->perPage
            : ($defaultPerPage ?? $request->perPage);

        return min(max(1, $perPage), $maxPerPage);
    }

    /**
     * @param  array<int, int>  $configuredOptions
     * @return array<int, int>
     */
    private function resolvePerPageOptions(int $perPage, array $configuredOptions): array
    {
        $options = array_values(array_unique($configuredOptions));

        if (! in_array($perPage, $options, true)) {
            $options[] = $perPage;
        }

        sort($options);

        return $options;
    }
}
