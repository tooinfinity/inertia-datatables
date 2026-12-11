<?php

declare(strict_types=1);

use Illuminate\Database\ConnectionInterface;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Database\Query\Expression;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use TooInfinity\InertiaDataTables\Column;
use TooInfinity\InertiaDataTables\Exceptions\DuplicateColumnException;
use TooInfinity\InertiaDataTables\Exceptions\InvalidColumnException;
use TooInfinity\InertiaDataTables\Exceptions\InvalidFilterException;
use TooInfinity\InertiaDataTables\Exceptions\InvalidSortException;
use TooInfinity\InertiaDataTables\Processing\Applicators\FilterApplier;
use TooInfinity\InertiaDataTables\Processing\Applicators\SearchApplier;
use TooInfinity\InertiaDataTables\Processing\Applicators\SortApplier;
use TooInfinity\InertiaDataTables\Processing\ColumnRegistry;
use TooInfinity\InertiaDataTables\Processing\Projection;
use TooInfinity\InertiaDataTables\Processing\RelationResolver;
use TooInfinity\InertiaDataTables\Processing\StableOrdering;
use TooInfinity\InertiaDataTables\Processing\TableColumns;
use TooInfinity\InertiaDataTables\Processing\ValueComputer;
use Workbench\App\Models\User;

it('validates column registry duplicates, lookups, and relation response keys', function (): void {
    expect(fn (): ColumnRegistry => new ColumnRegistry([Column::make('name'), Column::make('name')]))
        ->toThrow(DuplicateColumnException::class)
        ->and(fn (): Column => (new ColumnRegistry([]))->find('missing'))
        ->toThrow(InvalidColumnException::class);

    $registry = new ColumnRegistry([], ['profile.name']);
    $query = DB::table('users');
    $registry->applyColumnFields($query, new TableColumns);

    expect($query->columns)->toBeNull();
});

it('rejects using relation helpers without a relation-backed column', function (): void {
    expect(fn (): string => (new RelationResolver)->relationName(Column::make('name')))
        ->toThrow(InvalidColumnException::class);
});

it('returns null for unresolved computed relation values', function (): void {
    $computer = new ValueComputer(new ColumnRegistry([]), new RelationResolver);
    $model = new User;

    expect($computer->resolveValue(Column::make('plain'), new stdClass, null))->toBeNull()
        ->and($computer->resolveValue(Column::make('team_name')->relation('team', 'name'), $model, 'name'))->toBeNull();

    $model->setRelation('team', 'not a model');

    expect($computer->resolveValue(Column::make('team_name')->relation('team', 'name'), $model, 'name'))->toBeNull();
});

it('handles multi-select filter edge values and select value normalization', function (): void {
    $registry = new ColumnRegistry([]);
    $relations = new RelationResolver;
    $search = new SearchApplier($registry, $relations);
    $applier = new FilterApplier($registry, $relations, $search);
    $query = DB::table('users');

    expect(fn () => $applier->applyFilterToColumn($query, Column::make('status')->filterType('multi_select'), 'status', 'active'))
        ->toThrow(InvalidFilterException::class);

    $applier->applyFilterToColumn($query, Column::make('status')->filterType('multi_select'), 'status', []);
    expect($query->wheres ?? [])->toBeEmpty();

    $column = Column::make('status')->filterType('select')->filterOptions([
        ['value' => 2, 'label' => 'Two'],
    ]);
    $applier->applyFilterToColumn($query, $column, 'status', '2');
    expect($query->wheres[0]['value'])->toBe(2);

    $floatQuery = DB::table('users');
    $applier->applyFilterToColumn($floatQuery, $column, 'status', 2.0);
    expect($floatQuery->wheres[0]['value'])->toBe(2);
});

it('rejects malformed configured select option values', function (): void {
    $relations = new RelationResolver;
    $applier = new FilterApplier(new ColumnRegistry([]), $relations, new SearchApplier(new ColumnRegistry([]), $relations));
    $nonScalar = new class implements Stringable
    {
        public function __toString(): string
        {
            return 'approved';
        }
    };

    /** @var array<int, array{value: int|string, label: string}> $options */
    $options = [['value' => $nonScalar, 'label' => 'Approved']];
    $column = new Column(name: 'status', label: 'Status', filterType: 'multi_select', filterOptions: $options);

    expect(fn () => $applier->applyFilterToColumn(DB::table('users'), $column, 'status', ['approved']))
        ->toThrow(InvalidFilterException::class);
});

it('normalizes and rejects sort directions with request-specific exceptions', function (): void {
    $registry = new ColumnRegistry([]);
    $relations = new RelationResolver;
    $applier = new SortApplier($registry, $relations, new StableOrdering(new Projection, new TableColumns));

    expect($applier->normalizeDirection('ASC'))->toBe('asc')
        ->and($applier->normalizeDirection('DESC'))->toBe('desc')
        ->and(fn (): string => $applier->normalizeDirection('sideways'))->toThrow(InvalidSortException::class)
        ->and(fn (): string => $applier->normalizeDirection('sideways', forRequest: true))->toThrow(InvalidSortException::class);
});

it('selects the case-insensitive LIKE operator for PostgreSQL connections', function (): void {
    $connection = DB::build([
        'driver' => 'pgsql',
        'database' => 'unused_for_operator_test',
        'prefix' => '',
        'prefix_indexes' => true,
        'search_path' => 'public',
        'sslmode' => 'prefer',
    ]);
    $query = new QueryBuilder($connection, $connection->getQueryGrammar(), $connection->getPostProcessor());
    $relations = new RelationResolver;
    $applier = new SearchApplier(new ColumnRegistry([]), $relations);

    expect($applier->likeOperator($query))->toBe('ilike');
});

it('rejects connections without a schema builder', function (): void {
    $connection = new class implements ConnectionInterface
    {
        public function table($table, $as = null): mixed {}

        public function raw($value): mixed {}

        public function selectOne($query, $bindings = [], $useReadPdo = true): mixed {}

        public function scalar($query, $bindings = [], $useReadPdo = true): mixed {}

        public function select($query, $bindings = [], $useReadPdo = true, array $fetchUsing = []): mixed {}

        public function cursor($query, $bindings = [], $useReadPdo = true, array $fetchUsing = []): mixed {}

        public function insert($query, $bindings = []): mixed {}

        public function update($query, $bindings = []): mixed {}

        public function delete($query, $bindings = []): mixed {}

        public function statement($query, $bindings = []): mixed {}

        public function affectingStatement($query, $bindings = []): mixed {}

        public function unprepared($query): mixed {}

        public function prepareBindings(array $bindings): mixed {}

        public function transaction(Closure $callback, $attempts = 1): mixed {}

        public function beginTransaction(): mixed {}

        public function commit(): mixed {}

        public function rollBack(): mixed {}

        public function transactionLevel(): mixed {}

        public function pretend(Closure $callback): mixed {}

        public function getDatabaseName(): mixed {}
    };

    expect(fn (): bool => (new TableColumns)->hasColumn($connection, 'users', 'id'))
        ->toThrow(BadMethodCallException::class, 'does not provide a schema builder');
});

it('uses custom connection schema builders and rejects invalid schema listings', function (): void {
    $connection = Mockery::mock(ConnectionInterface::class);
    $connection->shouldReceive('getSchemaBuilder')->once()->andReturn(new stdClass);

    expect(fn (): bool => (new TableColumns)->hasColumn($connection, 'users', 'id'))
        ->toThrow(BadMethodCallException::class, 'schema builder does not provide column listings');

    $validListingBuilder = new class
    {
        public function getColumnListing(string $table): array
        {
            return ['id'];
        }
    };
    $connection = Mockery::mock(ConnectionInterface::class);
    $connection->shouldReceive('getSchemaBuilder')->once()->andReturn($validListingBuilder);
    expect((new TableColumns)->hasColumn($connection, 'users', 'id'))->toBeTrue();

    $invalidListingBuilder = new class
    {
        public function getColumnListing(string $table): mixed
        {
            return 'not-an-array';
        }
    };
    $connection = Mockery::mock(ConnectionInterface::class);
    $connection->shouldReceive('getSchemaBuilder')->once()->andReturn($invalidListingBuilder);

    expect(fn (): bool => (new TableColumns)->hasColumn($connection, 'users', 'id'))
        ->toThrow(UnexpectedValueException::class, 'must be an array');

    $invalidColumnBuilder = new class
    {
        public function getColumnListing(string $table): array
        {
            return ['id', 42];
        }
    };
    $connection = Mockery::mock(ConnectionInterface::class);
    $connection->shouldReceive('getSchemaBuilder')->once()->andReturn($invalidColumnBuilder);

    expect(fn (): bool => (new TableColumns)->hasColumn($connection, 'users', 'id'))
        ->toThrow(UnexpectedValueException::class, 'column names must be strings');
});

it('returns null from stable ordering when query sources cannot expose a row key', function (): void {
    Schema::create('stable_ordering_without_id', function ($table): void {
        $table->string('name');
    });

    try {
        $ordering = new StableOrdering(new Projection, new TableColumns);
        $query = DB::table('stable_ordering_without_id');
        $ordering->apply($query);

        expect($query->orders ?? [])->toBeEmpty();

        $expressionQuery = DB::table('users');
        $expressionQuery->from = new Expression('users');
        $ordering->apply($expressionQuery);
        expect($expressionQuery->orders ?? [])->toBeEmpty();

        $eloquentQuery = User::query();
        $eloquentQuery->getQuery()->from = new Expression('users');
        $ordering->apply($eloquentQuery);
        expect($eloquentQuery->getQuery()->orders ?? [])->toBeEmpty();

        $method = new ReflectionMethod(StableOrdering::class, 'keyIsAvailable');
        expect($method->invoke($ordering, $expressionQuery, $expressionQuery, 'id', 'users'))->toBeFalse();
    } finally {
        Schema::dropIfExists('stable_ordering_without_id');
    }
});
