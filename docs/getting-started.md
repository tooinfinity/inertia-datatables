---
layout: page
title: Getting started
---


The install commands use the renamed identities `tooinfinity/laravel-datatable` and `@tooinfinity/laravel-datatable-react`; they require the corresponding packages to be registered on Packagist and published to npm. The legacy Composer package remains indexed as `tooinfinity/inertia-datatables`; see the migration notes below.

## Upgrading from `tooinfinity/inertia-datatables`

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

## Backend (Laravel)

```bash
composer require tooinfinity/laravel-datatable
```

Publish the configuration file:

```bash
php artisan vendor:publish --tag="laravel-datatable-config"
```

## Frontend (React + Inertia)

The frontend adapter supports two independent installation models. Choose npm for package-managed components, or the shadcn registry to receive editable source files.

### npm package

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

The components use Tailwind utility classes. With Tailwind CSS v4, register the installed package as a source in your application stylesheet. For `resources/css/app.css`, the path is relative to that stylesheet (adjust it if your stylesheet is elsewhere):

```css
@import "tailwindcss";
@source "../../node_modules/@tooinfinity/laravel-datatable-react";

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

### shadcn registry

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
