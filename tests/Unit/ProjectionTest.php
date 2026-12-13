<?php

declare(strict_types=1);

use Illuminate\Contracts\Database\Query\Expression as ExpressionContract;
use Illuminate\Database\Grammar;
use Illuminate\Support\Facades\DB;
use TooInfinity\InertiaDataTables\Processing\Projection;

describe('Projection', function (): void {
    $projection = new Projection;

    it('splits a raw projection list preserving parenthesis and quotes', function () use ($projection): void {
        $sql = 'users.id, concat(users.first_name, ", ", users.last_name) as full_name, (select count(*) from posts where posts.user_id = users.id) as post_count, "quoted,column" as quoted';

        $items = $projection->splitList($sql);

        expect($items)->toHaveCount(4);
        expect($items[0])->toBe('users.id');
        expect($items[1])->toBe('concat(users.first_name, ", ", users.last_name) as full_name');
        expect($items[2])->toBe('(select count(*) from posts where posts.user_id = users.id) as post_count');
        expect($items[3])->toBe('"quoted,column" as quoted');
    });

    it('parses projected expressions and their aliases', function () use ($projection): void {
        expect($projection->parse('users.name'))->toBe(['users.name', null]);
        expect($projection->parse('users.name as user_name'))->toBe(['users.name', 'user_name']);
        expect($projection->parse('users.name AS "user_name"'))->toBe(['users.name', 'user_name']);
        expect($projection->parse('users.name as `user_name`'))->toBe(['users.name', 'user_name']);
    });

    it('normalizes identifiers by removing quotes and lowercasing', function () use ($projection): void {
        expect($projection->normalizeIdentifier('`users`.`ID`'))->toBe('users.id');
        expect($projection->normalizeIdentifier('"Users"."Name"'))->toBe('users.name');
    });

    it('identifies base wildcards', function () use ($projection): void {
        expect($projection->isBaseWildcard('*', 'users'))->toBeTrue();
        expect($projection->isBaseWildcard('users.*', 'users'))->toBeTrue();
        expect($projection->isBaseWildcard('`users`.*', 'users'))->toBeTrue();
        expect($projection->isBaseWildcard('"users".*', 'users'))->toBeTrue();
        expect($projection->isBaseWildcard('posts.*', 'users'))->toBeFalse();
        expect($projection->isBaseWildcard('id', 'users'))->toBeFalse();
    });

    it('does not mistake a quoted star string literal for a wildcard', function () use ($projection): void {
        expect($projection->isBaseWildcard('"*"', 'users'))->toBeFalse();
        expect($projection->isBaseWildcard("'*'", 'users'))->toBeFalse();
        expect($projection->isBaseWildcard('`*`', 'users'))->toBeFalse();
    });

    it('matches row keys', function () use ($projection): void {
        expect($projection->matchesKey('id', 'id', 'users'))->toBeTrue();
        expect($projection->matchesKey('users.id', 'id', 'users'))->toBeTrue();
        expect($projection->matchesKey('`users`.`id`', 'id', 'users'))->toBeTrue();
        expect($projection->matchesKey('posts.id', 'id', 'users'))->toBeFalse();
        expect($projection->matchesKey('name', 'id', 'users'))->toBeFalse();
    });

    it('resolves Laravel raw expression projections and aliases', function () use ($projection): void {
        $query = DB::table('users')->select(DB::raw('users.id as user_key'));

        expect($projection->items($query))->toBe([
            ['source' => 'users.id', 'alias' => 'user_key'],
        ]);
    });

    it('resolves expression projections with the active query grammar', function () use ($projection): void {
        $expression = new class implements ExpressionContract
        {
            public function getValue(Grammar $grammar): string
            {
                return $grammar->wrap('users.id').' as user_key';
            }
        };
        $query = DB::table('users')->select($expression);

        expect($projection->items($query))->toBe([
            ['source' => $query->getGrammar()->wrap('users.id'), 'alias' => 'user_key'],
        ]);
    });

    it('checks Query Builder projections for selected row keys', function () use ($projection): void {
        expect($projection->includesKey(DB::table('users')->select('id'), 'id', 'users'))->toBeTrue();
        expect($projection->includesKey(DB::table('users')->select('name'), 'id', 'users'))->toBeFalse();
        expect($projection->includesKey(DB::table('users')->select([]), 'id', 'users'))->toBeFalse();
    });

    it('identifies aggregate-only Query Builder projections', function () use ($projection): void {
        expect($projection->isAggregateOnly(DB::table('users')->selectRaw('count(*) as total')))->toBeTrue();
        expect($projection->isAggregateOnly(DB::table('users')->selectRaw('count(*) as total, id')))->toBeFalse();
        expect($projection->isAggregateOnly(DB::table('users')->select([])))->toBeFalse();
    });

    it('does not call PHP 8.4-only array helpers in production projection logic', function (): void {
        $source = file_get_contents(dirname(__DIR__, 2).'/src/Processing/Projection.php');

        expect($source)->toBeString();
        expect($source)->not->toMatch('/\\barray_(?:any|all)\\s*\\(/');
    });

    it('matches grouping columns across qualifiers', function () use ($projection): void {
        expect($projection->matchesGroup('status', 'status', 'users'))->toBeTrue();
        expect($projection->matchesGroup('users.status', 'status', 'users'))->toBeTrue();
        expect($projection->matchesGroup('status', 'users.status', 'users'))->toBeTrue();
        expect($projection->matchesGroup('users.status', 'users.status', 'users'))->toBeTrue();
        expect($projection->matchesGroup('posts.status', 'users.status', 'users'))->toBeFalse();
    });

    it('detects aggregate expressions while ignoring window functions', function () use ($projection): void {
        expect($projection->isAggregateExpression('count(*)'))->toBeTrue();
        expect($projection->isAggregateExpression('SUM(total)'))->toBeTrue();
        expect($projection->isAggregateExpression('AVG(price)'))->toBeTrue();
        expect($projection->isAggregateExpression('MAX(score)'))->toBeTrue();
        expect($projection->isAggregateExpression('MIN(score)'))->toBeTrue();
        expect($projection->isAggregateExpression('name'))->toBeFalse();
        expect($projection->isAggregateExpression('count(*) over ()'))->toBeFalse();
    });

    it('resolves table qualifiers and base tables', function () use ($projection): void {
        $tables = [
            ['users', 'users', 'users'],
            ['users as u', 'u', 'users'],
            ['`users`', 'users', '`users`'],
            ['"users"', 'users', '"users"'],
            ['`users` as `u`', 'u', 'users'],
            ['"users" as "u"', 'u', 'users'],
            ['my_schema.users', 'users', 'my_schema.users'],
            ['my_schema.users as u', 'u', 'my_schema.users'],
            ['`my_schema`.`users`', 'users', '`my_schema`.`users`'],
            ['"my_schema"."users"', 'users', '"my_schema"."users"'],
            ['"my_schema"."users" as "u"', 'u', 'my_schema.users'],
        ];

        foreach ($tables as [$from, $qualifier, $baseTable]) {
            $query = DB::table($from);

            expect($projection->tableQualifier($query))->toBe($qualifier)
                ->and($projection->baseTable($query->from))->toBe($baseTable);
        }

        expect($projection->tableName('my_schema.users'))->toBe('users');
        expect($projection->sameTable('users', 'my_schema.users'))->toBeTrue();
    });

    it('handles escaped and doubled quote characters when splitting projections', function () use ($projection): void {
        $escaped = 'name = "a\\",b", id';
        $doubled = 'name = "a""b,c", id';

        expect($projection->splitList($escaped))->toHaveCount(2)
            ->and($projection->splitList($doubled))->toHaveCount(2);
    });

    it('handles missing table qualifiers and mismatched grouping columns', function () use ($projection): void {
        expect($projection->isBaseWildcard('users.*', null))->toBeFalse()
            ->and($projection->matchesGroup('users.name', 'users.status', 'users'))->toBeFalse()
            ->and($projection->tableQualifier(DB::query()->fromRaw('users')))->toBeNull()
            ->and($projection->tableQualifier(DB::query()->from('')))->toBeNull()
            ->and($projection->baseTable(new stdClass))->toBeNull()
            ->and($projection->baseTable(''))->toBeNull();
    });

    it('resolves projected row keys and grouping columns', function () use ($projection): void {
        $allColumns = DB::table('users');
        $aliasedKey = DB::table('users')->selectRaw('users.id as user_key');
        $noKey = DB::table('users')->select('name');
        $wildcard = DB::table('users')->select('users.*');

        expect($projection->findProjectedKey($allColumns, 'id', 'users', 'users.id'))
            ->toBe(['column' => 'users.id', 'equivalents' => ['users.id', 'id']])
            ->and($projection->findProjectedKey($aliasedKey, 'id', 'users', 'users.id')['column'])->toBe('user_key')
            ->and($projection->findProjectedKey($noKey, 'id', 'users', 'users.id'))->toBeNull()
            ->and($projection->findProjectedKey($wildcard, 'id', 'users', 'users.id')['column'])->toBe('users.id')
            ->and($projection->findProjectedKeyOutput($allColumns, 'id', 'users'))->toBe('id')
            ->and($projection->findProjectedKeyOutput($wildcard, 'id', 'users'))->toBe('id')
            ->and($projection->findProjectedKeyOutput($aliasedKey, 'id', 'users'))->toBe('user_key')
            ->and($projection->findProjectedKeyOutput($noKey, 'id', 'users'))->toBeNull()
            ->and($projection->findProjectedGroup(DB::table('users')->select('users.*'), 'users.status', 'users'))
            ->toBe(['column' => 'users.status', 'equivalents' => ['users.status']])
            ->and($projection->findProjectedGroup(DB::table('users')->select('name'), 'status', 'users'))->toBeNull();
    });

    it('returns false when an aggregate projection contains no parsed items', function () use ($projection): void {
        $query = DB::table('users')->selectRaw('');

        expect($projection->isAggregateOnly($query))->toBeFalse();
    });

    it('does not split commas inside SQL comments', function () use ($projection): void {
        $sql = 'title /* note, id, end */, id';
        $items = $projection->splitList($sql);

        expect($items)->toHaveCount(2);
        expect($items[0])->toBe('title /* note, id, end */');
        expect($items[1])->toBe('id');

        $lineSql = "title -- note, id\n, id";
        $lineItems = $projection->splitList($lineSql);

        expect($lineItems)->toHaveCount(2);
    });

    it('ignores aggregate names inside quoted string literals and comments', function () use ($projection): void {
        expect($projection->isAggregateExpression("'count(' as label"))->toBeFalse();
        expect($projection->isAggregateExpression("'sum(value)'"))->toBeFalse();
        expect($projection->isAggregateExpression('/* count(*) */ users.id'))->toBeFalse();
        expect($projection->isAggregateExpression("-- count(*)\n users.id"))->toBeFalse();
    });
});
