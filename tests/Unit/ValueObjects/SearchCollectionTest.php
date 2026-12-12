<?php

declare(strict_types=1);

use Illuminate\Http\Request;
use TooInfinity\InertiaDataTables\Searching\Search;
use TooInfinity\InertiaDataTables\Searching\SearchCollection;

describe('SearchCollection', function (): void {
    it('creates empty collection with consistent native and serialized representations', function (): void {
        $collection = SearchCollection::make();

        expect(count($collection))->toBe(0)
            ->and($collection->isEmpty())->toBeTrue()
            ->and($collection->all())->toBe([])
            ->and($collection->toArray())->toBe([])
            ->and($collection->jsonSerialize())->toBe([])
            ->and(json_decode(json_encode($collection), true))->toBe([]);
    });

    it('creates collection with searches', function (): void {
        $searches = [Search::make('name', 'john'), Search::make('email', 'example')];
        $collection = SearchCollection::make($searches);

        expect($collection->count())->toBe(2);
    });

    it('parses searches from request using array format', function (): void {
        $request = Request::create('/test?searches[name]=john&searches[email]=example');
        $collection = SearchCollection::fromRequest($request, 'searches');

        expect($collection->count())->toBe(2);
        expect($collection->get('name')->value)->toBe('john');
        expect($collection->get('email')->value)->toBe('example');
    });

    it('parses searches from request using bracket notation', function (): void {
        $request = Request::create('/test?search[name]=john&search[email]=example');
        $collection = SearchCollection::fromRequest($request, 'search');

        expect($collection->count())->toBe(2);
        expect($collection->get('name')->value)->toBe('john');
    });

    it('ignores integer-keyed query parameters', function (string $query): void {
        $request = Request::create('/test?'.$query);

        expect(array_key_first($request->query()))->toBeInt();

        $collection = SearchCollection::fromRequest($request, 'searches');

        expect($collection->isEmpty())->toBeTrue();
    })->with([
        'zero' => '0=x',
        'numeric' => '123',
        'array' => '1[]=a',
    ]);

    it('deduplicates searches by column (last wins)', function (): void {
        $request = Request::create('/test?searches[name]=john&searches[name]=jane');
        $collection = SearchCollection::fromRequest($request, 'searches');

        expect($collection->count())->toBe(1);
        expect($collection->get('name')->value)->toBe('jane');
    });

    it('ignores empty search values', function (): void {
        $request = Request::create('/test?searches[name]=john&searches[email]=&searches[role]=admin');
        $collection = SearchCollection::fromRequest($request, 'searches');

        expect($collection->count())->toBe(2);
        expect($collection->has('email'))->toBeFalse();
    });

    it('accepts numeric string values', function (): void {
        $request = Request::create('/test?searches[name]=john&searches[count]=42');
        $collection = SearchCollection::fromRequest($request, 'searches');

        expect($collection->count())->toBe(2);
        expect($collection->has('name'))->toBeTrue();
        expect($collection->has('count'))->toBeTrue();
        expect($collection->get('count')->value)->toBe('42');
    });

    it('gets search by column', function (): void {
        $searches = [Search::make('name', 'john')];
        $collection = SearchCollection::make($searches);

        $search = $collection->get('name');
        expect($search)->toBeInstanceOf(Search::class);
        expect($search->value)->toBe('john');
    });

    it('returns null for non-existent column', function (): void {
        $collection = SearchCollection::make();

        expect($collection->get('nonexistent'))->toBeNull();
    });

    it('checks if column has search', function (): void {
        $searches = [Search::make('name', 'john')];
        $collection = SearchCollection::make($searches);

        expect($collection->has('name'))->toBeTrue();
        expect($collection->has('email'))->toBeFalse();
    });

    it('parses bracket searches only when their key and value are valid strings', function (): void {
        $request = Request::create('/test', 'GET', [
            'search[name]' => ['nested'],
            'search[empty]' => '',
            'search[valid]' => 'term',
        ]);

        $collection = SearchCollection::fromRequest($request, 'search');

        expect($collection->count())->toBe(1)
            ->and($collection->get('valid')?->value)->toBe('term');
    });

    it('is iterable and reports when it contains searches', function (): void {
        $searches = [Search::make('name', 'john')];
        $collection = SearchCollection::make($searches);
        $iterated = [];

        foreach ($collection as $search) {
            $iterated[] = $search;
        }

        expect($collection->isNotEmpty())->toBeTrue()
            ->and($iterated)->toBe($searches)
            ->and($collection->limit(1))->toBe($collection);
    });

    it('limits collection size', function (): void {
        $searches = [
            Search::make('a', '1'),
            Search::make('b', '2'),
            Search::make('c', '3'),
        ];
        $collection = SearchCollection::make($searches)->limit(2);

        expect($collection->count())->toBe(2);
    });

    it('sanitizes search values', function (): void {
        $longValue = str_repeat('a', 1000);
        $searches = [Search::make('name', $longValue)];
        $collection = SearchCollection::make($searches)->sanitizeValues(100);

        expect(strlen($collection->get('name')->value))->toBe(100);
    });

    it('limits search strings by character count', function (): void {
        foreach (['ASCII' => 'a', 'Arabic' => 'م', 'accented Latin' => 'é', 'emoji' => '😀'] as $character) {
            foreach ([2, 3, 4] as $length) {
                $input = str_repeat($character, $length);
                $expected = str_repeat($character, min($length, 3));
                $collection = SearchCollection::make([Search::make('name', $input)])->sanitizeValues(3);
                $value = $collection->get('name')->value;

                expect($value)->toBe($expected)
                    ->and(mb_strlen($value))->toBe(min($length, 3));
            }
        }
    });

    it('returns correct array representation', function (): void {
        $searches = [Search::make('name', 'john'), Search::make('email', 'example')];
        $collection = SearchCollection::make($searches);

        expect($collection->toArray())->toBe([
            ['column' => 'name', 'value' => 'john'],
            ['column' => 'email', 'value' => 'example'],
        ]);
    });

    it('implements JsonSerializable consistently with its array representation', function (): void {
        $searches = [Search::make('name', 'john')];
        $collection = SearchCollection::make($searches);
        $array = $collection->toArray();

        expect(count($collection))->toBe(1)
            ->and($collection->jsonSerialize())->toBe($array)
            ->and(json_encode($collection))->toBe('[{"column":"name","value":"john"}]')
            ->and(json_decode(json_encode($collection), true))->toBe($array);
    });
});
