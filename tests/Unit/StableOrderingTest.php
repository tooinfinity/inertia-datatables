<?php

declare(strict_types=1);

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use TooInfinity\InertiaDataTables\Processing\Projection;
use TooInfinity\InertiaDataTables\Processing\StableOrdering;
use TooInfinity\InertiaDataTables\Processing\TableColumns;
use Workbench\App\Models\User;

beforeEach(function (): void {
    Schema::create('users', function ($table): void {
        $table->id();
        $table->string('name');
        $table->string('email')->unique();
        $table->string('password');
        $table->timestamps();
    });
});

afterEach(function (): void {
    Schema::dropIfExists('users');
    Schema::dropIfExists('stable_ordering_uppercase_id');
    Schema::dropIfExists('stable_ordering_distinct_without_id');
    Schema::dropIfExists('stable_ordering_union_without_id');
});

describe('StableOrdering', function (): void {
    $projection = new Projection;
    $stableOrdering = new StableOrdering($projection, new TableColumns);

    it('appends primary key tiebreaker to unordered Eloquent queries', function () use ($stableOrdering): void {
        $query = User::query();

        $stableOrdering->apply($query);

        $orders = $query->getQuery()->orders ?? [];
        expect($orders)->toHaveCount(1);
        expect($orders[0]['column'])->toBe('users.id');
        expect($orders[0]['direction'])->toBe('asc');
    });

    it('appends primary key tiebreaker to ordered Eloquent queries without duplicating', function () use ($stableOrdering): void {
        $query = User::query()->orderBy('name', 'desc');

        $stableOrdering->apply($query);

        $orders = $query->getQuery()->orders ?? [];
        expect($orders)->toHaveCount(2);
        expect($orders[0]['column'])->toBe('name');
        expect($orders[1]['column'])->toBe('users.id');
    });

    it('does not append tiebreakers when an expression order already selects the key', function () use ($stableOrdering): void {
        $eloquent = User::query()->orderBy(DB::raw('users.id'));
        $queryBuilder = DB::table('users')->orderBy(DB::raw('id'));

        $stableOrdering->apply($eloquent);
        $stableOrdering->apply($queryBuilder);

        expect($eloquent->getQuery()->orders)->toHaveCount(1)
            ->and($queryBuilder->orders)->toHaveCount(1);
    });

    it('does not append tiebreaker if query is already ordered by primary key', function () use ($stableOrdering): void {
        $query = User::query()->orderBy('users.id', 'desc');

        $stableOrdering->apply($query);

        $orders = $query->getQuery()->orders ?? [];
        expect($orders)->toHaveCount(1);
        expect($orders[0]['column'])->toBe('users.id');
        expect($orders[0]['direction'])->toBe('desc');
    });

    it('appends id tiebreaker when the database reports an uppercase primary key', function () use ($stableOrdering): void {
        Schema::create('stable_ordering_uppercase_id', function ($table): void {
            $table->increments('ID');
            $table->string('name');
        });

        $query = DB::table('stable_ordering_uppercase_id')->select('name')->orderBy('name');

        $stableOrdering->apply($query);

        $orders = $query->orders ?? [];
        expect($orders)->toHaveCount(2);
        expect($orders[1]['column'])->toBe('id');
    });

    it('appends id tiebreaker to plain QueryBuilder queries', function () use ($stableOrdering): void {
        $query = DB::table('users');

        $stableOrdering->apply($query);

        $orders = $query->orders ?? [];
        expect($orders)->toHaveCount(1);
        expect($orders[0]['column'])->toBe('id');
        expect($orders[0]['direction'])->toBe('asc');
    });

    it('does not append tiebreaker to queries with having clauses', function () use ($stableOrdering): void {
        $query = DB::table('users')->having('id', '>', 0);

        $stableOrdering->apply($query);

        expect($query->orders ?? [])->toBeEmpty();
    });

    it('orders grouped queries by their grouping columns', function () use ($stableOrdering): void {
        $query = DB::table('users')->groupBy('name');

        $stableOrdering->apply($query);

        $orders = $query->orders ?? [];
        expect($orders)->toHaveCount(1);
        expect($orders[0]['column'])->toBe('name');
        expect($orders[0]['direction'])->toBe('asc');
    });

    it('orders unions by their selected key and respects existing output ordering', function () use ($stableOrdering): void {
        $union = DB::table('users')->union(DB::table('users')->where('id', '>', 0));
        $stableOrdering->apply($union);

        expect($union->unionOrders[0]['column'])->toBe('id');

        $alreadyOrdered = DB::table('users')
            ->union(DB::table('users')->where('id', '>', 0))
            ->orderBy('id');
        $stableOrdering->apply($alreadyOrdered);

        expect($alreadyOrdered->unionOrders)->toHaveCount(1);
    });

    it('skips grouped queries with unsupported projections or ordering expressions', function () use ($stableOrdering): void {
        $expressionGroup = DB::table('users')->groupByRaw('name');
        $stableOrdering->apply($expressionGroup);
        expect($expressionGroup->orders ?? [])->toBeEmpty();

        $unprojectedDistinctGroup = DB::table('users')->select('email')->distinct()->groupBy('name');
        $stableOrdering->apply($unprojectedDistinctGroup);
        expect($unprojectedDistinctGroup->orders ?? [])->toBeEmpty();

        $orderedGroups = DB::table('users')->groupBy('name', 'email')->orderBy('name');
        $stableOrdering->apply($orderedGroups);
        expect($orderedGroups->orders)->toBe([
            ['column' => 'name', 'direction' => 'asc'],
            ['column' => 'email', 'direction' => 'asc'],
        ]);
    });

    it('skips unsupported distinct forms and aggregate-only Eloquent queries', function () use ($stableOrdering): void {
        $eloquentDistinct = User::query()->distinct(['name']);
        $stableOrdering->apply($eloquentDistinct);
        expect($eloquentDistinct->getQuery()->orders ?? [])->toBeEmpty();

        $aggregate = User::query()->selectRaw('count(*) as total');
        $stableOrdering->apply($aggregate);
        expect($aggregate->getQuery()->orders ?? [])->toBeEmpty();

        $queryDistinct = DB::table('users')->distinct(['name']);
        $stableOrdering->apply($queryDistinct);
        expect($queryDistinct->orders ?? [])->toBeEmpty();

        $groupedDistinct = DB::table('users')->distinct(['name'])->groupBy('name');
        $stableOrdering->apply($groupedDistinct);
        expect($groupedDistinct->orders ?? [])->toBeEmpty();

        $distinctWithProjectedKey = DB::table('users')->select('id')->distinct();
        $stableOrdering->apply($distinctWithProjectedKey);
        expect($distinctWithProjectedKey->orders[0]['column'])->toBe('id');

        Schema::create('stable_ordering_distinct_without_id', function ($table): void {
            $table->string('name');
        });
        $distinctWithoutKey = DB::table('stable_ordering_distinct_without_id')
            ->join('users', 'users.name', '=', 'stable_ordering_distinct_without_id.name')
            ->select('stable_ordering_distinct_without_id.id')
            ->distinct();
        $stableOrdering->apply($distinctWithoutKey);
        expect($distinctWithoutKey->orders ?? [])->toBeEmpty();
        Schema::dropIfExists('stable_ordering_distinct_without_id');
    });

    it('handles union queries without a table qualifier or available key', function () use ($stableOrdering): void {
        $withoutQualifier = DB::query()->select('id')->union(DB::query()->select('id'));
        $stableOrdering->apply($withoutQualifier);
        expect($withoutQualifier->unionOrders ?? [])->toBeEmpty();

        Schema::create('stable_ordering_union_without_id', function ($table): void {
            $table->string('name');
        });

        $withoutKey = DB::table('stable_ordering_union_without_id')
            ->union(DB::table('stable_ordering_union_without_id'));
        $stableOrdering->apply($withoutKey);
        expect($withoutKey->unionOrders ?? [])->toBeEmpty();
        Schema::dropIfExists('stable_ordering_union_without_id');
    });

    it('does not append duplicate row-key ordering when a union key is already selected', function () use ($stableOrdering): void {
        $union = DB::table('users')->select('id')->union(DB::table('users')->select('id'))->orderBy('id');
        $stableOrdering->apply($union);

        expect($union->unionOrders)->toHaveCount(1);
    });

    it('recognizes non-array order entries as unrelated ordering terms', function () use ($stableOrdering): void {
        $query = DB::table('users');
        $query->orders = ['raw-order'];

        expect($stableOrdering->isOrderedBy($query, 'id'))->toBeFalse();
    });

    it('checks isOrderedBy accurately', function () use ($stableOrdering): void {
        $query = DB::table('users')->orderBy('users.id', 'asc');

        expect($stableOrdering->isOrderedBy($query, 'id', 'users.id'))->toBeTrue();
        expect($stableOrdering->isOrderedBy($query, 'name'))->toBeFalse();
    });
});
