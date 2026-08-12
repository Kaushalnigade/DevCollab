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
You are an expert code reviewer.

Analyze the following source code and return ONLY valid JSON.

Do not use markdown.
Do not use code fences.
Do not add explanations outside the JSON.

Use exactly this structure:

{
  "summary": "Short overall review",
  "bugs": [
    "Bug or issue 1"
  ],
  "codeQuality": [
    "Code quality observation 1"
  ],
  "securityIssues": [
    "Security issue 1"
  ],
  "performanceIssues": [
    "Performance issue 1"
  ],
  "suggestions": [
    "Improvement suggestion 1"
  ]
}

If a category has no issues, return an empty array.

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