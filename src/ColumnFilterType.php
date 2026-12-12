<?php

declare(strict_types=1);

namespace TooInfinity\InertiaDataTables;

enum ColumnFilterType: string
{
    case Text = 'text';
    case Select = 'select';
    case MultiSelect = 'multi_select';
    case Boolean = 'boolean';
}
