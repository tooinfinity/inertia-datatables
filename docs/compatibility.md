---
layout: page
title: Compatibility
---


| Laravel | PHP | Testbench | Status |
|---------|-----|-----------|--------|
| 12.x | 8.3+ | 10.x | ✅ Supported |
| 13.x | 8.3+ | 11.x | ✅ Supported |

## Databases

| Database | Status |
|----------|--------|
| SQLite | ✅ Supported |
| MySQL 8 | ✅ Supported |
| PostgreSQL 16 | ✅ Supported |

The package uses portable SQL constructs where possible, but search, filtering and sorting behavior is not necessarily identical across database drivers. Built-in global and column search use `ILIKE` on PostgreSQL and `LIKE` on SQLite and MySQL. The case sensitivity of `LIKE` depends on the database and its configuration; in MySQL, the column's collation affects it. SQLite's default `LIKE` is case-insensitive for ASCII but has limitations for Unicode characters. Identical case-insensitive matching across supported drivers, collations and Unicode characters is not guaranteed.
