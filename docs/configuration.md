---
layout: page
title: Configuration and security
---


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
        'max_filter_values' => 20,
        'max_sorts' => 10,
        'max_filters' => 20,
        'max_searches' => 20,
    ],
];
```

## Validation & Limits

The `validation` configuration protects your application against excessive payload sizes and Denial of Service (DoS) queries:

| Option | Default | Description |
|--------|---------|-------------|
| `max_search_length` | `500` | Maximum character length for global `search` queries |
| `max_filter_value_length` | `500` | Maximum character length for individual filter values, including column-specific `searches` and filters |
| `max_filter_values` | `20` | Maximum number of values in a multi-value filter array |
| `max_sorts` | `10` | Maximum number of sort columns permitted per request. Returned as `config.max_sorts` from the `QueryConfig` used to parse the request, and used by the frontend multi-sort limit (falls back to `10` for older responses). |
| `max_filters` | `20` | Maximum number of column filters permitted per request |
| `max_searches` | `20` | Maximum number of column-specific searches permitted per request |

## Exception Handling

Invalid client-supplied sort, filter, and search parameters are handled automatically; no application exception-handler wiring is required:

- JSON requests receive `422 Unprocessable Entity` with a `message` and an `errors.query` validation error bag.
- Inertia requests redirect back with the same validation error available under the `query` error key.
- These client errors are not reported to the application logger or error tracker by default.

Developer misconfiguration remains an exception. For example, an invalid `defaultSort()` column or direction still throws `InvalidSortException` and is handled by Laravel's normal exception reporting.

To opt out of the package's request handling, set `handle_exceptions` to `false` in `config/laravel-datatable.php`. Laravel will then use its default exception rendering and reporting behavior.

## Security

The package implements strict allow-lists for both requests and response data:

- Only columns explicitly defined with `->searchable()`, `->sortable()`, or `->filterable()` can be used in requests. Malicious requests like `sort=users.password` or `filters[email]=admin@example.com` are rejected with clear validation errors instead of server errors.
- Response rows contain only declared columns by default. Undeclared database attributes are not serialized into the Inertia payload.
- `->responseKey('id')` explicitly permits one additional row attribute. `->exposeAll()` disables response projection and also serializes `$appends` accessors, which are not selected columns. Use it only when every exposed attribute and appended accessor is safe to disclose.
- Eloquent model `$hidden` and `$visible` attributes continue to apply. Query Builder results do not have model-level visibility rules, so declared columns must be reviewed carefully.
