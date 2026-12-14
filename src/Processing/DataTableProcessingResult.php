<?php

declare(strict_types=1);

namespace TooInfinity\InertiaDataTables\Processing;

use Closure;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Model;

/**
 * Holds processed table state and exposes lazily projected records.
 *
 * @template T of object
 */
final readonly class DataTableProcessingResult
{
    /** @var DataTableProcessingResultLazyValue<array<int, T>> */
    private DataTableProcessingResultLazyValue $projectedRecords;

    /**
     * @param  LengthAwarePaginator<array-key, T>  $paginator
     * @param  array<int, string>  $columns
     * @param  array{page: int, per_page: int, search: string, sort: array<int, array{column: string, direction: string}>, searches: array<int, array{column: string, value: string}>, filters: array<int, array{column: string, value: mixed}>}  $query
     * @param  array<int, string>  $responseKeys
     * @param  array<int, array<string, mixed>>  $computedValues
     */
    public function __construct(
        private LengthAwarePaginator $paginator,
        private array $columns,
        public array $query,
        private bool $exposeAll = false,
        private array $responseKeys = [],
        private array $computedValues = [],
    ) {
        $this->projectedRecords = new DataTableProcessingResultLazyValue;
    }

    /**
     * Return processed records with the configured exposure rules applied.
     *
     * @return array<int, T>
     */
    public function records(): array
    {
        return $this->projectedRecords->get(fn (): array => $this->projectRecords());
    }

    /**
     * Compatibility bridge for DataTableResult's existing public paginator property.
     * Integrations should consume records() and pagination() instead.
     *
     * @internal
     *
     * @return LengthAwarePaginator<array-key, T>
     */
    public function paginatorForCompatibility(): LengthAwarePaginator
    {
        return $this->paginator;
    }

    /**
     * Return the effective pagination metadata.
     *
     * @return array{current_page: int, per_page: int, from: int|null, to: int|null, total: int, last_page: int}
     */
    public function pagination(): array
    {
        return [
            'current_page' => $this->paginator->currentPage(),
            'per_page' => $this->paginator->perPage(),
            'from' => $this->paginator->firstItem(),
            'to' => $this->paginator->lastItem(),
            'total' => $this->paginator->total(),
            'last_page' => $this->paginator->lastPage(),
        ];
    }

    /**
     * @return array<int, T>
     */
    private function projectRecords(): array
    {
        /** @var array<int, T> $items */
        $items = array_values($this->paginator->items());

        $responseColumns = array_values(array_unique(array_merge($this->columns, $this->responseKeys)));
        $records = [];

        foreach ($items as $index => $item) {
            $record = $this->exposeAll
                ? $this->exposeAllRecord($item)
                : $this->projectRecord($item, $responseColumns);

            $computed = $this->computedValues[$index] ?? [];

            if ($computed !== []) {
                $record = $this->applyComputedValues($record, $computed);
            }

            $records[] = $record;
        }

        return $records;
    }

    /**
     * @param  T  $record
     * @return T
     */
    private function exposeAllRecord(object $record): object
    {
        if (! $record instanceof Model) {
            return $record;
        }

        $exposed = clone $record;

        // Appended accessors may depend on eager-loaded relations during serialization.
        // Keep those relations loaded while excluding them from the serialized row.
        $exposed->makeHidden(array_keys($exposed->getRelations()));

        return $exposed;
    }

    /**
     * @param  T  $record
     * @param  array<string, mixed>  $computed
     * @return T
     */
    private function applyComputedValues(object $record, array $computed): object
    {
        if ($record instanceof Model) {
            $model = clone $record;
            $model->setRawAttributes(array_merge($model->getAttributes(), $computed));

            return $model;
        }

        $projected = clone $record;

        foreach ($computed as $attribute => $value) {
            $projected->{$attribute} = $value;
        }

        return $projected;
    }

    /**
     * @param  T  $record
     * @param  array<int, string>  $responseColumns
     * @return T
     */
    private function projectRecord(object $record, array $responseColumns): object
    {
        if ($record instanceof Model) {
            $model = clone $record;

            // Response keys that resolve to Eloquent accessors need their source
            // attributes available during serialization, because Eloquent
            // re-evaluates accessors when converting the model to an array.
            // Those source attributes stay in the raw attributes but are hidden
            // from output, along with every other non-declared attribute.
            $accessorKeys = [];
            foreach ($responseColumns as $key) {
                if (! array_key_exists($key, $model->getAttributes())
                    && ($model->hasGetMutator($key) || $model->hasAttributeGetMutator($key))
                ) {
                    $accessorKeys[] = $key;
                }
            }

            $hidden = array_values(array_unique(array_merge(
                $model->getHidden(),
                array_diff(array_keys($model->getAttributes()), $responseColumns),
            )));
            $model->setHidden($hidden);

            $appends = array_values(array_unique(array_merge(
                array_intersect($model->getAppends(), $responseColumns),
                $accessorKeys,
            )));
            $model->setAppends($appends);

            $model->unsetRelations();

            return $model;
        }

        $projected = clone $record;

        foreach (array_keys(get_object_vars($projected)) as $attribute) {
            if (! in_array($attribute, $responseColumns, true)) {
                unset($projected->{$attribute});
            }
        }

        return $projected;
    }
}

/**
 * @template T
 *
 * @internal
 */
final class DataTableProcessingResultLazyValue
{
    /** @var T */
    private mixed $value;

    private bool $resolved = false;

    /**
     * @param  Closure(): T  $resolver
     * @return T
     */
    public function get(Closure $resolver): mixed
    {
        if (! $this->resolved) {
            $this->value = $resolver();
            $this->resolved = true;
        }

        return $this->value;
    }
}
