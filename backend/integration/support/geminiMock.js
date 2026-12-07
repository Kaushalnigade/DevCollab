const fs = require("fs");
const path = require("path");

const successFixture = Object.freeze({
    summary: "The source is clear and no actionable issues were found.",
    issues: [
        {
            category: "Best Practice",
            severity: "Info",
            issue: "Consider documenting this function.",
            explanation: "Documentation helps future maintainers understand intent.",
            suggestedFix: "Add a short function comment.",
            lineNumber: 1,
        },
    ],
});

const createGeminiMock = ({ outcome = "success", delayMs = 0 } = {}) => {
    const calls = [];
    const respond = async (code, startLine = 1) => {
        calls.push({ code, startLine });
        if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));

        if (outcome === "malformed") {
            throw new SyntaxError("Mock Gemini returned malformed JSON");
        }
        if (outcome === "429" || outcome === "503") {
            const error = new Error(`Mock provider status ${outcome}`);
            error.status = Number(outcome);
            throw error;
        }
        if (outcome === "unexpected") {
            throw new Error("Mock Gemini unexpected failure");
        }
        if (outcome !== "success" && outcome !== "delayed") {
            throw new Error(`Unknown Gemini mock outcome: ${outcome}`);
        }

        return {
            ...successFixture,
            issues: successFixture.issues.map((issue) => ({
                ...issue,
                lineNumber: startLine,
            })),
        };
    };

    return {
        calls,
        getSourceFileSizeBytes(filePath) {
            return fs.statSync(filePath).size;
        },
        readSourceCode(filePath) {
            return fs.readFileSync(path.resolve(filePath), "utf8");
        },
        reviewCode: (code) => respond(code),
        reviewLargeCode: (code) => respond(code),
    };
};

module.exports = { createGeminiMock, successFixture };
