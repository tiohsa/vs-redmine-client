#!/usr/bin/env node
import { readFileSync } from "node:fs";

const FORBIDDEN = [
  {
    id: "no-wait-for-timeout",
    regex: /\bwaitForTimeout\s*\(/,
    msg: "Fixed waitForTimeout() is banned; use web-first assertions, conditional polling with timeout, or waitForResponse().",
  },
  {
    id: "no-xpath-selector",
    regex: /(?:\blocator|(?<![\w$])\$\$?)\s*\(\s*['"`]\s*(?:xpath=|\/\/|\(\/\/)/,
    msg: "XPath selectors are banned; use semantic roles, labels, or data-id/data-testid.",
  },
  {
    id: "no-to-be-defined",
    regex: /\.toBeDefined\s*\(\s*\)/,
    msg: "Hollow toBeDefined() is banned; assert concrete values, status codes, or format patterns.",
  },
  {
    id: "no-bare-to-throw",
    regex: /\.toThrow\s*\(\s*\)/,
    msg: "Bare toThrow() is banned; specify an error class or message.",
  },
];

const TEST_FILE = /(^src\/test\/.*\.ts$|\/src\/test\/.*\.ts$|\.(spec|test)\.(ts|tsx|js|jsx)$|scripts\/check-dashboard-ui\.cjs$)/;

function hasTopLevelComma(content, openParenIndex) {
  let depthParen = 1;
  let depthBrace = 0;
  let depthBracket = 0;
  let quote = null;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = openParenIndex + 1; i < content.length; i += 1) {
    const ch = content[i];
    const next = content[i + 1];

    if (inLineComment) {
      if (ch === "\n") inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (quote) {
      if (ch === "\\") {
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === "/" && next === "/") {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "(") depthParen += 1;
    else if (ch === ")") {
      depthParen -= 1;
      if (depthParen === 0) return false;
    } else if (ch === "{") depthBrace += 1;
    else if (ch === "}") depthBrace = Math.max(0, depthBrace - 1);
    else if (ch === "[") depthBracket += 1;
    else if (ch === "]") depthBracket = Math.max(0, depthBracket - 1);
    else if (ch === "," && depthParen === 1 && depthBrace === 0 && depthBracket === 0) {
      return true;
    }
  }
  return true;
}

function findBareAssertRejects(content) {
  const regex = /\bassert\.(?:rejects|throws)\s*\(/g;
  const hits = [];
  let match;
  while ((match = regex.exec(content)) !== null) {
    const openParen = match.index + match[0].length - 1;
    if (!hasTopLevelComma(content, openParen)) {
      hits.push(match[0].trim());
    }
  }
  return hits;
}

function checkContent(filePath, content) {
  const normalized = filePath.replace(/\\/g, "/");
  if (!TEST_FILE.test(normalized)) return [];
  const violations = [];
  for (const rule of FORBIDDEN) {
    if (rule.regex.test(content)) {
      violations.push(`[${rule.id}] ${filePath}: ${rule.msg}`);
    }
  }
  const bareAsserts = findBareAssertRejects(content);
  if (bareAsserts.length > 0) {
    violations.push(
      `[no-bare-assert-rejects] ${filePath}: Bare 1-argument assert.rejects/assert.throws is banned; specify an error type, RegExp, object, or validator function.`,
    );
  }
  return violations;
}

const args = process.argv.slice(2);
let violations = [];

if (args.length > 0) {
  for (const file of args) {
    try {
      violations.push(...checkContent(file, readFileSync(file, "utf8")));
    } catch {
      // Ignore deleted or unreadable files
    }
  }
} else if (!process.stdin.isTTY) {
  const raw = readFileSync(0, "utf8").trim();
  if (raw) {
    const payload = JSON.parse(raw);
    const input = payload.tool_input ?? {};
    const filePath = input.file_path ?? input.path ?? "";
    const content = input.content ?? input.new_string ?? "";
    violations = checkContent(filePath, content);
  }
}

if (violations.length > 0) {
  console.error("Blocked by test guardrails:\n" + violations.join("\n"));
  process.exit(2);
}
