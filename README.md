# Laravel DataTable

[![Tests](https://github.com/tooinfinity/laravel-datatable/actions/workflows/tests.yml/badge.svg)](https://github.com/tooinfinity/laravel-datatable/actions/workflows/tests.yml)
[![Latest Version](https://img.shields.io/packagist/v/tooinfinity/laravel-datatable.svg?style=flat-square)](https://packagist.org/packages/tooinfinity/laravel-datatable)
[![Downloads](https://img.shields.io/packagist/dt/tooinfinity/laravel-datatable.svg?style=flat-square)](https://packagist.org/packages/tooinfinity/laravel-datatable)
[![License](https://img.shields.io/packagist/l/tooinfinity/laravel-datatable.svg?style=flat-square)](LICENSE.md)

Server-side data tables for Laravel and Inertia, with React components for searchable, sortable, and filterable data.

## Requirements

- PHP 8.3+
- Laravel 12 or 13
- For the React frontend: Inertia React 3, React 19, and TanStack Table 9

## Install

```bash
composer require tooinfinity/laravel-datatable
php artisan vendor:publish --tag="laravel-datatable-config"
```

## Use

Build a table from an Eloquent or Query Builder query, then return its response as an Inertia prop:

```php
use App\Models\User;
use TooInfinity\LaravelDataTable\Column;
use TooInfinity\LaravelDataTable\DataTable;

$users = DataTable::query(User::query())
    ->columns([
        Column::make('name')->searchable()->sortable(),
        Column::make('email')->searchable(),
        Column::make('status')->filterable(),
    ])
    ->responseKey('id')
    ->handle();

return inertia('Users/Index', ['users' => $users]);
```

Choose how to add the React table to your application: install the maintained npm package, or copy editable source with the shadcn registry.

## Documentation

**[Read the documentation](https://tooinfinity.github.io/laravel-datatable/)** for installation options, backend and frontend usage, configuration, and the response contract.

- [Migration from `tooinfinity/inertia-datatables`](https://tooinfinity.github.io/laravel-datatable/getting-started.html#upgrading-from-tooinfinityinertia-datatables)
- [Changelog](CHANGELOG.md)
- [Contributing](https://github.com/tooinfinity/laravel-datatable/blob/main/.github/CONTRIBUTING.md)
- [Security policy](https://github.com/tooinfinity/laravel-datatable/blob/main/.github/SECURITY.md)

## License

Laravel DataTable is open-source software licensed under the [MIT license](LICENSE.md).
