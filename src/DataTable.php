<?php

declare(strict_types=1);

namespace TooInfinity\InertiaDataTables;

use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Traits\Conditionable;
use InvalidArgumentException;
use TooInfinity\InertiaDataTables\Exceptions\DuplicateColumnException;
use TooInfinity\InertiaDataTables\Exceptions\InvalidSortException;
use TooInfinity\InertiaDataTables\Processing\QueryProcessor;

/**
 * @template TModel of Model
 */
final readonly class DataTable
{
    use Conditionable;

    /**
     * @param  EloquentBuilder<TModel>|QueryBuilder  $query
     * @param  array<int, Column>  $columns
     * @param  array<int, string>  $responseKeys
     * @param  string|null  $key  Stable table instance key for namespaced query state.
     */
    private function __construct(
        private EloquentBuilder|QueryBuilder $query,
        private array $columns = [],
        private ?string $defaultSortColumn = null,
        private string $defaultSortDirection = 'desc',
        private ?int $perPage = null,
        private bool $exposeAll = false,
        private array $responseKeys = [],
        private ?string $key = null,
    ) {}

    /**
     * @template TNewModel of Model
     *
     * @param  EloquentBuilder<TNewModel>|QueryBuilder  $query
     * @return self<TNewModel>
     */
    public static function query(EloquentBuilder|QueryBuilder $query): self
    {
        return new self($query);
    }

    /**
     * @param  array<int, Column>  $columns
     * @return self<TModel>
     */
    public function columns(array $columns): self
    {
        $this->validateUniqueIdentifiers($columns);

        $newTable = new self(
            query: $this->query,
            columns: $columns,
            defaultSortColumn: $this->defaultSortColumn,
            defaultSortDirection: $this->defaultSortDirection,
            perPage: $this->perPage,
            exposeAll: $this->exposeAll,
            responseKeys: $this->responseKeys,
            key: $this->key,
        );

        if ($newTable->defaultSortColumn !== null) {
            $newTable->validateDefaultSort($columns);
        }

        return $newTable;
    }

    /**
     * @return self<TModel>
     */
    public function defaultSort(string $column, string $direction = 'desc'): self
    {
        $normalizedDirection = strtolower($direction);
        if (! in_array($normalizedDirection, ['asc', 'desc'], true)) {
            throw InvalidSortException::invalidDirection($direction);
        }

        $newTable = new self(
            query: $this->query,
            columns: $this->columns,
            defaultSortColumn: $column,
            defaultSortDirection: $normalizedDirection,
            perPage: $this->perPage,
            exposeAll: $this->exposeAll,
            responseKeys: $this->responseKeys,
            key: $this->key,
        );

        if ($newTable->columns !== []) {
            $newTable->validateDefaultSort($this->columns);
        }

        return $newTable;
    }

    /**
     * @return self<TModel>
     */
    public function perPage(int $perPage): self
    {
        return new self(
            query: $this->query,
            columns: $this->columns,
            defaultSortColumn: $this->defaultSortColumn,
            defaultSortDirection: $this->defaultSortDirection,
            perPage: $perPage,
            exposeAll: $this->exposeAll,
            responseKeys: $this->responseKeys,
            key: $this->key,
        );
    }

    /**
     * Expose every selected attribute in the response data.
     *
     * @return self<TModel>
     */
    public function exposeAll(): self
    {
        return new self(
            query: $this->query,
            columns: $this->columns,
            defaultSortColumn: $this->defaultSortColumn,
            defaultSortDirection: $this->defaultSortDirection,
            perPage: $this->perPage,
            exposeAll: true,
            responseKeys: $this->responseKeys,
            key: $this->key,
        );
    }

    /**
     * Include an additional attribute in the response data.
     *
     * @return self<TModel>
     */
    public function responseKey(string $column): self
    {
        return new self(
            query: $this->query,
            columns: $this->columns,
            defaultSortColumn: $this->defaultSortColumn,
            defaultSortDirection: $this->defaultSortDirection,
            perPage: $this->perPage,
            exposeAll: $this->exposeAll,
            responseKeys: [...$this->responseKeys, $column],
            key: $this->key,
        );
    }

    /**
     * Include multiple additional attributes in the response data.
     *
     * @param  array<int, string>  $columns
     * @return self<TModel>
     */
    public function responseKeys(array $columns): self
    {
        return new self(
            query: $this->query,
            columns: $this->columns,
            defaultSortColumn: $this->defaultSortColumn,
            defaultSortDirection: $this->defaultSortDirection,
            perPage: $this->perPage,
            exposeAll: $this->exposeAll,
            responseKeys: [...$this->responseKeys, ...$columns],
            key: $this->key,
        );
    }

    /**
     * Assign a stable key to this DataTable instance for namespaced query state.
     *
     * When set, the table's URL query parameters are namespaced under the key
     * (e.g. `users[page]` instead of `page`), allowing multiple DataTables on
     * the same Inertia page to maintain independent query state. Keys must be
     * unique per page; two tables sharing a key share state by design.
     *
     * Omitting a key preserves the existing global query-parameter behavior.
     *
     * @return self<TModel>
     */
    public function key(string $key): self
    {
        if ($key === '' || str_contains($key, '.') || str_contains($key, ' ') || str_contains($key, '[') || str_contains($key, ']')) {
            throw new InvalidArgumentException('DataTable key must be a non-empty string without dots, spaces, or brackets.');
        }

        if (in_array($key, self::reservedTableKeys(), true)) {
            throw new InvalidArgumentException('DataTable key cannot be a reserved global query-parameter name: page, per_page, search, searches, sort, or filters.');
        }

        return new self(
            query: $this->query,
            columns: $this->columns,
            defaultSortColumn: $this->defaultSortColumn,
            defaultSortDirection: $this->defaultSortDirection,
            perPage: $this->perPage,
            exposeAll: $this->exposeAll,
            responseKeys: $this->responseKeys,
            key: $key,
        );
    }

    /**
     * @return DataTableResult<TModel>
     */
    public function handle(?DataTableRequest $request = null): DataTableResult
    {
        // When the table is keyed and no explicit request is supplied, build a
        // table-scoped request from the namespaced query parameters so this
        // table never reads or overwrites another table's state. Unkeyed tables
        // keep using the shared request binding unchanged.
        if (! $request instanceof DataTableRequest && $this->key !== null) {
            $request = DataTableRequest::fromRequest(request(), null, $this->key);
        }

        $request ??= app(DataTableRequest::class);

        /** @var QueryProcessor<TModel> $processor */
        $processor = new QueryProcessor($this->columns, $this->exposeAll, $this->responseKeys, tableKey: $this->key);

        return $processor->process($this->query, $request, $this->defaultSortColumn, $this->defaultSortDirection, $this->perPage);
    }

    /**
     * Global query-parameter base names that cannot be used as a table key.
     *
     * A namespaced key emits `key[page]`-style parameters, and the backend
     * resolves them through `$request->query($key)`, which returns a sub-array
     * keyed by the base names. Reusing a global name as a table key would make
     * a top-level query parameter both a scalar (unkeyed table) and an array
     * (keyed table) in the same URL, which PHP's query parser cannot represent.
     *
     * @return array<string>
     */
    private static function reservedTableKeys(): array
    {
        return [
            'page',
            'per_page',
            'search',
            'searches',
            'sort',
            'filters',
        ];
    }

    /**
     * Ensure every declared column identifier is unique within the DataTable.
     *
     * Column identifiers index the column registry, so a duplicate would
     * silently overwrite an earlier declaration there and in default-sort
     * validation. Reject immediately, before any query executes.
     *
     * @param  array<int, Column>  $columns
     *
     * @throws DuplicateColumnException When any identifier is declared more than once.
     */
    private function validateUniqueIdentifiers(array $columns): void
    {
        $names = [];

        foreach ($columns as $column) {
            $name = $column->name;

            if (isset($names[$name])) {
                throw DuplicateColumnException::duplicate($name);
            }

            $names[$name] = true;
        }
    }

    /**
     * @param  array<int, Column>  $columns
     */
    private function validateDefaultSort(array $columns): void
    {
        /** @var string $defaultSortColumn */
        $defaultSortColumn = $this->defaultSortColumn;

        $columnMap = [];

        foreach ($columns as $column) {
            $columnMap[$column->name] = $column;
        }

        if (! isset($columnMap[$defaultSortColumn])) {
            throw InvalidSortException::notAllowed($defaultSortColumn);
        }

        $column = $columnMap[$defaultSortColumn];

        if (! $column->sortable) {
            throw InvalidSortException::notAllowed($defaultSortColumn);
        }
    }
}
