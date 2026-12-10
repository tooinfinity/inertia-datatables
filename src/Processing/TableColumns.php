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
 * referenced in an ordering term. Column-existence results are cached per
 * connection until cleared. A lookup for a previously unseen column can
 * inspect the table again.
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
     * Clear cached schema metadata for a connection, or for all connections.
     */
    public function clear(?ConnectionInterface $connection = null): void
    {
        if ($connection instanceof ConnectionInterface) {
            unset($this->cache[$connection]);

            return;
        }

        $this->cache = new WeakMap;
    }

    /**
     * Determine whether the given table contains the given column.
     */
    public function hasColumn(ConnectionInterface $connection, string $table, string $column): bool
    {
        return $this->lookupColumns($connection, $table, [$column], caseSensitive: false)[$column] ?? false;
    }

    /**
     * Determine whether the table's exact column listing contains each requested column.
     *
     * @param  array<int, string>  $requestedColumns
     * @return array<string, bool>
     */
    public function hasColumns(ConnectionInterface $connection, string $table, array $requestedColumns): array
    {
        return $this->lookupColumns($connection, $table, $requestedColumns, caseSensitive: true);
    }

    /**
     * @param  array<int, string>  $requestedColumns
     * @return array<string, bool>
     */
    private function lookupColumns(
        ConnectionInterface $connection,
        string $table,
        array $requestedColumns,
        bool $caseSensitive,
    ): array {
        $columns = $this->cache[$connection] ?? [];
        $results = [];
        $missing = [];

        foreach ($requestedColumns as $column) {
            $key = $this->cacheKey($table, $column, $caseSensitive);

            if (array_key_exists($key, $columns)) {
                $results[$column] = $columns[$key];

                continue;
            }

            $missing[$column] = $key;
        }

        if ($missing !== []) {
            $databaseColumns = $this->getColumnListing($connection, $table);

            $normalizedDatabaseColumns = array_map(strtolower(...), $databaseColumns);

            foreach ($databaseColumns as $databaseColumn) {
                foreach ([true, false] as $matchCase) {
                    $key = $this->cacheKey($table, $databaseColumn, $matchCase);

                    if (! array_key_exists($key, $columns)) {
                        $columns[$key] = true;
                    }
                }
            }

            foreach ($missing as $column => $key) {
                $exactKey = $this->cacheKey($table, $column, caseSensitive: true);
                $insensitiveKey = $this->cacheKey($table, $column, caseSensitive: false);
                $exactExists = in_array($column, $databaseColumns, true);
                $insensitiveExists = in_array(strtolower($column), $normalizedDatabaseColumns, true);

                if (! array_key_exists($exactKey, $columns)) {
                    $columns[$exactKey] = $exactExists;
                }

                if (! array_key_exists($insensitiveKey, $columns)) {
                    $columns[$insensitiveKey] = $insensitiveExists;
                }

                $results[$column] = $columns[$key];
            }

            $this->cache[$connection] = $columns;
        }

        return $results;
    }

    private function cacheKey(string $table, string $column, bool $caseSensitive): string
    {
        return ($caseSensitive ? 'exact|' : 'insensitive|').$table.'|'.($caseSensitive ? $column : strtolower($column));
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
