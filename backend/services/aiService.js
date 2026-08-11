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

Review the following source code.

Analyze it for:

1. Bugs
2. Code quality
3. Security issues
4. Performance issues
5. Best practices
6. Suggestions for improvement

Give a clear and beginner-friendly review.

Source Code:

${code}
`;

    const response = await ai.interactions.create({
        model: "gemini-3.6-flash",
        input: prompt,
    });

    return response.output_text;
};

module.exports = {
    readSourceCode,
    testGemini,
    reviewCode,
};