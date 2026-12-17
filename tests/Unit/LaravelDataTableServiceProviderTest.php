<?php

declare(strict_types=1);

use Illuminate\Support\ServiceProvider;
use TooInfinity\LaravelDataTable\LaravelDataTableServiceProvider;

it('skips publishing configuration outside the console', function (): void {
    $application = app();
    $consoleProperty = new ReflectionProperty($application, 'isRunningInConsole');
    $original = $consoleProperty->getValue($application);
    $originalPublishes = ServiceProvider::$publishes;
    $originalPublishGroups = ServiceProvider::$publishGroups;

    try {
        ServiceProvider::$publishes = [];
        ServiceProvider::$publishGroups = [];
        $consoleProperty->setValue($application, false);
        (new LaravelDataTableServiceProvider($application))->boot();

        expect(ServiceProvider::pathsToPublish(LaravelDataTableServiceProvider::class))->toBeEmpty()
            ->and(ServiceProvider::pathsToPublish(group: 'laravel-datatable'))->toBeEmpty()
            ->and(ServiceProvider::pathsToPublish(group: 'laravel-datatable-config'))->toBeEmpty();
    } finally {
        $consoleProperty->setValue($application, $original);
        ServiceProvider::$publishes = $originalPublishes;
        ServiceProvider::$publishGroups = $originalPublishGroups;
    }
});
