<?php

declare(strict_types=1);

use Illuminate\Support\ServiceProvider;
use TooInfinity\InertiaDataTables\InertiaDataTablesServiceProvider;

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
        (new InertiaDataTablesServiceProvider($application))->boot();

        expect(ServiceProvider::pathsToPublish(InertiaDataTablesServiceProvider::class))->toBeEmpty()
            ->and(ServiceProvider::pathsToPublish(group: 'inertia-datatables'))->toBeEmpty()
            ->and(ServiceProvider::pathsToPublish(group: 'inertia-datatables-config'))->toBeEmpty();
    } finally {
        $consoleProperty->setValue($application, $original);
        ServiceProvider::$publishes = $originalPublishes;
        ServiceProvider::$publishGroups = $originalPublishGroups;
    }
});
