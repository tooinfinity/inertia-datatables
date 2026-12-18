---
layout: page
title: Request and response contract
---


## Request Parameters (Client → Server)

| Parameter | Type | Description |
|-----------|------|-------------|
| `page` | `integer` | Current page number (min: 1) |
| `per_page` | `integer` | Items per page (min: 1, max: `max_per_page` config) |
| `search` | `string` | Global search across all searchable columns |
| `sort` | `string` | Comma-separated sort columns. Prefix with `-` for descending (e.g., `name,-created_at`) |
| `searches` | `object` | Column-specific search (e.g., `searches[name]=john&searches[email]=example`) |
| `filters` | `object` | Column filters (e.g., `filters[status]=active&filters[is_admin]=true` or `filters[status][]=active&filters[status][]=inactive` for multi-value) |

### Filter Value Semantics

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
        return is_array($value)
            ? $query->whereIn('status', $value)
            : $query->where('status', $value);
    });
```

## Response Structure (Server → Client)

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

## Stable wire details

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
