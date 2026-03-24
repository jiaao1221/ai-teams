/**
 * Commitlint Configuration
 * Validates commit messages follow Conventional Commits format
 */

module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    // Type must be one of the allowed values
    'type-enum': [
      2,
      'always',
      [
        'feat',     // New feature
        'fix',      // Bug fix
        'docs',     // Documentation
        'style',    // Code style (formatting, semicolons, etc)
        'refactor', // Code refactoring
        'test',     // Tests
        'chore',    // Build process or auxiliary tool changes
        'ci',       // CI/CD changes
        'build',    // Build system changes
        'perf',     // Performance improvements
        'revert',   // Revert previous commit
      ],
    ],

    // Type must be in lowercase
    'type-case': [2, 'always', 'lower-case'],

    // Type is required
    'type-empty': [2, 'never'],

    // Scope is optional
    'scope-empty': [0, 'never'],

    // Scope must be in lowercase
    'scope-case': [2, 'always', 'lower-case'],

    // Subject is required
    'subject-empty': [2, 'never'],

    // Subject must not end with period
    'subject-full-stop': [2, 'never', '.'],

    // Subject should not be sentence-case (allow any case after type)
    'subject-case': [0, 'never'],

    // Subject maximum length
    'subject-max-length': [1, 'always', 100],

    // Header maximum length
    'header-max-length': [2, 'always', 100],

    // Body maximum line length
    'body-max-line-length': [1, 'always', 100],

    // Footer maximum line length
    'footer-max-line-length': [1, 'always', 100],
  },
};
