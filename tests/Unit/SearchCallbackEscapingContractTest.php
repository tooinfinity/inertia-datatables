<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Schema;
use TooInfinity\InertiaDataTables\Column;
use TooInfinity\InertiaDataTables\DataTableRequest;
use TooInfinity\InertiaDataTables\Filtering\FilterCollection;
use TooInfinity\InertiaDataTables\Processing\QueryProcessor;
use TooInfinity\InertiaDataTables\Searching\Search;
use TooInfinity\InertiaDataTables\Searching\SearchCollection;
use TooInfinity\InertiaDataTables\Sorting\SortCollection;
use Workbench\App\Models\User;

/**
 * Regression tests for Issue #165: custom search escaping contract.
 *
 * These tests verify that Column::searchUsing() callbacks receive the
 * LIKE-normalized (already escaped) search term, never the raw user input, and
 * that global and column-specific searches pass through identical semantics.
 */

/** @param  Column[]  $columns */
function processorWithCapturedCallbacks(array $columns, array &$calls): QueryProcessor
{
    $capturing = array_map(function (Column $column) use (&$calls): Column {
        return $column->searchUsing(function ($query, string $term, string $boolean) use (&$calls): void {
            $calls[] = ['term' => $term, 'boolean' => $boolean];
        });
    }, $columns);

    return new QueryProcessor($capturing);
}

function contractRequest(string $search = '', string $column = '', string $value = ''): DataTableRequest
{
    $searches = $column !== ''
        ? new SearchCollection([new Search($column, $value)])
        : new SearchCollection;

    return new DataTableRequest(
        1,
        25,
        $search,
        new SortCollection,
        $searches,
        new FilterCollection,
    );
}

describe('Custom search escaping contract', function (): void {
    $columns = [
        Column::make('name')->searchable(),
        Column::make('email')->searchable(),
    ];

    beforeEach(function (): void {
        Schema::create('users', function ($table): void {
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->string('status')->default('active');
            $table->string('password');
            $table->timestamps();
            $table->softDeletes();
        });
    });

    afterEach(function (): void {
        Schema::dropIfExists('users');
    });

    describe('ordinary search terms', function () use ($columns): void {
        it('receives a plain alphabetic term unchanged through global search', function () use ($columns): void {
            createUser(['name' => 'John Doe', 'email' => 'john@example.com']);
            createUser(['name' => 'Jane Smith', 'email' => 'jane@example.com']);

            $calls = [];
            $processor = processorWithCapturedCallbacks($columns, $calls);

            $result = $processor->process(User::query(), contractRequest('john'));

            expect($calls)->toHaveCount(2);
            expect($calls[0]['term'])->toBe('john');
            expect($calls[0]['boolean'])->toBe('or');
            expect($calls[1]['term'])->toBe('john');
            expect($calls[1]['boolean'])->toBe('or');
            expect($result->paginator->total())->toBe(2);
        });

        it('receives a numeric term unchanged through global search', function () use ($columns): void {
            createUser(['name' => 'User 123', 'email' => 'u123@example.com']);
            createUser(['name' => 'User 456', 'email' => 'u456@example.com']);

            $calls = [];
            $processor = processorWithCapturedCallbacks($columns, $calls);

            $processor->process(User::query(), contractRequest('123'));

            expect($calls)->toHaveCount(2);
            expect($calls[0]['term'])->toBe('123');
            expect($calls[0]['boolean'])->toBe('or');
            expect($calls[1]['term'])->toBe('123');
            expect($calls[1]['boolean'])->toBe('or');
        });

        it('receives a mixed alphanumeric term unchanged through global search', function () use ($columns): void {
            createUser(['name' => 'abc123', 'email' => 'abc123@example.com']);
            createUser(['name' => 'xyz789', 'email' => 'xyz789@example.com']);

            $calls = [];
            $processor = processorWithCapturedCallbacks($columns, $calls);

            $processor->process(User::query(), contractRequest('abc123'));

            expect($calls)->toHaveCount(2);
            expect($calls[0]['term'])->toBe('abc123');
            expect($calls[0]['boolean'])->toBe('or');
        });
    });

    describe('LIKE metacharacters', function () use ($columns): void {
        it('escapes each metacharacter independently through global search', function (string $term, string $expected) use ($columns): void {
            createUser(['name' => 'matching', 'email' => 'matching@example.test']);
            createUser(['name' => 'non-matching', 'email' => 'non-matching@example.test']);

            $calls = [];
            $processor = processorWithCapturedCallbacks($columns, $calls);

            $processor->process(User::query(), contractRequest($term));

            expect($calls)->toHaveCount(2);
            expect($calls[0]['term'])->toBe($expected);
            expect($calls[0]['boolean'])->toBe('or');
            expect($calls[1]['term'])->toBe($expected);
            expect($calls[1]['boolean'])->toBe('or');
        })->with([
            'percent' => ['%', '!%'],
            'underscore' => ['_', '!_'],
            'exclamation mark' => ['!', '!!'],
            'backslash' => ['\\', '!\\'],
        ]);

        it('escapes combinations of metacharacters through global search', function () use ($columns): void {
            createUser(['name' => 'matching', 'email' => 'matching@example.test']);
            createUser(['name' => 'non-matching', 'email' => 'non-matching@example.test']);

            $calls = [];
            $processor = processorWithCapturedCallbacks($columns, $calls);

            $processor->process(User::query(), contractRequest('a%_b!\\'));

            expect($calls[0]['term'])->toBe('a!%!_b!!!\\');
            expect($calls[0]['boolean'])->toBe('or');
        });
    });

    describe('column-specific search', function () use ($columns): void {
        it('receives the same normalized value through a column-specific search', function (string $term, string $expected) use ($columns): void {
            createUser(['name' => 'matching', 'email' => 'matching@example.test']);
            createUser(['name' => 'non-matching', 'email' => 'non-matching@example.test']);

            $calls = [];
            $processor = processorWithCapturedCallbacks($columns, $calls);

            $processor->process(User::query(), contractRequest('', 'name', $term));

            expect($calls)->toHaveCount(1);
            expect($calls[0]['term'])->toBe($expected);
            expect($calls[0]['boolean'])->toBe('and');
        })->with([
            'percent' => ['%', '!%'],
            'underscore' => ['_', '!_'],
            'exclamation mark' => ['!', '!!'],
            'backslash' => ['\\', '!\\'],
        ]);

        it('does not leak raw input into the callback for column-specific search', function () use ($columns): void {
            createUser(['name' => '100% cotton', 'email' => 'matching@example.test']);
            createUser(['name' => '100x cotton', 'email' => 'non-matching@example.test']);

            $calls = [];
            $processor = processorWithCapturedCallbacks($columns, $calls);

            $processor->process(User::query(), contractRequest('', 'name', '100%'));

            expect($calls)->toHaveCount(1);
            expect($calls[0]['term'])->toBe('100!%');
            expect($calls[0]['boolean'])->toBe('and');
        });
    });

    describe('default search regression', function () use ($columns): void {
        it('still matches literal values for ordinary and special-character searches', function (string $term, string $matchingName, string $nonMatchingName) use ($columns): void {
            createUser(['name' => $matchingName, 'email' => 'matching@example.test']);
            createUser(['name' => $nonMatchingName, 'email' => 'non-matching@example.test']);

            $processor = new QueryProcessor($columns);

            $result = $processor->process(User::query(), contractRequest($term));

            expect($result->paginator->total())->toBe(1);
            expect($result->paginator->first()->name)->toBe($matchingName);
        })->with([
            'percent' => ['%', '100% cotton', '100x cotton'],
            'underscore' => ['_', 'a_b', 'axb'],
            'exclamation mark' => ['!', 'wow!', 'wow'],
            'backslash' => ['\\', 'back\\slash', 'backslash'],
        ]);
    });
});
