<?php

declare(strict_types=1);

use Illuminate\Support\ServiceProvider;
use TooInfinity\InertiaDataTables\InertiaDataTablesServiceProvider;

it('publishes the package config for each supported tag', function (string $tag): void {
    $configDirectory = sys_get_temp_dir().DIRECTORY_SEPARATOR.'inertia-datatables-'.bin2hex(random_bytes(8));
    mkdir($configDirectory);
    $this->app->useConfigPath($configDirectory);
    $originalPublishes = ServiceProvider::$publishes;
    $originalPublishGroups = ServiceProvider::$publishGroups;

    try {
        ServiceProvider::$publishes = [];
        ServiceProvider::$publishGroups = [];
        (new InertiaDataTablesServiceProvider($this->app))->boot();

        $this->artisan('vendor:publish', [
            '--provider' => InertiaDataTablesServiceProvider::class,
            '--tag' => $tag,
            '--force' => true,
        ])->assertSuccessful();

        $publishedConfig = $configDirectory.DIRECTORY_SEPARATOR.'inertia-datatables.php';

        expect(is_file($publishedConfig))->toBeTrue();

        $config = require $publishedConfig;

        expect($config)->toHaveKey('default_per_page', 25)
            ->and($config)->toHaveKey('max_per_page', 100)
            ->and($config['query'])->toHaveKeys(['page', 'per_page', 'search', 'searches', 'sort', 'filters'])
            ->and($config['validation'])->toHaveKeys([
                'max_search_length',
                'max_filter_value_length',
                'max_filter_values',
                'max_sorts',
                'max_filters',
                'max_searches',
            ]);
    } finally {
        ServiceProvider::$publishes = $originalPublishes;
        ServiceProvider::$publishGroups = $originalPublishGroups;

        if (is_file($publishedConfig ?? '')) {
            unlink($publishedConfig);
        }

        rmdir($configDirectory);
    }
})->with([
    'package tag' => 'inertia-datatables',
    'config tag' => 'inertia-datatables-config',
]);
