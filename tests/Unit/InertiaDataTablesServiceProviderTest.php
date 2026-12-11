<?php

declare(strict_types=1);

use TooInfinity\InertiaDataTables\InertiaDataTablesServiceProvider;

it('skips publishing configuration outside the console', function (): void {
    $application = app();
    $consoleProperty = new ReflectionProperty($application, 'isRunningInConsole');
    $original = $consoleProperty->getValue($application);

    try {
        $consoleProperty->setValue($application, false);
        (new InertiaDataTablesServiceProvider($application))->boot();

        expect($application->runningInConsole())->toBeFalse();
    } finally {
        $consoleProperty->setValue($application, $original);
    }
});
