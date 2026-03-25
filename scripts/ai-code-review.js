#!/usr/bin/env node
/**
 * AI Code Review Script for GitHub Actions
 *
 * Usage:
 *   node scripts/ai-code-review.js --files "file1.ts file2.ts" --pr 123 --commit abc123
 */

/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const path = require('path');
/* eslint-enable @typescript-eslint/no-require-imports */

// Parse arguments
const args = process.argv.slice(2);
const filesArg = args.find((_, i) => args[i - 1] === '--files');
const changedFiles = filesArg ? filesArg.split(' ').filter(f => f.match(/\.(ts|tsx|js|jsx)$/)) : [];

if (changedFiles.length === 0) {
  console.log('No TypeScript/JavaScript files changed');
  fs.writeFileSync(
    'ai-review-result.json',
    JSON.stringify(
      {
        passed: true,
        summary: 'No code files to review',
        criticalIssues: [],
        details: '',
      },
      null,
      2
    )
  );
  process.exit(0);
}

console.log(`Reviewing ${changedFiles.length} files...`);
console.log(changedFiles.join('\n'));

// Read file contents
const files = changedFiles
  .map(filePath => {
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      return { path: filePath, content };
    } catch {
      return null;
    }
  })
  .filter(Boolean);

// Simple static analysis (similar to ReviewerAgent)
const comments = [];
const issues = [];

for (const file of files) {
  if (!file) continue;
  const lines = file.content.split('\n');

  lines.forEach((line, idx) => {
    // Check for console.log
    if (/console\.(log|warn|error|info)\(/.test(line)) {
      comments.push({
        file: file.path,
        line: idx + 1,
        severity: 'warning',
        message: 'Unexpected console statement',
        rule: 'no-console',
      });
    }

    // Check for var usage
    if (/\bvar\b/.test(line)) {
      comments.push({
        file: file.path,
        line: idx + 1,
        severity: 'warning',
        message: 'Use let or const instead of var',
        rule: 'no-var',
      });
    }

    // Check for any type
    if (/:\s*any\b/.test(line)) {
      comments.push({
        file: file.path,
        line: idx + 1,
        severity: 'warning',
        message: 'Avoid using "any" type',
        rule: 'no-any',
      });
    }

    // Check for security issues
    const dangerousPatterns = [
      { pattern: /eval\s*\(/, desc: 'Dangerous eval() usage' },
      { pattern: /innerHTML\s*=/, desc: 'Potential XSS via innerHTML' },
      { pattern: /document\.write\s*\(/, desc: 'Dangerous document.write' },
      { pattern: /password\s*=\s*["'][^"']+["']/i, desc: 'Hardcoded password' },
    ];

    for (const { pattern, desc } of dangerousPatterns) {
      if (pattern.test(line)) {
        comments.push({
          file: file.path,
          line: idx + 1,
          severity: 'error',
          message: desc,
          rule: 'security',
        });
        issues.push(`${file.path}:${idx + 1}: ${desc}`);
      }
    }
  });

  // Check for test files
  if (!file.path.includes('.test.') && !file.path.includes('.spec.')) {
    const testFileExists = [
      file.path.replace(/\.(ts|tsx|js|jsx)$/, '.test.$1'),
      file.path.replace(/\.(ts|tsx|js|jsx)$/, '.spec.$1'),
      `tests/${path.basename(file.path).replace(/\.(ts|tsx|js|jsx)$/, '.test.$1')}`,
    ].some(testPath => fs.existsSync(testPath));

    if (!testFileExists && file.content.includes('export')) {
      comments.push({
        file: file.path,
        line: 1,
        severity: 'warning',
        message: 'No corresponding test file found',
        rule: 'missing-tests',
      });
    }
  }
}

// Check test results if available
try {
  const testResults = JSON.parse(fs.readFileSync('test-results.json', 'utf-8'));
  if (testResults.numFailedTests > 0) {
    issues.push(`${testResults.numFailedTests} tests failed`);
  }
} catch {
  // No test results available
}

// Generate review result
const errors = comments.filter(c => c.severity === 'error');
const warnings = comments.filter(c => c.severity === 'warning');
const passed = errors.length === 0;

const summary = passed
  ? `Code review passed with ${warnings.length} warning(s)`
  : `Code review failed with ${errors.length} error(s) and ${warnings.length} warning(s)`;

const details =
  comments.length > 0
    ? '### Review Comments\n\n' +
      comments
        .map(c => `- **[${c.severity.toUpperCase()}]** \`${c.file}:${c.line}\`: ${c.message} (${c.rule})`)
        .join('\n')
    : '';

const result = {
  passed,
  summary,
  criticalIssues: errors.map(e => `${e.file}:${e.line}: ${e.message}`),
  details,
  stats: {
    files: files.length,
    errors: errors.length,
    warnings: warnings.length,
  },
  comments,
};

// Write result
fs.writeFileSync('ai-review-result.json', JSON.stringify(result, null, 2));

// Output for GitHub Actions
console.log('\n=== Review Result ===');
console.log(passed ? '✅ PASSED' : '❌ FAILED');
console.log(summary);
console.log('\nDetails:');
console.log(details || 'No issues found');

process.exit(passed ? 0 : 1);
