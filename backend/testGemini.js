require("dotenv").config();

const { testGemini } = require("./services/aiService");

const runTest = async () => {

    try {

        const response = await testGemini();

        console.log("========== GEMINI RESPONSE ==========");
        console.log(response);
        console.log("=====================================");

    } catch (error) {

        console.log("Gemini Error:");
        console.log(error.message);

    }

};

runTest();