/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
const config = {
  packageManager: 'npm',
  testRunner: 'vitest',
  vitest: {
    configFile: 'vitest.config.ts',
  },
  mutate: [
    'src/domain/emergency-prescreen.ts',
    'src/domain/evidence-engine.ts',
    'src/domain/risk-engine.ts',
    'src/domain/safe-action-policy.ts',
    'src/infrastructure/verifiers/composite-verifier.ts',
  ],
  coverageAnalysis: 'perTest',
  reporters: ['clear-text', 'progress'],
  concurrency: 2,
  timeoutMS: 30000,
};

export default config;
