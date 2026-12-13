<?php

declare(strict_types=1);

use Illuminate\Contracts\Database\Query\Expression as ExpressionContract;
use Illuminate\Database\Capsule\Manager as Capsule;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Grammar;
use Illuminate\Database\Query\Expression;
use TooInfinity\InertiaDataTables\Processing\Projection;
use TooInfinity\InertiaDataTables\Processing\StableOrdering;
use TooInfinity\InertiaDataTables\Processing\TableColumns;

$autoload = $argv[1] ?? null;

if (! is_string($autoload) || ! is_file($autoload)) {
    throw new RuntimeException('Pass the isolated Composer autoload.php path as the first argument.');
}

$loader = require $autoload;
$loader->addPsr4('TooInfinity\\InertiaDataTables\\', dirname(__DIR__, 2).'/src/');

$capsule = new Capsule;
$capsule->addConnection([
    'driver' => 'sqlite',
    'database' => ':memory:',
    'prefix' => '',
]);
$capsule->setAsGlobal();
$capsule->bootEloquent();
$capsule->getConnection()->getSchemaBuilder()->create('users', function ($table): void {
    $table->id();
});

$expression = new Expression('users.id as row_id');

if (! $expression instanceof ExpressionContract || $expression->getValue($capsule->getConnection()->getQueryGrammar()) !== 'users.id as row_id') {
    throw new RuntimeException('Laravel raw expressions do not implement the expected expression contract.');
}

$projection = new Projection;
$items = $projection->items($capsule->table('users')->select($expression));

if ($items !== [['source' => 'users.id', 'alias' => 'row_id']]) {
    throw new RuntimeException('Raw expression projection or alias resolution failed.');
}

$grammarExpression = new class implements ExpressionContract
{
    public function getValue(Grammar $grammar): string
    {
        return $grammar->wrap('users.id').' as row_id';
    }
};
$query = $capsule->table('users')->select($grammarExpression);
$items = $projection->items($query);

if ($items !== [['source' => $query->getGrammar()->wrap('users.id'), 'alias' => 'row_id']]) {
    throw new RuntimeException('Expression resolution did not use the active query grammar.');
}

$ordering = new StableOrdering($projection, new TableColumns);
$queryBuilder = $capsule->table('users')->orderBy(new Expression('id'));
$eloquent = (new class extends Model
{
    protected $table = 'users';
})->newQuery()->orderBy(new Expression('users.id'));
$ordering->apply($queryBuilder);
$ordering->apply($eloquent);

if (count($queryBuilder->orders ?? []) !== 1 || count($eloquent->getQuery()->orders ?? []) !== 1) {
    throw new RuntimeException('Expression-based order detection appended a duplicate tiebreaker.');
}

echo 'Illuminate expression compatibility passed on '.Illuminate\Foundation\Application::VERSION.PHP_EOL;
