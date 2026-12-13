<?php

declare(strict_types=1);

use Illuminate\Support\Facades\DB;
use TooInfinity\InertiaDataTables\Processing\QueryBuilderState;
use Workbench\App\Models\User;

describe('QueryBuilderState', function (): void {
    it('resolves Eloquent and Query Builder instances', function (): void {
        $eloquent = User::query();
        $queryBuilder = DB::table('users');

        expect(QueryBuilderState::resolve($eloquent))->toBe($eloquent->getQuery())
            ->and(QueryBuilderState::resolve($queryBuilder))->toBe($queryBuilder);
    });

    it('preserves absent, empty, and explicit projection state', function (): void {
        $unselected = DB::table('users');
        $empty = DB::table('users')->select([]);
        $aliased = DB::table('users')->select('users.name as display_name');

        expect(QueryBuilderState::columns($unselected))->toBeNull()
            ->and(QueryBuilderState::columns($empty))->toBe([])
            ->and(QueryBuilderState::columns($aliased))->toBe(['users.name as display_name']);
    });

    it('reads source aliases and detects joins', function (): void {
        $withoutSource = DB::query();
        $unjoined = DB::table('users as u');
        $joined = DB::table('users as u')->join('posts', 'posts.user_id', '=', 'u.id');

        expect(QueryBuilderState::from($withoutSource))->toBeNull()
            ->and(QueryBuilderState::from($unjoined))->toBe('users as u')
            ->and(QueryBuilderState::hasJoins($unjoined))->toBeFalse()
            ->and(QueryBuilderState::hasJoins($joined))->toBeTrue();
    });

    it('detects unions and combines base and union ordering information', function (): void {
        $union = DB::table('users')
            ->orderBy('name')
            ->union(DB::table('users')->where('id', '>', 0))
            ->orderBy('id');

        expect(QueryBuilderState::hasUnions($union))->toBeTrue()
            ->and(QueryBuilderState::orders($union))->toBe(array_merge(
                $union->orders ?? [],
                $union->unionOrders ?? [],
            ));
    });

    it('reads groups, havings, and distinct state', function (): void {
        $grouped = DB::table('users')->groupBy('name')->having('name', 'like', 'A%');
        $distinct = DB::table('users')->distinct();
        $distinctColumns = DB::table('users')->distinct(['name']);

        expect(QueryBuilderState::hasGroups($grouped))->toBeTrue()
            ->and(QueryBuilderState::groups($grouped))->toBe(['name'])
            ->and(QueryBuilderState::hasHavings($grouped))->toBeTrue()
            ->and(QueryBuilderState::hasGroups(DB::table('users')))->toBeFalse()
            ->and(QueryBuilderState::hasHavings(DB::table('users')))->toBeFalse()
            ->and(QueryBuilderState::distinct($distinct))->toBeTrue()
            ->and(QueryBuilderState::distinct($distinctColumns))->toBe(['name']);
    });
});
