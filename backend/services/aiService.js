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

const reviewCode = async (code) => {

    // Add exact line numbers to the source code
    const numberedCode = code
        .split("\n")
        .map((line, index) => `${index + 1}: ${line}`)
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

IMPORTANT LINE NUMBER RULES:

1. Every source-code line is prefixed with its exact line number.
2. Use the number shown before the line containing the issue.
3. lineNumber MUST match an actual line number from the provided code.
4. Do not guess or estimate line numbers.
5. If an issue applies to multiple lines, use the first relevant line.
6. Only report issues that are actually relevant.
7. Do not invent problems.
8. If there are no issues, return an empty issues array.
9. Return valid JSON only.

Source Code With Line Numbers:

${numberedCode}
`;

    const response = await ai.interactions.create({
        model: "gemini-3.6-flash",
        input: prompt,
    });

    const result = JSON.parse(response.output_text);

    // Validate and clean returned line numbers
    const totalLines = code.split("\n").length;

    result.issues = result.issues.map((issue) => {

        if (
            typeof issue.lineNumber !== "number" ||
            issue.lineNumber < 1 ||
            issue.lineNumber > totalLines
        ) {
            issue.lineNumber = null;
        }

        return issue;
    });

    return result;
};

module.exports = {
    readSourceCode,
    testGemini,
    reviewCode,
};