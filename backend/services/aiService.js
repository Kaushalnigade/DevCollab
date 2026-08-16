const fs = require("fs");
const path = require("path");
const { GoogleGenAI } = require("@google/genai");

const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
});

const readSourceCode = (fileUrl) => {

    const filePath = path.join(__dirname, "..", fileUrl);

    const code = fs.readFileSync(filePath, "utf-8");

    return code;
};

const testGemini = async () => {

    const response = await ai.interactions.create({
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
You are an expert software code reviewer.

Analyze the source code below and return ONLY valid JSON.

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

Allowed categories:
- Bug
- Code Quality
- Security
- Performance
- Best Practice

Allowed severity values:
- Critical
- High
- Medium
- Low
- Info

LINE NUMBER RULES:

1. Every source-code line has an exact number before it.
2. Use that exact number for lineNumber.
3. Never invent a line number.
4. If an issue affects multiple lines, use the first relevant line.
5. Only report real issues.
6. If there are no issues, return an empty issues array.
7. Return valid JSON only.

Source Code:

${numberedCode}
`;

    const response = await ai.interactions.create({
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

            const sameCategory =
                existingIssue.category === currentIssue.category;

            const sameSeverity =
                existingIssue.severity === currentIssue.severity;

            const sameLine =
                existingIssue.lineNumber === currentIssue.lineNumber;

            const existingText =
                existingIssue.issue.toLowerCase().trim();

            const currentText =
                currentIssue.issue.toLowerCase().trim();

            const sameIssue =
                existingText === currentText;

            return (
                sameCategory &&
                sameSeverity &&
                sameLine &&
                sameIssue
            );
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

        const result = await reviewCode(
            chunk.code,
            chunk.startLine
        );

        results.push(result);
    }

    const combinedIssues = results.flatMap(
        (result) => result.issues
    );

    const uniqueIssues = deduplicateIssues(
        combinedIssues
    );

    const summaries = results
        .map((result) => result.summary)
        .filter(Boolean);

    return {
        summary: summaries.join(" "),
        issues: uniqueIssues,
    };
};

module.exports = {
    readSourceCode,
    testGemini,
    reviewCode,
    reviewLargeCode,
};