<?php

declare(strict_types=1);

namespace TooInfinity\InertiaDataTables\Processing;

use BadMethodCallException;
use Illuminate\Database\Connection;
use Illuminate\Database\ConnectionInterface;
use UnexpectedValueException;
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
        return $this->hasColumns($connection, $table, [$column])[$column] ?? false;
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
            $databaseColumns = $this->getColumnListing($connection, $table);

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

    /**
     * @return array<int, string>
     */
    private function getColumnListing(ConnectionInterface $connection, string $table): array
    {
        if ($connection instanceof Connection) {
            return $connection->getSchemaBuilder()->getColumnListing($table);
        }

        if (! is_callable([$connection, 'getSchemaBuilder'])) {
            throw new BadMethodCallException('The database connection does not provide a schema builder.');
        }

        $schemaBuilder = call_user_func([$connection, 'getSchemaBuilder']);

        if (! is_callable([$schemaBuilder, 'getColumnListing'])) {
            throw new BadMethodCallException('The schema builder does not provide column listings.');
        }

        $columnListing = call_user_func([$schemaBuilder, 'getColumnListing'], $table);

        if (! is_array($columnListing)) {
            throw new UnexpectedValueException('The schema builder column listing must be an array.');
        }

        $databaseColumns = [];

        foreach ($columnListing as $column) {
            if (! is_string($column)) {
                throw new UnexpectedValueException('Schema builder column names must be strings.');
            }

            $databaseColumns[] = $column;
        }

        return $databaseColumns;
    }
}
