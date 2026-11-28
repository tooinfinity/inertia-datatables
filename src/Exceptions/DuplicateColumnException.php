<?php

declare(strict_types=1);

namespace TooInfinity\InertiaDataTables\Exceptions;

/**
 * Thrown when a DataTable declares more than one column with the same identifier.
 *
 * Column identifiers are indexed by the column registry, so a duplicate would
 * silently overwrite an earlier declaration and produce inconsistent metadata
 * and processing behaviour. The configuration is rejected immediately instead.
 */
final class DuplicateColumnException extends InvalidDataTableException
{
    public static function duplicate(string $column): self
    {
        return new self(
            sprintf('Column [%s] is declared more than once. Column identifiers must be unique within a DataTable.', $column),
        );
    }
}
