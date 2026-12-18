---
layout: page
title: Laravel backend
---


## With Eloquent Builder

```php
use TooInfinity\LaravelDataTable\Column;
use TooInfinity\LaravelDataTable\DataTable;

public function index()
{
    $users = DataTable::query(User::query())
        ->columns([
            Column::make('name')
                ->label('Name')
                ->searchable()
                ->sortable(),

            Column::make('email')
                ->label('Email')
                ->searchable()
                ->sortable(),

            Column::make('status')
                ->label('Status')
                ->filterable()
                ->sortable(),

            Column::make('created_at')
                ->label('Created')
                ->sortable(),
        ])
        ->responseKey('id')
        ->defaultSort('created_at', 'desc')
        ->handle();

    return inertia('Users/Index', [
        'users' => $users,
    ]);
}
```

## Processing without the response payload

Use `process()` when another integration needs the shared query semantics and safely projected records without the existing frontend payload. It requires an explicit `DataTableRequest` and does not resolve the current HTTP request:

```php
use TooInfinity\LaravelDataTable\DataTableRequest;

$processed = DataTable::query(User::query())
    ->columns($columns)
    ->process(DataTableRequest::fromRequest(request()));

$records = $processed->records();
$pagination = $processed->pagination();
```

`records()` applies the same declared-column, response-key, computed-value, and relationship exposure rules as `handle()`. Integrations should use these projected records and the derived pagination metadata rather than accessing raw paginator records or implementing their own filtering, searching, sorting, relationship resolution, or pagination. `handle()` remains the compatibility path and continues returning the existing serializable frontend payload.

## With Query Builder

```php
use Illuminate\Support\Facades\DB;
use TooInfinity\LaravelDataTable\Column;
use TooInfinity\LaravelDataTable\DataTable;

public function index()
{
    $users = DataTable::query(DB::table('users'))
        ->columns([
            Column::make('name')->searchable()->sortable(),
            Column::make('email')->searchable()->sortable(),
            Column::make('status')->filterable()->sortable(),
            Column::make('created_at')->sortable(),
        ])
        ->responseKey('id')
        ->defaultSort('created_at', 'desc')
        ->handle();

    return inertia('Users/Index', [
        'users' => $users,
    ]);
}
```

## Column Options

```php
Column::make('name');                              // Basic column
Column::make('name')->label('Full Name');          // Custom label
Column::make('email')->searchable();               // Enable global search
Column::make('email')->sortable();                 // Enable sorting
Column::make('status')->filterable();              // Enable filtering (text input)
Column::make('status')->filterable()->filterType('select')->filterOptions([
    ['value' => 'active', 'label' => 'Active'],
    ['value' => 'inactive', 'label' => 'Inactive'],
]);                                                // Select dropdown filter (single value)
Column::make('status')->filterable()->filterType('multi_select')->filterOptions([
    ['value' => 'draft', 'label' => 'Draft'],
    ['value' => 'published', 'label' => 'Published'],
    ['value' => 'archived', 'label' => 'Archived'],
]);                                                // Multi-select dropdown filter (multiple values)
Column::make('status')->filterable()->filterEnum(PostStatus::class);            // Select options from a backed enum
Column::make('is_admin')->filterable()->filterType('boolean'); // Yes/No filter
Column::make('internal_id')->hidden();             // Hide from UI (but available in data)
Column::make('name');                              // Aligns left by default
Column::make('balance')->align('right');           // Align cells and header to the right
Column::make('status')->align('center');           // Align cells and header to the center
```

`->align()` accepts `left`, `center` or `right` and defaults to `left`. The alignment is applied to both the column header and its data cells. Older responses without an `align` property remain left-aligned.

## Conditional Configuration

`DataTable` and `Column` use Laravel's native `Illuminate\Support\Traits\Conditionable` trait, so you can configure them fluently based on a condition with `when()` and `unless()`. Both classes are immutable, so the callback must return the newly configured instance.

```php
$users = DataTable::query(User::query())
    ->columns([
        Column::make('name')->searchable()->sortable(),
        Column::make('email')->searchable()->sortable(),
    ])
    ->when(
        $isAdmin,
        fn (DataTable $table) => $table->perPage(50)->responseKey('id'),
    )
    ->handle();
```

```php
Column::make('email')
    ->when(
        $isAdmin,
        fn (Column $column) => $column->searchable()->sortable(),
    )
    ->when(
        $hideEmail,
        fn (Column $column) => $column->hidden(),
    );
```

- `when($condition, $callback)` applies `$callback` when the condition is truthy.
- `unless($condition, $callback)` applies `$callback` when the condition is falsy.
- An optional third `$default` callback runs when the condition does not match.
- When the condition does not match (and no default is given), the original instance is returned unchanged.
- The original instance is never mutated by the package's configuration methods. When a callback returns a newly configured instance, that instance is returned by the conditional.

## Relation, Aliased and Computed Columns

A column name is both the response key and the database column identifier. When
they differ, map a database column with `->field()`, read the value from a
relationship with `->relation()` or compute the value with `->value()`.

### `->field()` — map a database column

`->field()` maps a database column identifier string to the response key.
Qualified identifiers such as `users.name` are supported. You can also use
`users.name as author_name`, with the alias matching the response key. These
are column identifiers, not arbitrary SQL expressions: `CONCAT(...)` and
similar expressions are not supported by `->field()`.

The field is selected for the response and used for built-in search, sorting and
filtering where applicable:

```php
$posts = DataTable::query(
    Post::query()->leftJoin('users', 'users.id', 'posts.user_id')
)
    ->columns([
        Column::make('title')->searchable()->sortable(),
        Column::make('author_name')->field('users.name')->searchable()->sortable(),
    ])
    ->handle();
```

The response row contains `author_name` with the joined value, while searching and
sorting happen on `users.name`. The join itself stays under your control, the
package never adds one for you.

### `->relation()` — a value from a relationship

`->relation()` reads the column value from an Eloquent relationship. The
relationship is searched with `whereHas()`, sorted with a correlated subquery and
the related attribute is exposed under the column name:

```php
$posts = DataTable::query(Post::query())
    ->columns([
        Column::make('title')->searchable()->sortable(),
        Column::make('author_name')->relation('user', 'name')->searchable()->sortable()->filterable(),
    ])
    ->handle();
```

- The relationship is eager loaded for the current page
- `belongsTo` and `hasOne` relationships are supported
- The related attribute defaults to the related key when no column is given
- Relationship columns require an Eloquent query, they are not available for the
  query builder

### `->value()` — a computed value

`->value()` computes the value of a column from the row:

```php
$posts = DataTable::query(Post::query())
    ->columns([
        Column::make('title')->sortable(),
        Column::make('summary')->value(fn (Post $post): string => $post->title.' ('.$post->status.')'),
    ])
    ->handle();
```

The computed value is added to the response under the column name. It is
computed from the row, not by the database, so `value()` alone does not provide
database-level searching, sorting or filtering. Use the corresponding
`searchUsing()`, `sortUsing()` or `filterUsing()` callback when that query
behavior is needed.

### Custom search, sort and filter callbacks

`->searchUsing()`, `->sortUsing()` and `->filterUsing()` take over the query
constraint of a column. The callback receives the query builder and the value it
should constrain:

```php
Column::make('title_length')
    ->searchable()
    ->searchUsing(fn (Builder $query, string $term, string $boolean): Builder => $query->whereRaw("title LIKE ? ESCAPE '!'", ["%{$term}%"], $boolean))
    ->sortable()
    ->sortUsing(fn (Builder $query, string $direction): Builder => $query->orderByRaw('LENGTH(title) '.$direction))
    ->filterable()
    ->filterUsing(fn (Builder $query, mixed $value): Builder => $query->whereRaw('LENGTH(title) = ?', [(int) $value]))
    ->value(fn (Post $post): int => strlen($post->title));
```

The example uses `LIKE`, whose case sensitivity depends on the driver and configuration. SQLite's default `LIKE` is case-insensitive for ASCII but does not provide equivalent case-insensitive matching for all Unicode characters. Common case-insensitive MySQL collations make `LIKE` case-insensitive, but the column's collation determines its behavior. PostgreSQL's `LIKE` is case-sensitive; use `ILIKE` when case-insensitive matching is required. The package's built-in search selects `ILIKE` on PostgreSQL via `likeOperator()`, so a custom callback that must match that behavior should choose `LIKE` or `ILIKE` based on the underlying connection (for example, by inspecting `$query->getConnection()`).

##### Escaping contract for `->searchUsing()`

The search callback receives the query builder, the LIKE-normalized search term
and the boolean operator (`and` or `or`) that has to be applied to the
constraint. The term is **already escaped once by the package** and must not be
escaped a second time:

- `!`  becomes `!!`
- `%`  becomes `!%`
- `_`  becomes `!_`
- `\`  becomes `!\`

The package uses `!` as the explicit SQL LIKE escape character, so callbacks
that build their own `LIKE` conditions must use the same escape character and an
explicit `ESCAPE '!'` clause (as shown above) to preserve the package's matching
semantics.

The callback does **not** receive raw request input. It receives the same
normalized term whether the search is triggered by the global search or by a
column-specific search, and the same normalized term is passed to callbacks that
use non-LIKE operations.

- The search callback receives the search term and the boolean operator (`and` or
  `or`) that has to be applied to the constraint
- The sort callback receives the validated sort direction (`asc` or `desc`)
- The filter callback receives the filter value
- The callback works on the given query builder, so the constraint is added to the
  table query

Unknown columns are still rejected, no matter which options a column declares.

Column identifiers must be unique within a DataTable. The column name is used as
the response key and to index the column in the table's registry, so declaring
the same identifier more than once would silently overwrite the earlier
declaration. Duplicate identifiers are therefore rejected during configuration
with `TooInfinity\LaravelDataTable\Exceptions\DuplicateColumnException`, which
identifies the conflicting identifier. Duplicates are never silently renamed,
merged, or replaced.

```php
// Invalid: "title" is declared twice.
Column::make('title'),
Column::make('title')->sortable(),

// Valid: each identifier appears once.
Column::make('title')->sortable(),
Column::make('status')->filterable(),
```

## Per-page Defaults

Use `->perPage(15)` to set the table's default page size:

```php
$users = DataTable::query(User::query())
    ->columns([
        Column::make('name')->sortable(),
    ])
    ->perPage(15)
    ->handle();
```

The default applies when the request does not include a `per_page` parameter. A client-supplied `per_page` takes precedence, allowing the user to choose another page size. Table-level and client-supplied values are capped at `max_per_page`; the configured `default_per_page` must itself be a positive integer no greater than that maximum.

The effective page size is returned in both `query.per_page` and `meta.per_page`, so the frontend always reflects the number of rows actually loaded. The effective value is also included in `config.per_page_options`. Configured page sizes must be positive integers no greater than `max_per_page`; invalid pagination configuration throws an `InvalidArgumentException`. Valid options are deduplicated and sorted before being returned.

## Stable Pagination

Sorting by a column with duplicate values does not define a stable order, so rows can
appear on two pages or on none. The package therefore appends a unique tiebreaker to
the generated `ORDER BY`:

- Eloquent queries are ordered by the model's primary key, qualified with the table or
  alias of the query (`users.id`).
- Query Builder queries are ordered by `id`, qualified with the table or alias when the
  query joins other tables.

The tiebreaker is skipped when it is already part of the requested sort, and when the
query shape cannot reference a row key safely:

- Distinct queries are ordered by the projected key, its alias, or the base table
  wildcard. Projections that omit the key keep their original order.
- Grouped queries are ordered by their grouping columns, or by the projected alias of a
  grouping column in distinct queries.
- Union queries are ordered by the projected row key of the union output.
- Aggregate-only queries, which do not represent rows, keep their original order.
- Query Builder sources without an `id` column keep their original order, because the
  ordering term would fail for tables without that column.

## Response Data Exposure

By default, each response row contains only the attributes declared in `columns()`. Undeclared attributes are removed from Eloquent and Query Builder results before the payload is returned, even when the underlying query uses `select *`.

Declare every attribute the frontend needs. To include a row key such as `id` without declaring it as a visible table column, use `->responseKey('id')`:

```php
$users = DataTable::query(User::query())
    ->columns([
        Column::make('name')->sortable(),
        Column::make('email')->sortable(),
    ])
    ->responseKey('id')
    ->handle();
```

Use `->exposeAll()` only when the response intentionally needs every selected attribute:

```php
$users = DataTable::query(User::query())
    ->columns([
        Column::make('name')->sortable(),
    ])
    ->exposeAll()
    ->handle();
```

> **Warning:** `->exposeAll()` restores the legacy behavior and can disclose undeclared attributes. Prefer declaring the required fields or configuring a single response key.

## Schema Metadata Cache

The package caches database column listings in memory per connection. This avoids
repeating schema lookups during normal operation. Long-running workers such as
Octane and queue workers can retain those results after a schema change, and the
package cannot detect external schema changes automatically. Clear cached metadata
after changing a schema at runtime:

```php
use Illuminate\Support\Facades\DB;
use TooInfinity\LaravelDataTable\Processing\TableColumns;

// Clear metadata for the default connection.
app(TableColumns::class)->clear(DB::connection());

// Or clear metadata for every connection.
app(TableColumns::class)->clear();
```

The next lookup inspects the database schema again.

## Hidden Columns

The `->hidden()` option marks a column as hidden in the **UI only**. It does **not** restrict API access:

- Hidden columns are still included in the response data when they are declared
- Hidden columns can still be searched, sorted, and filtered if their capabilities are enabled
- The `hidden` flag is a UI hint for the frontend to not display the column by default
- For true security restrictions, do not declare sensitive columns in `columns()`

## Filter Types

| Type | Description | UI Control |
|------|-------------|------------|
| `text` (default) | Scalar values use exact equality by default; `*` acts as a wildcard (`Al*` matches `Alice`), while `null` / `NULL` matches database `NULL` and `not_null` / `NOT_NULL` matches non-`NULL` values. Array filters use `whereIn`, so these strings are matched literally. | Text input |
| `select` | Predefined options, single value | Checkbox list |
| `multi_select` | Predefined options, multiple values | Checkbox list (multiple selections) |
| `boolean` | True/false values | Yes/No checkboxes |

Use the `ColumnFilterType` enum for type-safe configuration; string values remain
supported for backward compatibility:

```php
use TooInfinity\LaravelDataTable\ColumnFilterType;

Column::make('status')->filterType(ColumnFilterType::MultiSelect);
```

### `->filterEnum()` — Backed enum select options

When an Eloquent attribute is cast to a PHP `BackedEnum`, use `->filterEnum()`
to derive the select options from the enum cases instead of writing them out
manually. Each case's actual backed value (string or integer) is preserved as
the filter value:

```php
enum PostStatus: string {
    case Draft = 'draft';
    case Published = 'published';
    case Archived = 'archived';
}

Column::make('status')
    ->filterable()
    ->filterEnum(PostStatus::class);
```

This produces:

```json
[
    { "value": "draft", "label": "Draft" },
    { "value": "published", "label": "Published" },
    { "value": "archived", "label": "Archived" }
]
```

Default labels are derived from the case name (`DRAFT` → `Draft`,
`IN_REVIEW` → `In Review`). Labels can be overridden with a backed value =>
label map:

```php
->filterEnum(PostStatus::class, ['draft' => 'Brouillon'])
```

or a label resolver receiving the enum case:

```php
->filterEnum(PostStatus::class, null, fn (PostStatus $case) => __($case->name));
```

Submitted filter values are validated against the enum's backed values, so a
value that is not a valid enum case is rejected with a validation error. The
existing `->filterOptions()` API remains fully supported and backward compatible.

Integer-backed enums are supported too, with integer values preserved in the
JSON response:

```php
enum PostPriority: int {
    case Low = 1;
    case Medium = 2;
    case High = 3;
}

Column::make('priority')->filterable()->filterEnum(PostPriority::class);
```

**TypeScript / Wayfinder interoperability.** The `filter_options` type accepts
`value: string | number`, so integer-backed enum values come through as numbers.
The same application enum can be consumed in TypeScript when Laravel Wayfinder
is installed (Wayfinder can generate a TypeScript representation of the enum),
but this package does not depend on Wayfinder — it only serializes the backed
values through its existing `filter_options` response contract.

### `select` vs `multi_select`

Both `select` and `multi_select` render predefined options as a checkbox list,
but they differ in how many values can be active at once:

| | `select` | `multi_select` |
|---|---|---|
| Values | One (normal UI flow) | Zero, one, or many |
| SQL constraint | `WHERE column = ?` | `WHERE column IN (?, ?, ...)` |
| Empty selection | No active filter | No active filter |
| Query string | `filters[status]=active` (arrays also supported) | `filters[status][]=draft&filters[status][]=published` |

Use `select` when only one option should apply. Use `multi_select` when the
user should be able to combine several configured options. Selecting an option
in a `multi_select` filter adds it to the current selection; deselecting removes
only that option. An empty `multi_select` selection applies no constraint.

Submitted `multi_select` values are validated against `filter_options`, must be
a flat array of scalars, are deduplicated, and are subject to the same maximum
array size as other filter values. Duplicate values are normalized without
changing the filtering result.

## Request Parameters

The DataTable accepts these query parameters:

| Parameter | Description |
|-----------|-------------|
| `page` | Current page number |
| `per_page` | Items per page (overrides the table's `->perPage()` default; max: `max_per_page` config) |
| `search` | Global search across searchable columns |
| `sort` | Sort columns (e.g., `name,-created_at`) |
| `filters` | Column filters (e.g., `filters[status]=active`) |
| `searches` | Column-specific search (e.g., `searches[name]=john`) |

## Multiple DataTables on One Page

Give each independently stateful table the same stable `queryKey` in the PHP
builder and React component. The key scopes the existing query parameters; it
does not change an endpoint or introduce separate client-side state.

```php
$users = DataTable::query(User::query())
    ->columns($userColumns)
    ->queryKey('users')
    ->handle();

$orders = DataTable::query(Order::query())
    ->columns($orderColumns)
    ->queryKey('orders')
    ->handle();

return Inertia::render('dashboard', [
    'users' => $users,
    'orders' => $orders,
]);
```

```tsx
export default function Dashboard({
    users,
    orders,
}: {
    users: DataTableResponse<User>;
    orders: DataTableResponse<Order>;
}) {
    return (
        <>
            <DataTable data={users} dataPropName="users" queryKey="users" />
            <DataTable data={orders} dataPropName="orders" queryKey="orders" />
        </>
    );
}
```

The URL uses bracket notation around the effective query names. For default
configuration it may look like
`?users[page]=2&users[search]=alice&orders[page]=3`; column searches and filters
are nested too, for example `users[searches][email]=example.com` and
`users[filters][status][]=active`. When `query.page` or another query name is
customized in `config/laravel-datatable.php`, that configured name is nested
under the namespace (for example `users[p]=2`); names are not hardcoded.

Keys must be unique for independently stateful tables on the same page. A
table without `queryKey` continues to use the existing flat parameters, so
existing single-table URLs remain unchanged. Keyed and unkeyed tables can
coexist. A key namespaces query state, not an endpoint: set the same key on the matching
backend builder and frontend component, and use a distinct key for each
independent table even when tables target different endpoints. On the backend,
`queryKey()` namespaces HTTP query parsing only. If you pass an explicit
`DataTableRequest` to `handle($request)`, that request is used unchanged; query
parameters in the namespace are not merged into or reparsed over it. Explicit
`url` values and `dataPropName` partial reloads continue to work as before.
