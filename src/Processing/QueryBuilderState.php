<?php

declare(strict_types=1);

namespace TooInfinity\InertiaDataTables\Processing;

use Illuminate\Contracts\Database\Query\Expression as ExpressionContract;
use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Database\Query\Builder as QueryBuilder;

/**
 * Provides a compatibility boundary for Laravel query-builder state inspection.
 *
 * @internal
 */
final class QueryBuilderState
{
    /**
     * Resolve the underlying Query Builder from either supported builder type.
     *
     * @template TModel of \Illuminate\Database\Eloquent\Model
     *
     * @param  EloquentBuilder<TModel>|QueryBuilder  $query
     */
    public static function resolve(EloquentBuilder|QueryBuilder $query): QueryBuilder
    {
        return $query instanceof EloquentBuilder ? $query->getQuery() : $query;
    }

    /**
     * Read the selected columns without conflating an absent projection with an empty one.
     *
     * @return array<array-key, string|ExpressionContract>|null
     */
    public static function columns(QueryBuilder $query): ?array
    {
        return $query->columns;
    }

    /**
     * Read the query's source table, which may be unset, a string, or a query expression.
     *
     * Laravel's property PHPDoc omits the null state of an uninitialized source.
     */
    public static function from(QueryBuilder $query): mixed
    {
        return $query->from;
    }

    public static function hasJoins(QueryBuilder $query): bool
    {
        return ($query->joins ?? []) !== [];
    }

    public static function hasUnions(QueryBuilder $query): bool
    {
        return ($query->unions ?? []) !== [];
    }

    public static function hasGroups(QueryBuilder $query): bool
    {
        return ($query->groups ?? []) !== [];
    }

    public static function hasHavings(QueryBuilder $query): bool
    {
        return ($query->havings ?? []) !== [];
    }

    /**
     * @return array<array-key, mixed>
     */
    public static function groups(QueryBuilder $query): array
    {
        return $query->groups ?? [];
    }

    /**
     * Laravel supports boolean distinct and dialect-specific distinct-column forms.
     *
     * @return bool|array<array-key, mixed>
     */
    public static function distinct(QueryBuilder $query): bool|array
    {
        return $query->distinct;
    }

    /**
     * Read ordering terms from the base query and union output, preserving Laravel's order.
     *
     * @return array<array-key, mixed>
     */
    public static function orders(QueryBuilder $query): array
    {
        return array_values(array_merge($query->orders ?? [], $query->unionOrders ?? []));
    }
}
