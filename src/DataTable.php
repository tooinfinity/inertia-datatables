<?php

declare(strict_types=1);

namespace TooInfinity\InertiaDataTables;

use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Traits\Conditionable;
use TooInfinity\InertiaDataTables\Exceptions\DuplicateColumnException;
use TooInfinity\InertiaDataTables\Exceptions\InvalidSortException;
use TooInfinity\InertiaDataTables\Processing\DataTableProcessingResult;
use TooInfinity\InertiaDataTables\Processing\QueryProcessor;
use TooInfinity\InertiaDataTables\Processing\TableColumns;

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
     */
    private function __construct(
        private EloquentBuilder|QueryBuilder $query,
        private array $columns = [],
        private ?string $defaultSortColumn = null,
        private string $defaultSortDirection = 'desc',
        private ?int $perPage = null,
        private bool $exposeAll = false,
        private array $responseKeys = [],
        private ?string $queryKey = null,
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
            queryKey: $this->queryKey,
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
            queryKey: $this->queryKey,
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
            queryKey: $this->queryKey,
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
            queryKey: $this->queryKey,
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
            queryKey: $this->queryKey,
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
            queryKey: $this->queryKey,
        );
    }

    /**
     * Select the URL query namespace this table should read.
     *
     * @return self<TModel>
     */
    public function queryKey(string $queryKey): self
    {
        QueryConfig::validateQueryKey($queryKey);

        return new self(
            query: $this->query,
            columns: $this->columns,
            defaultSortColumn: $this->defaultSortColumn,
            defaultSortDirection: $this->defaultSortDirection,
            perPage: $this->perPage,
            exposeAll: $this->exposeAll,
            responseKeys: $this->responseKeys,
            queryKey: $queryKey,
        );
    }

    /**
     * Process the table using an explicit request, or parse the current HTTP request.
     *
     * An explicitly supplied DataTableRequest takes precedence over queryKey(); queryKey()
     * only namespaces HTTP query parsing and does not modify or reparse explicit requests.
     *
     * @return DataTableResult<TModel>
     */
    public function handle(?DataTableRequest $request = null): DataTableResult
    {
        $request ??= $this->queryKey === null
            ? app(DataTableRequest::class)
            : DataTableRequest::fromRequest(request(), queryKey: $this->queryKey);

        $processingResult = $this->process($request);

        return DataTableResult::fromProcessing(
            $processingResult,
            $this->columns,
            $request->queryConfig ?? QueryConfig::fromConfig(),
        );
    }

    /**
     * Process the table using explicitly supplied request state and return safe records.
     *
     * Unlike handle(), this method never resolves or parses the current HTTP request.
     *
     * @return DataTableProcessingResult<TModel>
     */
    public function process(DataTableRequest $request): DataTableProcessingResult
    {
        /** @var QueryProcessor<TModel> $processor */
        $processor = new QueryProcessor(
            $this->columns,
            $this->exposeAll,
            $this->responseKeys,
            tableColumns: app(TableColumns::class),
        );

        return $processor->processForIntegration(
            $this->query,
            $request,
            $this->defaultSortColumn,
            $this->defaultSortDirection,
            $this->perPage,
        );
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
