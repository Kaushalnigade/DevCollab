export const countSourceLines = (source) => {
    if (!source) {
        return 0;
    }

    const lines = source.split(/\r\n|\r|\n/);
    const endsWithLineBreak = /(?:\r\n|\r|\n)$/.test(source);
    return lines.length - (endsWithLineBreak ? 1 : 0);
};

export const validateAiReviewFile = async (file, limits) => {
    const errors = [];
    const maxFileSizeBytes = limits.maxFileSizeKB * 1024;

    if (file.size > maxFileSizeBytes) {
        errors.push(
            "Exceeds the AI review size limit (" +
                (file.size / 1024).toFixed(1) +
                " KB; maximum " +
                limits.maxFileSizeKB +
                " KB)."
        );
    }

    try {
        const lineCount = countSourceLines(await file.text());
        if (lineCount > limits.maxLines) {
            errors.push(
                "Exceeds the AI review line limit (" +
                    lineCount +
                    " lines; maximum " +
                    limits.maxLines +
                    ")."
            );
        }

        return {
            status: errors.length ? "invalid" : "valid",
            lineCount,
            errors,
        };
    } catch {
        return {
            status: "invalid",
            lineCount: null,
            errors: ["Could not read this file for AI review."],
        };
    }
};
