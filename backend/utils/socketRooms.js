const userRoom = (userId) => `user:${userId}`;
const projectRoom = (projectId) => `project:${projectId}`;
const reviewRoom = (reviewId) => `review:${reviewId}`;

module.exports = { userRoom, projectRoom, reviewRoom };
