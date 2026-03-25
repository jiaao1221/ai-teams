#!/usr/bin/env node
/**
 * Setup Git hooks
 * Run: node scripts/setup-hooks.js
 */

/* eslint-disable @typescript-eslint/no-require-imports */
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
/* eslint-enable @typescript-eslint/no-require-imports */

console.log('🔧 Setting up Git hooks...\n');

// Check if .husky directory exists
const huskyDir = path.join(__dirname, '..', '.husky');
if (!fs.existsSync(huskyDir)) {
  console.log('Creating .husky directory...');
  fs.mkdirSync(huskyDir, { recursive: true });
}

// Initialize husky
try {
  execSync('npx husky install', { stdio: 'inherit' });
  console.log('✅ Husky initialized');
} catch (err) {
  console.error('❌ Failed to initialize husky:', err.message);
  process.exit(1);
}

// Make hooks executable
const hooks = ['pre-commit', 'commit-msg', 'pre-push'];
for (const hook of hooks) {
  const hookPath = path.join(huskyDir, hook);
  if (fs.existsSync(hookPath)) {
    try {
      fs.chmodSync(hookPath, 0o755);
      console.log(`✅ Made ${hook} executable`);
    } catch (err) {
      console.error(`⚠️ Failed to make ${hook} executable:`, err.message);
    }
  }
}

console.log('\n🎉 Git hooks setup complete!');
console.log('\nHooks installed:');
console.log('  • pre-commit  - Run linting and formatting before commit');
console.log('  • commit-msg  - Validate commit message format');
console.log('  • pre-push    - Run tests and build before push');
console.log('\nTo bypass hooks (not recommended):');
console.log('  git commit --no-verify');
console.log('  git push --no-verify');
