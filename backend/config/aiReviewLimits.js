const DEFAULT_MAX_FILE_SIZE_KB = 50;
const DEFAULT_MAX_LINES = 400;

const parsePositiveNumber = (value, fallback) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const parsePositiveInteger = (value, fallback) => {
    const parsed = Number.parseInt(value, 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const getAiReviewLimits = (environment = process.env) => {
    const maxFileSizeKB = parsePositiveNumber(
        environment.AI_REVIEW_MAX_FILE_SIZE_KB,
        DEFAULT_MAX_FILE_SIZE_KB
    );
    const maxLines = parsePositiveInteger(environment.AI_REVIEW_MAX_LINES, DEFAULT_MAX_LINES);

    return {
        maxFileSizeKB,
        maxFileSizeBytes: maxFileSizeKB * 1024,
        maxLines,
    };
};

const countSourceLines = (source) => {
    if (!source) {
        return 0;
    }

    const lines = source.split(/\r\n|\r|\n/);
    const endsWithLineBreak = /(?:\r\n|\r|\n)$/.test(source);
    return lines.length - (endsWithLineBreak ? 1 : 0);
};

module.exports = {
    getAiReviewLimits,
    countSourceLines,
};
