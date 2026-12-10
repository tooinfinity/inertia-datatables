<?php

declare(strict_types=1);

use Illuminate\Database\ConnectionInterface;
use Illuminate\Database\Eloquent\Model as BaseModel;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use TooInfinity\InertiaDataTables\Column;
use TooInfinity\InertiaDataTables\DataTable;
use TooInfinity\InertiaDataTables\DataTableRequest;
use TooInfinity\InertiaDataTables\Processing\TableColumns;
use Workbench\App\Models\User;

beforeEach(function (): void {
    Schema::create('users', function ($table): void {
        $table->id();
        $table->string('name');
        $table->string('email')->unique();
        $table->string('password');
        $table->string('status')->default('active');
        $table->string('role')->default('user');
        $table->string('code')->nullable();
        $table->boolean('is_admin')->default(false);
        $table->string('secret')->nullable();
        $table->timestamps();
        $table->softDeletes();
    });
});

afterEach(function (): void {
    Schema::dropIfExists('posts');
    Schema::dropIfExists('users');
    Schema::dropIfExists('response_key_cache_users');
    Schema::dropIfExists('response_key_cache_cross_method');
    Schema::dropIfExists('response_key_cache_case_sensitivity');
});

it('restricts Eloquent response data to declared columns', function (): void {
    createUser([
        'name' => 'John Doe',
        'email' => 'john@example.com',
        'secret' => 'private-token',
    ]);

    $result = DataTable::query(User::query())
        ->columns([Column::make('name')])
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toBe(['name' => 'John Doe']);
});

it('restricts Query Builder response data to declared columns', function (): void {
    DB::table('users')->insert([
        'name' => 'John Doe',
        'email' => 'john@example.com',
        'password' => 'password',
        'secret' => 'private-token',
    ]);

    $result = DataTable::query(DB::table('users'))
        ->columns([Column::make('name')])
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toBe(['name' => 'John Doe']);
});

it('can explicitly expose all response attributes', function (): void {
    createUser([
        'name' => 'John Doe',
        'email' => 'john@example.com',
        'secret' => 'private-token',
    ]);

    $result = DataTable::query(User::query())
        ->columns([Column::make('name')])
        ->exposeAll()
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toHaveKeys([
        'id',
        'name',
        'email',
        'status',
        'role',
        'is_admin',
        'secret',
        'created_at',
        'updated_at',
    ]);
});

it('includes declared hidden columns in response data', function (): void {
    createUser([
        'name' => 'John Doe',
        'secret' => 'private-token',
    ]);

    $result = DataTable::query(User::query())
        ->columns([
            Column::make('name'),
            Column::make('secret')->hidden(),
        ])
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toBe([
        'name' => 'John Doe',
        'secret' => 'private-token',
    ]);
});

it('can expose a configured response key without exposing other undeclared attributes', function (): void {
    createUser([
        'name' => 'John Doe',
        'email' => 'john@example.com',
        'secret' => 'private-token',
    ]);

    $result = DataTable::query(User::query())
        ->columns([Column::make('name')])
        ->responseKey('id')
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toHaveKeys(['id', 'name'])
        ->and($row)->toHaveCount(2);
});

it('includes multiple chained response keys without exposing other undeclared attributes', function (): void {
    createUser([
        'name' => 'John Doe',
        'email' => 'john@example.com',
        'secret' => 'private-token',
        'status' => 'active',
    ]);

    $result = DataTable::query(User::query())
        ->columns([Column::make('name')])
        ->responseKey('id')
        ->responseKey('status')
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toHaveKeys(['id', 'status', 'name'])
        ->and($row)->toHaveCount(3)
        ->and($row)->not->toHaveKey('secret');
});

it('reuses cached schema lookups when handling the same response key repeatedly', function (): void {
    Schema::create('response_key_cache_users', function ($table): void {
        $table->id();
        $table->string('name');
        $table->string('email');
    });
    DB::table('response_key_cache_users')->insert(['name' => 'John Doe', 'email' => 'john@example.com']);

    $model = new class extends BaseModel
    {
        protected $table = 'response_key_cache_users';
    };

    $table = DataTable::query($model::query())
        ->columns([Column::make('name')])
        ->responseKeys(['id', 'email']);
    $schemaLookups = new ArrayObject;

    DB::listen(function (QueryExecuted $query) use ($schemaLookups): void {
        $sql = strtolower($query->sql);

        if (str_contains($sql, 'information_schema.') || str_contains($sql, 'pg_attribute') || preg_match('/\\bpragma_table_xinfo\\b/', $sql) === 1) {
            $schemaLookups[] = $sql;
        }
    });

    $first = $table->handle(DataTableRequest::fromRequest(Request::create('/test')));
    $second = $table->handle(DataTableRequest::fromRequest(Request::create('/test')));

    expect(json_decode(json_encode($first), true)['data'][0])
        ->toHaveKeys(['id', 'name', 'email'])
        ->and(json_decode(json_encode($second), true)['data'][0])
        ->toHaveKeys(['id', 'name', 'email'])
        ->and($schemaLookups)->toHaveCount(1);
});

it('shares schema lookup cache entries between single and batched column checks', function (): void {
    Schema::create('response_key_cache_cross_method', function ($table): void {
        $table->id();
        $table->string('name');
    });

    $connection = DB::connection();
    $tableColumns = new TableColumns;
    $schemaLookups = new ArrayObject;

    DB::listen(function (QueryExecuted $query) use ($schemaLookups): void {
        $sql = strtolower($query->sql);

        if (str_contains($sql, 'information_schema.') || str_contains($sql, 'pg_attribute') || preg_match('/\\bpragma_table_xinfo\\b/', $sql) === 1) {
            $schemaLookups[] = $sql;
        }
    });

    expect($tableColumns->hasColumns($connection, 'response_key_cache_cross_method', ['id']))
        ->toBe(['id' => true])
        ->and($tableColumns->hasColumn($connection, 'response_key_cache_cross_method', 'name'))->toBeTrue()
        ->and($schemaLookups)->toHaveCount(1);

    $tableColumns = new TableColumns;
    expect($tableColumns->hasColumn($connection, 'response_key_cache_cross_method', 'missing'))->toBeFalse()
        ->and($schemaLookups)->toHaveCount(2)
        ->and($tableColumns->hasColumns($connection, 'response_key_cache_cross_method', ['missing']))
        ->toBe(['missing' => false])
        ->and($schemaLookups)->toHaveCount(2);
});

it('clears cached schema metadata for one connection', function (): void {
    $columns = ['id'];
    $schemaBuilder = Mockery::mock(Illuminate\Database\Schema\Builder::class);
    $schemaBuilder->shouldReceive('getColumnListing')
        ->twice()
        ->with('cache_lifecycle_users')
        ->andReturnUsing(function () use (&$columns): array {
            return $columns;
        });
    $connection = Mockery::mock(ConnectionInterface::class);
    $connection->shouldReceive('getSchemaBuilder')->twice()->andReturn($schemaBuilder);
    $tableColumns = new TableColumns;

    expect($tableColumns->hasColumn($connection, 'cache_lifecycle_users', 'name'))->toBeFalse()
        ->and($tableColumns->hasColumn($connection, 'cache_lifecycle_users', 'name'))->toBeFalse();

    $columns[] = 'name';
    $tableColumns->clear($connection);

    expect($tableColumns->hasColumn($connection, 'cache_lifecycle_users', 'name'))->toBeTrue();
});

it('clears all cached schema metadata and safely clears an empty cache', function (): void {
    $columns = ['id'];
    $schemaBuilder = Mockery::mock(Illuminate\Database\Schema\Builder::class);
    $schemaBuilder->shouldReceive('getColumnListing')
        ->twice()
        ->with('cache_lifecycle_users')
        ->andReturnUsing(function () use (&$columns): array {
            return $columns;
        });
    $connection = Mockery::mock(ConnectionInterface::class);
    $connection->shouldReceive('getSchemaBuilder')->twice()->andReturn($schemaBuilder);
    $tableColumns = new TableColumns;

    $tableColumns->clear();
    expect($tableColumns->hasColumn($connection, 'cache_lifecycle_users', 'name'))->toBeFalse();

    $columns[] = 'name';
    $tableColumns->clear();

    expect($tableColumns->hasColumn($connection, 'cache_lifecycle_users', 'name'))->toBeTrue();
});

it('keeps other connections cached when clearing one connection', function (): void {
    $firstSchemaBuilder = Mockery::mock(Illuminate\Database\Schema\Builder::class);
    $firstSchemaBuilder->shouldReceive('getColumnListing')->once()->with('cache_lifecycle_users')->andReturn(['id']);
    $firstConnection = Mockery::mock(ConnectionInterface::class);
    $firstConnection->shouldReceive('getSchemaBuilder')->once()->andReturn($firstSchemaBuilder);

    $secondSchemaBuilder = Mockery::mock(Illuminate\Database\Schema\Builder::class);
    $secondSchemaBuilder->shouldReceive('getColumnListing')->once()->with('cache_lifecycle_users')->andReturn(['id']);
    $secondConnection = Mockery::mock(ConnectionInterface::class);
    $secondConnection->shouldReceive('getSchemaBuilder')->once()->andReturn($secondSchemaBuilder);

    $tableColumns = new TableColumns;
    $tableColumns->hasColumn($firstConnection, 'cache_lifecycle_users', 'name');
    $tableColumns->hasColumn($secondConnection, 'cache_lifecycle_users', 'name');
    $tableColumns->clear($firstConnection);

    expect($tableColumns->hasColumn($secondConnection, 'cache_lifecycle_users', 'name'))->toBeFalse();
});

it('keeps response-key matching exact while stable-ordering checks ignore case', function (): void {
    Schema::create('response_key_cache_case_sensitivity', function ($table): void {
        $table->increments('ID');
    });

    $connection = DB::connection();
    $tableColumns = new TableColumns;

    expect($tableColumns->hasColumns($connection, 'response_key_cache_case_sensitivity', ['id']))
        ->toBe(['id' => false])
        ->and($tableColumns->hasColumn($connection, 'response_key_cache_case_sensitivity', 'id'))->toBeTrue();

    $reverseTableColumns = new TableColumns;

    expect($reverseTableColumns->hasColumn($connection, 'response_key_cache_case_sensitivity', 'id'))->toBeTrue()
        ->and($reverseTableColumns->hasColumns($connection, 'response_key_cache_case_sensitivity', ['id']))
        ->toBe(['id' => false]);
});

it('uses schema builders from custom connection implementations', function (): void {
    $schemaBuilder = Mockery::mock(Illuminate\Database\Schema\Builder::class);
    $schemaBuilder->shouldReceive('getColumnListing')
        ->once()
        ->with('custom_connection_users')
        ->andReturn(['id', 'name']);

    $connection = Mockery::mock(ConnectionInterface::class);
    $connection->shouldReceive('getSchemaBuilder')->once()->andReturn($schemaBuilder);

    $tableColumns = new TableColumns;

    expect($tableColumns->hasColumns($connection, 'custom_connection_users', ['id', 'missing']))
        ->toBe(['id' => true, 'missing' => false])
        ->and($tableColumns->hasColumn($connection, 'custom_connection_users', 'name'))->toBeTrue();

    $reverseSchemaBuilder = Mockery::mock(Illuminate\Database\Schema\Builder::class);
    $reverseSchemaBuilder->shouldReceive('getColumnListing')
        ->once()
        ->with('custom_connection_users')
        ->andReturn(['id', 'name']);

    $reverseConnection = Mockery::mock(ConnectionInterface::class);
    $reverseConnection->shouldReceive('getSchemaBuilder')->once()->andReturn($reverseSchemaBuilder);

    $reverseTableColumns = new TableColumns;

    expect($reverseTableColumns->hasColumn($reverseConnection, 'custom_connection_users', 'name'))->toBeTrue()
        ->and($reverseTableColumns->hasColumns($reverseConnection, 'custom_connection_users', ['id']))
        ->toBe(['id' => true]);
});

it('propagates database exceptions from response-key schema lookups', function (): void {
    Schema::create('response_key_cache_users', function ($table): void {
        $table->id();
        $table->string('name');
    });

    $connection = DB::connection();
    $grammar = Mockery::mock($connection->getSchemaGrammar())->makePartial();
    $grammar->shouldReceive('compileColumns')
        ->once()
        ->andReturn('select * from missing_schema_metadata_table');
    $connection->setSchemaGrammar($grammar);

    $model = new class extends BaseModel
    {
        protected $table = 'response_key_cache_users';
    };

    try {
        DataTable::query($model::query())
            ->columns([Column::make('name')])
            ->responseKey('id')
            ->handle(DataTableRequest::fromRequest(Request::create('/test')));

        test()->fail('Expected the schema lookup exception to propagate.');
    } catch (QueryException $exception) {
        expect($exception->getPrevious())->toBeInstanceOf(PDOException::class);
    }
});

it('includes multiple response keys via responseKeys() without exposing other undeclared attributes', function (): void {
    createUser([
        'name' => 'John Doe',
        'email' => 'john@example.com',
        'secret' => 'private-token',
        'status' => 'active',
    ]);

    $result = DataTable::query(User::query())
        ->columns([Column::make('name')])
        ->responseKeys(['id', 'status'])
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toHaveKeys(['id', 'status', 'name'])
        ->and($row)->toHaveCount(3)
        ->and($row)->not->toHaveKey('secret');
});

it('includes multiple chained response keys for Query Builder without exposing other undeclared attributes', function (): void {
    DB::table('users')->insert([
        'name' => 'John Doe',
        'email' => 'john@example.com',
        'password' => 'password',
        'secret' => 'private-token',
        'status' => 'active',
    ]);

    $result = DataTable::query(DB::table('users'))
        ->columns([Column::make('name')])
        ->responseKey('id')
        ->responseKey('status')
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toHaveKeys(['id', 'status', 'name'])
        ->and($row)->toHaveCount(3)
        ->and($row)->not->toHaveKey('secret');
});

it('does not redundantly select response keys covered by an unqualified wildcard', function (): void {
    createUser([
        'name' => 'John Doe',
        'email' => 'john@example.com',
    ]);

    $selects = new ArrayObject;
    DB::listen(function (QueryExecuted $query) use ($selects): void {
        $sql = strtolower($query->sql);

        if (str_starts_with($sql, 'select') && ! str_contains($sql, 'count(*)') && preg_match('/\\bfrom\\s+[`"]?(?:test_[^`"]+_)?users\\b/', $sql) === 1) {
            $selects[] = $query->sql;
        }
    });

    $result = DataTable::query(DB::table('users')->select('*'))
        ->columns([])
        ->responseKeys(['id', 'email'])
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];
    $projection = explode(' from ', strtolower(str_replace(['"', '`'], '', $selects[0])), 2)[0];

    expect($row)->toBe(['id' => 1, 'email' => 'john@example.com'])
        ->and($selects)->toHaveCount(1)
        ->and($projection)->toBe('select *');
});

it('does not redundantly select response keys when adding the default wildcard', function (): void {
    createUser([
        'name' => 'John Doe',
        'email' => 'john@example.com',
    ]);

    $selects = new ArrayObject;
    DB::listen(function (QueryExecuted $query) use ($selects): void {
        $sql = strtolower($query->sql);

        if (str_starts_with($sql, 'select') && ! str_contains($sql, 'count(*)') && preg_match('/\\bfrom\\s+[`"]?(?:test_[^`"]+_)?users\\b/', $sql) === 1) {
            $selects[] = $query->sql;
        }
    });

    $result = DataTable::query(User::query())
        ->columns([])
        ->responseKeys(['id', 'email'])
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];
    $projection = explode(' from ', strtolower(str_replace(['"', '`'], '', $selects[0])), 2)[0];

    expect($row)->toBe(['id' => 1, 'email' => 'john@example.com'])
        ->and($selects)->toHaveCount(1)
        ->and(str_ends_with($projection, 'users.*'))->toBeTrue();
});

it('does not redundantly select response keys covered by the aliased table wildcard', function (): void {
    createUser([
        'name' => 'John Doe',
        'email' => 'john@example.com',
    ]);

    $selects = new ArrayObject;
    DB::listen(function (QueryExecuted $query) use ($selects): void {
        $sql = strtolower($query->sql);

        if (str_starts_with($sql, 'select') && ! str_contains($sql, 'count(*)') && preg_match('/\\bfrom\\s+[`"]?(?:test_[^`"]+_)?users\\b/', $sql) === 1) {
            $selects[] = $query->sql;
        }
    });

    $result = DataTable::query(User::query()->withoutGlobalScopes()->from('users as u')->select('u.*'))
        ->columns([])
        ->responseKeys(['id', 'email'])
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];
    $projection = explode(' from ', strtolower(str_replace(['"', '`'], '', $selects[0])), 2)[0];

    expect($row)->toHaveKeys(['id', 'email'])
        ->and($row['email'])->toBe('john@example.com')
        ->and($selects)->toHaveCount(1)
        ->and(str_ends_with($projection, 'u.*'))->toBeTrue();
});

it('selects configured response keys for Eloquent when the query explicitly selects columns', function (): void {
    createUser([
        'name' => 'John Doe',
        'email' => 'john@example.com',
        'secret' => 'private-token',
        'status' => 'active',
    ]);

    $result = DataTable::query(User::query()->select(['name']))
        ->columns([Column::make('name')])
        ->responseKeys(['id', 'status'])
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toHaveKeys(['id', 'status', 'name'])
        ->and($row)->toHaveCount(3)
        ->and($row)->not->toHaveKey('secret')
        ->and($row)->not->toHaveKey('email');
});

it('selects configured response keys for Query Builder when the query explicitly selects columns', function (): void {
    DB::table('users')->insert([
        'name' => 'John Doe',
        'email' => 'john@example.com',
        'password' => 'password',
        'secret' => 'private-token',
        'status' => 'active',
    ]);

    $result = DataTable::query(DB::table('users')->select(['name']))
        ->columns([Column::make('name')])
        ->responseKeys(['id', 'status'])
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toHaveKeys(['id', 'status', 'name'])
        ->and($row)->toHaveCount(3)
        ->and($row)->not->toHaveKey('secret')
        ->and($row)->not->toHaveKey('email');
});

it('preserves a selected alias when adding response keys', function (bool $includeStatus): void {
    createUser([
        'name' => 'John Doe',
        'status' => 'active',
    ]);

    $table = DataTable::query(User::query()->selectRaw('name, id + 100 as "id"'))
        ->columns([Column::make('name')]);

    $table = $includeStatus ? $table->responseKeys(['id', 'status']) : $table->responseKey('id');

    $result = $table->handle(DataTableRequest::fromRequest(Request::create('/test')));
    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toBe($includeStatus
        ? ['name' => 'John Doe', 'id' => 101, 'status' => 'active']
        : ['name' => 'John Doe', 'id' => 101]);
})->with([
    'single response key' => false,
    'multiple response keys' => true,
]);

it('keeps a response key when an explicit quoted-star projection is not a wildcard', function (): void {
    DB::table('users')->insert([
        'id' => 1,
        'name' => 'John Doe',
        'email' => 'john@example.com',
        'password' => 'password',
    ]);

    // `"*"` is a string literal, not a column wildcard. The configured
    // response key must still be selected.
    $result = DataTable::query(DB::table('users')->selectRaw('"*" as marker'))
        ->responseKey('id')
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toHaveKey('id')->and($row['id'])->toBe(1);
})->skip(fn (): bool => app()->make('db')->connection()->getDriverName() !== 'sqlite', 'Quoted-star literal projection is only valid on SQLite.');

it('preserves the base-table response key when a joined wildcard collides', function (): void {
    Schema::create('posts', function ($table): void {
        $table->id();
        $table->foreignId('user_id')->constrained()->cascadeOnDelete();
        $table->string('title');
        $table->timestamps();
    });

    DB::table('users')->insert([
        'id' => 7,
        'name' => 'John Doe',
        'email' => 'john@example.com',
        'password' => 'password',
    ]);

    DB::table('posts')->insert([
        'id' => 42,
        'user_id' => 7,
        'title' => 'Hello',
    ]);

    // An unqualified `*` pulls from every joined table, so the qualified
    // response key must still be selected to disambiguate `id`.
    $result = DataTable::query(DB::table('users')
        ->join('posts', 'posts.user_id', '=', 'users.id')
        ->select('*'))
        ->columns([Column::make('name')])
        ->responseKey('id')
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toHaveKey('id')->and($row['id'])->toBe(7);
});

it('preserves explicitly selected declared columns alongside response keys', function (): void {
    createUser([
        'name' => 'John Doe',
        'email' => 'john@example.com',
        'secret' => 'private-token',
        'status' => 'active',
    ]);

    $result = DataTable::query(User::query()->select(['name', 'email']))
        ->columns([Column::make('name'), Column::make('email')])
        ->responseKeys(['id'])
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toHaveKeys(['id', 'name', 'email'])
        ->and($row)->toHaveCount(3)
        ->and($row)->not->toHaveKey('secret');
});

it('does not break when an Eloquent accessor is used as a response key', function (): void {
    createUser([
        'name' => 'John Doe',
        'status' => 'active',
    ]);

    // `can_update` is a computed accessor, not a database column. It must not
    // be added to the SQL SELECT list, so no unknown-column error occurs.
    $result = DataTable::query(User::query())
        ->columns([Column::make('name')])
        ->responseKey('can_update')
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toHaveKeys(['name', 'can_update'])
        ->and($row)->toHaveCount(2)
        ->and($row['can_update'])->toBeTrue()
        ->and($row)->not->toHaveKey('secret');
});

it('does not break when an Eloquent accessor is used as a response key with an explicit selection', function (): void {
    createUser([
        'name' => 'John Doe',
        'status' => 'active',
    ]);

    // `status` is not selected, so the accessor evaluates against a null
    // source attribute and returns false. The important thing is that no
    // unknown-column SQL error occurs and strict projection is preserved.
    $result = DataTable::query(User::query()->select(['name']))
        ->columns([Column::make('name')])
        ->responseKey('can_update')
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toHaveKeys(['name', 'can_update'])
        ->and($row)->toHaveCount(2)
        ->and($row['can_update'])->toBeFalse()
        ->and($row)->not->toHaveKey('status')
        ->and($row)->not->toHaveKey('secret');
});

it('includes an appended Eloquent attribute as a response key without selecting it in SQL', function (): void {
    createUser([
        'name' => 'John Doe',
        'status' => 'active',
    ]);

    // A model that appends the computed `can_update` attribute. The attribute
    // is not a database column, so it must not be added to the SQL SELECT.
    $model = new class extends BaseModel
    {
        protected $table = 'users';

        protected $appends = ['can_update'];

        public function getCanUpdateAttribute(): bool
        {
            return $this->status === 'active';
        }
    };

    $result = DataTable::query($model::query()->select(['name', 'status']))
        ->columns([Column::make('name'), Column::make('status')])
        ->responseKey('can_update')
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toHaveKeys(['name', 'status', 'can_update'])
        ->and($row)->toHaveCount(3)
        ->and($row['can_update'])->toBeTrue()
        ->and($row)->not->toHaveKey('secret');
});

it('only serializes declared appended attributes and supports modern Eloquent accessors', function (): void {
    createUser([
        'name' => 'John Doe',
        'status' => 'active',
        'secret' => 'private-token',
    ]);

    $model = new class extends BaseModel
    {
        protected $table = 'users';

        protected $appends = ['internal_metadata'];

        protected function canUpdate(): Illuminate\Database\Eloquent\Casts\Attribute
        {
            return Illuminate\Database\Eloquent\Casts\Attribute::get(
                fn (): bool => $this->status === 'active',
            );
        }

        protected function internalMetadata(): Illuminate\Database\Eloquent\Casts\Attribute
        {
            return Illuminate\Database\Eloquent\Casts\Attribute::get(
                fn (): string => 'must-not-leak',
            );
        }
    };

    $result = DataTable::query($model::query())
        ->columns([Column::make('name')])
        ->responseKey('can_update')
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toHaveKeys(['name', 'can_update'])
        ->and($row)->toHaveCount(2)
        ->and($row['can_update'])->toBeTrue()
        ->and($row)->not->toHaveKey('internal_metadata')
        ->and($row)->not->toHaveKey('status')
        ->and($row)->not->toHaveKey('secret');
});

it('preserves computed accessor value when its source attribute is not projected', function (): void {
    createUser([
        'name' => 'John Doe',
        'status' => 'active',
        'secret' => 'private-token',
    ]);

    $result = DataTable::query(User::query())
        ->columns([Column::make('name')])
        ->responseKey('can_update')
        ->handle(DataTableRequest::fromRequest(Request::create('/test')));

    $model = $result->toArray()['data'][0];

    expect($model->getAttributes())->toHaveKey('status', 'active')
        ->and($model->getAttributes())->not->toHaveKey('can_update')
        ->and($model->getAppends())->toBe(['can_update']);

    $row = json_decode(json_encode($result), true)['data'][0];

    expect($row)->toHaveKeys(['name', 'can_update'])
        ->and($row)->toHaveCount(2)
        ->and($row['can_update'])->toBeTrue()
        ->and($row)->not->toHaveKey('status')
        ->and($row)->not->toHaveKey('secret');
});
