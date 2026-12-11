<?php

declare(strict_types=1);

use Illuminate\Support\Facades\DB;
use TooInfinity\InertiaDataTables\Column;
use TooInfinity\InertiaDataTables\DataTable;
use TooInfinity\InertiaDataTables\Exceptions\InvalidSortException;

function tableProperty(DataTable $table, string $property): mixed
{
    $reflection = new ReflectionProperty($table, $property);

    return $reflection->getValue($table);
}

describe('DataTable', function (): void {
    it('validates a default sort configured before its sortable columns', function (): void {
        $table = DataTable::query(DB::table('users'))
            ->defaultSort('name', 'asc')
            ->columns([Column::make('name')->sortable()]);

        expect(tableProperty($table, 'defaultSortColumn'))->toBe('name');
    });

    it('rejects a default sort when its column is not declared', function (): void {
        expect(fn (): DataTable => DataTable::query(DB::table('users'))
            ->defaultSort('missing')
            ->columns([Column::make('name')->sortable()]))
            ->toThrow(InvalidSortException::class);
    });

    it('rejects a default sort when its column is not sortable', function (): void {
        expect(fn (): DataTable => DataTable::query(DB::table('users'))
            ->defaultSort('name')
            ->columns([Column::make('name')]))
            ->toThrow(InvalidSortException::class);
    });

    it('applies configuration when the condition is truthy', function (): void {
        $table = DataTable::query(DB::table('users'));

        $result = $table->when(true, fn (DataTable $table): DataTable => $table->perPage(50));

        expect(tableProperty($result, 'perPage'))->toBe(50);
    });

    it('does not apply configuration when the condition is falsy', function (): void {
        $table = DataTable::query(DB::table('users'))->perPage(25);

        $result = $table->when(false, fn (DataTable $table): DataTable => $table->perPage(50));

        expect(tableProperty($result, 'perPage'))->toBe(25);
    });

    it('does not apply configuration when the unless condition is truthy', function (): void {
        $table = DataTable::query(DB::table('users'))->perPage(25);

        $result = $table->unless(true, fn (DataTable $table): DataTable => $table->perPage(50));

        expect(tableProperty($result, 'perPage'))->toBe(25);
    });

    it('applies configuration when the unless condition is falsy', function (): void {
        $table = DataTable::query(DB::table('users'));

        $result = $table->unless(false, fn (DataTable $table): DataTable => $table->perPage(50));

        expect(tableProperty($result, 'perPage'))->toBe(50);
    });

    it('supports chaining conditional configuration with existing methods', function (): void {
        $table = DataTable::query(DB::table('users'))
            ->columns([Column::make('name')->sortable()])
            ->perPage(25);

        $result = $table->when(true, fn (DataTable $table): DataTable => $table->perPage(50)->responseKey('name'));

        expect(tableProperty($result, 'perPage'))->toBe(50);
        expect(tableProperty($result, 'responseKeys'))->toBe(['name']);
    });

    it('leaves the original instance unchanged', function (): void {
        $original = DataTable::query(DB::table('users'));

        $original->when(true, fn (DataTable $table): DataTable => $table->perPage(50));

        expect(tableProperty($original, 'perPage'))->toBeNull();
    });

    it('returns a new instance when configuration is applied', function (): void {
        $original = DataTable::query(DB::table('users'));

        $result = $original->when(true, fn (DataTable $table): DataTable => $table->perPage(50));

        expect($result)->not->toBe($original);
    });

    it('retains query, columns, sorting, pagination and response-key configuration', function (): void {
        $table = DataTable::query(DB::table('users'))
            ->columns([Column::make('name')->sortable()])
            ->defaultSort('name', 'asc')
            ->perPage(25)
            ->responseKey('name');

        $result = $table->when(true, fn (DataTable $table): DataTable => $table->exposeAll());

        expect(tableProperty($result, 'perPage'))->toBe(25);
        expect(tableProperty($result, 'defaultSortColumn'))->toBe('name');
        expect(tableProperty($result, 'defaultSortDirection'))->toBe('asc');
        expect(tableProperty($result, 'responseKeys'))->toBe(['name']);
        expect(tableProperty($result, 'exposeAll'))->toBeTrue();
        expect(count(tableProperty($result, 'columns')))->toBe(1);
    });

    describe('conditionable configuration', function (): void {
        it('applies the default callback when the condition is falsy and a default is provided', function (): void {
            $table = DataTable::query(DB::table('users'));

            $result = $table->when(
                false,
                fn (DataTable $table): DataTable => $table->perPage(50),
                fn (DataTable $table): DataTable => $table->perPage(10),
            );

            expect(tableProperty($result, 'perPage'))->toBe(10);
        });
    });
});
