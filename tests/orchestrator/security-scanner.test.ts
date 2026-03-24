import { describe, it, expect, vi, beforeEach } from "vitest";
import { SecurityScanner, SecurityReport, Vulnerability } from "@/lib/orchestrator/security-scanner";
import { FileWriteTool } from "@/lib/agents/tools/file-write";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

describe("SecurityScanner", () => {
  let workDir: string;
  let scanner: SecurityScanner;

  beforeEach(() => {
    workDir = mkdtempSync(join(tmpdir(), "security-test-"));
    scanner = new SecurityScanner(workDir);
  });

  afterEach(() => {
    try {
      rmSync(workDir, { recursive: true });
    } catch {}
  });

  describe("scanCode", () => {
    it("should detect SQL injection vulnerabilities", async () => {
      // Create a file with SQL injection vulnerability
      const fileWriteTool = new FileWriteTool();
      await fileWriteTool.execute(
        {
          path: "src/auth.ts",
          content: `
function login(username: string, password: string) {
  const query = "SELECT * FROM users WHERE username = '" + username + "'";
  return db.query(query);
}
`,
        },
        workDir
      );

      const vulnerabilities = await scanner.scanCode();

      const sqlInjection = vulnerabilities.find(
        (v) => v.type === "SQL_INJECTION"
      );
      expect(sqlInjection).toBeDefined();
      expect(sqlInjection?.severity).toBe("high");
    });

    it("should detect XSS vulnerabilities", async () => {
      const fileWriteTool = new FileWriteTool();
      await fileWriteTool.execute(
        {
          path: "src/comments.ts",
          content: `
function displayComment(comment: string) {
  document.innerHTML = comment;
}
`,
        },
        workDir
      );

      const vulnerabilities = await scanner.scanCode();

      const xss = vulnerabilities.find((v) => v.type === "XSS");
      expect(xss).toBeDefined();
    });

    it("should detect hardcoded secrets", async () => {
      const fileWriteTool = new FileWriteTool();
      await fileWriteTool.execute(
        {
          path: "src/config.ts",
          content: `
const API_KEY = "sk-1234567890abcdef";
const password = "admin123";
const JWT_SECRET = "my-super-secret-key";
`,
        },
        workDir
      );

      const vulnerabilities = await scanner.scanCode();

      const secrets = vulnerabilities.filter(
        (v) => v.type === "HARDCODED_API_KEY" || v.type === "HARDCODED_PASSWORD"
      );
      expect(secrets.length).toBeGreaterThanOrEqual(1);
    });

    it("should detect unsafe eval usage", async () => {
      const fileWriteTool = new FileWriteTool();
      await fileWriteTool.execute(
        {
          path: "src/utils.ts",
          content: `
function parseData(data: string) {
  return eval(data);
}
`,
        },
        workDir
      );

      const vulnerabilities = await scanner.scanCode();

      const unsafeEval = vulnerabilities.find(
        (v) => v.type === "UNSAFE_EVAL"
      );
      expect(unsafeEval).toBeDefined();
    });
  });

  describe("scanDependencies", () => {
    it("should check for known vulnerable dependencies", async () => {
      const fileWriteTool = new FileWriteTool();
      await fileWriteTool.execute(
        {
          path: "package.json",
          content: JSON.stringify({
            name: "test-project",
            dependencies: {
              "lodash": "4.17.0", // known vulnerable version
              "express": "4.0.0",
            },
          }),
        },
        workDir
      );

      const vulnerabilities = await scanner.scanDependencies();

      // Should find vulnerabilities in old lodash version
      expect(vulnerabilities.length).toBeGreaterThan(0);
    });

    it("should report missing security patches", async () => {
      const fileWriteTool = new FileWriteTool();
      await fileWriteTool.execute(
        {
          path: "package.json",
          content: JSON.stringify({
            dependencies: {
              "axios": "0.19.0", // old version with known issues
            },
          }),
        },
        workDir
      );

      const vulnerabilities = await scanner.scanDependencies();

      const outdatedDeps = vulnerabilities.filter(
        (v) => v.type === "OUTDATED_DEPENDENCY"
      );
      expect(outdatedDeps.length).toBeGreaterThan(0);
    });
  });

  describe("generateReport", () => {
    it("should generate report with correct structure", async () => {
      // Create some vulnerabilities
      const fileWriteTool = new FileWriteTool();
      await fileWriteTool.execute(
        {
          path: "src/vulnerable.ts",
          content: `
const password = "hardcoded123";
function query(sql: string) { return db.exec(sql); }
`,
        },
        workDir
      );

      const report = await scanner.scan();

      expect(report.summary.total).toBeGreaterThan(0);
      expect(report.summary.critical).toBeDefined();
      expect(report.summary.high).toBeDefined();
      expect(report.summary.medium).toBeDefined();
      expect(report.summary.low).toBeDefined();
      expect(report.timestamp).toBeDefined();
    });

    it("should sort vulnerabilities by severity", async () => {
      const vulnerabilities: Vulnerability[] = [
        {
          type: "LOW_PRIORITY",
          severity: "low",
          file: "test.ts",
          line: 1,
          message: "Low priority issue",
        },
        {
          type: "CRITICAL_ISSUE",
          severity: "critical",
          file: "test.ts",
          line: 2,
          message: "Critical issue",
        },
        {
          type: "HIGH_PRIORITY",
          severity: "high",
          file: "test.ts",
          line: 3,
          message: "High priority issue",
        },
      ];

      const report = await scanner.generateReport(vulnerabilities);

      expect(report.vulnerabilities[0].severity).toBe("critical");
      expect(report.vulnerabilities[1].severity).toBe("high");
      expect(report.vulnerabilities[2].severity).toBe("low");
    });
  });

  describe("gate decision", () => {
    it("should fail gate if critical vulnerabilities exist", async () => {
      const fileWriteTool = new FileWriteTool();
      await fileWriteTool.execute(
        {
          path: "src/critical.ts",
          content: `
const PRIVATE_KEY = "-----BEGIN RSA PRIVATE KEY-----";
function exec(sql: string) { return eval(sql); }
`,
        },
        workDir
      );

      const report = await scanner.scan();
      const gateResult = scanner.evaluateGate(report);

      expect(gateResult.passed).toBe(false);
      expect(gateResult.blockingIssues).toBeGreaterThan(0);
    });

    it("should pass gate if only low severity issues", async () => {
      const fileWriteTool = new FileWriteTool();
      await fileWriteTool.execute(
        {
          path: "src/low-risk.ts",
          content: `
// TODO: add input validation
function process(data: string) {
  return data;
}
`,
        },
        workDir
      );

      const report = await scanner.scan();
      const gateResult = scanner.evaluateGate(report);

      // Should pass or have minimal blocking issues
      expect(gateResult.passed).toBe(true);
    });
  });

  describe("remediation suggestions", () => {
    it("should provide fix suggestions for vulnerabilities", async () => {
      const vulnerabilities: Vulnerability[] = [
        {
          type: "SQL_INJECTION",
          severity: "high",
          file: "auth.ts",
          line: 10,
          message: "Potential SQL injection",
          suggestion: "Use parameterized queries instead of string concatenation",
        },
      ];

      const report = await scanner.generateReport(vulnerabilities);

      expect(report.vulnerabilities[0].suggestion).toBeDefined();
      expect(report.vulnerabilities[0].suggestion).toContain("parameterized");
    });
  });
});
