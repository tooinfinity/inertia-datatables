<?php

declare(strict_types=1);

namespace TooInfinity\InertiaDataTables;

use Illuminate\Http\Request;
use JsonSerializable;
use TooInfinity\InertiaDataTables\Filtering\FilterCollection;
use TooInfinity\InertiaDataTables\Searching\SearchCollection;
use TooInfinity\InertiaDataTables\Sorting\SortCollection;

final readonly class DataTableRequest implements JsonSerializable
{
    public function __construct(
        public int $page,
        public int $perPage,
        public string $search,
        public SortCollection $sorts,
        public SearchCollection $searches,
        public FilterCollection $filters,
        public bool $perPageProvided = true,
    ) {}

    public static function fromRequest(Request $request, ?QueryConfig $queryConfig = null, ?string $tableKey = null): self
    {
        $queryConfig ??= QueryConfig::fromConfig();

        /** @var int $defaultPerPage */
        $defaultPerPage = config('inertia-datatables.default_per_page', 25);
        /** @var int $maxPerPage */
        $maxPerPage = config('inertia-datatables.max_per_page', 100);

        // Resolve the parameter source: a namespaced table sub-array when a
        // table key is provided, otherwise the full request query (existing
        // global-key behavior). Laravel parses `?users[page]=2` into a nested
        // array, so `$request->query('users')` returns the table's sub-array.
        // A malformed value such as `?users=abc` resolves to a string, which
        // cannot be parsed as a table sub-array and is treated as empty.
        $source = $tableKey !== null
            ? ($request->query($tableKey) ?? [])
            : $request->query();

        if (! is_array($source)) {
            $source = [];
        }

        $perPageQuery = $source[$queryConfig->perPage] ?? null;
        $perPageProvided = is_scalar($perPageQuery);
        $perPage = max(1, min(
            $maxPerPage,
            is_scalar($perPageQuery) ? (int) $perPageQuery : $defaultPerPage,
        ));

        $pageQuery = $source[$queryConfig->page] ?? null;
        $page = max(1, is_scalar($pageQuery) ? (int) $pageQuery : 1);

        $searchQuery = $source[$queryConfig->search] ?? null;
        $search = is_scalar($searchQuery) ? (string) $searchQuery : '';
        $search = self::sanitizeSearch($search, $queryConfig->maxSearchLength);

        $sortQuery = $source[$queryConfig->sort] ?? null;
        $sorts = SortCollection::fromQueryString(
            is_scalar($sortQuery) ? (string) $sortQuery : '',
        );
        $sorts = $sorts->limit($queryConfig->maxSorts);

        $searches = SearchCollection::fromArray($source, $queryConfig->searches);
        $searches = $searches->limit($queryConfig->maxSearches);
        $searches = $searches->sanitizeValues($queryConfig->maxFilterValueLength);

        $filters = FilterCollection::fromArray(
            $source,
            $queryConfig->filters,
            $queryConfig->maxFilterValues,
            $queryConfig->maxFilterValueLength
        );
        $filters = $filters->limit($queryConfig->maxFilters);
        $filters = $filters->sanitizeValues($queryConfig->maxFilterValueLength, $queryConfig->maxFilterValues);

        return new self(
            page: $page,
            perPage: $perPage,
            search: $search,
            sorts: $sorts,
            searches: $searches,
            filters: $filters,
            perPageProvided: $perPageProvided,
        );
    }

    /**
     * @return array{page: int, per_page: int, search: string, sort: array<int, array{column: string, direction: string}>, searches: array<int, array{column: string, value: string}>, filters: array<int, array{column: string, value: mixed}>}
     */
    public function toArray(): array
    {
        return [
            'page' => $this->page,
            'per_page' => $this->perPage,
            'search' => $this->search,
            'sort' => $this->sorts->toArray(),
            'searches' => $this->searches->toArray(),
            'filters' => $this->filters->toArray(),
        ];
    }

    /**
     * @return array{page: int, per_page: int, search: string, sort: array<int, array{column: string, direction: string}>, searches: array<int, array{column: string, value: string}>, filters: array<int, array{column: string, value: mixed}>}
     */
    public function jsonSerialize(): array
    {
        return $this->toArray();
    }

    private static function sanitizeSearch(string $search, int $maxLength): string
    {
        $search = trim($search);

        if (strlen($search) > $maxLength) {
            return mb_substr($search, 0, $maxLength);
        }

        return $search;
    }
}
