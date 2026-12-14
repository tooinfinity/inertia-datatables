<?php

declare(strict_types=1);

namespace TooInfinity\InertiaDataTables\Processing\Applicators;

use Closure;
use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Query\Builder as QueryBuilder;
use TooInfinity\InertiaDataTables\Column;
use TooInfinity\InertiaDataTables\DataTableRequest;
use TooInfinity\InertiaDataTables\Exceptions\InvalidSortException;
use TooInfinity\InertiaDataTables\Processing\ColumnRegistry;
use TooInfinity\InertiaDataTables\Processing\Projection;
use TooInfinity\InertiaDataTables\Processing\QueryBuilderState;
use TooInfinity\InertiaDataTables\Processing\RelationResolver;
use TooInfinity\InertiaDataTables\Processing\StableOrdering;
use TooInfinity\InertiaDataTables\Processing\TableColumns;
use TooInfinity\InertiaDataTables\Sorting\Sort;
use TooInfinity\InertiaDataTables\Sorting\SortCollection;

/**
 * Applies sorting constraints and tiebreakers to database queries.
 *
 * @internal
 */
final readonly class SortApplier
{
    public function __construct(
        private ColumnRegistry $registry,
        private RelationResolver $relations,
        private StableOrdering $stableOrdering,
    ) {}

    /**
     * Resolve the active sort collection from the request or fallback defaults.
     */
    public function resolveSorts(
        DataTableRequest $request,
        ?string $defaultSortColumn,
        string $defaultSortDirection,
    ): SortCollection {
        if ($request->sorts->isNotEmpty()) {
            return $request->sorts;
        }

        if ($defaultSortColumn === null) {
            return $request->sorts;
        }

        return SortCollection::make([
            Sort::make($defaultSortColumn, $defaultSortDirection),
        ]);
    }

    /**
     * @template TModel of Model
     *
     * @param  EloquentBuilder<TModel>|QueryBuilder  $query
     * @return array<int, string> Internal select aliases to hide from serialized models.
     */
    public function apply(
        EloquentBuilder|QueryBuilder $query,
        SortCollection $sorts,
        bool $isDefault = false,
    ): array {
        $internalSortAttributes = [];

        foreach ($sorts->all() as $sort) {
            $column = $this->registry->find($sort->column);

            if (! $isDefault && ! $column->sortable) {
                throw InvalidSortException::notAllowed($sort->column)->forRequest();
            }

            $direction = $this->normalizeDirection($sort->direction, forRequest: ! $isDefault);
            $internalSortAttribute = $this->applySortToColumn($query, $column, $direction);

            if ($internalSortAttribute !== null) {
                $internalSortAttributes[] = $internalSortAttribute;
            }
        }

        $this->stableOrdering->apply($query);

        return array_values(array_unique($internalSortAttributes));
    }

    /**
     * @template TModel of Model
     *
     * @param  EloquentBuilder<TModel>|QueryBuilder  $query
     * @param  'asc'|'desc'  $direction
     * @return string|null Internal select alias to hide from serialized models.
     */
    public function applySortToColumn(
        EloquentBuilder|QueryBuilder $query,
        Column $column,
        string $direction,
    ): ?string {
        if ($column->sortUsing instanceof Closure) {
            ($column->sortUsing)($query, $direction);

            return null;
        }

        if ($column->relation !== null) {
            return $this->applyRelationSort($query, $column, $direction);
        }

        $query->orderBy($this->registry->fieldExpression($column), $direction);

        return null;
    }

    /**
     * @template TModel of Model
     *
     * @param  EloquentBuilder<TModel>|QueryBuilder  $query
     * @param  'asc'|'desc'  $direction
     * @return string|null Internal select alias to hide from serialized models.
     */
    public function applyRelationSort(
        EloquentBuilder|QueryBuilder $query,
        Column $column,
        string $direction,
    ): ?string {
        $resolved = $this->relations->resolve($query, $column);
        $link = $resolved['link'];

        $subquery = $resolved['relation']->getQuery();

        $queryBuilder = QueryBuilderState::resolve($query);
        $outerQualifier = (new Projection)->tableQualifier($queryBuilder) ?? $link->parentTable;

        if ($link->relatedTable === $link->parentTable) {
            $alias = $link->relatedTable.'_sort_related';
            $subquery->from($link->relatedTable.' as '.$alias)
                ->select($alias.'.'.$link->relatedColumn)
                ->whereColumn(
                    $alias.'.'.$link->relatedKey,
                    $outerQualifier.'.'.$link->parentKey,
                );
        } else {
            $subquery->select($link->relatedTable.'.'.$link->relatedColumn)
                ->whereColumn(
                    $link->relatedTable.'.'.$link->relatedKey,
                    $outerQualifier.'.'.$link->parentKey,
                );
        }

        $subquery->limit(1);

        $sortAlias = $this->projectDistinctRelationSort(
            $resolved['eloquent'],
            $queryBuilder,
            $column,
            $subquery,
        );

        if ($sortAlias !== null) {
            $resolved['eloquent']->orderBy($sortAlias, $direction);

            return $sortAlias;
        }

        $resolved['eloquent']->orderBy($subquery, $direction);

        return null;
    }

    /**
     * Normalize a sort direction into a value the database understands.
     *
     * @return 'asc'|'desc'
     */
    public function normalizeDirection(string $direction, bool $forRequest = false): string
    {
        $normalized = strtolower($direction);

        if (! in_array($normalized, ['asc', 'desc'], true)) {
            $exception = InvalidSortException::invalidDirection($direction);

            throw $forRequest ? $exception->forRequest() : $exception;
        }

        /** @var 'asc'|'desc' $normalized */
        return $normalized;
    }

    /**
     * Project relation-sort expressions for distinct rows with a unique model key.
     * PostgreSQL requires ORDER BY expressions to be selected alongside DISTINCT.
     * Including the relation value preserves distinctness because it is functionally
     * determined by the projected model key.
     *
     * @template TModel of Model
     *
     * @param  EloquentBuilder<TModel>  $query
     * @param  EloquentBuilder<Model>  $subquery
     */
    private function projectDistinctRelationSort(
        EloquentBuilder $query,
        QueryBuilder $queryBuilder,
        Column $column,
        EloquentBuilder $subquery,
    ): ?string {
        if (QueryBuilderState::distinct($queryBuilder) !== true) {
            return null;
        }

        $projection = new Projection;
        $qualifier = $projection->tableQualifier($queryBuilder);

        if ($qualifier === null) {
            return null;
        }

        $keyName = $query->getModel()->getKeyName();

        if ($projection->findProjectedKey($queryBuilder, $keyName, $qualifier, $qualifier.'.'.$keyName) === null) {
            return null;
        }

        if (QueryBuilderState::columns($queryBuilder) === null) {
            $query->select('*');
        }

        $baseAlias = '__inertia_datatables_sort_'.substr(hash('sha256', $column->name), 0, 16);
        $alias = $baseAlias;
        $suffix = 0;
        $tableColumns = new TableColumns;
        $hasCollision = $this->projectionHasOutputName($queryBuilder, $projection, $alias, $tableColumns);

        if ($hasCollision === null) {
            return null;
        }

        while ($hasCollision) {
            $alias = $baseAlias.'_'.++$suffix;
            $hasCollision = $this->projectionHasOutputName($queryBuilder, $projection, $alias, $tableColumns);

            if ($hasCollision === null) {
                return null;
            }
        }

        $query->addSelect([$alias => $subquery]);

        return $alias;
    }

    /**
     * Determine whether a selected attribute or wildcard already exposes an output name.
     */
    private function projectionHasOutputName(
        QueryBuilder $queryBuilder,
        Projection $projection,
        string $name,
        TableColumns $tableColumns,
    ): ?bool {
        $normalizedName = $projection->normalizeIdentifier($name);

        foreach ($projection->items($queryBuilder) as $item) {
            $source = $projection->normalizeIdentifier($item['source']);

            if ($source === '*' || str_ends_with($source, '.*')) {
                $wildcardQualifier = $source === '*'
                    ? null
                    : $projection->tableName(substr($source, 0, -2));
                $tables = [QueryBuilderState::from($queryBuilder)];

                /** @var array<int, \Illuminate\Database\Query\JoinClause> $joins */
                $joins = $queryBuilder->joins ?? [];

                foreach ($joins as $join) {
                    $tables[] = $join->table;
                }

                foreach ($tables as $table) {
                    if (! is_string($table)) {
                        if ($wildcardQualifier !== null) {
                            continue;
                        }

                        return null;
                    }

                    $baseTable = $projection->baseTable($table);

                    if ($baseTable === null) {
                        return null;
                    }

                    if ($wildcardQualifier !== null) {
                        $qualifier = $this->tableQualifierForSource($table);

                        if ($wildcardQualifier !== $projection->tableName($qualifier)
                            && $wildcardQualifier !== $projection->tableName($baseTable)
                        ) {
                            continue;
                        }
                    }

                    if ($tableColumns->hasColumn($queryBuilder->getConnection(), $baseTable, $normalizedName)) {
                        return true;
                    }
                }

                continue;
            }

            $outputName = $item['alias'] !== null
                ? $projection->normalizeIdentifier($item['alias'])
                : basename(str_replace('.', '/', $source));

            if ($outputName === $normalizedName) {
                return true;
            }
        }

        return false;
    }

    /**
     * Resolve a table reference's alias for matching a qualified wildcard.
     */
    private function tableQualifierForSource(string $table): string
    {
        if (preg_match('/^(.*?)\s+(?:as\s+)?([^\s]+)$/i', trim($table), $matches) === 1) {
            return trim($matches[2], '`"');
        }

        $segments = explode('.', $table);

        return trim($segments[array_key_last($segments)], '`"');
    }
}
