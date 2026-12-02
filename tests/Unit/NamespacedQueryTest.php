<?php

declare(strict_types=1);

use Illuminate\Http\Request;
use TooInfinity\InertiaDataTables\DataTable;
use TooInfinity\InertiaDataTables\DataTableRequest;
use TooInfinity\InertiaDataTables\Filtering\FilterCollection;
use TooInfinity\InertiaDataTables\Searching\SearchCollection;
use TooInfinity\InertiaDataTables\Sorting\SortCollection;
use Workbench\App\Models\User;

describe('namespaced query parsing', function (): void {
    it('parses namespaced table state from a keyed request', function (): void {
        $request = Request::create('/?users[page]=2&users[per_page]=50&users[search]=john&users[sort]=-name&users[searches][email]=example&users[filters][status]=active');

        $dataTableRequest = DataTableRequest::fromRequest($request, null, 'users');

        expect($dataTableRequest->page)->toBe(2);
        expect($dataTableRequest->perPage)->toBe(50);
        expect($dataTableRequest->search)->toBe('john');
        expect($dataTableRequest->sorts->toArray())->toEqual([['column' => 'name', 'direction' => 'desc']]);
        expect($dataTableRequest->searches->toArray())->toEqual([['column' => 'email', 'value' => 'example']]);
        expect($dataTableRequest->filters->toArray())->toEqual([['column' => 'status', 'value' => 'active']]);
    });

    it('parses unkeyed global query state unchanged', function (): void {
        $request = Request::create('/?page=2&per_page=50&search=john&sort=-name&searches[email]=example&filters[status]=active');

        $dataTableRequest = DataTableRequest::fromRequest($request);

        expect($dataTableRequest->page)->toBe(2);
        expect($dataTableRequest->perPage)->toBe(50);
        expect($dataTableRequest->search)->toBe('john');
        expect($dataTableRequest->sorts->toArray())->toEqual([['column' => 'name', 'direction' => 'desc']]);
        expect($dataTableRequest->searches->toArray())->toEqual([['column' => 'email', 'value' => 'example']]);
        expect($dataTableRequest->filters->toArray())->toEqual([['column' => 'status', 'value' => 'active']]);
    });

    it('ignores unrelated top-level parameters when parsing a keyed table', function (): void {
        $request = Request::create('/?page=1&unrelated=kept&users[page]=3&users[search]=john');

        $dataTableRequest = DataTableRequest::fromRequest($request, null, 'users');

        expect($dataTableRequest->page)->toBe(3);
        expect($dataTableRequest->search)->toBe('john');
    });

    it('returns empty state when a keyed table has no namespaced parameters', function (): void {
        $request = Request::create('/?page=1&other=value');

        $dataTableRequest = DataTableRequest::fromRequest($request, null, 'users');

        expect($dataTableRequest->page)->toBe(1);
        expect($dataTableRequest->search)->toBe('');
        expect($dataTableRequest->sorts)->toBeInstanceOf(SortCollection::class)->sorts->toBe([]);
        expect($dataTableRequest->searches)->toBeInstanceOf(SearchCollection::class)->searches->toBe([]);
        expect($dataTableRequest->filters)->toBeInstanceOf(FilterCollection::class)->filters->toBe([]);
    });

    it('does not leak one keyed table state into another keyed table', function (): void {
        $request = Request::create('/?users[page]=2&users[search]=john&posts[page]=5&posts[search]=doe');

        $users = DataTableRequest::fromRequest($request, null, 'users');
        $posts = DataTableRequest::fromRequest($request, null, 'posts');

        expect($users->page)->toBe(2);
        expect($users->search)->toBe('john');
        expect($posts->page)->toBe(5);
        expect($posts->search)->toBe('doe');
    });

    it('rejects table keys containing dots', function (): void {
        expect(fn (): DataTable => DataTable::query(User::query())->key('users.main'))
            ->toThrow(InvalidArgumentException::class);
    });

    it('rejects table keys containing spaces', function (): void {
        expect(fn (): DataTable => DataTable::query(User::query())->key('users table'))
            ->toThrow(InvalidArgumentException::class);
    });

    it('rejects table keys containing brackets', function (): void {
        expect(fn (): DataTable => DataTable::query(User::query())->key('users[]'))
            ->toThrow(InvalidArgumentException::class);
    });

    it('rejects table keys matching reserved global query-parameter names', function (): void {
        foreach (['page', 'per_page', 'search', 'searches', 'sort', 'filters'] as $reserved) {
            expect(fn (): DataTable => DataTable::query(User::query())->key($reserved))
                ->toThrow(InvalidArgumentException::class);
        }
    });

    it('rejects table keys matching custom configured query-parameter names', function (): void {
        config()->set('inertia-datatables.query.page', 'offset');

        expect(fn (): DataTable => DataTable::query(User::query())->key('offset'))
            ->toThrow(InvalidArgumentException::class, 'offset');
    });

    it('accepts simple table keys', function (): void {
        $table = DataTable::query(User::query())->key('users');
        expect($table)->toBeInstanceOf(DataTable::class);
    });

    it('does not throw when a namespaced value is a scalar instead of an array', function (): void {
        // ?users=abc resolves to a string, not a sub-array.
        $request = Request::create('/?users=abc&page=1');

        $dataTableRequest = DataTableRequest::fromRequest($request, null, 'users');
        expect($dataTableRequest->page)->toBe(1);
        expect($dataTableRequest->search)->toBe('');
    });
});
