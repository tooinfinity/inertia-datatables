import { defineConfig } from 'vitest/config';
import baseConfig from './vitest.config.ts';

export default defineConfig({
    ...baseConfig,
    test: {
        ...baseConfig.test,
        include: ['packages/react/src/data-table/data-table.contract.test.tsx'],
    },
});
