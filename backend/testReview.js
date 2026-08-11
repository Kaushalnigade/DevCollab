require("dotenv").config();

const { reviewCode } = require("./services/aiService");

const code = `
function add(a, b) {
    return a + b;
}

console.log(add(10, 20));
`;

const runTest = async () => {

    try {

        const review = await reviewCode(code);

        console.log("========== AI CODE REVIEW ==========");
        console.log(review);
        console.log("====================================");

    } catch (error) {

        console.log("AI Review Error:");
        console.log(error.message);

    }

};

runTest();