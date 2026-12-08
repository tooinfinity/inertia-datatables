<?php

declare(strict_types=1);

namespace TooInfinity\InertiaDataTables\Processing;

use Illuminate\Database\Connection;
use Illuminate\Database\ConnectionInterface;
use WeakMap;

/**
 * Cached column lookups for database tables.
 *
 * The package uses these lookups to decide whether a row key can safely be
 * referenced in an ordering term. Results are cached per connection, so a
 * table is inspected at most once per request.
 *
 * @internal
 */
final class TableColumns
{
    /**
     * @var WeakMap<ConnectionInterface, array<string, bool>>
     */
    private WeakMap $cache;

    public function __construct()
    {
        $this->cache = new WeakMap;
    }

    /**
     * Determine whether the given table contains the given column.
     */
    public function hasColumn(ConnectionInterface $connection, string $table, string $column): bool
    {
        $columns = $this->cache[$connection] ?? [];
        $key = $table.'|'.$column;

        if (array_key_exists($key, $columns)) {
            return $columns[$key];
        }

        $exists = $connection instanceof Connection
            && $connection->getSchemaBuilder()->hasColumn($table, $column);

        $columns[$key] = $exists;
        $this->cache[$connection] = $columns;

        return $exists;
    }

    /**
     * Determine whether the table's exact column listing contains each requested column.
     *
     * @param  array<int, string>  $requestedColumns
     * @return array<string, bool>
     */
    public function hasColumns(ConnectionInterface $connection, string $table, array $requestedColumns): array
    {
        $columns = $this->cache[$connection] ?? [];
        $results = [];
        $missing = [];

        foreach ($requestedColumns as $column) {
            $key = $table.'|'.$column;

            if (array_key_exists($key, $columns)) {
                $results[$column] = $columns[$key];

                continue;
            }

            $missing[$column] = $key;
        }

        if ($missing !== []) {
            $databaseColumns = $connection instanceof Connection
                ? $connection->getSchemaBuilder()->getColumnListing($table)
                : [];

            foreach ($databaseColumns as $databaseColumn) {
                $key = $table.'|'.$databaseColumn;

                if (! array_key_exists($key, $columns)) {
                    $columns[$key] = true;
                }
            }

            foreach ($missing as $column => $key) {
                $exists = in_array($column, $databaseColumns, true);

                if (! array_key_exists($key, $columns)) {
                    $columns[$key] = $exists;
                }

                $results[$column] = $columns[$key];
            }

            $this->cache[$connection] = $columns;
        }

        return $results;
    }
}
