<?php

declare(strict_types=1);

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use TooInfinity\InertiaDataTables\Column;
use TooInfinity\InertiaDataTables\DataTable;
use TooInfinity\InertiaDataTables\DataTableRequest;
use TooInfinity\InertiaDataTables\DataTableResult;
use TooInfinity\InertiaDataTables\QueryConfig;
use Workbench\App\Models\User;

beforeEach(function (): void {
    Schema::create('users', function ($table): void {
        $table->id();
        $table->string('name');
        $table->string('email')->unique();
        $table->string('password');
        $table->string('status')->default('active');
        $table->timestamps();
        $table->softDeletes();
    });
});

afterEach(function (): void {
    Schema::dropIfExists('users');
});

it('returns deterministic JSON response structure with Eloquent', function (): void {
    createUser(['name' => 'John Doe', 'email' => 'john@example.com']);

    $request = DataTableRequest::fromRequest(Request::create('/test'));

    $result = DataTable::query(User::query())
        ->columns([
            Column::make('name')->label('Name')->searchable()->sortable(),
            Column::make('email')->label('Email')->searchable()->sortable(),
            Column::make('status')->label('Status')->filterable()->sortable(),
            Column::make('created_at')->label('Created At')->sortable(),
        ])
        ->defaultSort('created_at', 'desc')
        ->handle($request);

    $array = $result->toArray();

    // Verify top-level structure
    expect($array)->toHaveKeys(['data', 'meta', 'query', 'columns', 'config']);

    // Verify data structure
    expect($array['data'])->toBeArray();
    expect($array['data'])->toHaveCount(1);
    expect($array['data'][0])->toHaveKeys(['name', 'email', 'status', 'created_at']);

    // Verify meta structure
    expect($array['meta'])->toHaveKeys(['current_page', 'per_page', 'from', 'to', 'total', 'last_page']);
    expect($array['meta']['current_page'])->toBe(1);
    expect($array['meta']['per_page'])->toBe(25);
    expect($array['meta']['from'])->toBe(1);
    expect($array['meta']['to'])->toBe(1);
    expect($array['meta']['total'])->toBe(1);
    expect($array['meta']['last_page'])->toBe(1);

    // Verify query structure
    expect($array['query'])->toHaveKeys(['page', 'per_page', 'search', 'sort', 'searches', 'filters']);
    expect($array['query']['page'])->toBe(1);
    expect($array['query']['per_page'])->toBe(25);
    expect($array['query']['per_page'])->toBe($array['meta']['per_page']);
    expect($array['query']['search'])->toBe('');
    expect($array['query']['sort'])->toBe([
        ['column' => 'created_at', 'direction' => 'desc'],
    ]);
    expect($array['query']['searches'])->toBeArray();
    expect($array['query']['filters'])->toBeArray();

    // Verify columns structure
    expect($array['columns'])->toBeArray();
    expect($array['columns'])->toHaveCount(4);
    foreach ($array['columns'] as $column) {
        expect($column)->toHaveKeys(['name', 'label', 'searchable', 'sortable', 'filterable', 'hidden']);
        expect($column['searchable'])->toBeBool();
        expect($column['sortable'])->toBeBool();
        expect($column['filterable'])->toBeBool();
        expect($column['hidden'])->toBeBool();
    }

    // Verify config structure
    expect($array['config'])->toHaveKeys(['debounce', 'per_page_options', 'max_sorts']);
    expect($array['config']['max_sorts'])->toBe(10);
    expect($array['config']['debounce'])->toBeInt();
    expect($array['config']['per_page_options'])->toBeArray();
});

it('uses the table per-page default when the client does not provide one', function (): void {
    $request = DataTableRequest::fromRequest(Request::create('/test'));

    $result = DataTable::query(User::query())
        ->columns([Column::make('name')->sortable()])
        ->perPage(15)
        ->handle($request);

    $array = $result->toArray();

    expect($array['meta']['per_page'])->toBe(15)
        ->and($array['query']['per_page'])->toBe(15)
        ->and($array['query']['per_page'])->toBe($array['meta']['per_page'])
        ->and($result->paginator->perPage())->toBe(15)
        ->and($array['config']['per_page_options'])->toContain(15);
});

it('lets a client per-page value override the table default', function (): void {
    $request = DataTableRequest::fromRequest(Request::create('/test?per_page=50'));

    $result = DataTable::query(User::query())
        ->columns([Column::make('name')->sortable()])
        ->perPage(15)
        ->handle($request);

    $array = $result->toArray();

    expect($array['meta']['per_page'])->toBe(50)
        ->and($array['query']['per_page'])->toBe(50)
        ->and($array['query']['per_page'])->toBe($array['meta']['per_page'])
        ->and($result->paginator->perPage())->toBe(50)
        ->and($array['config']['per_page_options'])->toContain(50);
});

it('normalizes per-page options and includes the effective page size', function (): void {
    config()->set('inertia-datatables.default_per_page', 33);
    config()->set('inertia-datatables.max_per_page', 50);
    config()->set('inertia-datatables.per_page_options', [25, 10, 25, 33]);

    $request = DataTableRequest::fromRequest(Request::create('/test'));

    $result = DataTable::query(User::query())
        ->columns([Column::make('name')->sortable()])
        ->handle($request);
    $array = $result->toArray();

    expect($array['config']['per_page_options'])->toBe([10, 25, 33])
        ->and($array['query']['per_page'])->toBe(33)
        ->and($array['meta']['per_page'])->toBe(33)
        ->and($result->paginator->perPage())->toBe(33);
});

it('validates pagination configuration when processing an explicit request', function (): void {
    $request = DataTableRequest::fromRequest(Request::create('/test'));
    config()->set('inertia-datatables.per_page_options', [10, 101]);

    expect(fn (): DataTableResult => DataTable::query(User::query())
        ->columns([Column::make('name')->sortable()])
        ->handle($request))
        ->toThrow(InvalidArgumentException::class, 'per_page_options must not exceed max_per_page');
});

it('preserves Query Builder rows when exposeAll is enabled', function (): void {
    DB::table('users')->insert([
        'name' => 'John Doe',
        'email' => 'john@example.com',
        'password' => 'password',
        'status' => 'active',
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $result = DataTable::query(DB::table('users'))
        ->exposeAll()
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    expect($result->toArray()['data'][0])
        ->toMatchObject(['name' => 'John Doe', 'password' => 'password']);
});

it('returns deterministic JSON response structure with QueryBuilder', function (): void {
    DB::table('users')->insert([
        'name' => 'John Doe',
        'email' => 'john@example.com',
        'password' => 'password',
        'status' => 'active',
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $request = DataTableRequest::fromRequest(Request::create('/test'));

    $result = DataTable::query(DB::table('users'))
        ->columns([
            Column::make('name')->label('Name')->searchable()->sortable(),
            Column::make('email')->label('Email')->searchable()->sortable(),
            Column::make('status')->label('Status')->filterable()->sortable(),
            Column::make('created_at')->label('Created At')->sortable(),
        ])
        ->defaultSort('created_at', 'desc')
        ->handle($request);

    $array = $result->toArray();

    // Verify top-level structure
    expect($array)->toHaveKeys(['data', 'meta', 'query', 'columns', 'config']);

    // Verify data structure
    expect($array['data'])->toBeArray();
    expect($array['data'])->toHaveCount(1);
    expect($array['data'][0])->toHaveKeys(['name', 'email', 'status', 'created_at']);

    // Verify meta structure
    expect($array['meta'])->toHaveKeys(['current_page', 'per_page', 'from', 'to', 'total', 'last_page']);
    expect($array['meta']['current_page'])->toBe(1);
    expect($array['meta']['per_page'])->toBe(25);
    expect($array['meta']['from'])->toBe(1);
    expect($array['meta']['to'])->toBe(1);
    expect($array['meta']['total'])->toBe(1);
    expect($array['meta']['last_page'])->toBe(1);
});

it('includes query state in response', function (): void {
    createUser(['name' => 'John Doe', 'email' => 'john@example.com', 'status' => 'active']);

    $request = DataTableRequest::fromRequest(Request::create('/test?page=2&per_page=10&search=john&sort=-name&searches[email]=example&filters[status]=active'));

    $result = DataTable::query(User::query())
        ->columns([
            Column::make('name')->searchable()->sortable(),
            Column::make('email')->searchable()->sortable(),
            Column::make('status')->filterable()->sortable(),
        ])
        ->handle($request);

    $array = $result->toArray();

    expect($array['query']['page'])->toBe(2);
    expect($array['query']['per_page'])->toBe(10);
    expect($array['query']['search'])->toBe('john');
    expect($array['query']['sort'])->toHaveCount(1);
    expect($array['query']['sort'][0]['column'])->toBe('name');
    expect($array['query']['sort'][0]['direction'])->toBe('desc');
    expect($array['query']['searches'])->toHaveCount(1);
    expect($array['query']['searches'][0]['column'])->toBe('email');
    expect($array['query']['searches'][0]['value'])->toBe('example');
    expect($array['query']['filters'])->toHaveCount(1);
    expect($array['query']['filters'][0]['column'])->toBe('status');
    expect($array['query']['filters'][0]['value'])->toBe('active');
});

it('returns correct columns metadata with capabilities', function (): void {
    createUser(['name' => 'John Doe']);

    $request = DataTableRequest::fromRequest(Request::create('/test'));

    $result = DataTable::query(User::query())
        ->columns([
            Column::make('name')->label('Full Name')->searchable()->sortable(),
            Column::make('email')->searchable()->sortable(),
            Column::make('status')->filterable()->sortable(),
            Column::make('created_at')->sortable()->hidden(),
        ])
        ->handle($request);

    $array = $result->toArray();

    expect($array['columns'])->toHaveCount(4);

    $nameColumn = collect($array['columns'])->firstWhere('name', 'name');
    expect($nameColumn['label'])->toBe('Full Name');
    expect($nameColumn['searchable'])->toBeTrue();
    expect($nameColumn['sortable'])->toBeTrue();
    expect($nameColumn['filterable'])->toBeFalse();
    expect($nameColumn['hidden'])->toBeFalse();

    $emailColumn = collect($array['columns'])->firstWhere('name', 'email');
    expect($emailColumn['label'])->toBe('Email');
    expect($emailColumn['searchable'])->toBeTrue();
    expect($emailColumn['sortable'])->toBeTrue();
    expect($emailColumn['filterable'])->toBeFalse();

    $statusColumn = collect($array['columns'])->firstWhere('name', 'status');
    expect($statusColumn['searchable'])->toBeFalse();
    expect($statusColumn['sortable'])->toBeTrue();
    expect($statusColumn['filterable'])->toBeTrue();

    $createdAtColumn = collect($array['columns'])->firstWhere('name', 'created_at');
    expect($createdAtColumn['searchable'])->toBeFalse();
    expect($createdAtColumn['sortable'])->toBeTrue();
    expect($createdAtColumn['filterable'])->toBeFalse();
    expect($createdAtColumn['hidden'])->toBeTrue();
});

it('returns config with debounce and per_page_options', function (): void {
    createUser(['name' => 'John Doe']);

    $request = DataTableRequest::fromRequest(Request::create('/test'));

    $result = DataTable::query(User::query())
        ->columns([Column::make('name')])
        ->handle($request);

    $array = $result->toArray();

    expect($array['config']['debounce'])->toBe(300);
    expect($array['config']['per_page_options'])->toBe([10, 25, 50, 100]);
});

it('returns configured max_sorts in response config', function (): void {
    config()->set('inertia-datatables.validation.max_sorts', 3);

    $request = DataTableRequest::fromRequest(Request::create('/test'));

    $result = DataTable::query(User::query())
        ->columns([Column::make('name')])
        ->handle($request);

    expect($result->toArray()['config']['max_sorts'])->toBe(3);
});

it('returns the max_sorts from the query config used to limit request sorts', function (): void {
    createUser(['name' => 'John Doe']);
    $queryConfig = new QueryConfig(maxSorts: 2);
    $request = DataTableRequest::fromRequest(
        Request::create('/test?sort=name,email,status'),
        $queryConfig,
    );

    $result = DataTable::query(User::query())
        ->columns([
            Column::make('name')->sortable(),
            Column::make('email')->sortable(),
            Column::make('status')->sortable(),
        ])
        ->handle($request);

    expect($request->sorts)->toHaveCount(2)
        ->and($result->query['sort'])->toHaveCount(2)
        ->and($result->config['max_sorts'])->toBe(2);
});

it('handles empty results with null from/to in meta', function (): void {
    $request = DataTableRequest::fromRequest(Request::create('/test'));

    $result = DataTable::query(User::query())
        ->columns([Column::make('name')->searchable()->sortable()])
        ->handle($request);

    $array = $result->toArray();

    expect($array['meta']['total'])->toBe(0);
    expect($array['meta']['from'])->toBeNull();
    expect($array['meta']['to'])->toBeNull();
    expect($array['meta']['last_page'])->toBe(1);
    expect($array['meta']['current_page'])->toBe(1);
    expect($array['data'])->toBe([]);
});

it('jsonSerialize returns same structure as toArray', function (): void {
    createUser(['name' => 'John Doe']);

    $request = DataTableRequest::fromRequest(Request::create('/test'));

    $result = DataTable::query(User::query())
        ->columns([Column::make('name')->searchable()->sortable()])
        ->handle($request);

    $toArray = $result->toArray();
    $jsonSerialize = $result->jsonSerialize();

    expect($jsonSerialize)->toBe($toArray);
});

it('implements JsonSerializable and Arrayable producing documented contract via json_encode', function (): void {
    createUser(['name' => 'John Doe', 'email' => 'john@example.com']);

    $request = DataTableRequest::fromRequest(Request::create('/test'));

    $result = DataTable::query(User::query())
        ->columns([
            Column::make('name')->searchable()->sortable(),
            Column::make('email')->searchable()->sortable(),
        ])
        ->handle($request);

    expect($result)->toBeInstanceOf(JsonSerializable::class);
    expect($result)->toBeInstanceOf(Illuminate\Contracts\Support\Arrayable::class);

    $json = json_encode($result);
    expect($json)->toBeString();

    /** @var array{data: list<array<string, mixed>>, meta: array<string, mixed>, query: array<string, mixed>, columns: list<array<string, mixed>>, config: array<string, mixed>} $decoded */
    $decoded = json_decode($json, true);

    expect($decoded)->toHaveKeys(['data', 'meta', 'query', 'columns', 'config']);
    expect($decoded['data'])->toBeArray();
    expect($decoded['data'])->toHaveCount(1);
    expect($decoded['meta'])->toHaveKeys(['current_page', 'per_page', 'from', 'to', 'total', 'last_page']);
    expect($decoded['query'])->toHaveKeys(['page', 'per_page', 'search', 'sort', 'searches', 'filters']);
    expect($decoded['columns'])->toBeArray();
    expect($decoded['columns'])->toHaveCount(2);
    expect($decoded['config'])->toHaveKeys(['debounce', 'max_sorts', 'per_page_options']);
});
