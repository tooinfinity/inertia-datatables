<?php

declare(strict_types=1);

use Illuminate\Pagination\LengthAwarePaginator;
use TooInfinity\InertiaDataTables\DataTableResult;

$makeResult = (static fn (object $row): DataTableResult => new DataTableResult(
    paginator: new LengthAwarePaginator([$row], 1, 10, 1),
    columns: [[
        'name' => 'name',
        'label' => 'Name',
        'searchable' => false,
        'sortable' => false,
        'filterable' => false,
        'hidden' => false,
        'filter_type' => null,
        'filter_options' => [],
        'align' => 'left',
    ]],
    query: [
        'page' => 1,
        'per_page' => 10,
        'search' => '',
        'sort' => [],
        'searches' => [],
        'filters' => [],
    ],
    config: [
        'debounce' => 300,
        'max_sorts' => 10,
        'per_page_options' => [10],
        'query_keys' => [
            'page' => 'page',
            'per_page' => 'per_page',
            'search' => 'search',
            'searches' => 'searches',
            'sort' => 'sort',
            'filters' => 'filters',
        ],
    ],
));

$makeRow = (static fn (stdClass $counter): object => new class($counter)
{
    public string $name = 'original';

    public string $secret = 'hidden';

    public function __construct(private readonly stdClass $counter) {}

    public function __clone(): void
    {
        $this->counter->clones++;
    }
});

it('defers row projection until json serialization while paginator metadata remains available', function () use ($makeResult, $makeRow): void {
    $counter = (object) ['clones' => 0];
    $result = $makeResult($makeRow($counter));

    expect($counter->clones)->toBe(0)
        ->and($result->paginator->total())->toBe(1)
        ->and($result->paginator->perPage())->toBe(10)
        ->and($counter->clones)->toBe(0);

    $response = $result->jsonSerialize();

    expect($counter->clones)->toBe(1)
        ->and($response['data'][0]->name)->toBe('original')
        ->and(isset($response['data'][0]->secret))->toBeFalse();
});

it('memoizes the projected snapshot across toArray and jsonSerialize calls', function () use ($makeResult, $makeRow): void {
    $counter = (object) ['clones' => 0];
    $source = $makeRow($counter);
    $result = $makeResult($source);

    $first = $result->toArray();
    $projected = $first['data'][0];
    $source->name = 'mutated';

    $serialized = $result->jsonSerialize();
    $again = $result->toArray();

    expect($counter->clones)->toBe(1)
        ->and($serialized)->toBe($first)
        ->and($again)->toBe($first)
        ->and(spl_object_id($serialized['data'][0]))->toBe(spl_object_id($projected))
        ->and($serialized['data'][0]->name)->toBe('original');
});
