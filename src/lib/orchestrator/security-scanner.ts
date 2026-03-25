import { glob } from "glob";
import { readFile } from "fs/promises";
import { join } from "path";

export type Severity = "critical" | "high" | "medium" | "low" | "info";

export interface Vulnerability {
  type: string;
  severity: Severity;
  file: string;
  line: number;
  message: string;
  suggestion?: string;
}

export interface SecurityReport {
  vulnerabilities: Vulnerability[];
  summary: {
    total: number;
    critical: number;
    high: number;
    medium: number;
    low: number;
    info: number;
  };
  timestamp: string;
}

export interface GateResult {
  passed: boolean;
  blockingIssues: number;
  warnings: number;
  message: string;
}

interface SecurityRule {
  name: string;
  pattern: RegExp;
  severity: Severity;
  message: string;
  suggestion?: string;
}

const CODE_SECURITY_RULES: SecurityRule[] = [
  {
    name: "SQL_INJECTION",
    pattern: /(?:query|exec|execute)\s*\(\s*["'].*\+.*\)|`.*\$\{.*\}.*`|["'][^"']*\+\s*\w+|\+\s*["'][^"']*(?:SELECT|INSERT|UPDATE|DELETE|WHERE|FROM)/i,
    severity: "high",
    message: "Potential SQL injection vulnerability detected",
    suggestion: "Use parameterized queries or prepared statements",
  },
  {
    name: "XSS",
    pattern: /(?:innerHTML|outerHTML)\s*=|document\.write\s*\(/i,
    severity: "high",
    message: "Potential XSS vulnerability - unsafe DOM manipulation",
    suggestion: "Use textContent instead of innerHTML, or sanitize input",
  },
  {
    name: "UNSAFE_EVAL",
    pattern: /\beval\s*\(|\bFunction\s*\(/i,
    severity: "critical",
    message: "Unsafe use of eval() or Function() constructor",
    suggestion: "Use JSON.parse for JSON data, or refactor to avoid dynamic code execution",
  },
  {
    name: "HARDCODED_API_KEY",
    pattern: /(?:api[_-]?key|apikey)\s*[:=]\s*["'][a-zA-Z0-9_\-]{16,}["']/i,
    severity: "high",
    message: "Hardcoded API key detected",
    suggestion: "Use environment variables or a secure secrets manager",
  },
  {
    name: "HARDCODED_PASSWORD",
    pattern: /(?:password|passwd|pwd)\s*[:=]\s*["'][^"']{4,}["']/i,
    severity: "medium",
    message: "Possible hardcoded password",
    suggestion: "Use environment variables or a secure credential store",
  },
  {
    name: "HARDCODED_PRIVATE_KEY",
    pattern: /-----BEGIN (?:RSA |DSA |EC )?PRIVATE KEY-----/i,
    severity: "critical",
    message: "Hardcoded private key detected",
    suggestion: "Never commit private keys. Use secure key management",
  },
  {
    name: "INSECURE_HTTP",
    pattern: /http:\/\/[^\s\"]+/i,
    severity: "medium",
    message: "Insecure HTTP URL found",
    suggestion: "Use HTTPS instead of HTTP",
  },
  {
    name: "DEBUG_MODE",
    pattern: /debug\s*:\s*true|DEBUG\s*=\s*true/i,
    severity: "low",
    message: "Debug mode enabled",
    suggestion: "Ensure debug mode is disabled in production",
  },
];

// Known vulnerable package patterns
const VULNERABLE_PACKAGES: Record<string, { severity: Severity; message: string }> = {
  "lodash": { severity: "high", message: " lodash < 4.17.21 has prototype pollution vulnerabilities" },
  "axios": { severity: "medium", message: "axios < 0.21.1 has SSRF vulnerabilities" },
  "express": { severity: "medium", message: "express < 4.17.1 has open redirect vulnerabilities" },
  "minimist": { severity: "high", message: "minimist < 1.2.6 has prototype pollution" },
};

export class SecurityScanner {
  constructor(private workDir: string) {}

  async scan(): Promise<SecurityReport> {
    const codeVulns = await this.scanCode();
    const depVulns = await this.scanDependencies();
    return this.generateReport([...codeVulns, ...depVulns]);
  }

  async scanCode(): Promise<Vulnerability[]> {
    const vulnerabilities: Vulnerability[] = [];
    const files = await glob("**/*.{ts,tsx,js,jsx}", {
      cwd: this.workDir,
      ignore: ["node_modules/**", "dist/**", "build/**"],
    });

    for (const file of files) {
      const filePath = join(this.workDir, file);
      try {
        const content = await readFile(filePath, "utf-8");
        const lines = content.split("\n");

        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          for (const rule of CODE_SECURITY_RULES) {
            if (rule.pattern.test(line)) {
              vulnerabilities.push({
                type: rule.name,
                severity: rule.severity,
                file: file,
                line: i + 1,
                message: rule.message,
                suggestion: rule.suggestion,
              });
            }
          }
        }
      } catch {
        // Skip files that can't be read
      }
    }

    return vulnerabilities;
  }

  async scanDependencies(): Promise<Vulnerability[]> {
    const vulnerabilities: Vulnerability[] = [];

    try {
      const packageJsonPath = join(this.workDir, "package.json");
      const content = await readFile(packageJsonPath, "utf-8");
      const pkg = JSON.parse(content);
      const deps = { ...pkg.dependencies, ...pkg.devDependencies };

      for (const [name, version] of Object.entries(deps)) {
        const versionStr = String(version).replace(/^[\^~]/, "");

        // Check against known vulnerable packages
        if (VULNERABLE_PACKAGES[name]) {
          const info = VULNERABLE_PACKAGES[name];
          vulnerabilities.push({
            type: "VULNERABLE_DEPENDENCY",
            severity: info.severity,
            file: "package.json",
            line: 0,
            message: `${name}@${versionStr}: ${info.message}`,
            suggestion: `Update ${name} to the latest version`,
          });
        }

        // Check for very old versions (heuristic)
        const majorVersion = parseInt(versionStr.split(".")[0], 10);
        if (majorVersion < 1 && name !== "typescript") {
          vulnerabilities.push({
            type: "OUTDATED_DEPENDENCY",
            severity: "low",
            file: "package.json",
            line: 0,
            message: `${name}@${versionStr} is a pre-1.0 version, may be unstable`,
            suggestion: `Consider updating ${name} to a stable version`,
          });
        }
      }
    } catch {
      // package.json not found or unreadable
    }

    return vulnerabilities;
  }

  generateReport(vulnerabilities: Vulnerability[]): SecurityReport {
    // Sort by severity (critical first)
    const severityOrder: Severity[] = ["critical", "high", "medium", "low", "info"];
    const sorted = [...vulnerabilities].sort((a, b) => {
      return severityOrder.indexOf(a.severity) - severityOrder.indexOf(b.severity);
    });

    const summary = {
      total: vulnerabilities.length,
      critical: vulnerabilities.filter((v) => v.severity === "critical").length,
      high: vulnerabilities.filter((v) => v.severity === "high").length,
      medium: vulnerabilities.filter((v) => v.severity === "medium").length,
      low: vulnerabilities.filter((v) => v.severity === "low").length,
      info: vulnerabilities.filter((v) => v.severity === "info").length,
    };

    return {
      vulnerabilities: sorted,
      summary,
      timestamp: new Date().toISOString(),
    };
  }

  evaluateGate(report: SecurityReport): GateResult {
    const criticalCount = report.summary.critical;
    const highCount = report.summary.high;

    if (criticalCount > 0) {
      return {
        passed: false,
        blockingIssues: criticalCount,
        warnings: highCount + report.summary.medium,
        message: `${criticalCount} critical security vulnerabilities must be fixed before deployment`,
      };
    }

    if (highCount > 2) {
      return {
        passed: false,
        blockingIssues: highCount,
        warnings: report.summary.medium,
        message: `${highCount} high-severity vulnerabilities must be addressed`,
      };
    }

    return {
      passed: true,
      blockingIssues: 0,
      warnings: highCount + report.summary.medium + report.summary.low,
      message: highCount > 0
        ? `${highCount} high-severity issues found (non-blocking)`
        : "Security scan passed",
    };
  }
}
