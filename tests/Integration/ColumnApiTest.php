<?php

declare(strict_types=1);

use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use TooInfinity\InertiaDataTables\Column;
use TooInfinity\InertiaDataTables\DataTable;
use TooInfinity\InertiaDataTables\DataTableRequest;
use TooInfinity\InertiaDataTables\Exceptions\DuplicateColumnException;
use TooInfinity\InertiaDataTables\Exceptions\InvalidColumnException;
use TooInfinity\InertiaDataTables\Filtering\FilterCollection;
use TooInfinity\InertiaDataTables\Searching\SearchCollection;
use TooInfinity\InertiaDataTables\Sorting\Sort;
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

    Schema::create('posts', function ($table): void {
        $table->id();
        $table->foreignId('user_id')->constrained()->cascadeOnDelete();
        $table->string('title');
        $table->text('body');
        $table->string('status')->default('draft');
        $table->timestamp('published_at')->nullable();
        $table->timestamps();
        $table->softDeletes();
    });
});

afterEach(function (): void {
    Schema::dropIfExists('posts');
    Schema::dropIfExists('users');
});

function datatableRequest(
    string $search = '',
    array $sorts = [],
    array $searches = [],
    array $filters = [],
): DataTableRequest {
    return new DataTableRequest(
        1,
        25,
        $search,
        new SortCollection($sorts),
        new SearchCollection($searches),
        new FilterCollection($filters),
    );
}

function createPost(string $title, string $authorName, string $status = 'draft'): Post
{
    $user = createUser(['name' => $authorName]);

    return $user->posts()->create([
        'title' => $title,
        'body' => 'Body of '.$title,
        'status' => $status,
    ]);
}

function assertInvalidRelationRejectedBeforeDataTableQueries(
    EloquentBuilder $query,
    string $relation,
    string $message = 'unknown relationship',
): void {
    $executedQueries = [];

    DB::listen(function (QueryExecuted $query) use (&$executedQueries): void {
        $executedQueries[] = $query->sql;
    });

    expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query($query)
        ->columns([
            Column::make('relation_value')->relation($relation, 'name'),
        ])
        ->responseKey('name')
        ->handle(datatableRequest()))
        ->toThrow(InvalidColumnException::class, $message);

    expect($executedQueries)->toBeEmpty();
}

describe('Column API: database fields', function (): void {
    it('exposes a joined column under its own key', function (): void {
        createPost('First post', 'Ada Lovelace');

        $result = DataTable::query(
            Post::query()->leftJoin('users', 'users.id', 'posts.user_id')
        )
            ->columns([
                Column::make('title'),
                Column::make('author_name')->field('users.name'),
            ])
            ->handle(datatableRequest());

        expect($result->paginator->total())->toBe(1);

        $row = $result->toArray()['data'][0];

        expect($row->title)->toBe('First post');
        expect($row->author_name)->toBe('Ada Lovelace');
    });

    it('searches a joined column by its database identifier', function (): void {
        createPost('First post', 'Ada Lovelace');
        createPost('Second post', 'Grace Hopper');

        $result = DataTable::query(
            Post::query()->leftJoin('users', 'users.id', 'posts.user_id')
        )
            ->columns([
                Column::make('title'),
                Column::make('author_name')->field('users.name')->searchable(),
            ])
            ->handle(datatableRequest('Hopper'));

        expect($result->paginator->total())->toBe(1);
        expect($result->paginator->first()->title)->toBe('Second post');
    });

    it('sorts a joined column by its database identifier', function (): void {
        createPost('First post', 'Zoe Adams');
        createPost('Second post', 'Ada Lovelace');

        $result = DataTable::query(
            Post::query()->leftJoin('users', 'users.id', 'posts.user_id')
        )
            ->columns([
                Column::make('title'),
                Column::make('author_name')->field('users.name')->sortable(),
            ])
            ->handle(datatableRequest('', [new Sort('author_name', 'asc')]));

        expect($result->paginator->first()->title)->toBe('Second post');
    });

    it('exposes a joined column with the query builder', function (): void {
        createPost('First post', 'Ada Lovelace');
        createPost('Second post', 'Grace Hopper');

        $result = DataTable::query(
            DB::table('posts')->leftJoin('users', 'users.id', 'posts.user_id')
        )
            ->columns([
                Column::make('title'),
                Column::make('author_name')->field('users.name')->searchable()->sortable(),
            ])
            ->handle(datatableRequest('Hopper', [new Sort('author_name', 'asc')]));

        expect($result->paginator->total())->toBe(1);

        $row = $result->toArray()['data'][0];

        expect($row->title)->toBe('Second post');
        expect($row->author_name)->toBe('Grace Hopper');
    });

    it('accepts an aliased database field', function (): void {
        createPost('First post', 'Ada Lovelace');
        createPost('Second post', 'Grace Hopper');

        $result = DataTable::query(
            Post::query()->leftJoin('users', 'users.id', 'posts.user_id')
        )
            ->columns([
                Column::make('title'),
                Column::make('author_name')->field('users.name as author_name')->searchable(),
            ])
            ->handle(datatableRequest('Hopper'));

        expect($result->paginator->total())->toBe(1);
        expect($result->paginator->first()->title)->toBe('Second post');
        expect($result->toArray()['data'][0]->author_name)->toBe('Grace Hopper');
    });

    it('rejects an aliased database field that conflicts with the response column name', function (): void {
        createPost('First post', 'Ada Lovelace');

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query(Post::query())
            ->columns([
                Column::make('author_name')->field('name as user_name'),
            ])
            ->handle(datatableRequest()))
            ->toThrow(InvalidColumnException::class, 'Column [author_name] declares field alias [user_name]');
    });

    it('requires a string database column identifier', function (): void {
        expect(fn (): Column => Column::make('full_name')->field(DB::raw('CONCAT(first_name, last_name)')))
            ->toThrow(TypeError::class);
    });

    it('preserves ordinary columns on aliased tables when a field is added', function (): void {
        createPost('Aliased post', 'Ada Lovelace');

        $result = DataTable::query(
            DB::table('posts as p')
        )
            ->columns([
                Column::make('title'),
                Column::make('custom_field')->field('p.status as custom_field'),
            ])
            ->handle(datatableRequest());

        $row = $result->toArray()['data'][0];

        expect($row->title)->toBe('Aliased post');
        expect($row->custom_field)->toBe('draft');
    });

    it('preserves configured fields on schema-qualified aliased tables', function (): void {
        createPost('Schema-qualified post', 'Ada Lovelace');

        $result = DataTable::query(DB::table('main.posts as p'))
            ->columns([
                Column::make('title'),
                Column::make('custom_field')->field('p.status as custom_field'),
            ])
            ->handle(datatableRequest());

        $row = $result->toArray()['data'][0];

        expect($row->title)->toBe('Schema-qualified post');
        expect($row->custom_field)->toBe('draft');
    });

    it('preserves ordinary columns when the from clause is a subquery expression', function (): void {
        createPost('Subquery post', 'Ada Lovelace');

        $sub = Post::query()->select(['title', 'status']);

        $result = DataTable::query(
            DB::table('posts')->fromSub($sub, 'sub')
        )
            ->columns([
                Column::make('title'),
                Column::make('custom_field')->field('sub.status as custom_field'),
            ])
            ->handle(datatableRequest());

        $row = $result->toArray()['data'][0];

        expect($row->title)->toBe('Subquery post');
        expect($row->custom_field)->toBe('draft');
    });
});

describe('Column API: relationships', function (): void {
    it('exposes a relation column under its own key', function (): void {
        createPost('First post', 'Ada Lovelace');

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('author_name')->relation('user', 'name'),
            ])
            ->handle(datatableRequest());

        $row = $result->toArray()['data'][0];

        expect($row->title)->toBe('First post');
        expect($row->author_name)->toBe('Ada Lovelace');
    });

    it('does not expose the loaded relationship in the default response', function (): void {
        createPost('First post', 'Ada Lovelace');

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('author_name')->relation('user', 'name'),
            ])
            ->handle(datatableRequest());

        $row = json_decode(json_encode($result), true)['data'][0];

        expect($row)->toHaveKey('author_name', 'Ada Lovelace')
            ->and($row)->not->toHaveKey('user')
            ->and($row)->not->toHaveKey('email');
    });

    it('exposes base attributes and flattened relationship columns with exposeAll', function (): void {
        $user = createUser(['name' => 'Ada Lovelace']);
        $user->posts()->create([
            'title' => 'First post',
            'body' => 'Post body',
        ]);

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('author_name')->relation('user', 'name'),
            ])
            ->exposeAll()
            ->handle(datatableRequest());

        $row = json_decode(json_encode($result), true)['data'][0];

        expect($row)->toHaveKeys(['id', 'user_id', 'title', 'body', 'status', 'author_name'])
            ->and($row['author_name'])->toBe('Ada Lovelace')
            ->and($row)->not->toHaveKey('user')
            ->and($result->paginator->first()->relationLoaded('user'))->toBeTrue();
    });

    it('does not expose undeclared attributes from eager-loaded relationships with exposeAll', function (): void {
        $user = createUser([
            'name' => 'Ada Lovelace',
            'email' => 'related-secret@example.com',
        ]);
        $user->posts()->create([
            'title' => 'First post',
            'body' => 'Post body',
        ]);

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('author_name')->relation('user', 'name'),
            ])
            ->exposeAll()
            ->handle(datatableRequest());

        $serialized = json_encode($result);
        $row = json_decode($serialized, true)['data'][0];

        expect($row)->toHaveKey('author_name', 'Ada Lovelace')
            ->and($row)->not->toHaveKey('user')
            ->and($serialized)->not->toContain('related-secret@example.com');
    });

    it('keeps appended accessors that read eager-loaded relationships working with exposeAll', function (): void {
        createPost('First post', 'Ada Lovelace');
        createPost('Second post', 'Grace Hopper');

        $model = new class extends Illuminate\Database\Eloquent\Model
        {
            protected $appends = ['author_label'];

            protected $table = 'posts';

            public function user(): Illuminate\Database\Eloquent\Relations\BelongsTo
            {
                return $this->belongsTo(User::class);
            }

            public function getAuthorLabelAttribute(): string
            {
                return $this->user->name;
            }
        };

        $previous = Illuminate\Database\Eloquent\Model::preventsLazyLoading();
        Illuminate\Database\Eloquent\Model::preventLazyLoading();

        try {
            $result = DataTable::query($model::query())
                ->columns([
                    Column::make('title'),
                    Column::make('author_name')->relation('user', 'name'),
                ])
                ->exposeAll()
                ->handle(datatableRequest());

            $serialized = json_encode($result);
        } finally {
            Illuminate\Database\Eloquent\Model::preventLazyLoading($previous);
        }

        $row = json_decode($serialized, true)['data'][0];

        expect($row)->toHaveKey('author_label', 'Ada Lovelace')
            ->and($row)->toHaveKey('author_name', 'Ada Lovelace')
            ->and($row)->not->toHaveKey('user');
    });

    it('searches a relation column with whereHas', function (): void {
        createPost('First post', 'Ada Lovelace');
        createPost('Second post', 'Grace Hopper');

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('author_name')->relation('user', 'name')->searchable(),
            ])
            ->handle(datatableRequest('Hopper'));

        expect($result->paginator->total())->toBe(1);
        expect($result->paginator->first()->title)->toBe('Second post');
    });

    it('searches a relation column with a column specific search', function (): void {
        createPost('First post', 'Ada Lovelace');
        createPost('Second post', 'Grace Hopper');

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('author_name')->relation('user', 'name')->searchable(),
            ])
            ->handle(datatableRequest('', [], [
                new TooInfinity\InertiaDataTables\Searching\Search('author_name', 'Lovelace'),
            ]));

        expect($result->paginator->total())->toBe(1);
        expect($result->paginator->first()->title)->toBe('First post');
    });

    it('sorts a relation column with a correlated subquery', function (): void {
        createPost('First post', 'Zoe Adams');
        createPost('Second post', 'Ada Lovelace');

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('author_name')->relation('user', 'name')->sortable(),
            ])
            ->handle(datatableRequest('', [new Sort('author_name', 'asc')]));

        expect($result->paginator->first()->title)->toBe('Second post');
    });

    it('sorts a self-referencing relation with a separate table alias', function (): void {
        Schema::table('users', function ($table): void {
            $table->foreignId('manager_id')->nullable();
        });

        $manager1 = createUser(['name' => 'Bob Manager']);
        $manager2 = createUser(['name' => 'Alice Manager']);

        $user1 = createUser(['name' => 'Charlie User']);
        $user1->manager_id = $manager1->id;
        $user1->save();

        $user2 = createUser(['name' => 'David User']);
        $user2->manager_id = $manager2->id;
        $user2->save();

        $fixture = new class extends Illuminate\Database\Eloquent\Model
        {
            protected $table = 'users';

            public function manager(): Illuminate\Database\Eloquent\Relations\BelongsTo
            {
                return $this->belongsTo(self::class, 'manager_id');
            }
        };

        $result = DataTable::query($fixture::query()->whereIn('id', [$user1->id, $user2->id]))
            ->columns([
                Column::make('name'),
                Column::make('manager_name')->relation('manager', 'name')->sortable(),
            ])
            ->handle(datatableRequest('', [new Sort('manager_name', 'asc')]));

        expect($result->paginator->first()->name)->toBe('David User');
    });

    it('preserves relationship constraints when building the sort query', function (): void {
        $author1 = createUser(['name' => 'Author One']);
        $author2 = createUser(['name' => 'Author Two']);

        $author1->posts()->create(['title' => 'Alpha Draft', 'body' => '...', 'status' => 'draft']);
        $author1->posts()->create(['title' => 'Zulu Published', 'body' => '...', 'status' => 'published']);

        $author2->posts()->create(['title' => 'Bravo Published', 'body' => '...', 'status' => 'published']);

        $fixture = new class extends Illuminate\Database\Eloquent\Model
        {
            protected $table = 'users';

            public function publishedPost(): Illuminate\Database\Eloquent\Relations\HasOne
            {
                return $this->hasOne(Post::class, 'user_id')->where('status', 'published');
            }
        };

        $result = DataTable::query($fixture::query()->whereIn('id', [$author1->id, $author2->id]))
            ->columns([
                Column::make('name'),
                Column::make('published_title')->relation('publishedPost', 'title')->sortable(),
            ])
            ->handle(datatableRequest('', [new Sort('published_title', 'asc')]));

        expect($result->paginator->first()->name)->toBe('Author Two');
    });

    it('filters a relation column', function (): void {
        createPost('First post', 'Ada Lovelace');
        createPost('Second post', 'Grace Hopper');

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('author_name')->relation('user', 'name')->filterable(),
            ])
            ->handle(datatableRequest('', [], [], [
                new TooInfinity\InertiaDataTables\Filtering\Filter('author_name', 'Grace Hopper'),
            ]));

        expect($result->paginator->total())->toBe(1);
        expect($result->paginator->first()->title)->toBe('Second post');
    });

    it('rejects a relation column on a query builder', function (): void {
        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query(DB::table('posts'))
            ->columns([
                Column::make('author_name')->relation('user', 'name')->searchable(),
            ])
            ->handle(datatableRequest('Ada')))
            ->toThrow(InvalidColumnException::class, 'requires an Eloquent query');
    });

    it('rejects an unknown relationship before executing DataTable queries', function (): void {
        assertInvalidRelationRejectedBeforeDataTableQueries(Post::query(), 'missing');
    });

    it('rejects has many relationships before executing DataTable queries', function (): void {
        assertInvalidRelationRejectedBeforeDataTableQueries(
            User::query(),
            'posts',
            'Only belongs to and has one relationships are supported.',
        );
    });

    it('rejects morph to relationships before executing DataTable queries', function (): void {
        $model = new class extends Illuminate\Database\Eloquent\Model
        {
            protected $table = 'posts';

            public function commentable(): Illuminate\Database\Eloquent\Relations\MorphTo
            {
                return $this->morphTo();
            }
        };

        assertInvalidRelationRejectedBeforeDataTableQueries(
            $model->newQuery(),
            'commentable',
            'Only belongs to and has one relationships are supported.',
        );
    });

    it('rejects belongs to many relationships before executing DataTable queries', function (): void {
        $model = new class extends Illuminate\Database\Eloquent\Model
        {
            protected $table = 'posts';

            public function relatedUsers(): Illuminate\Database\Eloquent\Relations\BelongsToMany
            {
                return $this->belongsToMany(User::class, 'post_user');
            }
        };

        assertInvalidRelationRejectedBeforeDataTableQueries(
            $model->newQuery(),
            'relatedUsers',
            'Only belongs to and has one relationships are supported.',
        );
    });

    it('rejects private relationship methods before executing DataTable queries', function (): void {
        $model = new class extends Illuminate\Database\Eloquent\Model
        {
            protected $table = 'posts';

            private function hiddenRelation(): Illuminate\Database\Eloquent\Relations\BelongsTo
            {
                return $this->belongsTo(User::class);
            }
        };

        assertInvalidRelationRejectedBeforeDataTableQueries($model->newQuery(), 'hiddenRelation');
    });

    it('rejects protected relationship methods before executing DataTable queries', function (): void {
        $model = new class extends Illuminate\Database\Eloquent\Model
        {
            protected $table = 'posts';

            protected function hiddenRelation(): Illuminate\Database\Eloquent\Relations\BelongsTo
            {
                return $this->belongsTo(User::class);
            }
        };

        assertInvalidRelationRejectedBeforeDataTableQueries($model->newQuery(), 'hiddenRelation');
    });

    it('rejects public methods that do not return a relationship before executing DataTable queries', function (): void {
        $model = new class extends Illuminate\Database\Eloquent\Model
        {
            protected $table = 'posts';

            public function notARelation(): string
            {
                return 'not a relationship';
            }
        };

        assertInvalidRelationRejectedBeforeDataTableQueries($model->newQuery(), 'notARelation');
    });

    it('propagates exceptions thrown by relationship methods', function (): void {
        $model = new class extends Illuminate\Database\Eloquent\Model
        {
            protected $table = 'posts';

            public function brokenRelation(): Illuminate\Database\Eloquent\Relations\BelongsTo
            {
                throw new RuntimeException('Relationship setup failed.');
            }
        };

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query($model->newQuery())
            ->columns([
                Column::make('relation_value')->relation('brokenRelation', 'name'),
            ])
            ->handle(datatableRequest()))
            ->toThrow(RuntimeException::class, 'Relationship setup failed.');
    });

    it('propagates TypeErrors thrown inside relationship methods', function (): void {
        $model = new class extends Illuminate\Database\Eloquent\Model
        {
            protected $table = 'posts';

            public function brokenRelation(): Illuminate\Database\Eloquent\Relations\BelongsTo
            {
                $this->requiresString([]);

                return $this->belongsTo(User::class);
            }

            private function requiresString(string $value): void
            {
                if ($value === 'trigger') {
                    throw new RuntimeException('Unexpected value.');
                }
            }
        };

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query($model->newQuery())
            ->columns([
                Column::make('relation_value')->relation('brokenRelation', 'name'),
            ])
            ->handle(datatableRequest()))
            ->toThrow(TypeError::class);
    });

    it('propagates TypeErrors from invalid declared relationship return types', function (): void {
        $model = new class extends Illuminate\Database\Eloquent\Model
        {
            protected $table = 'posts';

            public function invalidReturnType(): Illuminate\Database\Eloquent\Relations\BelongsTo
            {
                return 'not a relationship';
            }
        };

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query($model->newQuery())
            ->columns([
                Column::make('relation_value')->relation('invalidReturnType', 'name'),
            ])
            ->handle(datatableRequest()))
            ->toThrow(TypeError::class);
    });

    it('rejects relationship methods that require arguments before executing DataTable queries', function (): void {
        $model = new class extends Illuminate\Database\Eloquent\Model
        {
            protected $table = 'posts';

            public function argumentRequired(string $required): Illuminate\Database\Eloquent\Relations\BelongsTo
            {
                return $this->belongsTo(User::class, $required);
            }
        };

        assertInvalidRelationRejectedBeforeDataTableQueries($model->newQuery(), 'argumentRequired');
    });
});

describe('Column API: computed columns', function (): void {
    it('exposes a computed value under the column key', function (): void {
        createPost('First post', 'Ada Lovelace', 'published');

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('summary')->value(fn (Post $post): string => $post->title.' ('.$post->status.')'),
            ])
            ->handle(datatableRequest());

        $row = $result->toArray()['data'][0];

        expect($row->summary)->toBe('First post (published)');
    });

    it('exposes a computed value with the query builder', function (): void {
        createPost('First post', 'Ada Lovelace', 'published');

        $result = DataTable::query(DB::table('posts'))
            ->columns([
                Column::make('title'),
                Column::make('summary')->value(fn (object $row): string => $row->title.' ('.$row->status.')'),
            ])
            ->handle(datatableRequest());

        $row = $result->toArray()['data'][0];

        expect($row->summary)->toBe('First post (published)');
    });

    it('searches a computed column with a custom callback', function (): void {
        createPost('Alpha', 'Ada Lovelace');
        createPost('Beta', 'Grace Hopper');

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('title_length')
                    ->searchable()
                    ->searchUsing(fn (EloquentBuilder $query, string $term): EloquentBuilder => $query->whereRaw('LENGTH(title) = ?', [(int) $term]))
                    ->value(fn (Post $post): int => strlen($post->title)),
            ])
            ->handle(datatableRequest('5'));

        expect($result->paginator->total())->toBe(1);
        expect($result->paginator->first()->title)->toBe('Alpha');
    });

    it('sorts a computed column with a custom callback', function (): void {
        createPost('A', 'Ada Lovelace');
        createPost('BBBB', 'Grace Hopper');

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('title_length')
                    ->sortable()
                    ->sortUsing(fn (EloquentBuilder $query, string $direction): EloquentBuilder => $query->orderByRaw('LENGTH(title) '.$direction))
                    ->value(fn (Post $post): int => strlen($post->title)),
            ])
            ->handle(datatableRequest('', [new Sort('title_length', 'asc')]));

        expect($result->paginator->first()->title)->toBe('A');
    });

    it('filters a computed column with a custom callback', function (): void {
        createPost('Alpha', 'Ada Lovelace');
        createPost('Beta', 'Grace Hopper');

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('title_length')
                    ->filterable()
                    ->filterUsing(fn (EloquentBuilder $query, mixed $value): EloquentBuilder => $query->whereRaw('LENGTH(title) = ?', [(int) $value]))
                    ->value(fn (Post $post): int => strlen($post->title)),
            ])
            ->handle(datatableRequest('', [], [], [
                new TooInfinity\InertiaDataTables\Filtering\Filter('title_length', '5'),
            ]));

        expect($result->paginator->total())->toBe(1);
        expect($result->paginator->first()->title)->toBe('Alpha');
    });

    it('filters a computed column with a custom callback on the query builder', function (): void {
        createPost('Alpha', 'Ada Lovelace');
        createPost('Beta', 'Grace Hopper');

        $result = DataTable::query(DB::table('posts'))
            ->columns([
                Column::make('title'),
                Column::make('title_length')
                    ->filterable()
                    ->filterUsing(fn (QueryBuilder $query, mixed $value): QueryBuilder => $query->whereRaw('LENGTH(title) = ?', [(int) $value]))
                    ->value(fn (object $row): int => strlen((string) $row->title)),
            ])
            ->handle(datatableRequest('', [], [], [
                new TooInfinity\InertiaDataTables\Filtering\Filter('title_length', '4'),
            ]));

        expect($result->paginator->total())->toBe(1);
        expect($result->paginator->first()->title)->toBe('Beta');
    });
});

describe('Column API: column validation', function (): void {
    it('still rejects unknown columns', function (): void {
        createPost('First post', 'Ada Lovelace');

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query(Post::query())
            ->columns([
                Column::make('title')->sortable(),
            ])
            ->handle(datatableRequest('', [new Sort('unknown', 'asc')])))
            ->toThrow(TooInfinity\InertiaDataTables\Exceptions\InvalidSortException::class);

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query(Post::query())
            ->columns([
                Column::make('title')->searchable(),
            ])
            ->handle(datatableRequest('', [], [
                new TooInfinity\InertiaDataTables\Searching\Search('unknown', 'value'),
            ])))
            ->toThrow(InvalidColumnException::class);

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query(Post::query())
            ->columns([
                Column::make('title')->filterable(),
            ])
            ->handle(datatableRequest('', [], [], [
                new TooInfinity\InertiaDataTables\Filtering\Filter('unknown', 'value'),
            ])))
            ->toThrow(TooInfinity\InertiaDataTables\Exceptions\InvalidFilterException::class);
    });

    it('does not expose attributes that are not declared', function (): void {
        createPost('First post', 'Ada Lovelace');

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('author_name')->relation('user', 'name'),
            ])
            ->handle(datatableRequest());

        $row = $result->toArray()['data'][0];

        expect($row)->not->toHaveProperty('body');
        expect($row)->not->toHaveProperty('user_id');
    });

    it('keeps computed values when every attribute is exposed', function (): void {
        createPost('First post', 'Ada Lovelace');

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('summary')->value(fn (Post $post): string => $post->title.' ('.$post->status.')'),
            ])
            ->exposeAll()
            ->handle(datatableRequest());

        $row = $result->toArray()['data'][0];

        expect($row->summary)->toBe('First post (draft)');
        expect($row->body)->toBe('Body of First post');
    });

    it('exposes hidden relation columns in the response data', function (): void {
        createPost('First post', 'Ada Lovelace');

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('author_name')->relation('user', 'name')->hidden(),
            ])
            ->handle(datatableRequest());

        $row = $result->toArray()['data'][0];

        expect($row->author_name)->toBe('Ada Lovelace');
        expect($result->columns[1]['hidden'])->toBeTrue();
    });

    it('sorts by a relation column with the default sort', function (): void {
        createPost('First post', 'Zoe Adams');
        createPost('Second post', 'Ada Lovelace');

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('author_name')->relation('user', 'name')->sortable(),
            ])
            ->defaultSort('author_name', 'asc')
            ->handle(datatableRequest());

        expect($result->paginator->first()->title)->toBe('Second post');
    });

    it('sorts by a database field with the default sort', function (): void {
        createPost('First post', 'Zoe Adams');
        createPost('Second post', 'Ada Lovelace');

        $result = DataTable::query(
            Post::query()->leftJoin('users', 'users.id', 'posts.user_id')
        )
            ->columns([
                Column::make('title'),
                Column::make('author_name')->field('users.name')->sortable(),
            ])
            ->defaultSort('author_name', 'asc')
            ->handle(datatableRequest());

        expect($result->paginator->first()->title)->toBe('Second post');
    });
});

describe('Column API: duplicate identifiers', function (): void {
    it('rejects two columns with the same identifier', function (): void {
        createPost('First post', 'Ada Lovelace', 'published');

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('title'),
            ])
            ->handle(datatableRequest()))
            ->toThrow(DuplicateColumnException::class, 'title');
    });

    it('rejects the same identifier with a different label', function (): void {
        createPost('First post', 'Ada Lovelace', 'published');

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('title')->label('Different label'),
            ])
            ->handle(datatableRequest()))
            ->toThrow(DuplicateColumnException::class, 'title');
    });

    it('rejects the same identifier with different visibility', function (): void {
        createPost('First post', 'Ada Lovelace', 'published');

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('title')->hidden(),
            ])
            ->handle(datatableRequest()))
            ->toThrow(DuplicateColumnException::class, 'title');
    });

    it('rejects the same identifier with different sorting capability', function (): void {
        createPost('First post', 'Ada Lovelace', 'published');

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('title')->sortable(),
            ])
            ->handle(datatableRequest()))
            ->toThrow(DuplicateColumnException::class, 'title');
    });

    it('rejects deterministically when three declarations contain a duplicate', function (): void {
        createPost('First post', 'Ada Lovelace', 'published');

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('status'),
                Column::make('title'),
            ])
            ->handle(datatableRequest()))
            ->toThrow(DuplicateColumnException::class, 'title');
    });

    it('accepts multiple unique columns', function (): void {
        createPost('First post', 'Ada Lovelace', 'published');

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('status'),
            ])
            ->handle(datatableRequest());

        expect($result->paginator->total())->toBe(1);
        expect($result->paginator->first()->title)->toBe('First post');
    });

    it('accepts unique columns with different capabilities', function (): void {
        createPost('First post', 'Ada Lovelace', 'published');

        $result = DataTable::query(Post::query())
            ->columns([
                Column::make('title')->searchable()->sortable(),
                Column::make('status')->filterable()->hidden(),
            ])
            ->handle(datatableRequest());

        expect($result->paginator->total())->toBe(1);
        expect($result->columns[0]['name'])->toBe('title');
        expect($result->columns[1]['name'])->toBe('status');
    });

    it('rejects duplicate identifiers with the query builder', function (): void {
        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query(DB::table('posts'))
            ->columns([
                Column::make('title'),
                Column::make('title'),
            ])
            ->handle(datatableRequest()))
            ->toThrow(DuplicateColumnException::class, 'title');
    });

    it('rejects duplicate configuration before the database query executes', function (): void {
        createPost('First post', 'Ada Lovelace', 'published');

        $executed = [];
        DB::listen(function () use (&$executed): void {
            $executed[] = 1;
        });

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('title'),
            ])
            ->handle(datatableRequest()))
            ->toThrow(DuplicateColumnException::class);

        expect($executed)->toBeEmpty();
    });

    it('rejects duplicates regardless of defaultSort configured before columns', function (): void {
        createPost('First post', 'Ada Lovelace', 'published');

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query(Post::query())
            ->defaultSort('title')
            ->columns([
                Column::make('title')->sortable(),
                Column::make('title'),
            ])
            ->handle(datatableRequest()))
            ->toThrow(DuplicateColumnException::class, 'title');
    });

    it('rejects duplicates regardless of defaultSort configured after columns', function (): void {
        createPost('First post', 'Ada Lovelace', 'published');

        expect(fn (): TooInfinity\InertiaDataTables\DataTableResult => DataTable::query(Post::query())
            ->columns([
                Column::make('title'),
                Column::make('title')->sortable(),
            ])
            ->defaultSort('title')
            ->handle(datatableRequest()))
            ->toThrow(DuplicateColumnException::class, 'title');
    });
});
