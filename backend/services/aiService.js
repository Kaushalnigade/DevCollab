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

Rules:

1. Only report issues that are actually relevant to the code.
2. Do not invent problems.
3. If there are no issues, return an empty issues array.
4. lineNumber should be the approximate source-code line number.
5. Keep each issue clear and concise.
6. Return valid JSON only.

Source Code:

${code}
`;

    const response = await ai.interactions.create({
        model: "gemini-3.6-flash",
        input: prompt,
    });

    return JSON.parse(response.output_text);
};

module.exports = {
    readSourceCode,
    testGemini,
    reviewCode,
};