<?php

declare(strict_types=1);

namespace TooInfinity\InertiaDataTables;

use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Contracts\Support\Arrayable;
use JsonSerializable;
use TooInfinity\InertiaDataTables\Processing\DataTableProcessingResult;

/**
 * @template T of object
 *
 * @implements Arrayable<string, mixed>
 */
final readonly class DataTableResult implements Arrayable, JsonSerializable
{
    /** @var DataTableProcessingResult<T> */
    private DataTableProcessingResult $processingResult;

    /**
     * @param  LengthAwarePaginator<array-key, T>  $paginator
     * @param  array<int, array{name: string, label: string, searchable: bool, sortable: bool, filterable: bool, hidden: bool, filter_type: string|null, filter_options: array<int, array{value: int|string, label: string}>, align: string}>  $columns
     * @param  array{page: int, per_page: int, search: string, sort: array<int, array{column: string, direction: string}>, searches: array<int, array{column: string, value: string}>, filters: array<int, array{column: string, value: mixed}>}  $query
     * @param  array{debounce: int, max_sorts: int, per_page_options: array<int, int>, query_keys: array{page: string, per_page: string, search: string, searches: string, sort: string, filters: string}}  $config
     * @param  array<int, array<string, mixed>>  $computedValues
     * @param  array<int, string>  $responseKeys
     * @param  DataTableProcessingResult<T>|null  $processingResult
     */
    public function __construct(
        public LengthAwarePaginator $paginator,
        public array $columns,
        public array $query,
        public array $config,
        private bool $exposeAll = false,
        private array $responseKeys = [],
        private array $computedValues = [],
        ?DataTableProcessingResult $processingResult = null,
    ) {
        $this->processingResult = $processingResult ?? new DataTableProcessingResult(
            paginator: $this->paginator,
            columns: array_column($this->columns, 'name'),
            query: $this->query,
            exposeAll: $this->exposeAll,
            responseKeys: $this->responseKeys,
            computedValues: $this->computedValues,
        );
    }

    /**
     * Translate a processing result into the existing frontend payload contract.
     *
     * @template TModel of object
     *
     * @param  DataTableProcessingResult<TModel>  $processingResult
     * @param  array<int, Column>  $columns
     * @return self<TModel>
     *
     * @internal
     */
    public static function fromProcessing(
        DataTableProcessingResult $processingResult,
        array $columns,
        QueryConfig $queryConfig,
    ): self {
        $paginationSettings = QueryConfig::paginationSettings();
        $pagination = $processingResult->pagination();
        $perPageOptions = array_values(array_unique($paginationSettings['per_page_options']));

        if (! in_array($pagination['per_page'], $perPageOptions, true)) {
            $perPageOptions[] = $pagination['per_page'];
        }

        sort($perPageOptions);

        /** @var int $debounce */
        $debounce = config('inertia-datatables.search.debounce', 300);

        return new self(
            paginator: $processingResult->paginatorForCompatibility(),
            columns: array_map(static fn (Column $column): array => $column->toArray(), $columns),
            query: $processingResult->query,
            config: [
                'debounce' => $debounce,
                'max_sorts' => $queryConfig->maxSorts,
                'per_page_options' => $perPageOptions,
                'query_keys' => $queryConfig->toQueryKeys(),
            ],
            processingResult: $processingResult,
        );
    }

    /**
     * @return array{
     *     data: array<int, T>,
     *     meta: array{current_page: int, per_page: int, from: int|null, to: int|null, total: int, last_page: int},
     *     query: array{page: int, per_page: int, search: string, sort: array<int, array{column: string, direction: string}>, searches: array<int, array{column: string, value: string}>, filters: array<int, array{column: string, value: mixed}>},
     *     columns: array<int, array{name: string, label: string, searchable: bool, sortable: bool, filterable: bool, hidden: bool, filter_type: string|null, filter_options: array<int, array{value: int|string, label: string}>, align: string}>,
     *     config: array{debounce: int, max_sorts: int, per_page_options: array<int, int>, query_keys: array{page: string, per_page: string, search: string, searches: string, sort: string, filters: string}}
     * }
     */
    public function jsonSerialize(): array
    {
        return [
            'data' => $this->processingResult->records(),
            'meta' => $this->processingResult->pagination(),
            'query' => $this->query,
            'columns' => $this->columns,
            'config' => $this->config,
        ];
    }

    /**
     * @return array{
     *     data: array<int, T>,
     *     meta: array{current_page: int, per_page: int, from: int|null, to: int|null, total: int, last_page: int},
     *     query: array{page: int, per_page: int, search: string, sort: array<int, array{column: string, direction: string}>, searches: array<int, array{column: string, value: string}>, filters: array<int, array{column: string, value: mixed}>},
     *     columns: array<int, array{name: string, label: string, searchable: bool, sortable: bool, filterable: bool, hidden: bool, filter_type: string|null, filter_options: array<int, array{value: int|string, label: string}>, align: string}>,
     *     config: array{debounce: int, max_sorts: int, per_page_options: array<int, int>, query_keys: array{page: string, per_page: string, search: string, searches: string, sort: string, filters: string}}
     * }
     */
    public function toArray(): array
    {
        return $this->jsonSerialize();
    }
}
