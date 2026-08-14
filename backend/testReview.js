require("dotenv").config();

const { reviewCode } = require("./services/aiService");

const code = `const username = "admin";
const password = "admin123";

function login() {
    console.log("Username:", username);
    console.log("Password:", password);
}

login();`;

const runTest = async () => {

    try {

        const review = await reviewCode(code);

        console.log("========== LINE-LEVEL AI REVIEW ==========");
        console.log(JSON.stringify(review, null, 2));
        console.log("==========================================");

    } catch (error) {

        console.log("AI Review Error:");
        console.log(error.message);

    }

};

runTest();