require("dotenv").config();

const { reviewCode } = require("./services/aiService");

const code = `
function calculateTotal(price, quantity) {
    return price * quantity;
}

function login(username, password) {
    return {
        username: username,
        password: password
    };
}

console.log(calculateTotal(100, 5));
`;

const runTest = async () => {

    try {

        const review = await reviewCode(code);

        console.log("========== SEVERITY AI REVIEW ==========");
        console.log(JSON.stringify(review, null, 2));
        console.log("=========================================");

    } catch (error) {

        console.log("AI Review Error:");
        console.log(error.message);

    }

};

runTest();