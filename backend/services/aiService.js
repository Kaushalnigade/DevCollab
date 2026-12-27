const fs = require("fs");
const path = require("path");
const { GoogleGenAI } = require("@google/genai");

let ai;

const getAiClient = () => {
    if (process.env.DEVCOLLAB_TEST_MODE === "1") {
        throw new Error("The real Gemini client is disabled in integration test mode");
    }

    if (!ai) {
        ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    }

    return ai;
};

const resolveSourcePath = (fileUrl) => {
    if (typeof fileUrl !== "string" || !fileUrl.trim()) {
        throw new TypeError("A valid source file path is required");
    }

    if (path.isAbsolute(fileUrl)) {
        return path.normalize(fileUrl);
    }

    return path.resolve(__dirname, "..", fileUrl);
};

const getSourceFileSizeBytes = (fileUrl) => {
    const entry = fs.lstatSync(resolveSourcePath(fileUrl));
    if (!entry.isFile())
        throw Object.assign(new Error("Stored file not found"), { code: "ENOENT" });
    return entry.size;
};

const readSourceCode = (fileUrl) => {
    const filePath = resolveSourcePath(fileUrl);

    const code = fs.readFileSync(filePath, "utf-8");

    return code;
};

const testGemini = async () => {
    const response = await getAiClient().interactions.create({
        model: "gemini-3.6-flash",
        input: "Say hello to DevCollab in one sentence.",
    });

    return response.output_text;
};

const reviewCode = async (code, startLine = 1) => {
    // Add exact source-code line numbers
    const numberedCode = code
        .split("\n")
        .map((line, index) => `${startLine + index}: ${line}`)
        .join("\n");

    const prompt = `
You are an expert software engineer and professional code reviewer.

Analyze the source code below carefully.

Your goal is to identify REAL and actionable problems in the code.

Return ONLY valid JSON.
Do not use markdown.
Do not use code fences.
Do not add explanations outside the JSON.

Return exactly this structure:

{
  "summary": "Short overall summary of the code review",
  "issues": [
    {
      "category": "Bug",
      "severity": "High",
      "issue": "Short description of the issue",
      "explanation": "Explain why this is a problem",
      "suggestedFix": "Explain how to fix it",
      "lineNumber": 10
    }
  ]
}

REVIEW CATEGORIES:

1. Bug
   - Logic errors
   - Runtime errors
   - Incorrect conditions
   - Incorrect data handling
   - Null or undefined problems
   - Incorrect program behavior

2. Security
   - Hardcoded secrets
   - Injection vulnerabilities
   - Unsafe input handling
   - Authentication problems
   - Authorization problems
   - Sensitive data exposure
   - Unsafe operations

3. Performance
   - Unnecessary loops
   - Inefficient algorithms
   - Repeated expensive operations
   - Unnecessary memory usage
   - Avoidable database or network operations

4. Code Quality
   - Code duplication
   - Repeated or redundant statements
   - Excessive or unnecessary logging
   - Poor structure
   - Dead code
   - Unclear naming
   - Excessive complexity
   - Difficult-to-maintain code

5. Best Practice
   - Poor error handling
   - Missing validation
   - Maintainability problems
   - Production-readiness issues
   - Common language/framework best-practice violations

REVIEW PROCESS:

Analyze the source code systematically in the following order:

1. Check for Bugs.
2. Check for Security vulnerabilities.
3. Check for Performance problems.
4. Check for Code Quality problems.
5. Check for Best Practice violations.

Evaluate EVERY category independently.

Do not stop after finding high-severity issues.

Report all distinct, real issues found across all categories.

Do not omit a lower-severity issue simply because a higher-severity issue was found elsewhere.


ALLOWED SEVERITY VALUES:

- Critical
- High
- Medium
- Low
- Info

IMPORTANT REVIEW RULES:

1. Report ONLY real issues supported by the source code.
2. Do not invent hypothetical problems.
3. Do not report something as a problem simply because it could theoretically be improved.
4. Prefer specific and actionable findings.
5. Explain why the issue matters.
6. Give a practical suggested fix.
7. If the code is correct in an area, do not create an issue for that area.
8. If there are no real issues, return:
   "issues": []

LINE NUMBER RULES:

1. Every source-code line has an exact line number before it.
2. Use the exact source-code line number for lineNumber.
3. Never invent a line number.
4. If an issue affects multiple lines, use the first relevant line.
5. lineNumber must refer to the actual source code line containing or causing the issue.
6. If the issue cannot be associated with a specific source line, use null.
7. Never use a line number outside the supplied source code.

FINAL REQUIREMENT:

Return valid JSON only.

SOURCE CODE:

${numberedCode}
`;

    const response = await getAiClient().interactions.create({
        model: "gemini-3.6-flash",
        input: prompt,
    });

    const result = JSON.parse(response.output_text);

    const totalLines = startLine + code.split("\n").length - 1;

    result.issues = result.issues.map((issue) => {
        if (
            typeof issue.lineNumber !== "number" ||
            issue.lineNumber < startLine ||
            issue.lineNumber > totalLines
        ) {
            issue.lineNumber = null;
        }

        return issue;
    });

    return result;
};

const deduplicateIssues = (issues) => {
    const uniqueIssues = [];

    for (const currentIssue of issues) {
        const isDuplicate = uniqueIssues.some((existingIssue) => {
            const sameCategory = existingIssue.category === currentIssue.category;

            const sameSeverity = existingIssue.severity === currentIssue.severity;

            const sameLine = existingIssue.lineNumber === currentIssue.lineNumber;

            const existingText = existingIssue.issue.toLowerCase().trim();

            const currentText = currentIssue.issue.toLowerCase().trim();

            const sameIssue = existingText === currentText;

            return sameCategory && sameSeverity && sameLine && sameIssue;
        });

        if (!isDuplicate) {
            uniqueIssues.push(currentIssue);
        }
    }

    return uniqueIssues;
};

const reviewLargeCode = async (code) => {
    const lines = code.split("\n");

    const CHUNK_SIZE = 200;

    const chunks = [];

    for (let i = 0; i < lines.length; i += CHUNK_SIZE) {
        chunks.push({
            code: lines.slice(i, i + CHUNK_SIZE).join("\n"),
            startLine: i + 1,
        });
    }

    const results = [];

    for (const chunk of chunks) {
        const result = await reviewCode(chunk.code, chunk.startLine);

        results.push(result);
    }

    const combinedIssues = results.flatMap((result) => result.issues);

    const uniqueIssues = deduplicateIssues(combinedIssues);

    const summaries = results.map((result) => result.summary).filter(Boolean);

    return {
        summary: summaries.join(" "),
        issues: uniqueIssues,
    };
};

module.exports = {
    getSourceFileSizeBytes,
    resolveSourcePath,
    readSourceCode,
    testGemini,
    reviewCode,
    reviewLargeCode,
};
