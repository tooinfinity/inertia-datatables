# Release Notes

## [Unreleased](https://github.com/tooinfinity/inertia-datatables/compare/v0.2.1...HEAD)

- refactor: isolate Laravel query-builder state ([#234](https://github.com/tooinfinity/inertia-datatables/issues/234)) ([09a1c14](https://github.com/tooinfinity/inertia-datatables/commit/09a1c14ab2681357ed1f6502f4ecdf22365010e3))

- perf: reuse cached response-key schema lookups ([#217](https://github.com/tooinfinity/inertia-datatables/issues/217)) ([58473b6](https://github.com/tooinfinity/inertia-datatables/commit/58473b6e563a2cf481457a7382a2de22087e3e4d))

- fix: align Composer runtime dependencies ([#216](https://github.com/tooinfinity/inertia-datatables/issues/216)) ([566b5cf](https://github.com/tooinfinity/inertia-datatables/commit/566b5cf914426bd1596609a2c3cfd386e923beb6))

- fix: validate pagination configuration ([#215](https://github.com/tooinfinity/inertia-datatables/issues/215)) ([975a4b8](https://github.com/tooinfinity/inertia-datatables/commit/975a4b8d418a84978d7b627ae0e35a0a4a4e1324))

- fix: reject mismatched column aliases ([#214](https://github.com/tooinfinity/inertia-datatables/issues/214)) ([c28dc4b](https://github.com/tooinfinity/inertia-datatables/commit/c28dc4b3d93581b55d279484041d9be0be84eebe))

- fix: strip eager-loaded relations from exposeAll ([#213](https://github.com/tooinfinity/inertia-datatables/issues/213)) ([45470be](https://github.com/tooinfinity/inertia-datatables/commit/45470be011eccaaf59e1e28c419fbf0cefd66df4))

- docs: clarify cross-driver search behavior ([#204](https://github.com/tooinfinity/inertia-datatables/issues/204)) ([d946508](https://github.com/tooinfinity/inertia-datatables/commit/d946508d01773531ee7c9b2c596ee6557acc93f5))

- fix: isolate DataTable query state ([#206](https://github.com/tooinfinity/inertia-datatables/issues/206)) ([242cf66](https://github.com/tooinfinity/inertia-datatables/commit/242cf66f2bf2b53857cc7832a0bc6f8c82e89e5d))

- fix: avoid PHP 8.4 array helpers ([#202](https://github.com/tooinfinity/inertia-datatables/issues/202)) ([f9e4fce](https://github.com/tooinfinity/inertia-datatables/commit/f9e4fce77fbdfb7b7b758978f62e05dd49814b3d))

- docs: document reserved filter-value sentinels ([#177](https://github.com/tooinfinity/inertia-datatables/issues/177)) ([7a4f252](https://github.com/tooinfinity/inertia-datatables/commit/7a4f252682b13e2f4f8098ee1d54d8b9dfeb0165))

- refactor: inject TableColumns into QueryProcessor ([#178](https://github.com/tooinfinity/inertia-datatables/issues/178)) ([94b990f](https://github.com/tooinfinity/inertia-datatables/commit/94b990fdd2af4ad94e955f3edd27bbdad4481799))

- fix: count multibyte input lengths consistently ([#175](https://github.com/tooinfinity/inertia-datatables/issues/175)) ([487c904](https://github.com/tooinfinity/inertia-datatables/commit/487c904029b7be5614c4c62d1105c2d5b56e0209))

- remove unused lastSentRef from useDataTable ([#183](https://github.com/tooinfinity/inertia-datatables/issues/183)) ([04f4719](https://github.com/tooinfinity/inertia-datatables/commit/04f471906b13b3560190a57343b2ec11c1e731dc))
- remove unused onDataChange option ([#174](https://github.com/tooinfinity/inertia-datatables/issues/174)) ([31ce1b5](https://github.com/tooinfinity/inertia-datatables/commit/31ce1b51176b7359a9dc51a0f9f8748038196d68))
- expose configured maximum sort columns to the frontend ([#176](https://github.com/tooinfinity/inertia-datatables/issues/176)) ([14f3799](https://github.com/tooinfinity/inertia-datatables/commit/14f3799a467ee740601faa176525e498c037e286))
- add multi-select filter support ([#109](https://github.com/tooinfinity/inertia-datatables/issues/109)) ([commit](https://github.com/tooinfinity/inertia-datatables/commit/449efe64b549342b4a74cbccb582c806f895447b))
- fix boolean filter selection persistence after server responses ([#180](https://github.com/tooinfinity/inertia-datatables/issues/180)) ([81f1944](https://github.com/tooinfinity/inertia-datatables/commit/81f1944592f38d2f4f51e7a9b0c8fa9fea3b2290))
- return 422 for malformed filter requests ([#179](https://github.com/tooinfinity/inertia-datatables/issues/179)) ([d037cb5](https://github.com/tooinfinity/inertia-datatables/commit/d037cb59f1f28a3dc1974e64521e435796211634))
- add regression tests for PostgreSQL search and wildcard filtering on non-text columns ([#181](https://github.com/tooinfinity/inertia-datatables/issues/181)) ([e8ad5daa](https://github.com/tooinfinity/inertia-datatables/commit/e8ad5daa82e51eb0b1b39ad9fa87232dfbe0bbff))
- clarify custom search escaping contract and preserve current behavior ([#165](https://github.com/tooinfinity/inertia-datatables/issues/165)) ([f92f472](https://github.com/tooinfinity/inertia-datatables/commit/f92f472c53b7d04f95d7c37c911416e6095ce9b4))

## [0.2.1](https://github.com/tooinfinity/inertia-datatables/compare/v0.2.0...v0.2.1) (2026-11-29)


### Bug Fixes

* reject duplicate DataTable column identifiers during configuration ([#167](https://github.com/tooinfinity/inertia-datatables/issues/167)) ([8b78fc7](https://github.com/tooinfinity/inertia-datatables/commit/8b78fc70a2c4fb0edc986b44153a297a45ab2619))

## [0.2.0](https://github.com/tooinfinity/inertia-datatables/compare/v0.1.0...v0.2.0) (2026-11-28)


### Features

* add column alignment support to data tables ([#161](https://github.com/tooinfinity/inertia-datatables/issues/161)) ([c49c056](https://github.com/tooinfinity/inertia-datatables/commit/c49c056ce5f6dfdd27f430e8c9f0d4fff3a9129a))
* add Conditionable trait to DataTable and Column ([#164](https://github.com/tooinfinity/inertia-datatables/issues/164)) ([4f7d24f](https://github.com/tooinfinity/inertia-datatables/commit/4f7d24fc30861d601f03a267737542db5674ef55))
* support multiple response keys in projected data ([#159](https://github.com/tooinfinity/inertia-datatables/issues/159)) ([7b34e04](https://github.com/tooinfinity/inertia-datatables/commit/7b34e0477c2832b04f38256e1b7027a2aa81f210))

## [0.1.0](https://github.com/tooinfinity/inertia-datatables/compare/v0.0.1...v0.1.0) (2026-11-28)


### Breaking Changes

* **security:** restrict response data to declared columns by default — add client-required fields to `columns()`, use `->responseKey('id')` to include an additional row key, or use `->exposeAll()` to restore the previous unrestricted behavior ([#58](https://github.com/tooinfinity/inertia-datatables/issues/58)) ([b658ac2](https://github.com/tooinfinity/inertia-datatables/commit/b658ac28fc67032aca9d65f8d8473a30202b089a))


### Features

* add exception handler trait for 400 responses ([ea5129d](https://github.com/tooinfinity/inertia-datatables/commit/ea5129d2fab3466ed417b8c45a9c0c94211c35be))
* add input validation and DoS protection limits ([d537831](https://github.com/tooinfinity/inertia-datatables/commit/d53783148785316ec29e5015464246a19faed0a6))
* add multi-value filter support (fixes [#15](https://github.com/tooinfinity/inertia-datatables/issues/15)) ([#44](https://github.com/tooinfinity/inertia-datatables/issues/44)) ([a282275](https://github.com/tooinfinity/inertia-datatables/commit/a2822755f01676c82bf2557352886b1a6efdfd93))
* **ci:** add starter-kit integration coverage ([#57](https://github.com/tooinfinity/inertia-datatables/issues/57)) ([#69](https://github.com/tooinfinity/inertia-datatables/issues/69)) ([32f16de](https://github.com/tooinfinity/inertia-datatables/commit/32f16de791ae956721222fe56c26e46177d966f6))
* **column:** add BackedEnum support for select filter options (fixes [#78](https://github.com/tooinfinity/inertia-datatables/issues/78)) ([#84](https://github.com/tooinfinity/inertia-datatables/issues/84)) ([0e6a31a](https://github.com/tooinfinity/inertia-datatables/commit/0e6a31a3e21872a7c7df50616805a3099dbebd1c))
* **columns:** support relation and computed columns ([#60](https://github.com/tooinfinity/inertia-datatables/issues/60)) ([af9b9e9](https://github.com/tooinfinity/inertia-datatables/commit/af9b9e9ccc970abe3ab54f140d105d4fd3baac48))
* **frontend:** add cell renderers, row actions and visit state ([#62](https://github.com/tooinfinity/inertia-datatables/issues/62)) ([382da47](https://github.com/tooinfinity/inertia-datatables/commit/382da47ee84a50a6071a1cc4ee6964f8e5c75aac))
* **frontend:** upgrade to TanStack Table v9 ([#51](https://github.com/tooinfinity/inertia-datatables/issues/51)) ([7d4d9cc](https://github.com/tooinfinity/inertia-datatables/commit/7d4d9cc33a504fb6460f7b2617c98c41c9a3f391))
* **registry:** add narrow-viewport regression coverage for DataTable ([#74](https://github.com/tooinfinity/inertia-datatables/issues/74)) ([#87](https://github.com/tooinfinity/inertia-datatables/issues/87)) ([62243cf](https://github.com/tooinfinity/inertia-datatables/commit/62243cff642a7415f824fb3f7f0d9a40d0b24cfc))
* **registry:** polish DataTable registry UI/UX using shadcn patterns ([#79](https://github.com/tooinfinity/inertia-datatables/issues/79)) ([#81](https://github.com/tooinfinity/inertia-datatables/issues/81)) ([0147a9f](https://github.com/tooinfinity/inertia-datatables/commit/0147a9fc5db9765d085df76319797bcdefdc763b))
* **registry:** support explicit endpoint URL for DataTable visits ([#82](https://github.com/tooinfinity/inertia-datatables/issues/82)) ([5375c28](https://github.com/tooinfinity/inertia-datatables/commit/5375c28d48f288146054f5c40beca18db841feb4))
* simplify frontend installation with native shadcn registry ([#145](https://github.com/tooinfinity/inertia-datatables/issues/145)) ([d631967](https://github.com/tooinfinity/inertia-datatables/commit/d6319675131022b89d278b2873adf4e223194503))
* **ui:** move filters from column headers to toolbar beside search field ([#94](https://github.com/tooinfinity/inertia-datatables/issues/94)) ([622177d](https://github.com/tooinfinity/inertia-datatables/commit/622177d76ae231ec534064ac948dc0c1b9da996f))
* validate default sort at construction time ([ed0fe03](https://github.com/tooinfinity/inertia-datatables/commit/ed0fe03efb8e2a39f4f2f308be65a06b350dc34f))


### Bug Fixes

* allow interface types in DataTableResponse (fixes [#21](https://github.com/tooinfinity/inertia-datatables/issues/21)) ([#46](https://github.com/tooinfinity/inertia-datatables/issues/46)) ([d10961f](https://github.com/tooinfinity/inertia-datatables/commit/d10961f0388adc5757a7744898e15b5dfc13986a))
* auto-detect boolean filter values for any filterable column ([#48](https://github.com/tooinfinity/inertia-datatables/issues/48)) ([7945781](https://github.com/tooinfinity/inertia-datatables/commit/79457818cdb0e8b1a1f54ba7102e71cee0b2c471))
* **ci:** export-ignore .opencode in git archive ([adb8aeb](https://github.com/tooinfinity/inertia-datatables/commit/adb8aeb08ad8f6cacc83407a896bb9c58bdc2eac))
* **ci:** restore passing checks ([#41](https://github.com/tooinfinity/inertia-datatables/issues/41)) ([6f4ed5e](https://github.com/tooinfinity/inertia-datatables/commit/6f4ed5e2ca7c56e9549026916d2d39afd24b3214))
* **ci:** restore tests workflow execution ([#83](https://github.com/tooinfinity/inertia-datatables/issues/83)) ([4092ae6](https://github.com/tooinfinity/inertia-datatables/commit/4092ae60a12b52fe9744ab9eab601d0dc2884811))
* **core:** backend serialization, value objects and SQL hardening ([#2](https://github.com/tooinfinity/inertia-datatables/issues/2)) ([3f591bd](https://github.com/tooinfinity/inertia-datatables/commit/3f591bdcf19706833cfb6da4a5ded2667545d106))
* default cell renderer handles booleans, null, objects, arrays ([4b3d9d2](https://github.com/tooinfinity/inertia-datatables/commit/4b3d9d2c9e5e23270bde8511b0b77bd01de25ef3)), closes [#18](https://github.com/tooinfinity/inertia-datatables/issues/18)
* **filter:** make boolean coercion opt-in via filterType('boolean') ([#88](https://github.com/tooinfinity/inertia-datatables/issues/88)) ([d8a88bc](https://github.com/tooinfinity/inertia-datatables/commit/d8a88bc353e61e8f509963be2bb83e7db47a8468))
* **frontend:** headless hook and component runtime bug fixes ([#3](https://github.com/tooinfinity/inertia-datatables/issues/3)) ([1ad3fdf](https://github.com/tooinfinity/inertia-datatables/commit/1ad3fdf22a017eb1d24cc4e0b740afc8ed923e24))
* **frontend:** prevent duplicate filter chip dropdown state updates ([#98](https://github.com/tooinfinity/inertia-datatables/issues/98)) ([#133](https://github.com/tooinfinity/inertia-datatables/issues/133)) ([420505b](https://github.com/tooinfinity/inertia-datatables/commit/420505bb4461ee86ed830d87a2a0d25a3e9a7f68))
* **frontend:** React Compiler sort indicator and multi-value filters ([#52](https://github.com/tooinfinity/inertia-datatables/issues/52), [#54](https://github.com/tooinfinity/inertia-datatables/issues/54)) ([#67](https://github.com/tooinfinity/inertia-datatables/issues/67)) ([0fb9dc9](https://github.com/tooinfinity/inertia-datatables/commit/0fb9dc918747ecc843746107fcda0fb3bf4129e4))
* ignore array-valued query parameters ([#40](https://github.com/tooinfinity/inertia-datatables/issues/40)) ([e39d6d5](https://github.com/tooinfinity/inertia-datatables/commit/e39d6d5e3543645998992aec9675d44d0442ce45))
* **packaging:** exclude development tooling from Composer archives (fixes [#26](https://github.com/tooinfinity/inertia-datatables/issues/26)) ([#49](https://github.com/tooinfinity/inertia-datatables/issues/49)) ([bba0c2e](https://github.com/tooinfinity/inertia-datatables/commit/bba0c2e202e1e5b6b793d4af8836c4c96eb8f00a))
* **pagination:** ensure stable row ordering ([#61](https://github.com/tooinfinity/inertia-datatables/issues/61)) ([f088bcb](https://github.com/tooinfinity/inertia-datatables/commit/f088bcb950867c9476765841cda2c6d8d0e56c41))
* **pagination:** verify the row key before ordering ([#63](https://github.com/tooinfinity/inertia-datatables/issues/63)) ([2887de2](https://github.com/tooinfinity/inertia-datatables/commit/2887de2bf5037d0ac391413644e52aaf64193036))
* prevent pagination integer overflow on huge page values ([#128](https://github.com/tooinfinity/inertia-datatables/issues/128)) ([096863c](https://github.com/tooinfinity/inertia-datatables/commit/096863ca90a72442d76f4155914cc5ee2561e9c8))
* prevent search input losing keystrokes when earlier response arrives during typing (fixes [#17](https://github.com/tooinfinity/inertia-datatables/issues/17)) ([#45](https://github.com/tooinfinity/inertia-datatables/issues/45)) ([82c3aaa](https://github.com/tooinfinity/inertia-datatables/commit/82c3aaa46dcc6545d461153c5fd4cc3df1185601))
* **query:** reflect effective table state ([#47](https://github.com/tooinfinity/inertia-datatables/issues/47)) ([db57808](https://github.com/tooinfinity/inertia-datatables/commit/db57808ae99da815dcfc4da06dc5a74d288556a6))
* **react:** prevent row selection ID collisions across server-side pages ([#129](https://github.com/tooinfinity/inertia-datatables/issues/129)) ([15ffe44](https://github.com/tooinfinity/inertia-datatables/commit/15ffe4477c96a4805486eebeac25bb7b7571ae20))
* recover from out-of-range pagination pages ([#130](https://github.com/tooinfinity/inertia-datatables/issues/130)) ([123ce93](https://github.com/tooinfinity/inertia-datatables/commit/123ce93d934ca569d68dbcb2fe05222718b0c296))
* **registry:** add tests for zero-results summary and visible-column empty span ([#86](https://github.com/tooinfinity/inertia-datatables/issues/86)) ([3106fc4](https://github.com/tooinfinity/inertia-datatables/commit/3106fc4fcfdb40f41d0872eda27a5c564c57a3a5))
* **registry:** improve DataTable column header accessibility (fixes [#36](https://github.com/tooinfinity/inertia-datatables/issues/36)) ([#89](https://github.com/tooinfinity/inertia-datatables/issues/89)) ([607b8d9](https://github.com/tooinfinity/inertia-datatables/commit/607b8d967f85006bdbc6a6ded79557afcfbe72ee))
* **registry:** make artifacts reproducible ([#50](https://github.com/tooinfinity/inertia-datatables/issues/50)) ([6177b18](https://github.com/tooinfinity/inertia-datatables/commit/6177b18a16f27e2af4133ff756216163b9661649))
* **registry:** type DropdownMenuItem onSelect as native Event ([#53](https://github.com/tooinfinity/inertia-datatables/issues/53)) ([#66](https://github.com/tooinfinity/inertia-datatables/issues/66)) ([9abaec9](https://github.com/tooinfinity/inertia-datatables/commit/9abaec9b57a7f19dd98e0c3b0dd38567a461398d))
* return 422 for invalid table input ([#42](https://github.com/tooinfinity/inertia-datatables/issues/42)) ([157ce48](https://github.com/tooinfinity/inertia-datatables/commit/157ce48aeb9d4f06fa1d1212af6ad7deb2070cfb))
* **search:** escape LIKE patterns portably ([#43](https://github.com/tooinfinity/inertia-datatables/issues/43)) ([da0fbae](https://github.com/tooinfinity/inertia-datatables/commit/da0fbae27157e5d2d53ec1de40e188fca0658893)), closes [#13](https://github.com/tooinfinity/inertia-datatables/issues/13)
* **search:** ignore numeric query keys ([#39](https://github.com/tooinfinity/inertia-datatables/issues/39)) ([7c2552a](https://github.com/tooinfinity/inertia-datatables/commit/7c2552a425c40e9414470287dc21b10e4fda64fd))
* **ui:** add accessible pagination navigation and result announcements ([#134](https://github.com/tooinfinity/inertia-datatables/issues/134)) ([d1f9ab3](https://github.com/tooinfinity/inertia-datatables/commit/d1f9ab38b54f14ddad665b73d635318f7c87f18a))
* **ui:** restore three-state sorting and shift-click multi-sorting ([#131](https://github.com/tooinfinity/inertia-datatables/issues/131)) ([ca15e41](https://github.com/tooinfinity/inertia-datatables/commit/ca15e4153d0c97dc07a640f4a463cd64d0aed343))
* **ui:** use accessible menu selection items for filter options ([#135](https://github.com/tooinfinity/inertia-datatables/issues/135)) ([5ca1f52](https://github.com/tooinfinity/inertia-datatables/commit/5ca1f5233b74483f4b8c505260117b69a72ae25d))
* **workbench:** developer environment and test models ([#4](https://github.com/tooinfinity/inertia-datatables/issues/4)) ([5f77c90](https://github.com/tooinfinity/inertia-datatables/commit/5f77c901e8a8de9a3861205b501d03582c73da24))


### Reverts

* remove shadcn maintenance automation ([#150](https://github.com/tooinfinity/inertia-datatables/issues/150)) ([84724ec](https://github.com/tooinfinity/inertia-datatables/commit/84724ec1a2a5aa348e308619d33301761f3b65ba))


### Miscellaneous Chores

* add PR template and PR title lint workflow ([d56a530](https://github.com/tooinfinity/inertia-datatables/commit/d56a530c2a0560abb2693684e0e3ded7d8843dbf))
* add PR title lint workflow with commitlint ([e78fec7](https://github.com/tooinfinity/inertia-datatables/commit/e78fec78422d45606e987daa8ad8143f5247d44a))
* lower minimum PHP requirement to ^8.3 ([#64](https://github.com/tooinfinity/inertia-datatables/issues/64)) ([bc4ac22](https://github.com/tooinfinity/inertia-datatables/commit/bc4ac22f524006d3ec1f7e0ac14554abdd9cf261))
* **registry:** sync distribution artifacts and version alignment ([#5](https://github.com/tooinfinity/inertia-datatables/issues/5)) ([5f5600c](https://github.com/tooinfinity/inertia-datatables/commit/5f5600c4675d653c599f70271cafaa101b1b1de7))
* update dependency ([ae0cec0](https://github.com/tooinfinity/inertia-datatables/commit/ae0cec0ae7b6e85332f81493e77871cb70626703))

## [v0.0.1](https://github.com/tooinfinity/inertia-datatables/compare/...v0.0.1) - 2026-10-08

Initial pre-release of inertia-datatables.

Server-side DataTables for Laravel + Inertia 3 with React 19, TanStack Table v9, and shadcn/ui.

**Features**

- Eloquent & Query Builder support
- Global search, column search, sorting, filtering
- Filter types: text, select, boolean
- Strict column allow-list security
- Configurable query parameter names
- Partial reloads via Inertia

**Frontend**

- shadcn registry component (DataTable, Toolbar, Pagination, ColumnHeader, ColumnVisibility, Empty)
- useDataTable hook with debounced search
- TypeScript types included

**Compatibility**

- Laravel 12.x / 13.x
- PHP 8.4+
- Testbench 10.x / 11.x
