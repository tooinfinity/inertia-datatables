# Laravel DataTable

[![Tests](https://github.com/tooinfinity/laravel-datatable/actions/workflows/tests.yml/badge.svg)](https://github.com/tooinfinity/laravel-datatable/actions/workflows/tests.yml)
[![Latest Version on Packagist](https://img.shields.io/packagist/v/tooinfinity/laravel-datatable.svg?style=flat-square)](https://packagist.org/packages/tooinfinity/laravel-datatable)
[![Total Downloads](https://img.shields.io/packagist/dt/tooinfinity/laravel-datatable.svg?style=flat-square)](https://packagist.org/packages/tooinfinity/laravel-datatable)
[![License](https://img.shields.io/packagist/l/tooinfinity/laravel-datatable.svg?style=flat-square)](LICENSE.md)
[![CodSpeed](https://img.shields.io/endpoint?url=https://codspeed.io/badge.json)](https://app.codspeed.io/tooinfinity/laravel-datatable?utm_source=badge)

Server-side DataTables for Laravel + Inertia 3 with React 19, TanStack Table v9, and shadcn/ui.

## Frontend architecture

The root npm package is a private workspace coordinator. `packages/core` remains private; `packages/react` is configured for publication as `@tooinfinity/laravel-datatable-react`.

The frontend workspace is split by ownership:

- `packages/core/src/` owns the framework-neutral TypeScript response and column contracts. It has no framework or UI-library dependencies.
- `packages/react/src/` owns the current React components, hooks, TanStack integration, and React-specific types and tests.
- React source imports the shared contract through the root TypeScript alias `@/components/data-table/contracts`, which resolves to `packages/core/src/contracts.ts`. This keeps the registry output self-contained: shadcn installs that contract file with the component and does not require a private npm package. Consequently, React's separation from core is currently enforced by source ownership and the TypeScript alias, not by an npm workspace dependency; the core package entry point exists but React does not consume it through the workspace dependency graph.
- The root `registry.json` remains the shadcn registry source of truth and reads the React package sources directly. `public/r/` is generated distribution output, not another implementation.

The React npm build includes the framework-neutral contract declarations and bundles the local compatibility shims from the same source tree. Its public API is the package root (`@tooinfinity/laravel-datatable-react`); React, React DOM, Inertia React, and TanStack Table are consumer-provided peer dependencies. The registry path remains independent: shadcn installs copied source files and registry dependencies, which consumers own and can customize. The Laravel backend under `src/` remains separate from the frontend workspaces.

## Installation

The install commands use the renamed identities `tooinfinity/laravel-datatable` and `@tooinfinity/laravel-datatable-react`; they require the corresponding packages to be registered on Packagist and published to npm. The legacy Composer package remains indexed as `tooinfinity/inertia-datatables`; see the migration notes below.

### Upgrading from `tooinfinity/inertia-datatables`

This is a breaking package-identity change. Remove the old Composer package and install the renamed package:

```bash
composer remove tooinfinity/inertia-datatables
composer require tooinfinity/laravel-datatable
```

Update PHP imports from `TooInfinity\InertiaDataTables` to `TooInfinity\LaravelDataTable`. Rename `config/inertia-datatables.php` to `config/laravel-datatable.php` and migrate any application references to the new config key. For example:

```php
// Before
config('inertia-datatables.default_per_page');

// After
config('laravel-datatable.default_per_page');
```

The old namespace and config key are not supported as aliases or fallbacks. Do not install both Composer package names together.

If you use the React npm package, replace it with the renamed package:

```bash
npm uninstall @tooinfinity/inertia-datatables-react
npm install @tooinfinity/laravel-datatable-react
```

Also update Tailwind's `@source` path to the new package name. If you use the short shadcn command, rename the registry namespace in `components.json` from `@inertia-datatables` to `@laravel-datatable`; copied component source does not need to be reinstalled.

### Backend (Laravel)

```bash
composer require tooinfinity/laravel-datatable
```

Publish the configuration file:

```bash
php artisan vendor:publish --tag="laravel-datatable-config"
```

### Frontend (React + Inertia)

The frontend adapter supports two independent installation models. Choose npm for package-managed components, or the shadcn registry to receive editable source files.

#### npm package

Install the maintained package with its application-level peer dependencies:

```bash
npm install @tooinfinity/laravel-datatable-react react react-dom @inertiajs/react @tanstack/react-table @radix-ui/react-dropdown-menu
npm install --save-dev @types/react
```

Import the component and public types from the package root:

```tsx
import { DataTable, type DataTableResponse } from '@tooinfinity/laravel-datatable-react';
```

Supported peer versions are React/React DOM 19, Inertia React 3, TanStack Table 9, and Radix Dropdown Menu `^2.3.0`. The package ships ESM JavaScript and TypeScript declarations; it currently exposes only the package-root entry point. Its compatibility shims and shared core contract are included in the build, so npm consumers do not need a shadcn setup or a private workspace package. Components are package-managed and receive updates through npm releases.

The components use Tailwind utility classes. With Tailwind CSS v4, register the installed package as a source in your application stylesheet (adjust the relative path if the stylesheet is elsewhere):

```css
@import "tailwindcss";
@source "../node_modules/@tooinfinity/laravel-datatable-react";

@theme {
  --color-background: #ffffff;
  --color-foreground: #171717;
  --color-primary: #171717;
  --color-primary-foreground: #fafafa;
  --color-accent: #f5f5f5;
  --color-muted: #f5f5f5;
  --color-muted-foreground: #737373;
  --color-destructive: #dc2626;
}
```

The theme defines the semantic colors used by the components. Adjust these values to match your application. Without the source registration or these color tokens, Tailwind may omit component styles or the semantic color utilities.

#### shadcn registry

The registry copies editable component source files into your application (for Laravel projects, files are placed under `resources/js/components/`). To use the short command, add this registry namespace to your shadcn `components.json`:

```json
{
  "registries": {
    "@laravel-datatable": "https://raw.githubusercontent.com/tooinfinity/laravel-datatable/main/public/r/{name}.json"
  }
}
```

Then install the item:

```bash
npx shadcn@latest add @laravel-datatable/data-table
```

The configured URL follows the repository's default branch. For a reproducible version-pinned install, use the release tag's registry JSON URL directly instead (replace `v0.2.1` with the desired tag):

```bash
npx shadcn@latest add https://raw.githubusercontent.com/tooinfinity/laravel-datatable/v0.2.1/public/r/data-table.json
```

For local development, the generated artifact can also be installed from a checkout:

```bash
npx shadcn@latest add ./path/to/laravel-datatable/public/r/data-table.json
```

Registry installation requires a React + Inertia application and an initialized shadcn project with a valid `components.json`. It copies source into your project; you own and may customize those files independently. The CLI installs the registry's TanStack Table and Inertia dependencies and its declared shadcn primitives.

The registry item includes:

- `resources/js/components/data-table/index.ts`
- `resources/js/components/data-table/data-table.tsx`
- `resources/js/components/data-table/data-table-toolbar.tsx`
- `resources/js/components/data-table/data-table-pagination.tsx`
- `resources/js/components/data-table/data-table-column-header.tsx`
- `resources/js/components/data-table/data-table-column-visibility.tsx`
- `resources/js/components/data-table/data-table-empty.tsx`
- `resources/js/components/data-table/use-data-table.ts`
- `resources/js/components/data-table/types.ts`
- `resources/js/components/data-table/table-features.ts`
- `resources/js/components/data-table/cell-formatters.ts`
- `resources/js/components/ui/table.tsx`

Required shadcn primitives (automatically installed for the registry method):
- `button`
- `input`
- `dropdown-menu`
- `select`
- `checkbox`
- `table`
- `skeleton`

Registry npm dependencies (automatically installed for the registry method):
- `@tanstack/react-table@^9.3.1` (TanStack Table v9)
- `@inertiajs/react`

## Configuration

The package uses `config/laravel-datatable.php`:

```php
return [
    'default_per_page' => 25,
    'max_per_page' => 100,
    'handle_exceptions' => true,
    'per_page_options' => [10, 25, 50, 100],
    'search' => [
        'debounce' => 300,
    ],
    'query' => [
        'page' => 'page',
        'per_page' => 'per_page',
        'search' => 'search',
        'searches' => 'searches',
        'sort' => 'sort',
        'filters' => 'filters',
    ],
    'validation' => [
        'max_search_length' => 500,
        'max_filter_value_length' => 500,
        'max_sorts' => 10,
        'max_filters' => 20,
        'max_searches' => 20,
    ],
];
```

### Validation & Limits

The `validation` configuration protects your application against excessive payload sizes and Denial of Service (DoS) queries:

| Option | Default | Description |
|--------|---------|-------------|
| `max_search_length` | `500` | Maximum character length for global and column searches |
| `max_filter_value_length` | `500` | Maximum character length for individual filter values |
| `max_filter_values` | `20` | Maximum number of values in a multi-value filter array |
| `max_sorts` | `10` | Maximum number of sort columns permitted per request. Returned as `config.max_sorts` from the `QueryConfig` used to parse the request, and used by the frontend multi-sort limit (falls back to `10` for older responses). |
| `max_filters` | `20` | Maximum number of column filters permitted per request |
| `max_searches` | `20` | Maximum number of column-specific searches permitted per request |

### Exception Handling

Invalid client-supplied sort, filter, and search parameters are handled automatically; no application exception-handler wiring is required:

- JSON requests receive `422 Unprocessable Entity` with a `message` and an `errors.query` validation error bag.
- Inertia requests redirect back with the same validation error available under the `query` error key.
- These client errors are not reported to the application logger or error tracker by default.

Developer misconfiguration remains an exception. For example, an invalid `defaultSort()` column or direction still throws `InvalidSortException` and is handled by Laravel's normal exception reporting.

To opt out of the package's request handling, set `handle_exceptions` to `false` in `config/laravel-datatable.php`. Laravel will then use its default exception rendering and reporting behavior.

## Backend Usage

### With Eloquent Builder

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

### Processing without the response payload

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

### With Query Builder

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

### Column Options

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

### Conditional Configuration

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

### Relation, Aliased and Computed Columns

A column name is both the response key and the database column identifier. When
they differ, map a database column with `->field()`, read the value from a
relationship with `->relation()` or compute the value with `->value()`.

#### `->field()` — map a database column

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

#### `->relation()` — a value from a relationship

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

#### `->value()` — a computed value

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

#### Custom search, sort and filter callbacks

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

### Per-page Defaults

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

### Stable Pagination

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

### Response Data Exposure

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

### Schema Metadata Cache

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

### Hidden Columns

The `->hidden()` option marks a column as hidden in the **UI only**. It does **not** restrict API access:

- Hidden columns are still included in the response data when they are declared
- Hidden columns can still be searched, sorted, and filtered if their capabilities are enabled
- The `hidden` flag is a UI hint for the frontend to not display the column by default
- For true security restrictions, do not declare sensitive columns in `columns()`

### Filter Types

| Type | Description | UI Control |
|------|-------------|------------|
| `text` (default) | Free-text exact match | Text input |
| `select` | Predefined options, single value | Checkbox list |
| `multi_select` | Predefined options, multiple values | Checkbox list (multiple selections) |
| `boolean` | True/false values | Yes/No checkboxes |

Use the `ColumnFilterType` enum for type-safe configuration; string values remain
supported for backward compatibility:

```php
use TooInfinity\LaravelDataTable\ColumnFilterType;

Column::make('status')->filterType(ColumnFilterType::MultiSelect);
```

#### `->filterEnum()` — Backed enum select options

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

#### `select` vs `multi_select`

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

### Request Parameters

The DataTable accepts these query parameters:

| Parameter | Description |
|-----------|-------------|
| `page` | Current page number |
| `per_page` | Items per page (overrides the table's `->perPage()` default; max: `max_per_page` config) |
| `search` | Global search across searchable columns |
| `sort` | Sort columns (e.g., `name,-created_at`) |
| `filters` | Column filters (e.g., `filters[status]=active`) |
| `searches` | Column-specific search (e.g., `searches[name]=john`) |

### Multiple DataTables on One Page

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

## Frontend Usage

```tsx
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableResponse } from '@/components/data-table/types';

type User = {
    id: number;
    name: string;
    email: string;
    status: string;
    created_at: string;
};

export default function Index({ users }: { users: DataTableResponse<User> }) {
    return (
        <DataTable data={users} dataPropName="users" />
    );
}
```

> **Note:** The `@/` alias maps to `resources/js/` in Laravel projects. Components are installed to `resources/js/components/` via the shadcn registry. The registry components use the TanStack Table v9 `useTable` API with an explicit feature set.
>
> The registry also ships a barrel file, so the components and their types can be imported from `@/components/data-table` instead of the individual files.

The `dataPropName` prop specifies which Inertia page prop contains the DataTable result. This enables correct partial reloads when the table data changes. If omitted, it defaults to `'data'`.

### TypeScript Types

The package exports these types from `components/data-table/types.ts`:

```typescript
import type { RowData } from '@tanstack/react-table';

interface DataTableColumn<TData extends RowData = Record<string, unknown>> {
    name: string;
    label: string;
    sortable: boolean;
    searchable: boolean;
    filterable: boolean;
    hidden: boolean;
    filter_type?: 'text' | 'select' | 'boolean' | null;
    filter_options?: Array<{ value: string | number; label: string }>;
    cell?: (info: CellContext<DataTableFeatures, TData, unknown>) => ReactNode;
}

interface DataTableMeta {
    current_page: number;
    per_page: number;
    from: number | null;
    to: number | null;
    total: number;
    last_page: number;
}

interface DataTableQuery {
    page: number;
    per_page: number;
    search: string;
    sort: Array<{ column: string; direction: string }>;
    searches: Array<{ column: string; value: string }>;
    filters: Array<{ column: string; value: unknown }>;
}

interface DataTableConfig {
    debounce: number;
    max_sorts?: number;
    per_page_options: number[];
}

interface DataTableResponse<TData extends RowData = Record<string, unknown>> {
    data: TData[];
    meta: DataTableMeta;
    query: DataTableQuery;
    columns: DataTableColumn<TData>[];
    config: DataTableConfig;
}
```

### Hook Options

The `useDataTable` hook accepts the following options:

```typescript
interface DataTableOptions<TData extends RowData = Record<string, unknown>> {
    data: DataTableResponse<TData>;
    dataPropName?: string;  // Inertia prop name for partial reloads (default: 'data')
    queryKey?: string;      // Stable, unique URL query namespace
    columns?: DataTableColumnDef<TData>[];       // column definition overrides
    cells?: DataTableCellRenderers<TData>;       // cell renderers keyed by column name
    actions?: DataTableRowActions<TData>;        // trailing row actions cell
    visitOptions?: DataTableVisitOptions;        // options for the Inertia visit
    url?: string;                                 // explicit endpoint URL (e.g. Wayfinder `index.url()`)
    rowKey?: (row: TData, index: number) => string; // stable row id
}
```

The `url` option specifies an explicit endpoint URL for the DataTable visits.
When provided, the hook visits this URL instead of the current page's pathname.
Query parameters already present on the URL are preserved and merged
predictably with the DataTable query state (page, per-page, search, column
searches, filters and sorting). When omitted, the current page pathname is
used, keeping the existing behaviour unchanged.

The URL is resolved against the current origin (same-origin semantics): only
its pathname and query are used for the Inertia visit. Pass a path such as
`/users` or a same-origin absolute URL.

This makes it possible to target a Laravel Wayfinder generated route or
controller action without adding `laravel/wayfinder` or any Wayfinder npm
package as a dependency:

```tsx
import { index } from '@/routes/users';

<DataTable
    data={users}
    dataPropName="users"
    url={index.url()}
/>
```

Wayfinder `.url()` output works with both named routes and controller-action
routes. Existing query parameters on the configured URL are preserved unless
overridden by DataTable state, and Inertia partial reload options
(`only`, `preserveState`, `preserveScroll`, callbacks) continue to work.

The `dataPropName` option specifies which Inertia page prop contains the DataTable result. This enables correct partial reloads when the table data changes.

The `queryKey` option has the same meaning as the `DataTable` prop and must
match the backend builder. Leave it unset to retain the legacy flat query
parameters.

The hook returns the table instance, the current state, the handlers, and the loading and error state:

```typescript
const {
    table,
    state,
    handlePageChange,
    handlePerPageChange,
    handleSortChange,
    handleSearchChange,
    handleColumnSearchChange,
    handleFilterChange,
    perPageOptions,
    columnSearches,
    isLoading, // true while an Inertia visit is in flight
    error,     // validation errors of the last failed visit
} = useDataTable({ data: users, dataPropName: 'users' });
```

## Customizing the Table

Everything below is optional. Without any of these props the table renders exactly
as before, with the default cell formatter and without a loading state.

### Custom Cell Renderers

Use the `cells` prop to render a cell yourself. The renderer receives the TanStack
cell context, so the raw value is available through `getValue()`:

```tsx
import { DataTable } from '@/components/data-table/data-table';
import type { DataTableResponse } from '@/components/data-table/types';

type User = {
    id: number;
    name: string;
    status: string;
};

export default function Index({ users }: { users: DataTableResponse<User> }) {
    return (
        <DataTable
            data={users}
            dataPropName="users"
            cells={{
                status: ({ getValue }) => {
                    const status = String(getValue());

                    return (
                        <span
                            className={
                                status === 'active'
                                    ? 'rounded bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-800'
                                    : 'rounded bg-muted px-2 py-1 text-xs font-medium'
                            }
                        >
                            {status}
                        </span>
                    );
                },
                name: ({ getValue, row }) => (
                    <Link href={`/users/${row.original.id}`} className="font-medium underline">
                        {String(getValue())}
                    </Link>
                ),
            }}
        />
    );
}
```

### Row Actions

The `actions` prop adds a trailing cell to every row. The renderer receives the
row and its index:

```tsx
<DataTable
    data={users}
    dataPropName="users"
    actions={({ row }) => (
        <div className="flex items-center gap-2">
            <Link href={`/users/${row.id}/edit`}>Edit</Link>
            <button
                onClick={() => router.delete(`/users/${row.id}`)}
                className="text-destructive"
            >
                Delete
            </button>
        </div>
    )}
/>
```

The actions column is a client side column. It is never sortable, never
filterable, and it is not listed in the column visibility menu.

### Column Overrides

The `columns` prop accepts TanStack column definitions that are matched against
the server provided columns by their `id`. Everything that is not overridden
(header label, cell renderer, column meta) keeps the value of the server:

```tsx
<DataTable
    data={users}
    dataPropName="users"
    columns={[
        { id: 'name', header: 'Full name' },
        { id: 'created_at', enableSorting: false },
    ]}
/>
```

The server capabilities stay authoritative: an override may disable sorting,
searching, or filtering, but it cannot enable a capability the server does not
support. Overrides that do not match a server column are appended as client side
columns and behave like the actions column.

> **Note:** When both `cells` and `columns` define a cell renderer for the same
> column, the `columns` override wins.

### Slots

The `toolbar` prop renders extra content next to the search field, and the
`empty` prop replaces the empty state:

```tsx
<DataTable
    data={users}
    dataPropName="users"
    toolbar={<Button onClick={() => setShowFilters(true)}>Filters</Button>}
    empty={<p>No users matched your filters.</p>}
/>
```

### Row Keys and Row Clicks

The `rowKey` prop derives a stable row id from the row data, and `onRowClick`
is called with the clicked row:

```tsx
<DataTable
    data={users}
    dataPropName="users"
    rowKey={(user) => String(user.id)}
    onRowClick={(user) => router.visit(`/users/${user.id}`)}
/>
```

#### Row selection across pages

When row selection is enabled, the table assigns a stable id to every row so
selection does not collide across server-side pages (each page restarts its
local indexes at zero). Row ids are determined as follows:

1. If a `rowKey` callback is provided, its return value is used unchanged.
2. Otherwise, if the row has an `id` field (string or number), it is used with
   an `id:` namespace prefix (e.g. `id:42`).
3. Otherwise, a generation-scoped fallback id is generated
   (`fallback:<generation>:<page>:<rowIndex>`). The generation changes whenever
   the dataset is replaced, so selection cannot silently transfer to a different
   row at the same page/index after a search, filter, sort, or per-page change.
   Rows without a stable identifier should supply a `rowKey` for reliable
   selection across pages and dataset updates.

Selection persists across page changes and dataset updates when stable ids are
available. When rows lack stable ids and no `rowKey` is supplied, selection does
not carry over to other pages or after a dataset change (the fallback ids
change whenever the data changes).

Supply a `rowKey` whenever rows do not carry a stable `id`, or when you want to
control the identifier used for selection:

```tsx
<DataTable
    data={users}
    dataPropName="users"
    enableRowSelection
    onRowSelectionChange={(selection) => setSelection(selection)}
    rowKey={(user) => String(user.id)}
/>
```

## Loading and Error State

While an Inertia visit is in flight, the table marks itself as `aria-busy` and
renders skeleton rows instead of the stale rows. The number of skeleton rows can
be changed with the `skeletonRows` prop (default: `5`).

```tsx
<DataTable data={users} dataPropName="users" skeletonRows={3} />
```

The `onError` prop is called when the endpoint answers with validation errors.
Without a handler, Inertia shows its own error modal:

```tsx
<DataTable
    data={users}
    dataPropName="users"
    onError={(errors) => toast.error(Object.values(errors)[0])}
/>
```

A `4xx` or `5xx` response is reported through `visitOptions.onHttpException`, a
failed request through `visitOptions.onNetworkError`:

```tsx
<DataTable
    data={users}
    dataPropName="users"
    visitOptions={{
        onHttpException: (response) => toast.error(`Request failed with ${response.status}`),
    }}
/>
```

## Visit Options

The `visitOptions` prop is forwarded to the underlying Inertia `router.visit`
call:

```tsx
<DataTable
    data={users}
    dataPropName="users"
    visitOptions={{
        replace: true,
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        onStart: () => console.log('visit started'),
        onFinish: () => console.log('visit finished'),
    }}
/>
```

| Option | Description |
|--------|-------------|
| `replace` | Replace the current history entry instead of pushing a new one |
| `preserveScroll` | Keep the current scroll position (default: `true`) |
| `preserveState` | Keep the current component state (default: `true`) |
| `only` / `except` | Props that are requested or skipped on the partial reload |
| `headers` | Additional headers sent with the request |
| `showProgress` | Toggle the Inertia progress bar |
| `onStart` / `onFinish` / `onSuccess` | Lifecycle callbacks of the visit |
| `onError` | Called with the validation errors of a failed visit |
| `onHttpException` | Called when the endpoint answered with a 4xx or 5xx status |
| `onNetworkError` | Called when the request could not be sent at all |

Search, filter, and sort visits replace the current history entry by default, so
typing in the search field does not fill the browser history. Pagination pushes
a new entry, which keeps the back button working. Use `visitOptions.replace` to
change that behaviour for every visit.

> **Note:** When the `dataPropName` does not match any prop of the current
> Inertia page, the table logs a warning in development. A partial reload then
> cannot refresh the table.

## Security

The package implements strict allow-lists for both requests and response data:

- Only columns explicitly defined with `->searchable()`, `->sortable()`, or `->filterable()` can be used in requests. Malicious requests like `sort=users.password` or `filters[email]=admin@example.com` are rejected with clear validation errors instead of server errors.
- Response rows contain only declared columns by default. Undeclared database attributes are not serialized into the Inertia payload.
- `->responseKey('id')` explicitly permits one additional row attribute. `->exposeAll()` disables response projection and should only be used when all selected attributes are safe to disclose.
- Eloquent model `$hidden` and `$visible` attributes continue to apply. Query Builder results do not have model-level visibility rules, so declared columns must be reviewed carefully.

## Query/Response Contract

### Request Parameters (Client → Server)

| Parameter | Type | Description |
|-----------|------|-------------|
| `page` | `integer` | Current page number (min: 1) |
| `per_page` | `integer` | Items per page (min: 1, max: `max_per_page` config) |
| `search` | `string` | Global search across all searchable columns |
| `sort` | `string` | Comma-separated sort columns. Prefix with `-` for descending (e.g., `name,-created_at`) |
| `searches` | `object` | Column-specific search (e.g., `searches[name]=john&searches[email]=example`) |
| `filters` | `object` | Column filters (e.g., `filters[status]=active&filters[is_admin]=true` or `filters[status][]=active&filters[status][]=inactive` for multi-value) |

#### Filter Value Semantics

The built-in filter path interprets scalar (single-value) filter values as follows:

| Filter value | Behavior |
|--------------|----------|
| `null` / `NULL` | Matches database `NULL` values (`WHERE column IS NULL`). |
| `not_null` / `NOT_NULL` | Matches non-`NULL` values (`WHERE column IS NOT NULL`). |
| Any string containing `*` | Uses `*` as a wildcard in a SQL `LIKE` pattern. |
| `true` / `false` / `1` / `0` | Boolean exact match when the column opts in with `->filterType('boolean')`. |
| Other strings | Exact match `WHERE column = value`. |
| Array (e.g., `filters[status][]=a&filters[status][]=b`) | `WHERE column IN (a, b)` — multi-value filter, supported for all filterable columns; for `select` type, values are validated against `filter_options`. |

> **Note:** Array filters are limited by `max_filter_values` config (default: 20). Nested arrays are rejected. String values within arrays are truncated to `max_filter_value_length`.
>
> **Note:** In wildcard patterns, the other SQL `LIKE` metacharacters (`!`, `%`, `_`, and `\`) are escaped using `!` as the escape character.

> **Note:** The reserved-value and wildcard behavior applies only to scalar filters: `"null"` / `"NULL"` and `"not_null"` / `"NOT_NULL"` are operators, and `*` triggers wildcard matching, so these values cannot be matched literally through scalar built-in filtering. Array filters use `whereIn`, so members such as `"null"`, `"NULL"`, `"not_null"`, `"NOT_NULL"`, and `"*"` can be matched as literal values.
>
> **Note:** Scalar `select` values are validated against configured `filterOptions` before special handling; a listed sentinel still has its built-in meaning. `select` arrays with configured options validate each member against them before `whereIn` filtering.
>
> **Note:** Boolean values (`true`, `false`, `1`, `0`) are only coerced to booleans for columns that opt in with `->filterType('boolean')`. On every other filterable column they are treated as ordinary literal string values, so a string column can match the exact values `0`, `1`, `true` and `false`.

To match a reserved string or a literal asterisk instead, use `filterUsing()` to replace the built-in filtering for that column. The callback receives the query builder and filter value; this example applies an exact match for either Eloquent or Query Builder:

```php
use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Database\Query\Builder as QueryBuilder;

Column::make('status')
    ->filterable()
    ->filterUsing(function (EloquentBuilder|QueryBuilder $query, mixed $value): EloquentBuilder|QueryBuilder {
        return $query->where('status', $value);
    });
```

### Response Structure (Server → Client)

```json
{
  "data": [],
  "meta": {
    "current_page": 1,
    "per_page": 25,
    "from": null,
    "to": null,
    "total": 0,
    "last_page": 1
  },
  "query": {
    "page": 1,
    "per_page": 25,
    "search": "",
    "sort": [],
    "searches": [],
    "filters": []
  },
  "columns": [
    {
      "name": "name",
      "label": "Name",
      "searchable": true,
      "sortable": true,
      "filterable": false,
      "hidden": false,
      "filter_type": null,
      "filter_options": [],
      "align": "left"
    }
  ],
  "config": {
    "debounce": 300,
    "max_sorts": 10,
    "per_page_options": [10, 25, 50, 100],
    "query_keys": {
      "page": "page",
      "per_page": "per_page",
      "search": "search",
      "searches": "searches",
      "sort": "sort",
      "filters": "filters"
    }
  }
}
```

The `query` object reflects the effective table state. In particular, `query.per_page` always matches `meta.per_page`, and an applied `defaultSort()` is included in `query.sort` even when the client did not send a sort parameter.

Each item in `data` contains only the declared columns, plus optional attributes configured with `->responseKey()` or `->responseKeys()`. The `->exposeAll()` escape hatch restores the previous behavior of returning every selected attribute.

### Stable wire details

| Field | Type and nullability | Default / serialization |
|-------|----------------------|--------------------------|
| Request `page`, `per_page` | Scalar query values; normalized to integers | `1`, `25`; page is at least 1 and page size is clamped to `max_per_page` |
| Request `search` | String | `""`; trimmed and limited to `max_search_length` |
| Request `sort` | Comma-separated string; response query is `{ column: string, direction: "asc" \| "desc" }[]` | No sort entries; prefix a column with `-` for descending |
| Request `searches` | Keyed object; response query is `{ column: string, value: string }[]` | Empty or null values are omitted |
| Request `filters` | Keyed object; response query is `{ column: string, value: scalar \| scalar[] }[]` | Empty or null values are omitted; nested arrays are rejected |
| Response `data` | Array of row objects; individual property nullability follows the data | Contains declared columns and configured response keys only |
| Response `meta` | `current_page`, `per_page`, `total`, `last_page`: integers; `from`, `to`: integer or `null` | Empty results have `from` and `to` as `null`; `last_page` is at least 1 |
| Response `columns` | Array of `{ name: string, label: string, searchable: boolean, sortable: boolean, filterable: boolean, hidden: boolean, filter_type: string\|null, filter_options: object[], align: string }` | Backend always emits all fields; frontend keeps `filter_type`, `filter_options`, and `align` optional for older payloads |
| Response `config` | `debounce`, `max_sorts`: integers; `per_page_options`: integer array; `query_keys`: string map | Defaults: `300`, `10`, `[10, 25, 50, 100]`, and the standard query parameter names; frontend keeps `max_sorts` and `query_keys` optional for older payloads |

Missing or non-scalar pagination, global-search, and sort values use defaults. Invalid column capabilities and malformed nested filter arrays produce request validation errors (422 for JSON requests; redirects with a `query` error for session-backed Inertia requests). Scalar filter semantics are documented in [Filter Value Semantics](#filter-value-semantics).

The `query` object contains the effective normalized request state; for example, `query.per_page` matches `meta.per_page`, and an applied `defaultSort()` is included in `query.sort`. Row values preserve database nullability, while the generic frontend row type is supplied by the consumer.

The shared fixtures in `tests/Fixtures/contracts/` are the source of truth for representative request normalization, successful responses, and validation errors. Both test suites load these JSON files directly. When intentionally changing wire behavior, update the shared fixture once after confirming the public backend and frontend behavior, then run `composer test:contract` and `npm run test:contract`. Do not change a fixture merely to make one side pass; first investigate any conformance difference.

## Optional: Reusable UsersDataTable Component

For projects with multiple user tables, extract a reusable component:

```tsx
// resources/js/components/data-table/users-data-table.tsx
import { DataTable } from './data-table';
import type { DataTableResponse } from './types';

interface User {
    id: number;
    name: string;
    email: string;
    status: string;
    role: string;
    is_admin: boolean;
    created_at: string;
}

interface UsersDataTableProps {
    users: DataTableResponse<User>;
    onRowClick?: (user: User) => void;
}

export function UsersDataTable({ users, onRowClick }: UsersDataTableProps) {
    return (
        <DataTable
            data={users}
            dataPropName="users"
            cells={{
                status: ({ getValue }) => <StatusBadge status={String(getValue())} />,
            }}
            actions={({ row }) => (
                <Link href={`/users/${row.id}/edit`}>Edit</Link>
            )}
            rowKey={(user) => String(user.id)}
            onRowClick={onRowClick}
        />
    );
}
```

The customization props can be forwarded, so every table of the project shares
the same cell renderers and row actions.

```php
// In your controller
public function index()
{
    $users = DataTable::query(User::query())
        ->columns([
            Column::make('name')->searchable()->sortable(),
            Column::make('email')->searchable()->sortable(),
            Column::make('status')->filterable()->sortable(),
            Column::make('role')->filterable()->sortable(),
            Column::make('is_admin')->filterable()->filterType('boolean')->sortable(),
            Column::make('created_at')->sortable(),
        ])
        ->responseKey('id')
        ->defaultSort('created_at', 'desc')
        ->handle();

    return inertia('Users/Index', ['users' => $users]);
}
```

## Compatibility

| Laravel | PHP | Testbench | Status |
|---------|-----|-----------|--------|
| 12.x | 8.3+ | 10.x | ✅ Supported |
| 13.x | 8.3+ | 11.x | ✅ Supported |

### Databases

| Database | Status |
|----------|--------|
| SQLite | ✅ Supported |
| MySQL 8 | ✅ Supported |
| PostgreSQL 16 | ✅ Supported |

The package uses portable SQL constructs where possible, but search, filtering and sorting behavior is not necessarily identical across database drivers. Built-in global and column search use `ILIKE` on PostgreSQL and `LIKE` on SQLite and MySQL. The case sensitivity of `LIKE` depends on the database and its configuration; in MySQL, the column's collation affects it. SQLite's default `LIKE` is case-insensitive for ASCII but has limitations for Unicode characters. Identical case-insensitive matching across supported drivers, collations and Unicode characters is not guaranteed.

## Testing

```bash
composer test
composer test:contract
npm ci
npm run build
npm run lint
npm test
npm run test:contract
npm run test:compiler
```

The CI suite enforces **100% PHP statement (executable-line) coverage** for package source under `src/`. Coverage runs on the canonical PHP 8.4 / Laravel 13 CI job, and its HTML report is uploaded as the `php-statement-coverage` artifact. Coverage is not repeated across the full compatibility matrix. To generate the same report locally, enable PCOV or Xdebug and run:

```bash
composer test:coverage
```

### Databases

The test suite runs against SQLite by default. Point it at another driver with the standard Laravel environment variables:

```bash
DB_CONNECTION=mysql \
DB_HOST=127.0.0.1 \
DB_PORT=3306 \
DB_DATABASE=laravel_datatable \
DB_USERNAME=root \
DB_PASSWORD=secret \
composer test:unit
```

Use `DB_CONNECTION=pgsql` for PostgreSQL. CI runs the suite against all three drivers, and `tests/Integration/DialectTest.php` pins the behaviour that differs between them.

### Starter kit integration

The Testbench suite above is intentionally kept separate from starter-kit integration coverage: it proves the package works in isolation, but it cannot prove that the distributed frontend files install and compile against the real starter-kit toolchains.

End-to-end integration coverage for the official Laravel React starter kits (`nunomaduro/laravel-starter-kit-inertia-react` and `laravel/react-starter-kit`) runs in the [integration workflow](.github/workflows/integration.yml). Each job:

- pins and reports the upstream starter-kit commit under test,
- installs the package through Composer using the documented consumer command,
- installs the published `data-table` registry artifact from `public/r`,
- runs each kit's TypeScript, lint/format, production client build, and SSR build checks.

Source-level dependency compatibility alone is not described as end-to-end integration coverage; only the checks above count.

### Benchmarks

Performance is tracked with [CodSpeed](https://app.codspeed.io/tooinfinity/laravel-datatable) on every pull request and on `main` ([workflow](.github/workflows/codspeed.yml)).

- Frontend: `benchmarks/frontend/*.bench.tsx` render the `DataTable` component and format cell values with Vitest. Run them with `npm run bench`.
- Backend: `benchmarks/php/datatable.php` boots Testbench on an in-memory SQLite database and handles DataTable requests (default request, search + sort + filters, relation column). The scenarios are listed in `codspeed.yaml`. Run them with `composer bench`, which needs the [CodSpeed CLI](https://codspeed.io/docs/cli).

To measure the frontend benchmarks with CodSpeed locally, run `codspeed run -m simulation -- npm run bench`.

### Frontend version compatibility

The React npm package version is managed independently and is not synchronized automatically with Composer versions or Git tags. npm publishing is handled by the opt-in release workflow described below. Compatibility is tracked by the shared response contract, not by matching version numbers:

| React adapter release | Laravel package version | Compatibility |
| --- | --- | --- |
| `0.1.0` | `0.2.1` | Initial npm adapter release; supports the response contract provided by Laravel package 0.2.1. |

Update this table when a React adapter release changes its required backend contract. The registry artifacts committed at a release tag provide the matching source snapshot for that tag. The unpinned registry namespace resolves the default branch; use the tag-pinned JSON URL above when consumers need a reproducible registry version. Registry consumers manage copied source independently after installation.

### npm release publishing

The GitHub Actions `Publish npm package` workflow validates the npm tarball and a clean npm consumer, then validates and builds the shadcn registry and its clean consumer before publishing. Publishing uses npm trusted publishing (GitHub Actions OIDC); it does not require a stored npm token. The React adapter version is intentionally independent of the Composer release tag, so a published GitHub Release opts into npm publishing by including both markers in its release notes:

```html
<!-- npm-publish: true -->
<!-- npm-version: 0.1.0 -->
```

`npm-version` must exactly match `packages/react/package.json`. Releases without the opt-in marker do not publish to npm. To test the workflow without a release, run `Publish npm package` with **Run workflow**; this performs the package/registry consumer checks and `npm publish --dry-run` only.

Before enabling publishing, configure `@tooinfinity/laravel-datatable-react` on npm with a trusted publisher for this repository, the `publish-npm.yml` workflow, and the `npm` GitHub Actions environment. Configure required reviewers or another protection rule for that GitHub environment so publishing is explicitly approved. Publishing remains separate from ordinary pull-request CI.

### Registry artifacts

The root `registry.json` is the single source of truth for the shadcn registry. Its `data-table` item is sourced from `packages/core/src/` and `packages/react/src/`; the JSON files under `public/r` are generated artifacts and must not be edited manually.

Rebuild them after changing the manifest or any distributed source file:

```bash
npm ci
npm run registry:validate
npm run registry:build
```

CI rebuilds the registry and fails if `public/r` differs from the committed output.

## Changelog

Please see [CHANGELOG](CHANGELOG.md) for more information on what has changed recently.

## Contributing

Please review our [contributing guide](.github/CONTRIBUTING.md) to get started.

## Security Vulnerabilities

Please review [our security policy](.github/SECURITY.md) on how to report security vulnerabilities.

## Credits

- [TouwfiQ Meghlaoui](https://github.com/tooinfinity)
- [All Contributors](https://github.com/tooinfinity/laravel-datatable/graphs/contributors)

## License

Laravel DataTable is open-sourced software licensed under the [MIT license](LICENSE.md).
