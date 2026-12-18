# Laravel DataTable

[![Tests](https://github.com/tooinfinity/laravel-datatable/actions/workflows/tests.yml/badge.svg)](https://github.com/tooinfinity/laravel-datatable/actions/workflows/tests.yml)
[![Latest Version](https://img.shields.io/packagist/v/tooinfinity/laravel-datatable.svg?style=flat-square)](https://packagist.org/packages/tooinfinity/laravel-datatable)
[![Downloads](https://img.shields.io/packagist/dt/tooinfinity/laravel-datatable.svg?style=flat-square)](https://packagist.org/packages/tooinfinity/laravel-datatable)
[![License](https://img.shields.io/packagist/l/tooinfinity/laravel-datatable.svg?style=flat-square)](LICENSE.md)

Server-side data tables for Laravel and Inertia, with React components for searchable, sortable, and filterable data.

## Installation

### Backend

Install the Laravel package:

```bash
composer require tooinfinity/laravel-datatable
```

Publish the configuration file:

```bash
php artisan vendor:publish --tag="laravel-datatable-config"
```

### Frontend

Choose one of the following installation methods.

#### Option 1: npm

Install the React adapter and its peer dependencies:

```bash
npm install @tooinfinity/laravel-datatable-react react react-dom @inertiajs/react @tanstack/react-table @radix-ui/react-dropdown-menu
npm install -D @types/react
```

Import the component and types:

```tsx
import {
    DataTable,
    type DataTableResponse,
} from '@tooinfinity/laravel-datatable-react';
```

With Tailwind CSS 4, register the package in your application stylesheet. For `resources/css/app.css`, the source path is relative to that stylesheet:

```css
@source "../../node_modules/@tooinfinity/laravel-datatable-react";
```

The components use semantic color tokens such as `bg-primary` and `text-muted-foreground`; see the [Tailwind setup guide](https://tooinfinity.github.io/laravel-datatable/getting-started.html#npm-package) to define them.

#### Option 2: shadcn registry

Add the registry to your `components.json`:

```json
{
    "registries": {
        "@laravel-datatable": "https://raw.githubusercontent.com/tooinfinity/laravel-datatable/main/public/r/{name}.json"
    }
}
```

Install the component:

```bash
npx shadcn@latest add @laravel-datatable/data-table
```

This installs editable component source files into your application. You own the installed files and can customize them as needed.

For reproducible installations, use the registry JSON from a specific release tag instead of `main`.

## Usage

### Backend

Build a DataTable from an Eloquent query:

```php
use App\Models\User;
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

### Frontend

Pass the response to the React DataTable component:

For the npm installation:

```tsx
import {
    DataTable,
    type DataTableResponse,
} from '@tooinfinity/laravel-datatable-react';
```

For the shadcn registry installation:

```tsx
import {
    DataTable,
    type DataTableResponse,
} from '@/components/data-table';
```

Use either import in your page:

```tsx
type User = {
    id: number;
    name: string;
    email: string;
    created_at: string;
};

type Props = {
    users: DataTableResponse<User>;
};

export default function Index({ users }: Props) {
    return <DataTable<User> data={users} dataPropName="users" />;
}
```

The component handles pagination, sorting, searching, and filtering through Inertia visits. `dataPropName` should match the Inertia page prop so partial reloads refresh the table.

## Documentation

**[Read the documentation](https://tooinfinity.github.io/laravel-datatable/)** for detailed installation options, backend and frontend usage, configuration, and the response contract.

- [Migration from `tooinfinity/inertia-datatables`](https://tooinfinity.github.io/laravel-datatable/getting-started.html#upgrading-from-tooinfinityinertia-datatables)
- [Changelog](CHANGELOG.md)
- [Contributing](https://github.com/tooinfinity/laravel-datatable/blob/main/.github/CONTRIBUTING.md)
- [Security policy](https://github.com/tooinfinity/laravel-datatable/blob/main/.github/SECURITY.md)

## npm release publishing

The `Publish npm package` GitHub Actions workflow uses npm trusted publishing (GitHub Actions OIDC). A published GitHub Release opts into publishing by including both markers in its release notes:

```html
<!-- npm-publish: true -->
<!-- npm-version: 0.1.0 -->
```

`npm-version` must match `packages/react/package.json`. Releases without the opt-in marker do not publish. To test without a release, run `Publish npm package` with **Run workflow**; this performs the package and registry checks and `npm publish --dry-run` only.

Before enabling publishing, configure the npm trusted publisher for this repository and `publish-npm.yml`, and protect the GitHub `npm` environment with required reviewer approval. See the [release workflow](.github/workflows/publish-npm.yml) for details.

## License

Laravel DataTable is open-source software licensed under the [MIT license](LICENSE.md).
