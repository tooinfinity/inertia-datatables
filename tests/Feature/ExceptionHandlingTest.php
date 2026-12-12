<?php

declare(strict_types=1);

use Illuminate\Http\Request;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Route;
use TooInfinity\InertiaDataTables\Column;
use TooInfinity\InertiaDataTables\DataTable;
use TooInfinity\InertiaDataTables\DataTableRequest;
use TooInfinity\InertiaDataTables\Exceptions\InvalidSortException;
use TooInfinity\InertiaDataTables\Filtering\Filter;
use TooInfinity\InertiaDataTables\Filtering\FilterCollection;
use TooInfinity\InertiaDataTables\Searching\SearchCollection;
use TooInfinity\InertiaDataTables\Sorting\SortCollection;
use Workbench\App\Models\User;

it('renders invalid request parameters as unprocessable validation errors', function (string $query, string $message): void {
    makeTestRoute('/exception-handling', [
        Column::make('name')->searchable()->sortable(),
        Column::make('email')->filterable(),
        Column::make('status')->filterable()->sortable(),
    ]);

    $response = $this->getJson('/exception-handling?'.$query);

    $response->assertUnprocessable();
    $response->assertJsonPath('message', $message);
    $response->assertJsonPath('errors.query.0', $message);
})->with([
    'unknown sort column' => [
        'sort=unknown_column',
        'Column [unknown_column] is not sortable.',
    ],
    'non-sortable column' => [
        'sort=email',
        'Column [email] is not sortable.',
    ],
    'unknown filter column' => [
        'filters[unknown_column]=value',
        'Column [unknown_column] is not filterable.',
    ],
    'non-filterable column' => [
        'filters[name]=john',
        'Column [name] is not filterable.',
    ],
    'unknown search column' => [
        'searches[unknown_column]=john',
        'Column [unknown_column] is not allowed for search.',
    ],
    'non-searchable column' => [
        'searches[email]=john',
        'Column [email] is not allowed for search.',
    ],
]);

it('redirects Inertia requests back with validation errors', function (): void {
    Route::middleware(StartSession::class)->group(function (): void {
        makeTestRoute('/inertia-exception-handling', [
            Column::make('name')->searchable()->sortable(),
        ]);
    });

    $response = $this
        ->withHeaders([
            'X-Inertia' => 'true',
            'Referer' => '/users',
        ])
        ->get('/inertia-exception-handling?sort=unknown_column');

    $response->assertRedirect('/users');
    $response->assertSessionHasErrors('query');
    expect(session('errors')->first('query'))
        ->toBe('Column [unknown_column] is not sortable.');
});

it('returns JSON for stateless Inertia requests without reporting request errors', function (): void {
    Log::spy();

    $hasSession = null;

    Route::get('/stateless-inertia-exception-handling', function (Request $request) use (&$hasSession) {
        $hasSession = $request->hasSession();

        return response()->json(
            DataTable::query(User::query())
                ->columns([Column::make('name')->searchable()->sortable()])
                ->handle(DataTableRequest::fromRequest($request))
                ->toArray()
        );
    })->name('test.stateless-inertia-exception-handling');

    $response = $this
        ->withHeaders(['X-Inertia' => 'true'])
        ->get('/stateless-inertia-exception-handling?sort=unknown_column');

    expect($hasSession)->toBeFalse();

    $response->assertUnprocessable();
    $response->assertJsonPath('message', 'Column [unknown_column] is not sortable.');
    $response->assertJsonPath('errors.query.0', 'Column [unknown_column] is not sortable.');

    Log::shouldNotHaveReceived('error');
    Log::shouldNotHaveReceived('critical');
    Log::shouldNotHaveReceived('emergency');
});

it('does not report invalid request parameters as server errors', function (): void {
    Log::spy();

    makeTestRoute('/exception-reporting', [
        Column::make('name')->searchable()->sortable(),
    ]);

    $this->getJson('/exception-reporting?sort=unknown_column')
        ->assertUnprocessable();

    Log::shouldNotHaveReceived('error');
    Log::shouldNotHaveReceived('critical');
    Log::shouldNotHaveReceived('emergency');
});

it('allows package exception handling to be disabled', function (): void {
    config()->set('inertia-datatables.handle_exceptions', false);
    Log::spy();

    makeTestRoute('/exception-handling-disabled', [
        Column::make('name')->searchable()->sortable(),
    ]);

    $this->getJson('/exception-handling-disabled?sort=unknown_column')
        ->assertStatus(500);

    Log::shouldHaveReceived('error');
});

it('renders and reports unmarked exceptions through Laravel', function (): void {
    Log::spy();

    Route::get('/developer-exception', function (): void {
        throw InvalidSortException::invalidDirection('sideways');
    });

    $this->getJson('/developer-exception')
        ->assertInternalServerError();

    Log::shouldHaveReceived('error');
});

it('keeps invalid default sort columns as developer-facing exceptions', function (): void {
    expect(fn (): DataTable => DataTable::query(User::query())
        ->columns([
            Column::make('name')->searchable(),
            Column::make('email')->sortable(),
        ])
        ->defaultSort('name'))
        ->toThrow(InvalidSortException::class, 'Column [name] is not sortable.');
});

it('keeps invalid default sort directions as developer-facing exceptions', function (): void {
    expect(fn (): DataTable => DataTable::query(User::query())
        ->defaultSort('name', 'invalid'))
        ->toThrow(InvalidSortException::class, 'Invalid sort direction [invalid]. Expected "asc" or "desc".');
});

describe('malformed filter input', function (): void {
    it('returns 422 for malformed filter values', function (string $query, string $message): void {
        makeTestRoute('/malformed-filter', [
            Column::make('name')->searchable()->sortable(),
            Column::make('status')->filterable()->sortable(),
        ]);

        $response = $this->getJson('/malformed-filter?'.$query);

        $response->assertUnprocessable();
        $response->assertJsonPath('message', $message);
        $response->assertJsonPath('errors.query.0', $message);
    })->with([
        'nested array value' => [
            'filters[status][0][x]=1',
            'Invalid filter value for column [filter]: "Nested arrays are not allowed"',
        ],
        'associative array keys' => [
            'filters[status][x]=1',
            'Invalid filter value for column [filter]: "Nested arrays are not allowed"',
        ],
        'exceeds max filter values' => [
            implode('&', array_map(fn (int $i): string => "filters[status][]=value{$i}", range(1, 25))),
            'Invalid filter value for column [filter]: "Filter value array exceeds maximum of 20 items"',
        ],
    ]);

    it('redirects Inertia requests back with validation errors for malformed filters', function (string $query, string $message): void {
        Route::middleware(StartSession::class)->group(function (): void {
            makeTestRoute('/inertia-malformed-filter', [
                Column::make('name')->searchable()->sortable(),
                Column::make('status')->filterable()->sortable(),
            ]);
        });

        $response = $this
            ->withHeaders([
                'X-Inertia' => 'true',
                'Referer' => '/users',
            ])
            ->get('/inertia-malformed-filter?'.$query);

        $response->assertRedirect('/users');
        $response->assertSessionHasErrors('query');
        expect(session('errors')->first('query'))->toBe($message);
    })->with([
        'nested array value' => [
            'filters[status][0][x]=1',
            'Invalid filter value for column [filter]: "Nested arrays are not allowed"',
        ],
        'associative array keys' => [
            'filters[status][x]=1',
            'Invalid filter value for column [filter]: "Nested arrays are not allowed"',
        ],
        'exceeds max filter values' => [
            implode('&', array_map(fn (int $i): string => "filters[status][]=value{$i}", range(1, 25))),
            'Invalid filter value for column [filter]: "Filter value array exceeds maximum of 20 items"',
        ],
    ]);

    it('returns 500 for malformed filters when exception handling is disabled', function (string $query): void {
        config()->set('inertia-datatables.handle_exceptions', false);

        makeTestRoute('/malformed-filter-disabled', [
            Column::make('name')->searchable()->sortable(),
            Column::make('status')->filterable()->sortable(),
        ]);

        $this->getJson('/malformed-filter-disabled?'.$query)
            ->assertStatus(500);
    })->with([
        'nested array value' => 'filters[status][0][x]=1',
        'associative array keys' => 'filters[status][x]=1',
        'exceeds max filter values' => implode('&', array_map(fn (int $i): string => "filters[status][]=value{$i}", range(1, 25))),
    ]);
});

describe('non-scalar array filter item', function (): void {
    $message = 'Invalid filter value for column [filter]: "Filter values must be scalar or null"';

    $handle = function (): void {
        $filters = FilterCollection::make([new Filter('status', ['active', new stdClass])]);
        // A non-scalar array item (object element) must be rejected as a request error.
        $filters = $filters->sanitizeValues(500, 20);

        $dataTableRequest = new DataTableRequest(
            page: 1,
            perPage: 25,
            search: '',
            sorts: new SortCollection,
            searches: new SearchCollection,
            filters: $filters,
        );

        response()->json(
            DataTable::query(User::query())
                ->columns([
                    Column::make('name')->searchable()->sortable(),
                    Column::make('status')->filterable()->sortable(),
                ])
                ->handle($dataTableRequest)
                ->toArray()
        );
    };

    it('returns 422 for JSON requests', function () use ($handle, $message): void {
        Route::get('/non-scalar-filter-item-json', $handle)->name('test.non-scalar-filter-item-json');

        $response = $this->getJson('/non-scalar-filter-item-json');

        $response->assertUnprocessable();
        $response->assertJsonPath('message', $message);
        $response->assertJsonPath('errors.query.0', $message);
    });

    it('redirects Inertia requests back with validation errors', function () use ($handle, $message): void {
        Route::middleware(StartSession::class)
            ->get('/non-scalar-filter-item-inertia', $handle)
            ->name('test.non-scalar-filter-item-inertia');

        $response = $this
            ->withHeaders([
                'X-Inertia' => 'true',
                'Referer' => '/users',
            ])
            ->get('/non-scalar-filter-item-inertia');

        $response->assertRedirect('/users');
        $response->assertSessionHasErrors('query');
        expect(session('errors')->first('query'))->toBe($message);
    });
});
