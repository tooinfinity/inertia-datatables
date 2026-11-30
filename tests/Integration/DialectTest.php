<?php

declare(strict_types=1);

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use TooInfinity\InertiaDataTables\Column;
use TooInfinity\InertiaDataTables\DataTable;
use TooInfinity\InertiaDataTables\DataTableRequest;
use TooInfinity\InertiaDataTables\Filtering\FilterCollection;
use TooInfinity\InertiaDataTables\Searching\SearchCollection;
use TooInfinity\InertiaDataTables\Sorting\SortCollection;
use Workbench\App\Models\User;

/**
 * Cross-database expectations.
 *
 * The package generates portable SQL, so the observable behaviour of a query
 * must not depend on the driver that executes it. These tests pin the
 * behaviour that is easy to get wrong per driver:
 *
 * - LIKE metacharacter escaping and its ESCAPE clause.
 * - Case-insensitive matching, which PostgreSQL does not provide for LIKE.
 * - LIKE against non-text columns, which PostgreSQL rejects without a cast.
 * - Boolean filter binding, which PostgreSQL types strictly.
 */
beforeEach(function (): void {
    Schema::create('users', function ($table): void {
        $table->id();
        $table->string('name');
        $table->string('email')->unique();
        $table->string('password');
        $table->string('status')->default('active');
        $table->boolean('is_admin')->default(false);
        $table->timestamps();
        $table->softDeletes();
    });
});

afterEach(function (): void {
    Schema::dropIfExists('users');
});

function requestFor(string $search = '', array $filters = []): DataTableRequest
{
    return new DataTableRequest(
        1,
        25,
        $search,
        new SortCollection,
        new SearchCollection,
        new FilterCollection($filters),
    );
}

describe('Dialect: case-insensitive search', function (): void {
    it('matches a lower-case term against a mixed-case value', function (): void {
        createUser(['name' => 'John Doe', 'email' => 'john@example.com']);
        createUser(['name' => 'Jane Smith', 'email' => 'jane@example.com']);

        $result = DataTable::query(User::query())
            ->columns([
                Column::make('name')->searchable(),
                Column::make('email')->searchable(),
            ])
            ->handle(requestFor('john'));

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->name)->toBe('John Doe');
    });

    it('matches an upper-case term against a lower-case value', function (): void {
        createUser(['name' => 'john doe', 'email' => 'john@example.com']);
        createUser(['name' => 'jane smith', 'email' => 'jane@example.com']);

        $result = DataTable::query(User::query())
            ->columns([
                Column::make('name')->searchable(),
                Column::make('email')->searchable(),
            ])
            ->handle(requestFor('JOHN'));

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->name)->toBe('john doe');
    });

    it('matches column-specific searches case-insensitively', function (): void {
        createUser(['name' => 'John Doe', 'email' => 'john@example.com']);
        createUser(['name' => 'Jane Smith', 'email' => 'jane@example.com']);

        $request = new DataTableRequest(
            1,
            25,
            '',
            new SortCollection,
            new SearchCollection([new TooInfinity\InertiaDataTables\Searching\Search('name', 'john')]),
            new FilterCollection,
        );

        $result = DataTable::query(User::query())
            ->columns([
                Column::make('name')->searchable(),
                Column::make('email')->searchable(),
            ])
            ->handle($request);

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->name)->toBe('John Doe');
    });
});

describe('Dialect: LIKE metacharacter escaping', function (): void {
    it('treats a percent sign as a literal', function (): void {
        createUser(['name' => '100% Cotton']);
        createUser(['name' => '100 Percent']);

        $result = DataTable::query(User::query())
            ->columns([Column::make('name')->searchable()])
            ->handle(requestFor('100%'));

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->name)->toBe('100% Cotton');
    });

    it('treats an underscore as a literal', function (): void {
        createUser(['name' => 'a_b']);
        createUser(['name' => 'axb']);

        $result = DataTable::query(User::query())
            ->columns([Column::make('name')->searchable()])
            ->handle(requestFor('a_b'));

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->name)->toBe('a_b');
    });

    it('treats the escape character itself as a literal', function (): void {
        createUser(['name' => 'wow!']);
        createUser(['name' => 'wowx']);

        $result = DataTable::query(User::query())
            ->columns([Column::make('name')->searchable()])
            ->handle(requestFor('wow!'));

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->name)->toBe('wow!');
    });

    it('treats a backslash as a literal', function (): void {
        createUser(['name' => 'a\\b']);
        createUser(['name' => 'axb']);

        $result = DataTable::query(User::query())
            ->columns([Column::make('name')->searchable()])
            ->handle(requestFor('a\\b'));

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->name)->toBe('a\\b');
    });
});

describe('Dialect: searching non-text columns', function (): void {
    it('matches a numeric column by its text representation', function (): void {
        createUser(['name' => 'First']);
        createUser(['name' => 'Second']);

        $result = DataTable::query(User::query())
            ->columns([Column::make('id')->searchable()])
            ->handle(requestFor('1'));

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->name)->toBe('First');
    });

    it('matches a timestamp column by its text representation', function (): void {
        $first = createUser(['name' => 'First']);
        $second = createUser(['name' => 'Second']);
        createUser(['name' => 'Other']);

        DB::table('users')->where('id', $first->id)
            ->update(['created_at' => '2024-01-15 10:00:00']);
        DB::table('users')->where('id', $second->id)
            ->update(['created_at' => '2024-06-20 14:30:00']);
        DB::table('users')->where('name', 'Other')
            ->update(['created_at' => '2023-01-01 00:00:00']);

        $result = DataTable::query(User::query())
            ->columns([Column::make('created_at')->searchable()])
            ->handle(requestFor('2024'));

        expect($result->paginator->total())->toBe(2);
    });

    it('matches a combination of text and non-text searchable columns', function (): void {
        createUser(['name' => 'First']);
        createUser(['name' => 'Second']);

        $result = DataTable::query(User::query())
            ->columns([
                Column::make('name')->searchable(),
                Column::make('id')->searchable(),
            ])
            ->handle(requestFor('1'));

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->name)->toBe('First');
    });

    it('matches a per-column search on an integer column', function (): void {
        createUser(['name' => 'First']);
        createUser(['name' => 'Second']);

        $request = new DataTableRequest(
            1,
            25,
            '',
            new SortCollection,
            new SearchCollection([new TooInfinity\InertiaDataTables\Searching\Search('id', '1')]),
            new FilterCollection,
        );

        $result = DataTable::query(User::query())
            ->columns([Column::make('id')->searchable()])
            ->handle($request);

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->name)->toBe('First');
    });

    it('matches a per-column search on a timestamp column', function (): void {
        $first = createUser(['name' => 'First']);
        $second = createUser(['name' => 'Second']);
        createUser(['name' => 'Other']);

        DB::table('users')->where('id', $first->id)
            ->update(['created_at' => '2024-01-15 10:00:00']);
        DB::table('users')->where('id', $second->id)
            ->update(['created_at' => '2024-06-20 14:30:00']);
        DB::table('users')->where('name', 'Other')
            ->update(['created_at' => '2023-01-01 00:00:00']);

        $request = new DataTableRequest(
            1,
            25,
            '',
            new SortCollection,
            new SearchCollection([new TooInfinity\InertiaDataTables\Searching\Search('created_at', '2024')]),
            new FilterCollection,
        );

        $result = DataTable::query(User::query())
            ->columns([Column::make('created_at')->searchable()])
            ->handle($request);

        expect($result->paginator->total())->toBe(2);
    });

    it('matches a global search on an aliased field expression', function (): void {
        createUser(['name' => 'First']);
        createUser(['name' => 'Second']);

        $result = DataTable::query(User::query())
            ->columns([Column::make('user_id')->searchable()->field('id as user_id')])
            ->handle(requestFor('1'));

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->name)->toBe('First');
    });
});

describe('Dialect: wildcard filtering on non-text columns', function (): void {
    it('matches a wildcard filter on an integer column', function (): void {
        createUser(['name' => 'First']);
        createUser(['name' => 'Second']);

        $request = new DataTableRequest(
            1,
            25,
            '',
            new SortCollection,
            new SearchCollection,
            new FilterCollection([new TooInfinity\InertiaDataTables\Filtering\Filter('id', '*1*')]),
        );

        $result = DataTable::query(User::query())
            ->columns([Column::make('id')->filterable()])
            ->handle($request);

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->name)->toBe('First');
    });

    it('matches a wildcard filter on a timestamp column', function (): void {
        $first = createUser(['name' => 'First']);
        $second = createUser(['name' => 'Second']);
        createUser(['name' => 'Other']);

        DB::table('users')->where('id', $first->id)
            ->update(['created_at' => '2024-01-15 10:00:00']);
        DB::table('users')->where('id', $second->id)
            ->update(['created_at' => '2024-06-20 14:30:00']);
        DB::table('users')->where('name', 'Other')
            ->update(['created_at' => '2023-01-01 00:00:00']);

        $request = new DataTableRequest(
            1,
            25,
            '',
            new SortCollection,
            new SearchCollection,
            new FilterCollection([new TooInfinity\InertiaDataTables\Filtering\Filter('created_at', '*2024*')]),
        );

        $result = DataTable::query(User::query())
            ->columns([Column::make('created_at')->filterable()])
            ->handle($request);

        expect($result->paginator->total())->toBe(2);
    });
});

describe('Dialect: qualified and aliased columns on non-text searches', function (): void {
    it('searches a qualified column name', function (): void {
        createUser(['name' => 'First']);
        createUser(['name' => 'Second']);

        $result = DataTable::query(User::query())
            ->columns([Column::make('id')->searchable()->field('users.id')])
            ->handle(requestFor('1'));

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->name)->toBe('First');
    });
});

describe('Dialect: boolean filters', function (): void {
    it('filters on a true boolean value', function (): void {
        createUser(['name' => 'Admin', 'is_admin' => true]);
        createUser(['name' => 'User', 'is_admin' => false]);

        $result = DataTable::query(User::query())
            ->columns([Column::make('name'), Column::make('is_admin')->filterable()->filterType('boolean')])
            ->handle(requestFor(filters: [new TooInfinity\InertiaDataTables\Filtering\Filter('is_admin', 'true')]));

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->name)->toBe('Admin');
    });

    it('filters on a false boolean value', function (): void {
        createUser(['name' => 'Admin', 'is_admin' => true]);
        createUser(['name' => 'User', 'is_admin' => false]);

        $result = DataTable::query(User::query())
            ->columns([Column::make('name'), Column::make('is_admin')->filterable()->filterType('boolean')])
            ->handle(requestFor(filters: [new TooInfinity\InertiaDataTables\Filtering\Filter('is_admin', 'false')]));

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->name)->toBe('User');
    });
});

describe('Dialect: literal string values on string columns', function (): void {
    // These pin the fix for #73: a filterable string column must still match the
    // exact literal values "0", "1", "true" and "false" instead of being coerced
    // to booleans. Runs against SQLite, MySQL and PostgreSQL via CI.
    it('matches the exact string value "0" on a string column', function (): void {
        createUser(['name' => 'Zero', 'status' => '0']);
        createUser(['name' => 'One', 'status' => '1']);
        createUser(['name' => 'Active', 'status' => 'active']);

        $result = DataTable::query(User::query())
            ->columns([Column::make('name'), Column::make('status')->filterable()])
            ->handle(requestFor(filters: [new TooInfinity\InertiaDataTables\Filtering\Filter('status', '0')]));

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->status)->toBe('0');
    });

    it('matches the exact string value "1" on a string column', function (): void {
        createUser(['name' => 'Zero', 'status' => '0']);
        createUser(['name' => 'One', 'status' => '1']);
        createUser(['name' => 'Active', 'status' => 'active']);

        $result = DataTable::query(User::query())
            ->columns([Column::make('name'), Column::make('status')->filterable()])
            ->handle(requestFor(filters: [new TooInfinity\InertiaDataTables\Filtering\Filter('status', '1')]));

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->status)->toBe('1');
    });

    it('matches the exact string value "true" on a string column', function (): void {
        createUser(['name' => 'True', 'status' => 'true']);
        createUser(['name' => 'False', 'status' => 'false']);
        createUser(['name' => 'Active', 'status' => 'active']);

        $result = DataTable::query(User::query())
            ->columns([Column::make('name'), Column::make('status')->filterable()])
            ->handle(requestFor(filters: [new TooInfinity\InertiaDataTables\Filtering\Filter('status', 'true')]));

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->status)->toBe('true');
    });

    it('matches the exact string value "false" on a string column', function (): void {
        createUser(['name' => 'True', 'status' => 'true']);
        createUser(['name' => 'False', 'status' => 'false']);
        createUser(['name' => 'Active', 'status' => 'active']);

        $result = DataTable::query(User::query())
            ->columns([Column::make('name'), Column::make('status')->filterable()])
            ->handle(requestFor(filters: [new TooInfinity\InertiaDataTables\Filtering\Filter('status', 'false')]));

        expect($result->paginator->total())->toBe(1)
            ->and($result->paginator->first()->status)->toBe('false');
    });
});

describe('Dialect: connection metadata', function (): void {
    it('runs against the configured driver', function (): void {
        $driver = DB::connection()->getDriverName();

        expect($driver)->toBeIn(['sqlite', 'mysql', 'pgsql']);
    });
});
