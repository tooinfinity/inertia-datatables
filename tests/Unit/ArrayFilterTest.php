<?php

declare(strict_types=1);

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use TooInfinity\InertiaDataTables\Column;
use TooInfinity\InertiaDataTables\DataTableRequest;
use TooInfinity\InertiaDataTables\Exceptions\InvalidFilterException;
use TooInfinity\InertiaDataTables\Filtering\Filter;
use TooInfinity\InertiaDataTables\Filtering\FilterCollection;
use TooInfinity\InertiaDataTables\Processing\QueryProcessor;
use TooInfinity\InertiaDataTables\Searching\SearchCollection;
use TooInfinity\InertiaDataTables\Sorting\SortCollection;
use Workbench\App\Models\Post;
use Workbench\App\Models\User;

beforeEach(function (): void {
    Schema::create('users', function ($table): void {
        $table->id();
        $table->string('name');
        $table->string('email')->unique();
        $table->string('password');
        $table->string('status')->default('active');
        $table->string('role')->default('user');
        $table->boolean('is_admin')->default(false);
        $table->timestamps();
        $table->softDeletes();
    });
});

afterEach(function (): void {
    // Drop posts before users: posts.user_id references users, so PostgreSQL
    // and MySQL enforce the foreign key and reject dropping users first.
    Schema::dropIfExists('posts');
    Schema::dropIfExists('users');
});

describe('FilterCollection: Array filter handling', function (): void {
    it('parses array filter values from request', function (): void {
        $request = Request::create('/test?filters[status][]=active&filters[status][]=inactive');
        $collection = FilterCollection::fromRequest($request, 'filters', 20, 500);

        expect($collection->count())->toBe(1);
        expect($collection->get('status')->value)->toBe(['active', 'inactive']);
    });

    it('parses multiple array filters from request', function (): void {
        $request = Request::create('/test?filters[status][]=active&filters[status][]=inactive&filters[role][]=admin&filters[role][]=user');
        $collection = FilterCollection::fromRequest($request, 'filters', 20, 500);

        expect($collection->count())->toBe(2);
        expect($collection->get('status')->value)->toBe(['active', 'inactive']);
        expect($collection->get('role')->value)->toBe(['admin', 'user']);
    });

    it('mixes scalar and array filters', function (): void {
        $request = Request::create('/test?filters[status]=active&filters[role][]=admin&filters[role][]=user');
        $collection = FilterCollection::fromRequest($request, 'filters', 20, 500);

        expect($collection->count())->toBe(2);
        expect($collection->get('status')->value)->toBe('active');
        expect($collection->get('role')->value)->toBe(['admin', 'user']);
    });

    it('rejects nested arrays', function (): void {
        $request = Request::create('/test?filters[status][0][nested]=value');
        // This creates filters[status][0][nested]=value which is a nested array

        expect(fn (): FilterCollection => FilterCollection::fromRequest($request, 'filters', 20, 500))
            ->toThrow(InvalidFilterException::class, 'Nested arrays are not allowed');
    });

    it('rejects associative arrays (non-sequential keys)', function (): void {
        // Simulate filters[status][foo]=bar which creates associative array
        $request = Request::create('/test?filters[status][foo]=bar');

        expect(fn (): FilterCollection => FilterCollection::fromRequest($request, 'filters', 20, 500))
            ->toThrow(InvalidFilterException::class, 'Nested arrays are not allowed');
    });

    it('rejects arrays exceeding max values', function (): void {
        $values = array_map(fn (int $i): string => "value{$i}", range(1, 25));
        $queryString = implode('&', array_map(fn (string $v): string => "filters[status][]={$v}", $values));
        $request = Request::create("/test?{$queryString}");

        expect(fn (): FilterCollection => FilterCollection::fromRequest($request, 'filters', 20, 500))
            ->toThrow(InvalidFilterException::class, 'exceeds maximum of 20 items');
    });

    it('truncates string values in arrays exceeding max length', function (): void {
        $longValue = str_repeat('a', 600);
        $request = Request::create("/test?filters[status][]={$longValue}&filters[status][]=short");
        $collection = FilterCollection::fromRequest($request, 'filters', 20, 500);

        expect($collection->get('status')->value[0])->toHaveLength(500);
        expect($collection->get('status')->value[1])->toBe('short');
    });

    it('limits array filter strings by character count', function (): void {
        foreach (['ASCII' => 'a', 'Arabic' => 'م', 'accented Latin' => 'é', 'emoji' => '😀'] as $character) {
            foreach ([2, 3, 4] as $length) {
                $input = str_repeat($character, $length);
                $expected = str_repeat($character, min($length, 3));
                $filter = Filter::make('status', [$input]);
                $value = FilterCollection::make([$filter])->sanitizeValues(3)->get('status')->value[0];

                expect($value)->toBe($expected)
                    ->and(mb_strlen($value))->toBe(min($length, 3));
            }
        }
    });

    it('rejects non-scalar values in arrays', function (): void {
        // We can't easily test this via HTTP request, but we can test the sanitizeValue method directly
        // using reflection or by creating a FilterCollection with an array containing an object
        $filter = Filter::make('status', ['valid', new stdClass]);
        $collection = FilterCollection::make([$filter]);

        expect(fn (): FilterCollection => $collection->sanitizeValues(500, 20))
            ->toThrow(InvalidFilterException::class, 'Filter values must be scalar or null');
    });

    it('sanitizes array values after creation - truncates to max values', function (): void {
        $filter = Filter::make('status', ['active', 'inactive', 'pending']);
        $collection = FilterCollection::make([$filter]);

        // Should throw because array has 3 items but max is 2
        expect(fn (): FilterCollection => $collection->sanitizeValues(500, 2))
            ->toThrow(InvalidFilterException::class, 'exceeds maximum of 2 items');
    });

    it('sanitizes array values after creation - within limits', function (): void {
        $filter = Filter::make('status', ['active', 'inactive']);
        $collection = FilterCollection::make([$filter]);

        $sanitized = $collection->sanitizeValues(500, 5); // max 5 values, array has 2

        expect($sanitized->get('status')->value)->toHaveCount(2);
        expect($sanitized->get('status')->value)->toBe(['active', 'inactive']);
    });
});

describe('QueryProcessor: Array filter application', function (): void {
    $columns = [
        Column::make('name')->searchable()->sortable()->filterable(),
        Column::make('email')->searchable()->sortable()->filterable(),
        Column::make('status')->filterable()->sortable()->filterType('select')->filterOptions([
            ['value' => 'active', 'label' => 'Active'],
            ['value' => 'inactive', 'label' => 'Inactive'],
            ['value' => 'pending', 'label' => 'Pending'],
        ]),
        Column::make('role')->filterable()->sortable(),
        Column::make('is_admin')->filterable()->filterType('boolean'),
        Column::make('created_at')->sortable(),
    ];

    $processor = new QueryProcessor($columns);

    beforeEach(function (): void {
        createUser(['name' => 'John', 'email' => 'john@example.com', 'status' => 'active', 'role' => 'admin']);
        createUser(['name' => 'Jane', 'email' => 'jane@example.com', 'status' => 'inactive', 'role' => 'user']);
        createUser(['name' => 'Bob', 'email' => 'bob@example.com', 'status' => 'active', 'role' => 'user']);
        createUser(['name' => 'Alice', 'email' => 'alice@example.com', 'status' => 'pending', 'role' => 'admin']);
    });

    it('applies array filter with whereIn for scalar columns', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('status', ['active', 'inactive'])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $result = $processor->process(User::query(), $request);

        expect($result->paginator->total())->toBe(3); // John, Jane, Bob (not Alice who is pending)
    });

    it('applies array filter with whereIn for select filter type', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('status', ['active', 'pending'])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $result = $processor->process(User::query(), $request);

        expect($result->paginator->total())->toBe(3); // John, Bob, Alice
    });

    it('validates array values against filter options for select type', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('status', ['active', 'invalid'])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => $processor->process(User::query(), $request))
            ->toThrow(InvalidFilterException::class, "Value 'invalid' is not in allowed options");
    });

    it('works with QueryBuilder', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('status', ['active', 'inactive'])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $result = $processor->process(DB::table('users'), $request);

        expect($result->paginator->total())->toBe(3);
    });

    it('returns empty result for empty array filter', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('status', [])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $result = $processor->process(User::query(), $request);

        expect($result->paginator->total())->toBe(0);
    });

    it('combines array filter with other filters', function () use ($processor): void {
        $filters = new FilterCollection([
            new Filter('status', ['active', 'pending']),
            new Filter('role', 'admin'),
        ]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $result = $processor->process(User::query(), $request);

        // Active/Pending + Admin = John (active, admin) and Alice (pending, admin)
        expect($result->paginator->total())->toBe(2);
    });

    it('combines array filter with global search', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('status', ['active', 'inactive'])]);
        $request = new DataTableRequest(1, 25, 'john', new SortCollection, new SearchCollection, $filters);

        $result = $processor->process(User::query(), $request);

        expect($result->paginator->total())->toBe(1);
        expect($result->paginator->first()->name)->toBe('John');
    });

    it('combines array filter with column search', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('status', ['active', 'inactive'])]);
        $searches = new SearchCollection([new TooInfinity\InertiaDataTables\Searching\Search('name', 'jo')]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, $searches, $filters);

        $result = $processor->process(User::query(), $request);

        expect($result->paginator->total())->toBe(1);
        expect($result->paginator->first()->name)->toBe('John');
    });

    it('combines array filter with sort', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('status', ['active', 'inactive'])]);
        $sorts = new SortCollection([new TooInfinity\InertiaDataTables\Sorting\Sort('name', 'asc')]);
        $request = new DataTableRequest(1, 25, '', $sorts, new SearchCollection, $filters);

        $result = $processor->process(User::query(), $request);

        expect($result->paginator->total())->toBe(3);
        expect($result->paginator->first()->name)->toBe('Bob');
    });
});

describe('DataTableRequest: Array filter integration', function (): void {
    it('parses array filters from HTTP request', function (): void {
        $request = Request::create('/test?filters[status][]=active&filters[status][]=inactive&page=1&per_page=25');
        $dataTableRequest = DataTableRequest::fromRequest($request);

        expect($dataTableRequest->filters->count())->toBe(1);
        expect($dataTableRequest->filters->get('status')->value)->toBe(['active', 'inactive']);
    });

    it('includes array filters in toArray output', function (): void {
        $filters = new FilterCollection([new Filter('status', ['active', 'inactive'])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $array = $request->toArray();

        expect($array['filters'])->toHaveCount(1);
        expect($array['filters'][0]['column'])->toBe('status');
        expect($array['filters'][0]['value'])->toBe(['active', 'inactive']);
    });
});

describe('QueryProcessor: multi_select filter application', function (): void {
    $columns = [
        Column::make('name')->searchable()->sortable()->filterable(),
        Column::make('status')->filterable()->sortable()->filterType('multi_select')->filterOptions([
            ['value' => 'active', 'label' => 'Active'],
            ['value' => 'inactive', 'label' => 'Inactive'],
            ['value' => 'pending', 'label' => 'Pending'],
        ]),
        Column::make('role')->filterable()->sortable()->filterType('multi_select')->filterOptions([
            ['value' => 'admin', 'label' => 'Admin'],
            ['value' => 'user', 'label' => 'User'],
        ]),
        Column::make('is_admin')->filterable()->filterType('boolean'),
        Column::make('created_at')->sortable(),
    ];

    $processor = new QueryProcessor($columns);

    beforeEach(function (): void {
        createUser(['name' => 'John', 'email' => 'john@example.com', 'status' => 'active', 'role' => 'admin', 'is_admin' => true]);
        createUser(['name' => 'Jane', 'email' => 'jane@example.com', 'status' => 'inactive', 'role' => 'user', 'is_admin' => false]);
        createUser(['name' => 'Bob', 'email' => 'bob@example.com', 'status' => 'active', 'role' => 'user', 'is_admin' => false]);
        createUser(['name' => 'Alice', 'email' => 'alice@example.com', 'status' => 'pending', 'role' => 'admin', 'is_admin' => true]);
    });

    it('applies multi_select with whereIn for Eloquent', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('status', ['active', 'inactive'])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $result = $processor->process(User::query(), $request);

        expect($result->paginator->total())->toBe(3); // John, Jane, Bob (not Alice who is pending)
    });

    it('applies multi_select with whereIn for Query Builder', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('status', ['active', 'pending'])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $result = $processor->process(DB::table('users'), $request);

        expect($result->paginator->total())->toBe(3); // John, Bob, Alice
    });

    it('applies no constraint for an empty multi_select selection', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('status', [])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $result = $processor->process(User::query(), $request);

        expect($result->paginator->total())->toBe(4);
    });

    it('validates multi_select values against configured options', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('status', ['active', 'invalid'])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => $processor->process(User::query(), $request))
            ->toThrow(InvalidFilterException::class, "Value 'invalid' is not in allowed options");
    });

    it('rejects nested arrays for multi_select', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('status', [['nested' => 'value']])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => $processor->process(User::query(), $request))
            ->toThrow(InvalidFilterException::class, 'Nested arrays are not allowed');
    });

    it('rejects associative arrays for multi_select', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('status', ['unexpected' => 'active'])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => $processor->process(User::query(), $request))
            ->toThrow(InvalidFilterException::class, 'Nested arrays are not allowed');
    });

    it('rejects non-scalar values in multi_select arrays', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('status', ['active', new stdClass])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => $processor->process(User::query(), $request))
            ->toThrow(InvalidFilterException::class, 'Filter values must be scalar or null');
    });

    it('normalizes duplicate multi_select values', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('status', ['active', 'active', 'inactive'])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $result = $processor->process(User::query(), $request);

        expect($result->paginator->total())->toBe(3); // John, Jane, Bob
    });

    it('supports multiple simultaneous multi_select filters', function () use ($processor): void {
        $filters = new FilterCollection([
            new Filter('status', ['active', 'pending']),
            new Filter('role', ['admin']),
        ]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $result = $processor->process(User::query(), $request);

        // Active/Pending + Admin = John (active, admin) and Alice (pending, admin)
        expect($result->paginator->total())->toBe(2);
    });

    it('enforces the maximum array size for multi_select values', function (): void {
        $values = array_map(fn (int $i): string => "value{$i}", range(1, 25));
        $queryString = implode('&', array_map(fn (string $v): string => "filters[status][]={$v}", $values));
        $request = Request::create("/test?{$queryString}");

        expect(fn (): FilterCollection => FilterCollection::fromRequest($request, 'filters', 20, 500))
            ->toThrow(InvalidFilterException::class, 'exceeds maximum of 20 items');
    });

    it('keeps select as a single-value equality filter (backward compatibility)', function (): void {
        $selectColumns = [
            Column::make('status')->filterable()->sortable()->filterType('select')->filterOptions([
                ['value' => 'active', 'label' => 'Active'],
                ['value' => 'inactive', 'label' => 'Inactive'],
            ]),
        ];
        $selectProcessor = new QueryProcessor($selectColumns);

        $filters = new FilterCollection([new Filter('status', 'active')]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $result = $selectProcessor->process(User::query(), $request);

        expect($result->paginator->total())->toBe(2); // John, Bob
    });

    it('keeps boolean filter behavior unchanged', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('is_admin', true)]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $result = $processor->process(User::query(), $request);

        expect($result->paginator->total())->toBe(2); // John, Alice
    });

    it('rejects non-empty multi_select values when no options are configured', function (): void {
        $columnsWithoutOptions = [
            Column::make('status')->filterable()->filterType('multi_select'),
        ];
        $noOptionsProcessor = new QueryProcessor($columnsWithoutOptions);

        $filters = new FilterCollection([new Filter('status', ['active'])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => $noOptionsProcessor->process(User::query(), $request))
            ->toThrow(InvalidFilterException::class, 'No filter options configured for multi_select filter');
    });

    it('preserves empty multi_select selection when no options are configured', function (): void {
        $columnsWithoutOptions = [
            Column::make('status')->filterable()->filterType('multi_select'),
        ];
        $noOptionsProcessor = new QueryProcessor($columnsWithoutOptions);

        $filters = new FilterCollection([new Filter('status', [])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $result = $noOptionsProcessor->process(User::query(), $request);

        expect($result->paginator->total())->toBe(4);
    });

    it('allows custom filterUsing callbacks on multi_select without configured options', function (): void {
        $columnsWithCustomFilter = [
            Column::make('status')
                ->filterable()
                ->filterType('multi_select')
                ->filterUsing(function ($query, $value): void {
                    if (is_array($value) && $value !== []) {
                        $query->whereIn('status', $value);
                    }
                }),
        ];
        $customProcessor = new QueryProcessor($columnsWithCustomFilter);

        $filters = new FilterCollection([new Filter('status', ['active', 'pending'])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $result = $customProcessor->process(User::query(), $request);

        expect($result->paginator->total())->toBe(3); // John, Bob, Alice
    });
});

describe('QueryProcessor: multi_select relation filter', function (): void {
    beforeEach(function (): void {
        Schema::create('posts', function ($table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('title');
            $table->text('body');
            $table->string('status')->default('draft');
            $table->timestamps();
            $table->softDeletes();
        });

        $activeUser = createUser(['name' => 'Active', 'email' => 'active@example.com', 'status' => 'active', 'is_admin' => true]);
        $inactiveUser = createUser(['name' => 'Inactive', 'email' => 'inactive@example.com', 'status' => 'inactive', 'is_admin' => false]);

        Post::create(['user_id' => $activeUser->id, 'title' => 'a', 'body' => 'b', 'status' => 'published']);
        Post::create(['user_id' => $inactiveUser->id, 'title' => 'c', 'body' => 'b', 'status' => 'draft']);
        Post::create(['user_id' => $activeUser->id, 'title' => 'e', 'body' => 'b', 'status' => 'archived']);
    });

    $columns = [
        Column::make('user_status')->filterable()->filterType('multi_select')->filterOptions([
            ['value' => 'active', 'label' => 'Active'],
            ['value' => 'inactive', 'label' => 'Inactive'],
        ])->relation('user', 'status'),
    ];

    $processor = new QueryProcessor($columns);

    it('applies no constraint for an empty multi_select selection on a relation column', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('user_status', [])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $result = $processor->process(Post::query(), $request);

        // Empty selection adds no has() constraint: all three posts returned.
        expect($result->paginator->total())->toBe(3);
    });

    it('applies a whereIn constraint for a non-empty multi_select selection on a relation column', function () use ($processor): void {
        $filters = new FilterCollection([new Filter('user_status', ['active', 'inactive'])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $result = $processor->process(Post::query(), $request);

        // All posts belong to either the active or inactive user.
        expect($result->paginator->total())->toBe(3);
    });

    it('excludes posts whose related user is outside the multi_select selection', function () use ($processor): void {
        createUser(['name' => 'Archived', 'email' => 'archived@example.com', 'status' => 'archived', 'is_admin' => false]);
        Post::create(['user_id' => User::where('name', 'Archived')->first()->id, 'title' => 'x', 'body' => 'b', 'status' => 'draft']);

        $filters = new FilterCollection([new Filter('user_status', ['active'])]);
        $request = new DataTableRequest(1, 25, '', new SortCollection, new SearchCollection, $filters);

        $result = $processor->process(Post::query(), $request);

        expect($result->paginator->total())->toBe(2);
    });
});
