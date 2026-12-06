<?php

declare(strict_types=1);

use Illuminate\Container\Container;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use TooInfinity\InertiaDataTables\Column;
use TooInfinity\InertiaDataTables\DataTable;
use TooInfinity\InertiaDataTables\DataTableRequest;
use TooInfinity\InertiaDataTables\Filtering\FilterCollection;
use TooInfinity\InertiaDataTables\Processing\Applicators\SortApplier;
use TooInfinity\InertiaDataTables\Processing\ColumnRegistry;
use TooInfinity\InertiaDataTables\Processing\Projection;
use TooInfinity\InertiaDataTables\Processing\QueryProcessor;
use TooInfinity\InertiaDataTables\Processing\RelationResolver;
use TooInfinity\InertiaDataTables\Processing\StableOrdering;
use TooInfinity\InertiaDataTables\Processing\TableColumns;
use TooInfinity\InertiaDataTables\Searching\SearchCollection;
use TooInfinity\InertiaDataTables\Sorting\Sort;
use TooInfinity\InertiaDataTables\Sorting\SortCollection;

beforeEach(function (): void {
    Schema::create('users', function ($table): void {
        $table->unsignedBigInteger('team_id');
        $table->string('name');
    });

    Schema::create('teams', function ($table): void {
        $table->id();
    });
});

afterEach(function (): void {
    Schema::dropIfExists('users');
    Schema::dropIfExists('teams');
    Schema::dropIfExists('dependency_injection_users');
});

it('constructs its default sorting collaborators without a global container', function (): void {
    $container = Container::getInstance();
    Container::setInstance();

    try {
        expect(new QueryProcessor([Column::make('name')->sortable()]))
            ->toBeInstanceOf(QueryProcessor::class);
    } finally {
        Container::setInstance($container);
    }
});

it('uses the container-managed TableColumns instance in DataTable handle', function (): void {
    Schema::create('dependency_injection_users', function ($table): void {
        $table->unsignedBigInteger('team_id');
        $table->string('name');
    });

    $tableColumns = app(TableColumns::class);
    expect($tableColumns)->toBe(app(TableColumns::class));
    expect($tableColumns->hasColumn(DB::connection(), 'dependency_injection_users', 'id'))->toBeFalse();

    Schema::table('dependency_injection_users', function ($table): void {
        $table->unsignedBigInteger('id')->nullable();
    });
    DB::table('teams')->insert([['id' => 1], ['id' => 2]]);
    DB::table('dependency_injection_users')->insert([
        ['id' => 2, 'team_id' => 1, 'name' => 'Same'],
        ['id' => 1, 'team_id' => 2, 'name' => 'Same'],
    ]);

    $query = DB::table('dependency_injection_users')
        ->join('teams', 'dependency_injection_users.team_id', '=', 'teams.id')
        ->select('dependency_injection_users.name')
        ->orderBy('dependency_injection_users.name');
    $paginationQueries = new ArrayObject;
    DB::listen(function (QueryExecuted $executedQuery) use ($paginationQueries): void {
        $sql = strtolower(str_replace(['"', '`'], '', $executedQuery->sql));

        if (str_contains($sql, ' limit ')) {
            $paginationQueries[] = $sql;
        }
    });

    DataTable::query($query)
        ->columns([Column::make('name')->sortable()])
        ->handle(new DataTableRequest(
            page: 1,
            perPage: 25,
            search: '',
            sorts: new SortCollection,
            searches: new SearchCollection,
            filters: new FilterCollection,
        ));

    // The cached container instance should not see the added id column and append it.
    expect($paginationQueries)->toHaveCount(1)
        ->and($paginationQueries[0])->toContain('order by dependency_injection_users.name asc')
        ->not->toContain('dependency_injection_users.id asc');
});

it('uses an explicitly supplied TableColumns instance for its default SortApplier', function (): void {
    $tableColumns = new TableColumns;
    expect($tableColumns->hasColumn(DB::connection(), 'users', 'id'))->toBeFalse();

    Schema::table('users', function ($table): void {
        $table->unsignedBigInteger('id')->nullable();
    });

    $query = DB::table('users')
        ->join('teams', 'users.id', '=', 'teams.id')
        ->select('users.name')
        ->orderBy('users.name');
    $processor = new QueryProcessor(
        columns: [Column::make('name')->sortable()],
        tableColumns: $tableColumns,
    );

    $processor->process($query, new DataTableRequest(
        page: 1,
        perPage: 25,
        search: '',
        sorts: new SortCollection,
        searches: new SearchCollection,
        filters: new FilterCollection,
    ));

    expect($query->orders)->toHaveCount(1)
        ->and($query->orders[0]['column'])->toBe('users.name');
});

it('preserves a supplied SortApplier', function (): void {
    $columns = [Column::make('name')->sortable()];
    $registry = new ColumnRegistry($columns);
    $relations = new RelationResolver;
    $sortApplier = new SortApplier(
        new ColumnRegistry([Column::make('name')->field('team_id')->sortable()]),
        $relations,
        new StableOrdering(new Projection, new TableColumns),
    );
    $processor = new QueryProcessor(
        columns: $columns,
        registry: $registry,
        relations: $relations,
        sortApplier: $sortApplier,
    );
    DB::table('users')->insert([
        ['team_id' => 3, 'name' => 'Alpha'],
        ['team_id' => 1, 'name' => 'Bravo'],
        ['team_id' => 2, 'name' => 'Charlie'],
    ]);

    $query = DB::table('users');
    $result = $processor->process($query, new DataTableRequest(
        page: 1,
        perPage: 25,
        search: '',
        sorts: new SortCollection([new Sort('name', 'asc')]),
        searches: new SearchCollection,
        filters: new FilterCollection,
    ));

    expect($query->orders)->toBeNull()
        ->and(array_column($result->paginator->items(), 'name'))->toBe(['Bravo', 'Charlie', 'Alpha']);
});
