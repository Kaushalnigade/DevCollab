require("dotenv").config();

const fs = require("fs");

const code = `const password = "admin123";
console.log(password);
`;


console.log("Deduplication test file ready.");
console.log("Source lines:", code.split("\n").length);