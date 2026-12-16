<?php

declare(strict_types=1);

use Illuminate\Http\Request;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Schema;
use TooInfinity\InertiaDataTables\Column;
use TooInfinity\InertiaDataTables\DataTable;
use TooInfinity\InertiaDataTables\DataTableRequest;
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

it('normalizes shared request fixtures', function (string $input, string $expected, ?string $queryKey = null, ?array $queryConfig = null): void {
    $configuration = $queryConfig === null ? null : new QueryConfig(
        page: $queryConfig['page'],
        perPage: $queryConfig['per_page'],
        search: $queryConfig['search'],
        searches: $queryConfig['searches'],
        sort: $queryConfig['sort'],
        filters: $queryConfig['filters'],
    );

    $request = DataTableRequest::fromRequest(
        Request::create('/contract', 'GET', json_decode($input, true, flags: JSON_THROW_ON_ERROR)),
        $configuration,
        $queryKey,
    );

    expect($request->toArray())->toBe(json_decode($expected, true, flags: JSON_THROW_ON_ERROR));
})->with(function (): array {
    $fixtures = loadDataTableContractFixture('requests.json');

    return [
        'default request' => [
            json_encode($fixtures['default']['input'], JSON_THROW_ON_ERROR),
            json_encode($fixtures['default']['expected'], JSON_THROW_ON_ERROR),
        ],
        'search, multi-sort, pagination, and array filter' => [
            json_encode($fixtures['feature_rich']['input'], JSON_THROW_ON_ERROR),
            json_encode($fixtures['feature_rich']['expected'], JSON_THROW_ON_ERROR),
        ],
        'custom keys in a table namespace' => [
            json_encode($fixtures['custom_namespaced']['input'], JSON_THROW_ON_ERROR),
            json_encode($fixtures['custom_namespaced']['expected'], JSON_THROW_ON_ERROR),
            $fixtures['custom_namespaced']['query_key'],
            $fixtures['custom_namespaced']['query_config'],
        ],
        ...array_map(
            static fn (array $case): array => [
                json_encode($case['input'], JSON_THROW_ON_ERROR),
                json_encode($case['expected'], JSON_THROW_ON_ERROR),
            ],
            $fixtures['normalization'],
        ),
    ];
});

it('serializes a successful response to the shared fixture and projects declared data', function (): void {
    createUser(['name' => 'Ada Lovelace', 'email' => 'ada@example.com', 'status' => 'active', 'password' => 'secret']);
    createUser(['name' => 'Alan Turing', 'email' => 'alan@example.com', 'status' => 'pending', 'password' => 'secret']);
    createUser(['name' => 'Grace Hopper', 'email' => 'grace@example.com', 'status' => 'active', 'password' => 'secret']);

    $requestFixture = loadDataTableContractFixture('requests.json')['feature_rich'];
    $request = DataTableRequest::fromRequest(
        Request::create('/contract', 'GET', $requestFixture['input']),
    );

    $result = DataTable::query(User::query())
        ->columns([
            Column::make('name')->searchable()->sortable(),
            Column::make('email')->searchable()->sortable(),
            Column::make('status')
                ->filterable()
                ->sortable()
                ->filterOptions([
                    ['value' => 'active', 'label' => 'Active'],
                    ['value' => 'pending', 'label' => 'Pending'],
                ])
                ->align('center'),
        ])
        ->responseKey('id')
        ->handle($request)
        ->toArray();

    $wireResponse = json_decode(json_encode($result, JSON_THROW_ON_ERROR), true, flags: JSON_THROW_ON_ERROR);

    expect($wireResponse)->toBe(loadDataTableContractFixture('responses/standard.json'));
});

it('serializes an empty response including nullable pagination bounds', function (): void {
    $result = DataTable::query(User::query())
        ->columns([Column::make('name')->searchable()->sortable()])
        ->handle(DataTableRequest::fromRequest(Request::create('/contract')))
        ->toArray();

    expect($result)->toBe(loadDataTableContractFixture('responses/empty.json'));
});

it('returns the documented validation response for a malformed filter fixture', function (): void {
    $fixture = loadDataTableContractFixture('errors/malformed-filter.json')['http_json'];
    makeTestRoute('/contract-errors', [Column::make('status')->filterable()]);

    $response = $this->getJson('/contract-errors?'.$fixture['query']);

    $response->assertStatus($fixture['status']);
    expect($response->json())->toBe($fixture['response']);
});

it('converts the shared malformed filter error to the documented Inertia redirect', function (): void {
    $fixture = loadDataTableContractFixture('errors/malformed-filter.json');
    Route::middleware(StartSession::class)->group(function (): void {
        makeTestRoute('/contract-inertia-errors', [Column::make('status')->filterable()]);
    });

    $response = $this
        ->withHeaders(['X-Inertia' => 'true', 'Referer' => $fixture['inertia']['redirect']])
        ->get('/contract-inertia-errors?'.$fixture['http_json']['query']);

    $response->assertStatus($fixture['inertia']['status']);
    $response->assertRedirect($fixture['inertia']['redirect']);
    $response->assertSessionHasErrors('query');
    expect(session('errors')->first('query'))->toBe($fixture['inertia']['errors']['query']);
});

/**
 * @return array<string, mixed>
 */
function loadDataTableContractFixture(string $fixture): array
{
    $path = __DIR__.'/../Fixtures/contracts/'.$fixture;
    $contents = file_get_contents($path);

    if ($contents === false) {
        throw new RuntimeException("Unable to read contract fixture [{$fixture}].");
    }

    /** @var array<string, mixed> */
    return json_decode($contents, true, flags: JSON_THROW_ON_ERROR);
}
