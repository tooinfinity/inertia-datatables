<?php

declare(strict_types=1);

namespace TooInfinity\LaravelDataTable;

use Illuminate\Support\ServiceProvider;
use Override;
use TooInfinity\LaravelDataTable\Processing\TableColumns;

final class LaravelDataTableServiceProvider extends ServiceProvider
{
    #[Override]
    public function register(): void
    {
        $this->mergeConfigFrom(__DIR__.'/../config/laravel-datatable.php', 'laravel-datatable');

        $this->app->singleton(TableColumns::class);

        $this->app->bind(DataTableRequest::class, fn (): DataTableRequest => DataTableRequest::fromRequest(request()));
    }

    public function boot(): void
    {
        if (! $this->app->runningInConsole()) {
            return;
        }

        $this->publishes([
            __DIR__.'/../config/laravel-datatable.php' => config_path('laravel-datatable.php'),
        ], ['laravel-datatable', 'laravel-datatable-config']);
    }
}
