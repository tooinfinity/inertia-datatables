<?php

declare(strict_types=1);

use Illuminate\Pagination\LengthAwarePaginator;
use TooInfinity\InertiaDataTables\Processing\DataTableProcessingResult;

$makeRow = (static fn (stdClass $counter): object => new class($counter)
{
    public string $name = 'visible';

    public string $secret = 'hidden';

    public function __construct(private readonly stdClass $counter) {}

    public function __clone(): void
    {
        $this->counter->clones++;
    }
});

it('lazily projects records once and exposes pagination state without a public paginator', function () use ($makeRow): void {
    $counter = (object) ['clones' => 0];
    $result = new DataTableProcessingResult(
        paginator: new LengthAwarePaginator([$makeRow($counter)], 1, 10, 1),
        columns: ['name'],
        query: [
            'page' => 1,
            'per_page' => 10,
            'search' => '',
            'sort' => [],
            'searches' => [],
            'filters' => [],
        ],
        exposeAll: false,
        responseKeys: [],
        computedValues: [],
    );

    expect($counter->clones)->toBe(0)
        ->and($result->pagination())->toBe([
            'current_page' => 1,
            'per_page' => 10,
            'from' => 1,
            'to' => 1,
            'total' => 1,
            'last_page' => 1,
        ])
        ->and($counter->clones)->toBe(0);

    $records = $result->records();
    $again = $result->records();

    expect($counter->clones)->toBe(1)
        ->and($records[0]->name)->toBe('visible')
        ->and(isset($records[0]->secret))->toBeFalse()
        ->and($again[0])->toBe($records[0])
        ->and(get_object_vars($result))->not->toHaveKey('paginator');
});
