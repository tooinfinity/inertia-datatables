<?php

declare(strict_types=1);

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
use TooInfinity\InertiaDataTables\Processing\RelationResolver;
use TooInfinity\InertiaDataTables\Processing\StableOrdering;
use TooInfinity\InertiaDataTables\Processing\TableColumns;
use TooInfinity\InertiaDataTables\Searching\SearchCollection;
use TooInfinity\InertiaDataTables\Sorting\Sort;
use TooInfinity\InertiaDataTables\Sorting\SortCollection;
use TooInfinity\InertiaDataTables\Tests\Fixtures\StablePaginationUser;
use Workbench\App\Models\User;
use Workbench\Database\Factories\UserFactory;

beforeEach(function (): void {
    Schema::create('users', function ($table): void {
        $table->id();
        $table->string('name');
        $table->string('email')->unique();
        $table->timestamp('email_verified_at')->nullable();
        $table->string('password');
        $table->rememberToken();
        $table->string('status')->default('active');
        $table->timestamps();
        $table->softDeletes();
    });

    Schema::create('accounts', function ($table): void {
        $table->id();
        $table->unsignedBigInteger('user_id');
        $table->string('label');
    });
});

afterEach(function (): void {
    Schema::dropIfExists('users');
    Schema::dropIfExists('accounts');
    Schema::dropIfExists('sessions');
});

/**
 * Capture the paginated queries that contain an ordering.
 *
 * Schema lookups also contain an ordering, so only queries with a limit are
 * captured.
 *
 * @return ArrayObject<int, string>
 */
function captureOrderedQueries(): ArrayObject
{
    $queries = new ArrayObject;

    DB::listen(function (QueryExecuted $query) use ($queries): void {
        $sql = strtolower($query->sql);

        if (str_contains($sql, 'order by') && str_contains($sql, 'limit')) {
            $queries[] = $query->sql;
        }
    });

    return $queries;
}

/**
 * @return ArrayObject<int, string>
 */
function captureQueries(): ArrayObject
{
    $queries = new ArrayObject;

    DB::listen(function (QueryExecuted $query) use ($queries): void {
        $queries[] = $query->sql;
    });

    return $queries;
}

function stablePaginationRequest(int $page, int $perPage, ?SortCollection $sorts = null): DataTableRequest
{
    return new DataTableRequest(
        page: $page,
        perPage: $perPage,
        search: '',
        sorts: $sorts ?? new SortCollection,
        searches: new SearchCollection,
        filters: new FilterCollection,
    );
}

function normalizedSql(string $sql): string
{
    return strtolower(str_replace(['`', '"'], '', $sql));
}

function stablePaginationSortApplier(): SortApplier
{
    return new SortApplier(
        new ColumnRegistry([]),
        new RelationResolver,
        new StableOrdering(new Projection, new TableColumns),
    );
}

describe('Stable pagination', function (): void {
    it('paginates tied Eloquent rows exactly once with a primary-key tiebreaker', function (): void {
        UserFactory::new()->count(20)->create();

        $expectedIds = User::query()->orderBy('id')->pluck('id')->all();
        $queries = captureOrderedQueries();
        $sorts = new SortCollection([Sort::make('status', 'asc')]);
        $seenIds = [];

        for ($page = 1; $page <= 4; $page++) {
            $result = DataTable::query(User::query())
                ->columns([
                    Column::make('id'),
                    Column::make('status')->sortable(),
                ])
                ->handle(stablePaginationRequest($page, 5, $sorts));

            $seenIds = array_merge(
                $seenIds,
                array_map(fn (User $user): int => $user->id, $result->paginator->items()),
            );
        }

        expect($seenIds)->toHaveCount(20)
            ->and(array_unique($seenIds))->toHaveCount(20)
            ->and($seenIds)->toEqualCanonicalizing($expectedIds)
            ->and($queries)->not->toBeEmpty();

        foreach ($queries as $sql) {
            expect(normalizedSql($sql))->toMatch('/users\.id asc limit \d+(?: offset \d+)?$/');
        }
    });

    it('paginates tied Query Builder rows exactly once with an id tiebreaker', function (): void {
        UserFactory::new()->count(20)->create();

        $expectedIds = DB::table('users')->orderBy('id')->pluck('id')->all();
        $queries = captureOrderedQueries();
        $sorts = new SortCollection([Sort::make('status', 'asc')]);
        $seenIds = [];

        for ($page = 1; $page <= 4; $page++) {
            $result = DataTable::query(DB::table('users'))
                ->columns([
                    Column::make('id'),
                    Column::make('status')->sortable(),
                ])
                ->handle(stablePaginationRequest($page, 5, $sorts));

            $seenIds = array_merge(
                $seenIds,
                array_map(fn (object $user): int => (int) $user->id, $result->paginator->items()),
            );
        }

        expect($seenIds)->toHaveCount(20)
            ->and(array_unique($seenIds))->toHaveCount(20)
            ->and($seenIds)->toEqualCanonicalizing($expectedIds)
            ->and($queries)->not->toBeEmpty();

        foreach ($queries as $sql) {
            expect(normalizedSql($sql))->toMatch('/(?:^|[^a-z0-9_])id asc limit \d+(?: offset \d+)?$/');
        }
    });

    it('adds a tiebreaker when no sort is requested', function (): void {
        UserFactory::new()->create();

        $queries = captureOrderedQueries();

        DataTable::query(User::query())
            ->columns([Column::make('id'), Column::make('status')->sortable()])
            ->handle(stablePaginationRequest(1, 25));

        DataTable::query(DB::table('users'))
            ->columns([Column::make('id'), Column::make('status')->sortable()])
            ->handle(stablePaginationRequest(1, 25));

        expect($queries)->toHaveCount(2);

        expect(normalizedSql($queries[0]))->toMatch('/users\.id asc limit \d+(?: offset \d+)?$/');
        expect(normalizedSql($queries[1]))->toMatch('/(?:^|[^a-z0-9_])id asc limit \d+(?: offset \d+)?$/');
    });

    it('does not duplicate a tiebreaker already present in the sort', function (): void {
        UserFactory::new()->create();

        $queries = captureOrderedQueries();
        $sorts = new SortCollection([Sort::make('id', 'asc')]);

        DataTable::query(User::query())
            ->columns([Column::make('id')->sortable()])
            ->handle(stablePaginationRequest(1, 25, $sorts));

        expect($queries)->toHaveCount(1)
            ->and(normalizedSql($queries[0]))->toMatch('/order by (?:[a-z0-9_]+\.)?id asc limit \d+(?: offset \d+)?$/');
    });

    it('uses the actual qualified key of an Eloquent model', function (): void {
        UserFactory::new()->create();

        $queries = captureOrderedQueries();

        DataTable::query(StablePaginationUser::query())
            ->columns([Column::make('email'), Column::make('status')])
            ->handle(stablePaginationRequest(1, 25));

        expect($queries)->toHaveCount(1)
            ->and(normalizedSql($queries[0]))->toMatch('/users\.email asc limit \d+(?: offset \d+)?$/');
    });

    it('uses the builder alias when qualifying an Eloquent key', function (): void {
        UserFactory::new()->create();

        $queries = captureOrderedQueries();

        DataTable::query(StablePaginationUser::query()->from('users as u'))
            ->columns([Column::make('email'), Column::make('status')])
            ->handle(stablePaginationRequest(1, 25));

        expect($queries)->toHaveCount(1)
            ->and(normalizedSql($queries[0]))->toMatch('/u\.email asc limit \d+(?: offset \d+)?$/');
    });

    it('uses a selected key for a distinct Eloquent projection', function (): void {
        UserFactory::new()->create();

        $queries = captureOrderedQueries();

        DataTable::query(User::query()->select('id', 'name')->distinct())
            ->columns([Column::make('id'), Column::make('name')])
            ->handle(stablePaginationRequest(1, 25));

        expect($queries)->toHaveCount(1)
            ->and(normalizedSql($queries[0]))->toMatch('/order by id asc limit \d+(?: offset \d+)?$/');
    });

    it('keeps relation-sorted distinct rows unique and stably ordered across pages', function (): void {
        $users = [
            UserFactory::new()->create(['name' => 'Charlie', 'email' => 'z-charlie@example.test', 'status' => 'active']),
            UserFactory::new()->create(['name' => 'Alpha', 'email' => 'a-alpha@example.test', 'status' => 'active']),
            UserFactory::new()->create(['name' => 'Bravo', 'email' => 'b-bravo@example.test', 'status' => 'active']),
        ];
        $labels = ['Bravo', 'Alpha', 'Bravo'];

        foreach ($users as $index => $user) {
            DB::table('accounts')->insert([
                ['user_id' => $user->id, 'label' => $labels[$index]],
                ['user_id' => $user->id, 'label' => $labels[$index]],
            ]);
        }

        $seenKeys = [];
        $seenNames = [];

        for ($page = 1; $page <= 3; $page++) {
            $result = DataTable::query(
                StablePaginationUser::query()
                    ->join('accounts', 'users.id', '=', 'accounts.user_id')
                    ->select('users.*')
                    ->distinct(),
            )
                ->exposeAll()
                ->columns([
                    Column::make('name'),
                    Column::make('account_label')->relation('account', 'label')->sortable(),
                ])
                ->handle(stablePaginationRequest(
                    $page,
                    1,
                    new SortCollection([Sort::make('account_label', 'asc')]),
                ));

            $items = $result->paginator->items();
            $seenKeys = array_merge($seenKeys, array_map(fn (StablePaginationUser $user): string => (string) $user->getKey(), $items));
            $seenNames = array_merge($seenNames, array_map(fn (StablePaginationUser $user): string => $user->name, $items));
        }

        $serializedKeys = array_keys($result->toArray()['data'][0]->toArray());
        $internalSortKeys = array_filter(
            $serializedKeys,
            fn (string $key): bool => str_starts_with($key, '__inertia_datatables_sort_'),
        );

        expect($seenKeys)->toBe(['a-alpha@example.test', 'b-bravo@example.test', 'z-charlie@example.test'])
            ->and($seenNames)->toBe(['Alpha', 'Bravo', 'Charlie'])
            ->and(array_unique($seenKeys))->toHaveCount(3)
            ->and($internalSortKeys)->toBeEmpty();
    });

    it('preserves implicit joined columns when projecting a distinct relation sort', function (): void {
        $user = UserFactory::new()->create(['name' => 'Joined user']);
        DB::table('accounts')->insert([
            'user_id' => $user->id,
            'label' => 'Related label',
        ]);

        $result = DataTable::query(
            StablePaginationUser::query()
                ->join('accounts', 'users.id', '=', 'accounts.user_id')
                ->distinct(),
        )
            ->exposeAll()
            ->columns([
                Column::make('name'),
                Column::make('account_label')->relation('account', 'label')->sortable(),
            ])
            ->handle(stablePaginationRequest(
                1,
                25,
                new SortCollection([Sort::make('account_label', 'asc')]),
            ));

        $item = $result->paginator->items()[0];

        expect($item->getAttributes())->toHaveKey('label', 'Related label')
            ->and($item->toArray())->not->toHaveKey('__inertia_datatables_sort_'.substr(hash('sha256', 'account_label'), 0, 16));
    });

    it('keeps distinct relation sorting valid for an implicitly selected aliased table', function (): void {
        $user = UserFactory::new()->create(['name' => 'Aliased user']);
        DB::table('accounts')->insert([
            'user_id' => $user->id,
            'label' => 'Related label',
        ]);

        $result = DataTable::query(
            StablePaginationUser::query()
                ->from('users as u')
                ->distinct(),
        )
            ->exposeAll()
            ->columns([
                Column::make('name'),
                Column::make('account_label')->relation('account', 'label')->sortable(),
            ])
            ->handle(stablePaginationRequest(
                1,
                25,
                new SortCollection([Sort::make('account_label', 'asc')]),
            ));

        expect($result->paginator->items())->toHaveCount(1)
            ->and($result->paginator->items()[0]->name)->toBe('Aliased user');
    });

    it('keeps explicit projections unchanged when projecting a distinct relation sort', function (): void {
        $user = UserFactory::new()->create(['name' => 'Explicit user']);
        DB::table('accounts')->insert([
            'user_id' => $user->id,
            'label' => 'Related label',
        ]);

        $result = DataTable::query(
            StablePaginationUser::query()
                ->select('users.email', 'users.name')
                ->distinct(),
        )
            ->exposeAll()
            ->columns([
                Column::make('name'),
                Column::make('account_label')->relation('account', 'label')->sortable(),
            ])
            ->handle(stablePaginationRequest(
                1,
                25,
                new SortCollection([Sort::make('account_label', 'asc')]),
            ));

        $attributes = $result->toArray()['data'][0]->toArray();

        expect($attributes)->toHaveKeys(['email', 'name'])
            ->and($attributes)->not->toHaveKey('status')
            ->and(array_filter(array_keys($attributes), fn (string $key): bool => str_starts_with($key, '__inertia_datatables_sort_')))->toBeEmpty();
    });

    it('avoids collisions with qualified selected output names', function (): void {
        $baseAlias = '__inertia_datatables_sort_'.substr(hash('sha256', 'account_label'), 0, 16);
        Schema::table('users', function ($table) use ($baseAlias): void {
            $table->string($baseAlias)->default('selected value');
        });
        $user = UserFactory::new()->create();
        DB::table('accounts')->insert([
            'user_id' => $user->id,
            'label' => 'Related label',
        ]);
        $queries = captureOrderedQueries();

        $result = DataTable::query(
            StablePaginationUser::query()
                ->select('users.email', 'users.'.$baseAlias)
                ->distinct(),
        )
            ->exposeAll()
            ->columns([
                Column::make('name'),
                Column::make('account_label')->relation('account', 'label')->sortable(),
            ])
            ->handle(stablePaginationRequest(
                1,
                25,
                new SortCollection([Sort::make('account_label', 'asc')]),
            ));

        $attributes = $result->toArray()['data'][0]->toArray();
        $sortAlias = $baseAlias.'_1';

        expect($attributes)->toHaveKey($baseAlias, 'selected value')
            ->and($attributes)->not->toHaveKey($sortAlias)
            ->and(normalizedSql($queries[0]))->toContain('order by '.$sortAlias.' asc');
    });

    it('avoids collisions with selected wildcard output names', function (): void {
        $baseAlias = '__inertia_datatables_sort_'.substr(hash('sha256', 'account_label'), 0, 16);
        Schema::table('users', function ($table) use ($baseAlias): void {
            $table->string($baseAlias)->default('wildcard value');
        });
        $user = UserFactory::new()->create();
        DB::table('accounts')->insert([
            'user_id' => $user->id,
            'label' => 'Related label',
        ]);
        $queries = captureOrderedQueries();

        $result = DataTable::query(
            StablePaginationUser::query()
                ->select('users.*')
                ->distinct(),
        )
            ->exposeAll()
            ->columns([
                Column::make('name'),
                Column::make('account_label')->relation('account', 'label')->sortable(),
            ])
            ->handle(stablePaginationRequest(
                1,
                25,
                new SortCollection([Sort::make('account_label', 'asc')]),
            ));

        $attributes = $result->toArray()['data'][0]->toArray();
        $sortAlias = $baseAlias.'_1';

        expect($attributes)->toHaveKey($baseAlias, 'wildcard value')
            ->and($attributes)->not->toHaveKey($sortAlias)
            ->and(normalizedSql($queries[0]))->toContain('order by '.$sortAlias.' asc');
    });

    it('does not project a relation sort when a distinct source has no table qualifier', function (): void {
        $query = StablePaginationUser::query()
            ->from(DB::raw('users'))
            ->select('users.*')
            ->distinct();

        $internalSortAttribute = stablePaginationSortApplier()->applySortToColumn(
            $query,
            Column::make('account_label')->relation('account', 'label')->sortable(),
            'asc',
        );

        expect($internalSortAttribute)->toBeNull()
            ->and($query->getQuery()->columns)->toBe(['users.*'])
            ->and($query->getQuery()->orders)->toHaveCount(1);
    });

    it('does not project a relation sort when a distinct projection omits the model key', function (): void {
        $query = StablePaginationUser::query()
            ->select('users.name')
            ->distinct();

        $internalSortAttribute = stablePaginationSortApplier()->applySortToColumn(
            $query,
            Column::make('account_label')->relation('account', 'label')->sortable(),
            'asc',
        );

        expect($internalSortAttribute)->toBeNull()
            ->and($query->getQuery()->columns)->toBe(['users.name'])
            ->and($query->getQuery()->orders)->toHaveCount(1);
    });

    it('sorts distinct relation rows with a qualified wildcard and an expression-valued join', function (): void {
        $users = [
            UserFactory::new()->create(['name' => 'Charlie']),
            UserFactory::new()->create(['name' => 'Alpha']),
        ];

        foreach ($users as $index => $user) {
            DB::table('accounts')->insert([
                'user_id' => $user->id,
                'label' => ['Charlie', 'Alpha'][$index],
            ]);
        }

        $queries = captureOrderedQueries();
        $baseAlias = '__inertia_datatables_sort_'.substr(hash('sha256', 'account_label'), 0, 16);

        $result = DataTable::query(
            StablePaginationUser::query()
                ->join(DB::raw('(select 1) as unrelated'), DB::raw('1'), '=', DB::raw('1'))
                ->select('users.*')
                ->distinct(),
        )
            ->exposeAll()
            ->columns([
                Column::make('name'),
                Column::make('account_label')->relation('account', 'label')->sortable(),
            ])
            ->handle(stablePaginationRequest(
                1,
                25,
                new SortCollection([Sort::make('account_label', 'asc')]),
            ));

        $names = array_map(fn (StablePaginationUser $user): string => $user->name, $result->paginator->items());

        expect($names)->toBe(['Alpha', 'Charlie'])
            ->and($queries)->toHaveCount(1)
            ->and(normalizedSql($queries[0]))->toContain(' as '.$baseAlias)
            ->and(normalizedSql($queries[0]))->toContain('order by '.$baseAlias.' asc');
    });

    it('does not project a relation sort when an unqualified wildcard includes an unresolved join source', function (): void {
        $query = StablePaginationUser::query()
            ->join(DB::raw('(select 1) as unresolved'), DB::raw('1'), '=', DB::raw('1'))
            ->select('*')
            ->distinct();

        $internalSortAttribute = stablePaginationSortApplier()->applySortToColumn(
            $query,
            Column::make('account_label')->relation('account', 'label')->sortable(),
            'asc',
        );

        expect($internalSortAttribute)->toBeNull()
            ->and($query->getQuery()->columns)->toBe(['*'])
            ->and($query->getQuery()->orders)->toHaveCount(1);
    });

    it('does not project a relation sort when a wildcard includes an unresolvable join table', function (): void {
        $query = StablePaginationUser::query()
            ->join(' ', 'users.id', '=', 'users.id')
            ->select('users.*')
            ->distinct();

        $internalSortAttribute = stablePaginationSortApplier()->applySortToColumn(
            $query,
            Column::make('account_label')->relation('account', 'label')->sortable(),
            'asc',
        );

        expect($internalSortAttribute)->toBeNull()
            ->and($query->getQuery()->columns)->toBe(['users.*'])
            ->and($query->getQuery()->orders)->toHaveCount(1);
    });

    it('does not retry an alias when an unqualified wildcard includes an unresolved joined table', function (): void {
        $baseAlias = '__inertia_datatables_sort_'.substr(hash('sha256', 'account_label'), 0, 16);
        $query = StablePaginationUser::query()
            ->join(DB::raw('(select 1) as unresolved'), DB::raw('1'), '=', DB::raw('1'))
            ->selectRaw('1 as '.$baseAlias)
            ->addSelect('*')
            ->distinct();

        $internalSortAttribute = stablePaginationSortApplier()->applySortToColumn(
            $query,
            Column::make('account_label')->relation('account', 'label')->sortable(),
            'asc',
        );

        expect($internalSortAttribute)->toBeNull()
            ->and($query->getQuery()->columns)->toHaveCount(2)
            ->and($query->getQuery()->orders)->toHaveCount(1);
    });

    it('resolves qualified wildcards from aliased tables when checking relation-sort aliases', function (): void {
        $baseAlias = '__inertia_datatables_sort_'.substr(hash('sha256', 'account_label'), 0, 16);
        $query = StablePaginationUser::query()
            ->from('users as u')
            ->select('u.*')
            ->distinct();

        $internalSortAttribute = stablePaginationSortApplier()->applySortToColumn(
            $query,
            Column::make('account_label')->relation('account', 'label')->sortable(),
            'asc',
        );

        expect($internalSortAttribute)->toBe($baseAlias)
            ->and($query->getQuery()->columns)->toHaveCount(2)
            ->and($query->getQuery()->orders)->toHaveCount(1);
    });

    it('avoids a projected relation-sort alias collision', function (): void {
        $users = [
            UserFactory::new()->create(['name' => 'Charlie']),
            UserFactory::new()->create(['name' => 'Alpha']),
        ];

        foreach ($users as $index => $user) {
            DB::table('accounts')->insert([
                'user_id' => $user->id,
                'label' => ['Charlie', 'Alpha'][$index],
            ]);
        }

        $baseAlias = '__inertia_datatables_sort_'.substr(hash('sha256', 'account_label'), 0, 16);
        $sortAlias = $baseAlias.'_1';
        $queries = captureOrderedQueries();

        $result = DataTable::query(
            StablePaginationUser::query()
                ->select('users.*')
                ->selectRaw('1 as '.$baseAlias)
                ->distinct(),
        )
            ->exposeAll()
            ->columns([
                Column::make('name'),
                Column::make('account_label')->relation('account', 'label')->sortable(),
            ])
            ->handle(stablePaginationRequest(
                1,
                25,
                new SortCollection([Sort::make('account_label', 'asc')]),
            ));

        $names = array_map(fn (StablePaginationUser $user): string => $user->name, $result->paginator->items());
        $serializedAttributes = $result->toArray()['data'][0]->toArray();

        expect($names)->toBe(['Alpha', 'Charlie'])
            ->and($queries)->not->toBeEmpty()
            ->and(normalizedSql($queries[0]))->toContain('order by '.$sortAlias.' asc')
            ->and(array_key_exists($baseAlias, $serializedAttributes))->toBeTrue()
            ->and(array_key_exists($sortAlias, $serializedAttributes))->toBeFalse();
    });

    it('keeps directly sorted union rows complete and stably ordered across pages', function (): void {
        $users = [
            UserFactory::new()->create(['name' => 'Charlie', 'email' => 'z-charlie@example.test', 'status' => 'active']),
            UserFactory::new()->create(['name' => 'Alpha', 'email' => 'a-alpha@example.test', 'status' => 'active']),
            UserFactory::new()->create(['name' => 'Bravo', 'email' => 'b-bravo@example.test', 'status' => 'inactive']),
        ];
        $labels = ['Bravo', 'Alpha', 'Bravo'];

        foreach ($users as $index => $user) {
            DB::table('accounts')->insert([
                'user_id' => $user->id,
                'label' => $labels[$index],
            ]);
        }

        $activeUsers = DB::table('users')
            ->select('users.*')
            ->selectSub(
                DB::table('accounts')
                    ->select('label')
                    ->whereColumn('accounts.user_id', 'users.id')
                    ->limit(1),
                'account_label',
            )
            ->where('status', 'active');
        $inactiveUsers = DB::table('users')
            ->select('users.*')
            ->selectSub(
                DB::table('accounts')
                    ->select('label')
                    ->whereColumn('accounts.user_id', 'users.id')
                    ->limit(1),
                'account_label',
            )
            ->where('status', 'inactive');
        $union = $activeUsers->union($inactiveUsers);
        $seenIds = [];
        $seenNames = [];
        $total = null;

        for ($page = 1; $page <= 3; $page++) {
            $result = DataTable::query($union)
                ->columns([
                    Column::make('name'),
                    Column::make('account_label')->sortable(),
                ])
                ->handle(stablePaginationRequest(
                    $page,
                    1,
                    new SortCollection([Sort::make('account_label', 'asc')]),
                ));

            $total ??= $result->paginator->total();
            $items = $result->paginator->items();
            $seenIds = array_merge($seenIds, array_map(fn (object $user): int => (int) $user->id, $items));
            $seenNames = array_merge($seenNames, array_map(fn (object $user): string => $user->name, $items));
        }

        expect($total)->toBe(3)
            ->and($seenIds)->toBe([$users[1]->id, $users[0]->id, $users[2]->id])
            ->and($seenNames)->toBe(['Alpha', 'Charlie', 'Bravo'])
            ->and(array_unique($seenIds))->toHaveCount(3);
    });

    it('keeps relation-sorted union rows complete and stably ordered across pages', function (): void {
        $users = [
            UserFactory::new()->create(['name' => 'Charlie', 'email' => 'z-charlie@example.test', 'status' => 'active']),
            UserFactory::new()->create(['name' => 'Alpha', 'email' => 'a-alpha@example.test', 'status' => 'active']),
            UserFactory::new()->create(['name' => 'Bravo', 'email' => 'b-bravo@example.test', 'status' => 'inactive']),
        ];
        $labels = ['Charlie', 'Alpha', 'Bravo'];

        foreach ($users as $index => $user) {
            DB::table('accounts')->insert([
                'user_id' => $user->id,
                'label' => $labels[$index],
            ]);
        }

        $activeUsers = DB::table('users')
            ->select('users.*')
            ->where('status', 'active');
        $inactiveUsers = DB::table('users')
            ->select('users.*')
            ->where('status', 'inactive');
        $union = StablePaginationUser::query()->fromSub(
            $activeUsers->union($inactiveUsers),
            'users',
        );
        $seenIds = [];
        $seenNames = [];
        $total = null;

        for ($page = 1; $page <= 3; $page++) {
            $result = DataTable::query($union)
                ->columns([
                    Column::make('name'),
                    Column::make('account_label')->relation('account', 'label')->sortable(),
                ])
                ->handle(stablePaginationRequest(
                    $page,
                    1,
                    new SortCollection([Sort::make('account_label', 'asc')]),
                ));

            $total ??= $result->paginator->total();
            $items = $result->paginator->items();
            $seenIds = array_merge($seenIds, array_map(fn (object $user): int => (int) $user->id, $items));
            $seenNames = array_merge($seenNames, array_map(fn (object $user): string => $user->name, $items));
        }

        expect($total)->toBe(3)
            ->and($seenIds)->toBe([$users[1]->id, $users[2]->id, $users[0]->id])
            ->and($seenNames)->toBe(['Alpha', 'Bravo', 'Charlie'])
            ->and(array_unique($seenIds))->toHaveCount(3);
    });

    it('does not add a key to distinct projections that omit it', function (): void {
        UserFactory::new()->count(3)->create(['name' => 'Same name']);

        $queries = captureQueries();

        $eloquentResult = DataTable::query(User::query()->select('name')->distinct())
            ->columns([Column::make('name')])
            ->handle(stablePaginationRequest(1, 25));

        $queryBuilderResult = DataTable::query(DB::table('users')->select('name')->distinct())
            ->columns([Column::make('name')])
            ->handle(stablePaginationRequest(1, 25));

        expect($eloquentResult->paginator->items())->toHaveCount(1)
            ->and($queryBuilderResult->paginator->items())->toHaveCount(1);

        foreach ($queries as $sql) {
            expect(strtolower($sql))->not->toContain('order by');
        }
    });

    it('does not add a row key to aggregate-only projections', function (): void {
        UserFactory::new()->count(3)->create();

        $queries = captureQueries();

        $eloquentResult = DataTable::query(
            User::query()
                ->selectRaw('count(*) as total')
                ->havingRaw('count(*) > 0'),
        )
            ->columns([Column::make('total')])
            ->handle(stablePaginationRequest(1, 25));

        $queryBuilderResult = DataTable::query(DB::table('users')->selectRaw('count(*) as total'))
            ->columns([Column::make('total')])
            ->handle(stablePaginationRequest(1, 25));

        expect((int) $eloquentResult->paginator->first()->total)->toBe(3)
            ->and((int) $queryBuilderResult->paginator->first()->total)->toBe(3);

        foreach ($queries as $sql) {
            expect(strtolower($sql))->not->toContain('order by');
        }
    });

    it('does not reuse raw group expressions as ordering terms', function (): void {
        UserFactory::new()->count(3)->create();

        $queries = captureQueries();

        $eloquentResult = DataTable::query(
            User::query()
                ->selectRaw('count(*) as total')
                ->groupByRaw('status = ?', ['active']),
        )
            ->columns([Column::make('total')])
            ->handle(stablePaginationRequest(1, 25));

        $queryBuilderResult = DataTable::query(
            DB::table('users')
                ->selectRaw('count(*) as total')
                ->groupByRaw('status = ?', ['active']),
        )
            ->columns([Column::make('total')])
            ->handle(stablePaginationRequest(1, 25));

        expect((int) $eloquentResult->paginator->first()->total)->toBe(3)
            ->and((int) $queryBuilderResult->paginator->first()->total)->toBe(3);

        foreach ($queries as $sql) {
            expect(strtolower($sql))->not->toContain('order by');
        }
    });

    it('orders plain grouped queries by their grouping columns', function (): void {
        UserFactory::new()->count(3)->create();

        $queries = captureOrderedQueries();

        DataTable::query(
            User::query()
                ->selectRaw('status, count(*) as total')
                ->groupBy('status'),
        )
            ->columns([Column::make('status'), Column::make('total')])
            ->handle(stablePaginationRequest(1, 25));

        expect($queries)->toHaveCount(1)
            ->and(normalizedSql($queries[0]))->toMatch('/order by status asc limit \d+(?: offset \d+)?$/');
    });

    it('orders union queries by the projected row key without a table qualifier', function (): void {
        UserFactory::new()->count(3)->create();

        $queries = captureOrderedQueries();

        $activeUsers = StablePaginationUser::query()->where('status', 'active');
        $inactiveUsers = StablePaginationUser::query()->where('status', 'inactive');

        $result = DataTable::query($activeUsers->union($inactiveUsers))
            ->columns([Column::make('email'), Column::make('status')])
            ->handle(stablePaginationRequest(1, 25));

        expect($result->paginator->total())->toBe(3)
            ->and($queries)->not->toBeEmpty();

        foreach ($queries as $sql) {
            expect(normalizedSql($sql))->toMatch('/order by email asc limit \d+(?: offset \d+)?$/')
                ->and(normalizedSql($sql))->not->toMatch('/order by [a-z0-9_]+\.email asc/');
        }
    });

    it('orders query builder unions by the projected row key', function (): void {
        UserFactory::new()->count(3)->create();

        $queries = captureOrderedQueries();

        $activeUsers = DB::table('users')->where('status', 'active');
        $inactiveUsers = DB::table('users')->where('status', 'inactive');

        $result = DataTable::query($activeUsers->union($inactiveUsers))
            ->columns([Column::make('id'), Column::make('status')])
            ->handle(stablePaginationRequest(1, 25));

        expect($result->paginator->total())->toBe(3)
            ->and($queries)->not->toBeEmpty();

        foreach ($queries as $sql) {
            expect(normalizedSql($sql))->toMatch('/order by id asc limit \d+(?: offset \d+)?$/');
        }
    });

    it('does not add a key to unions that do not project it', function (): void {
        UserFactory::new()->count(3)->create();

        $queries = captureQueries();

        $activeUsers = DB::table('users')->select('name')->where('status', 'active');
        $inactiveUsers = DB::table('users')->select('name')->where('status', 'inactive');

        $result = DataTable::query($activeUsers->union($inactiveUsers))
            ->columns([Column::make('name')])
            ->handle(stablePaginationRequest(1, 25));

        expect($result->paginator->items())->toHaveCount(3);

        foreach ($queries as $sql) {
            expect(strtolower($sql))->not->toContain('order by');
        }
    });

    it('adds a tiebreaker to raw row projections', function (): void {
        UserFactory::new()->count(3)->create();

        $queries = captureOrderedQueries();

        DataTable::query(User::query()->selectRaw('id, name'))
            ->columns([Column::make('id'), Column::make('name')])
            ->handle(stablePaginationRequest(1, 25));

        expect($queries)->toHaveCount(1)
            ->and(normalizedSql($queries[0]))->toMatch('/order by [a-z0-9_]+\.id asc limit \d+(?: offset \d+)?$/');
    });

    it('orders distinct raw projections by their projected key alias', function (): void {
        UserFactory::new()->count(3)->create();

        $queries = captureOrderedQueries();

        DataTable::query(User::query()->selectRaw('id as row_id, name')->distinct())
            ->columns([Column::make('row_id'), Column::make('name')])
            ->handle(stablePaginationRequest(1, 25));

        expect($queries)->toHaveCount(1)
            ->and(normalizedSql($queries[0]))->toMatch('/order by row_id asc limit \d+(?: offset \d+)?$/');
    });

    it('orders distinct projections of the base table by its key', function (): void {
        UserFactory::new()->count(2)->create();

        $userIds = DB::table('users')->orderBy('id')->pluck('id')->all();

        DB::table('accounts')->insert([
            ['user_id' => $userIds[0], 'label' => 'First'],
            ['user_id' => $userIds[1], 'label' => 'Second'],
        ]);

        $queries = captureOrderedQueries();

        $result = DataTable::query(
            User::query()
                ->join('accounts', 'users.id', '=', 'accounts.user_id')
                ->select('users.*')
                ->distinct(),
        )
            ->columns([Column::make('id'), Column::make('name')])
            ->handle(stablePaginationRequest(1, 25));

        expect($result->paginator->items())->toHaveCount(2)
            ->and($queries)->toHaveCount(1)
            ->and(normalizedSql($queries[0]))->toMatch('/order by [a-z0-9_]+\.id asc limit \d+(?: offset \d+)?$/');
    });

    it('does not add a key to distinct projections of a joined table', function (): void {
        UserFactory::new()->count(2)->create();

        $userIds = DB::table('users')->orderBy('id')->pluck('id')->all();

        DB::table('accounts')->insert([
            ['user_id' => $userIds[0], 'label' => 'First'],
            ['user_id' => $userIds[1], 'label' => 'Second'],
        ]);

        $queries = captureQueries();

        $result = DataTable::query(
            User::query()
                ->join('accounts', 'users.id', '=', 'accounts.user_id')
                ->select('accounts.*')
                ->distinct(),
        )
            ->columns([Column::make('id'), Column::make('label')])
            ->handle(stablePaginationRequest(1, 25));

        expect($result->paginator->items())->toHaveCount(2);

        foreach ($queries as $sql) {
            expect(strtolower($sql))->not->toContain('order by');
        }
    });

    it('orders plain grouped distinct queries by their grouping columns', function (): void {
        UserFactory::new()->count(3)->create();

        $queries = captureOrderedQueries();

        DataTable::query(
            User::query()
                ->selectRaw('status, count(*) as total')
                ->groupBy('status')
                ->distinct(),
        )
            ->columns([Column::make('status'), Column::make('total')])
            ->handle(stablePaginationRequest(1, 25));

        expect($queries)->toHaveCount(1)
            ->and(normalizedSql($queries[0]))->toMatch('/order by status asc limit \d+(?: offset \d+)?$/');
    });

    it('orders grouped distinct queries by the projected alias of the grouping column', function (): void {
        UserFactory::new()->count(3)->create();

        $queries = captureOrderedQueries();

        DataTable::query(
            User::query()
                ->selectRaw('status as state, count(*) as total')
                ->groupBy('status')
                ->distinct(),
        )
            ->columns([Column::make('state'), Column::make('total')])
            ->handle(stablePaginationRequest(1, 25));

        expect($queries)->toHaveCount(1)
            ->and(normalizedSql($queries[0]))->toMatch('/order by state asc limit \d+(?: offset \d+)?$/');
    });

    it('keeps the default sort and adds a tiebreaker', function (): void {
        UserFactory::new()->count(3)->create();

        $queries = captureOrderedQueries();

        DataTable::query(User::query())
            ->columns([Column::make('status')->sortable()])
            ->defaultSort('status', 'asc')
            ->handle(stablePaginationRequest(1, 25));

        expect($queries)->toHaveCount(1)
            ->and(normalizedSql($queries[0]))->toMatch('/order by status asc, [a-z0-9_]+\.id asc limit \d+(?: offset \d+)?$/');
    });

    it('does not add a tiebreaker to query builder tables without an id column', function (): void {
        Schema::create('sessions', function ($table): void {
            $table->string('token')->primary();
            $table->string('payload');
        });

        DB::table('sessions')->insert(['token' => 'token-1', 'payload' => 'payload']);

        $queries = captureOrderedQueries();

        $result = DataTable::query(DB::table('sessions'))
            ->columns([Column::make('token'), Column::make('payload')])
            ->handle(stablePaginationRequest(1, 25));

        expect($result->paginator->items())->toHaveCount(1)
            ->and($queries)->toBeEmpty();
    });

    it('does not add a tiebreaker to query builder joins whose table has no id column', function (): void {
        Schema::create('sessions', function ($table): void {
            $table->string('token')->primary();
            $table->string('payload');
        });

        DB::table('sessions')->insert(['token' => 'First', 'payload' => 'payload']);
        DB::table('accounts')->insert(['user_id' => 1, 'label' => 'First']);

        $queries = captureOrderedQueries();

        $result = DataTable::query(
            DB::table('sessions')
                ->join('accounts', 'sessions.token', '=', 'accounts.label')
                ->select('accounts.*'),
        )
            ->columns([Column::make('id'), Column::make('label')])
            ->handle(stablePaginationRequest(1, 25));

        expect($result->paginator->items())->toHaveCount(1)
            ->and($queries)->toBeEmpty();
    });

    it('adds a tiebreaker to query builder sources with an alias', function (): void {
        UserFactory::new()->count(2)->create();

        $queries = captureOrderedQueries();

        $result = DataTable::query(DB::table('users as u'))
            ->columns([Column::make('id'), Column::make('status')])
            ->handle(stablePaginationRequest(1, 25));

        expect($result->paginator->items())->toHaveCount(2)
            ->and($queries)->toHaveCount(1)
            ->and(normalizedSql($queries[0]))->toMatch('/order by id asc limit \d+(?: offset \d+)?$/');
    });

    it('does not add a tiebreaker when the eloquent key is missing from the source table', function (): void {
        Schema::create('sessions', function ($table): void {
            $table->string('token')->primary();
            $table->string('payload');
        });

        DB::table('sessions')->insert(['token' => 'token-1', 'payload' => 'payload']);

        $queries = captureOrderedQueries();

        $result = DataTable::query(StablePaginationUser::query()->from('sessions'))
            ->columns([Column::make('token'), Column::make('payload')])
            ->handle(stablePaginationRequest(1, 25));

        expect($result->paginator->items())->toHaveCount(1)
            ->and($queries)->toBeEmpty();
    });
});
